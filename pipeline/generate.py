"""Generate pattern pages with the local model, one node at a time.

For each node: build the prompt (rules + two finished pages as examples + the node's place in the
tree), call the model, run the checker on the reply, and retry with the checker's errors up to
--attempts times. Only a reply that passes is written to nodes/<id>.json. Raw replies go to
var/raw/, and var/report.md lists every node for a human review.

    uv run python pipeline/generate.py --branch linear-data
    uv run python pipeline/generate.py --ids kadane,hashing
    uv run python pipeline/generate.py --all
"""

from __future__ import annotations

import argparse
import json
import sys
import time

from bundle import bundle
from check import SCHEMA, check_node
from common import NODES_DIR, ROOT, VAR_DIR, index_tree, load_tree, node_files, pattern_ids
from llm import LLM, LLMError, extract_json

PROMPT_FILE = ROOT / "pipeline" / "prompt.md"
GOLD = ["two-pointers", "prefix-sums", "tree-bfs", "dp-1d"]  # written by hand; never regenerated

# The animation the page should use; the model may pick another kind if the checker passes.
ANIM_HINTS = {
    "sliding-window-fixed": "array: window [left, right] of size k, vars with the window sum and the best so far",
    "sliding-window-variable": "array: window grows and shrinks; a string input works well (e.g. longest substring without repeats) with map holding the last index of each character",
    "difference-array": "array: input is the starting array; aux row 'diff' gets +x at l and -x at r+1, then the final prefix sum",
    "hashing": "array: Two Sum on an unsorted list; map holds value -> index seen so far",
    "kadane": "array: vars current and best; window shows the best subarray found",
    "in-place-index-tricks": "array: cyclic sort; each step swaps a value into its home index (show the new array after each swap)",
    "string-patterns": "array: a string input; expand from each centre with pointers left and right (longest palindromic substring)",
    "binary-search-index": "array: pointers lo, mid, hi on a sorted list; window [lo, hi] shows the part still searched",
    "binary-search-answer": "array: the input list (e.g. piles for Koko); vars lo, hi, mid and the feasibility result for each guess",
    "intervals": "intervals: sort then merge; output holds the merged list",
    "custom-sort": "array: a list of numbers as in Largest Number; show the order after each comparison decision",
    "plain-stack": "array: a string of brackets as input; stack shows the open brackets",
    "monotonic-stack": "array: daily temperatures; stack holds indexes of decreasing values; output holds the answer array",
    "monotonic-deque": "array: sliding window maximum; queue holds indexes (front = max); window shows the current window",
    "top-k": "array: heap of size k (min-heap); output holds the result",
    "k-way-merge": "grid: the k sorted lists as rows; pointers per list as [row, col]; heap shows (value, list) pairs; output grows",
    "two-heaps": "array: the stream; vars hold the two heaps as lists (low as max-heap, high as min-heap) and the median",
    "fast-slow-pointers": "linked-list: middle of the list on a plain list; pointers slow and fast",
    "list-reversal": "linked-list: pointers prev, cur; rewire with next after each step",
    "dummy-head-merge": "linked-list: remove the n-th node from the end on a plain list; pointers fast and slow; next shows the removal",
    "tree-dfs": "tree: maximum depth on a tree of 5 to 7 nodes; labels show the height each node returns once its call finishes; stack holds the open calls as short strings like \"depth(2)\"; output is set once, at the end",
    "bst": "tree: validate BST or search; pointers cur; labels show the allowed (low, high) range",
    "lowest-common-ancestor": "tree: pointers p and q; labels show what each subtree returns",
    "tree-construction": "array: the preorder list as input and aux 'inorder'; vars show the root and the split",
    "trie": "graph: nodes are prefixes (\"\", \"a\", \"ap\", ...) and directed edges letter by letter; highlight the path being inserted or searched",
    "segment-fenwick": "array: the input values; aux 'tree' holds the Fenwick array; highlight the indexes an update or query touches",
    "graph-traversal": "grid: number of islands; visited cells, queue or stack of cells, output = count",
    "bfs-shortest-path": "grid: shortest path in a binary matrix or rotting oranges; labels via vars, visited cells, queue of cells",
    "dijkstra": "graph: weighted directed edge list; heap of [dist, node]; labels show the best distance",
    "bellman-ford": "graph: weighted directed edges with one negative weight; labels show distances after each relaxation",
    "topological-sort": "graph: directed edges as prerequisites; labels show in-degree; queue of ready nodes; output = order",
    "union-find": "array: the parent array as input (e.g. [0, 1, 2, 3, 4]); each union rewrites array; highlight the roots",
    "minimum-spanning-tree": "graph: undirected weighted edges; Kruskal: edges emphasised as chosen; vars total cost",
    "backtracking-subsets": "array: the items; stack shows the current path; output collects subsets",
    "backtracking-permutations": "array: the items; stack shows the current permutation; map shows used items; output collects results",
    "backtracking-constraints": "grid: 4-Queens on a 4x4 grid of '.'; place 'Q' by rewriting grid; cells show the square tried",
    "divide-and-conquer": "array: merge sort; window shows the part being merged; array shows the result after each merge",
    "dp-grid": "dp: 2-D table for unique paths or minimum path sum; cell and deps",
    "dp-two-strings": "dp: 2-D table for LCS or edit distance with rows and cols labelled by characters",
    "knapsack-01": "dp: 1-D dp over capacity for subset sum; deps show dp[c - w]; vars show the item",
    "knapsack-unbounded": "dp: 1-D dp over amount for Coin Change; deps show dp[a - coin]",
    "dp-subsequences": "array: the input; aux 'tails' holds the smallest tail of each length; highlight the replaced position",
    "dp-intervals": "dp: 2-D table over ranges i..j (burst balloons or matrix chain), filled by length",
    "dp-state-machine": "dp: rows are the states (hold, sold, rest), columns are days; cell and deps",
    "greedy": "array: Jump Game; vars farthest; highlight the index visited",
    "xor-tricks": "bits: Single Number; vars x as it is XORed with each value",
    "bitmasks": "bits: the masks 0..2^n-1 for subsets of a small list, or counting bits",
    "number-theory": "array: sieve of Eratosthenes on 0..n (values true/false or 1/0); pointers p and the multiple being crossed out",
}
KIND_GOLD = {"array": "two-pointers", "bits": "two-pointers", "intervals": "two-pointers", "tree": "tree-bfs",
             "graph": "tree-bfs", "grid": "tree-bfs", "linked-list": "tree-bfs", "dp": "dp-1d"}
CONTEXT_TOKENS = 24576
MAX_PROMPT_TOKENS = 9000  # 24k context: about 9k prompt + 15k reply (thinking included)


def est_tokens(text: str) -> int:
    return len(text) // 3


def load_prompt() -> tuple[str, str]:
    raw = PROMPT_FILE.read_text(encoding="utf-8")
    system = raw.split("<!-- SYSTEM -->", 1)[1].split("<!-- USER -->", 1)[0].strip()
    user = raw.split("<!-- USER -->", 1)[1].strip()
    return system, user


def gold_json(gid: str) -> str:
    data = json.loads((NODES_DIR / f"{gid}.json").read_text(encoding="utf-8"))
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def build_messages(nid: str, index: dict) -> list[dict]:
    system, user_t = load_prompt()
    e = index[nid]
    node = e["node"]
    parent = index[e["parent"]]["node"] if e["parent"] else None
    siblings = [c["id"] for c in (parent or {}).get("children", []) if c["id"] != nid]
    hint = ANIM_HINTS.get(nid, "array")
    kind = hint.split(":", 1)[0].strip()
    first = KIND_GOLD.get(kind, "two-pointers")
    second = "prefix-sums" if first == "two-pointers" else "two-pointers"
    examples = [first, second]
    valid = [i for i in index if i != "dsa" and i != nid]

    def render(exs):
        return user_t.format(
            id=nid, title=node["title"], path=json.dumps(e["path"]),
            where=" › ".join(index[p]["node"]["title"] for p in e["path"]),
            summary=node["summary"], seeds="; ".join(node.get("seed_problems", [])) or "(choose well-known ones)",
            anim_hint=hint, siblings=", ".join(siblings) or "(none)", valid_ids=", ".join(valid),
            examples="\n\n".join(f"Example page \"{g}\":\n{gold_json(g)}" for g in exs))

    user = render(examples)
    if est_tokens(system + user) > MAX_PROMPT_TOKENS:
        user = render(examples[:1])
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def retry_message(prev_text: str, errors: list[str]) -> str:
    prev = prev_text.strip()
    if len(prev) > 16000:
        prev = prev[:16000] + " …(cut)"
    return ("Your previous answer failed these checks:\n" + "\n".join(f"- {x}" for x in errors) +
            "\n\nYour previous answer was:\n" + prev +
            "\n\nFix every listed problem and reply with the complete corrected JSON object only.")


def generate_one(nid: str, index: dict, llm: LLM, attempts: int, use_schema: list[bool], log) -> dict:
    base = build_messages(nid, index)
    raw_dir = VAR_DIR / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    messages = list(base)
    result = {"id": nid, "ok": False, "attempts": 0, "seconds": 0.0, "errors": []}
    for attempt in range(1, attempts + 1):
        result["attempts"] = attempt
        print(f"  attempt {attempt}: asking the model…", flush=True)
        try:
            # The reply (thinking included) gets whatever the 24k context leaves after the prompt.
            room = max(6000, min(15000, CONTEXT_TOKENS - 500 - est_tokens("".join(m["content"] for m in messages))))
            text, info = llm.chat(messages, schema=SCHEMA if use_schema[0] else None, max_tokens=room)
        except LLMError as e:
            if use_schema[0] and "HTTP 400" in str(e) and any(w in str(e).lower() for w in ("schema", "response_format", "grammar")):
                print("  the server refused the JSON schema; continuing without structured output", flush=True)
                use_schema[0] = False
                text, info = llm.chat(messages, schema=None, max_tokens=room)
            else:
                raise
        result["seconds"] += info.get("seconds", 0)
        (raw_dir / f"{nid}.{attempt}.txt").write_text(text, encoding="utf-8")
        try:
            data = extract_json(text)
            errors = check_node(data, nid, index)
        except (ValueError, json.JSONDecodeError) as e:
            data, errors = None, [f"the reply is not one valid JSON object: {e}"]
            if info.get("finish") == "length":
                errors.append("the reply was cut off at the token limit: write shorter notes and fewer steps")
        log.write(json.dumps({"time": time.strftime("%Y-%m-%d %H:%M:%S"), "id": nid, "attempt": attempt,
                              "ok": not errors, "errors": errors, **info}) + "\n")
        log.flush()
        print(f"  attempt {attempt}: {info.get('seconds')} s, {info.get('completion_tokens', '?')} tokens, "
              f"{'PASS' if not errors else f'{len(errors)} problems'}", flush=True)
        if not errors:
            (NODES_DIR / f"{nid}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            result.update(ok=True, errors=[])
            return result
        for x in errors[:6]:
            print(f"     - {x}", flush=True)
        result["errors"] = errors
        messages = base + [{"role": "user", "content": retry_message(text, errors)}]
    return result


def review_report(results: list[dict], index: dict) -> str:
    lines = ["# Generation report", "", f"Run at {time.strftime('%Y-%m-%d %H:%M')}.", "",
             "| Node | Result | Attempts | Seconds |", "|---|---|---|---|"]
    for r in results:
        lines.append(f"| {r['id']} | {'pass' if r['ok'] else 'FAILED'} | {r['attempts']} | {r['seconds']:.0f} |")
    failed = [r for r in results if not r["ok"]]
    if failed:
        lines += ["", "## Failed nodes", ""]
        for r in failed:
            lines.append(f"- **{r['id']}**: " + "; ".join(r["errors"][:5]))
    lines += ["", "## Review list", "",
              "The checker proves the format, the code and the animation data. It cannot prove facts.",
              "Skim each line: complexity, problem names and sources.", ""]
    for r in results:
        if not r["ok"]:
            continue
        d = json.loads((NODES_DIR / f"{r['id']}.json").read_text(encoding="utf-8"))
        c = d["general_solution"]["complexity"]
        probs = "; ".join(f"{p['name']} ({p['source']})" for p in d["problems"])
        lines.append(f"- **{d['title']}** `{d['id']}`: {c['time']} time, {c['space']} space. "
                     f"Animation: {d['general_solution']['animation']['kind']}, "
                     f"{len(d['general_solution']['animation']['steps'])} steps. Problems: {probs}. "
                     f"Related: {', '.join(d['related'])}.")
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--branch", help="generate every pattern under this branch id")
    g.add_argument("--ids", help="comma-separated pattern ids")
    g.add_argument("--all", action="store_true", help="every pattern without a page yet")
    ap.add_argument("--force", action="store_true", help="regenerate pages that already exist (never the gold pages)")
    ap.add_argument("--attempts", type=int, default=3)
    ap.add_argument("--no-schema", action="store_true", help="do not send the JSON schema as structured output")
    ap.add_argument("--dry-run", action="store_true", help="print the prompt size for each node and stop")
    args = ap.parse_args()

    index = index_tree(load_tree())
    patterns = pattern_ids(index)
    if args.branch:
        if args.branch not in index:
            ap.error(f"unknown branch id: {args.branch}")
        ids = [i for i in patterns if args.branch in index[i]["path"]]
    elif args.ids:
        ids = [i.strip() for i in args.ids.split(",") if i.strip()]
        bad = [i for i in ids if i not in patterns]
        if bad:
            ap.error(f"not pattern ids: {', '.join(bad)}")
    else:
        ids = list(patterns)
    existing = {p.stem for p in node_files()}
    ids = [i for i in ids if i not in GOLD and (args.force or i not in existing)]
    if not ids:
        print("Nothing to generate: every selected page exists (use --force to redo).")
        return 0

    if args.dry_run:
        for i in ids:
            m = build_messages(i, index)
            print(f"{i}: about {est_tokens(m[0]['content'] + m[1]['content'])} prompt tokens")
        return 0

    llm = LLM()
    models = llm.ping()
    if llm.model not in models:
        print(f"Model {llm.model} is not loaded. Loaded: {', '.join(models) or 'none'}")
        return 2
    print(f"Generating {len(ids)} pages with {llm.model} at {llm.base}")
    VAR_DIR.mkdir(exist_ok=True)
    use_schema = [not args.no_schema]
    results = []
    with open(VAR_DIR / "generate.log", "a", encoding="utf-8") as log:
        for n, nid in enumerate(ids, 1):
            print(f"[{n}/{len(ids)}] {nid}", flush=True)
            try:
                results.append(generate_one(nid, index, llm, args.attempts, use_schema, log))
            except LLMError as e:
                print(f"  stopped: {e}")
                results.append({"id": nid, "ok": False, "attempts": 0, "seconds": 0, "errors": [str(e)]})
                break
            bundle({p.stem for p in node_files()})
    report = review_report(results, index)
    (VAR_DIR / "report.md").write_text(report, encoding="utf-8")
    ok = sum(r["ok"] for r in results)
    print(f"\n{ok} of {len(results)} passed. Report: var/report.md")
    return 0 if ok == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
