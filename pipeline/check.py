"""Check node files before the site shows them.

Rejects: invalid JSON, schema errors, empty text, an id or path that does not match tree.json,
related links to unknown ids, code templates that do not run or do not return `expected`,
and animation steps that do not fit their own data or the template's sample input.
It cannot catch wrong facts: read the review list it prints.

    uv run python pipeline/check.py              # every file in nodes/
    uv run python pipeline/check.py two-pointers # one or more ids
"""

from __future__ import annotations

import ast
import json
import math
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from jsonschema import Draft202012Validator

import narration
from common import NODES_DIR, SCHEMA_FILE, index_tree, load_tree, node_files

SCHEMA = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))
VALIDATOR = Draft202012Validator(SCHEMA)

ALLOWED_IMPORTS = {"collections", "heapq", "bisect", "math", "functools", "itertools", "typing", "string", "operator", "dataclasses"}
BLOCKED_NAMES = {"open", "exec", "eval", "compile", "__import__", "input", "globals", "locals", "vars", "breakpoint",
                 "exit", "quit", "help", "memoryview", "setattr", "delattr", "getattr"}
RUN_TIMEOUT = 10  # seconds
# Whole words only: "..." inside real text (e.g. "words that start with ...") is fine.
PLACEHOLDER = re.compile(r"\b(todo|tbd|fixme)\b|lorem ipsum|^\s*(\.\.\.|…)\s*$", re.I)

CARRY = ["array", "grid", "next", "intervals", "dp", "pointers", "window", "visited", "labels", "aux",
         "vars", "stack", "queue", "heap", "map", "output", "tree", "graph", "weights", "lines", "sweep"]
COMMON_FIELDS = {"note", "vars", "stack", "queue", "heap", "map", "output", "pointers", "highlight", "done"}
KIND_FIELDS = {
    "array": {"array", "window", "aux", "aux_highlight"},
    "bits": {"array", "aux", "aux_highlight"},
    "linked-list": {"array", "next", "visited"},
    "grid": {"grid", "cells", "visited"},
    "tree": {"visited", "labels", "edges", "tree"},
    "graph": {"visited", "labels", "edges", "graph", "weights"},
    "points": {"visited", "labels", "edges", "lines", "sweep"},
    "dp": {"dp", "cell", "deps", "aux", "aux_highlight"},
    "intervals": {"intervals"},
}
# Kinds whose animation input must be one of the template's sample arguments.
MATCH_KINDS = {"array", "bits", "linked-list", "grid", "tree", "intervals", "points"}


# ---------------------------------------------------------------- helpers
def norm(v):
    """Make Python results and JSON values comparable: tuples become lists, sets sorted lists."""
    if isinstance(v, (list, tuple)):
        return [norm(x) for x in v]
    if isinstance(v, (set, frozenset)):
        return sorted((norm(x) for x in v), key=repr)
    if isinstance(v, dict):
        return {str(k): norm(x) for k, x in v.items()}
    return v


def equal(a, b) -> bool:
    a, b = norm(a), norm(b)
    if isinstance(a, bool) or isinstance(b, bool):
        return a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return math.isclose(a, b, rel_tol=1e-6, abs_tol=1e-9)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(equal(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(equal(a[k], b[k]) for k in a)
    return a == b


def short(v, n=80) -> str:
    s = json.dumps(v) if not isinstance(v, str) else v
    return s if len(s) <= n else s[: n - 1] + "…"


# ---------------------------------------------------------------- template
def code_problems(code: str) -> list[str]:
    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        return [f"template.code has a syntax error on line {e.lineno}: {e.msg}"]
    errs = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                if a.name.split(".")[0] not in ALLOWED_IMPORTS:
                    errs.append(f"template.code imports '{a.name}'; only {sorted(ALLOWED_IMPORTS)} are allowed")
        elif isinstance(node, ast.ImportFrom):
            if (node.module or "").split(".")[0] not in ALLOWED_IMPORTS:
                errs.append(f"template.code imports from '{node.module}'; only {sorted(ALLOWED_IMPORTS)} are allowed")
        elif isinstance(node, ast.Name) and node.id in BLOCKED_NAMES:
            errs.append(f"template.code uses '{node.id}', which is not allowed")
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__") and node.attr.endswith("__"):
            errs.append(f"template.code reads the attribute '{node.attr}', which is not allowed")
    if "print(" in code:
        errs.append("template.code must return its answer, not print it")
    return errs


def sample_args(sample_call: str):
    """Return (function name, literal args) or raise ValueError."""
    try:
        expr = ast.parse(sample_call.strip(), mode="eval").body
    except SyntaxError as e:
        raise ValueError(f"sample_call is not valid Python: {e.msg}") from None
    if not isinstance(expr, ast.Call) or not isinstance(expr.func, ast.Name):
        raise ValueError("sample_call must be one call of a function defined in the code, e.g. solve([1, 2], 3)")
    try:
        args = [ast.literal_eval(a) for a in expr.args] + [ast.literal_eval(k.value) for k in expr.keywords]
    except ValueError:
        raise ValueError("sample_call arguments must be plain literals (numbers, strings, lists, None)") from None
    return expr.func.id, args


def run_template(t: dict) -> list[str]:
    got, errs = run_sample(t)
    errs = errs + [f"walkthrough: {short(w['code'])} is not in template.code" for w in t.get("walkthrough", []) if w["code"] not in t["code"]]
    if not errs and not equal(got, t["expected"]):
        errs = [f"template returned {short(norm(got))} for {t['sample_call']}, but expected is {short(t['expected'])}"]
    return errs


def run_sample(t: dict):
    """Run the template on its sample call. Returns (value, errors)."""
    errs = code_problems(t["code"])
    try:
        fname, _ = sample_args(t["sample_call"])
    except ValueError as e:
        return None, errs + [str(e)]
    if errs:
        return None, errs
    if f"def {fname}(" not in t["code"]:
        return None, [f"sample_call calls {fname}(), but the code defines no function with that name"]
    script = f"{t['code']}\n\n__result = {t['sample_call'].strip()}\nprint(repr(__result))\n"
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / "template.py"
        f.write_text(script, encoding="utf-8")
        try:
            r = subprocess.run([sys.executable, "-I", "-S", str(f)], capture_output=True, text=True,
                               timeout=RUN_TIMEOUT, cwd=tmp)
        except subprocess.TimeoutExpired:
            return None, [f"template did not finish within {RUN_TIMEOUT} s on the sample call (endless loop?)"]
    if r.returncode != 0:
        last = (r.stderr.strip().splitlines() or ["no error text"])[-1]
        return None, [f"template raised an error on the sample call: {last}"]
    out = r.stdout.strip().splitlines()
    if not out:
        return None, ["template printed nothing"]
    try:
        return ast.literal_eval(out[-1]), []
    except (ValueError, SyntaxError):
        return None, [f"template returned a value that is not a plain literal: {short(out[-1])}"]


# ---------------------------------------------------------------- animation
def frames(anim: dict) -> list[dict]:
    kind, inp = anim["kind"], anim.get("input")
    cur: dict = {}
    if kind in ("array", "bits"):
        cur["array"] = list(inp) if isinstance(inp, (list, str)) else []
    if kind == "linked-list":
        vals = inp if isinstance(inp, list) else (inp or {}).get("values", [])
        cur["array"] = list(vals)
        cur["next"] = (inp or {}).get("next") if isinstance(inp, dict) and "next" in inp else [i + 1 if i + 1 < len(vals) else None for i in range(len(vals))]
    if kind == "grid":
        cur["grid"] = [list(r) if isinstance(r, (list, str)) else [] for r in (inp or [])]
    if kind in ("tree", "graph"):
        cur[kind] = inp
    if kind == "intervals":
        cur["intervals"] = inp or []
    out = []
    for step in anim["steps"]:
        f = {k: (step[k] if k in step else cur.get(k)) for k in CARRY}
        for k in ("highlight", "done", "cells", "cell", "deps", "edges", "aux_highlight", "note"):
            f[k] = step.get(k)
        out.append(f)
        cur = f
    return out


def parse_tree(values) -> set[int]:
    """Ids (list positions) of the nodes in a LeetCode-style level-order list; mirrors anim.js."""
    if not isinstance(values, list) or not values or values[0] is None:
        return set()
    ids, queue, i = {0}, [0], 1
    while queue and i < len(values):
        queue.pop(0)
        for _ in range(2):
            if i >= len(values):
                break
            if values[i] is not None:
                ids.add(i)
                queue.append(i)
            i += 1
    return ids


def tree_edges(values) -> set[tuple[int, int]]:
    ids = parse_tree(values)
    edges, queue, i = set(), [0] if ids else [], 1
    while queue and i < len(values):
        p = queue.pop(0)
        for _ in range(2):
            if i >= len(values):
                break
            if values[i] is not None:
                edges.add((p, i))
                queue.append(i)
            i += 1
    return edges


def picture_problems(anim: dict) -> list[str]:
    """Steps that are valid data but show nothing useful."""
    errs, steps = [], anim["steps"]
    main = {"array": "array", "bits": "array", "linked-list": "array", "grid": "grid", "dp": "dp", "intervals": "intervals", "tree": "tree", "graph": "graph"}.get(anim["kind"])
    shown = [{k: v for k, v in f.items() if k != "note" and v not in (None, [], {})} for f in frames(anim)]
    for i, step in enumerate(steps, 1):
        if main in step and not step[main]:
            errs.append(f"animation step {i}: {main} is empty, so the picture is blank; leave it out to keep the last one")
    same = [i + 1 for i in range(1, len(shown)) if shown[i] == shown[i - 1]]
    if same:
        errs.append(f"animation steps {same} show the same picture as the step before; move a pointer or highlight what the note talks about")
    for key in ("stack", "queue", "heap", "map"):
        if any(key in s for s in steps) and not any(s.get(key) for s in steps):
            errs.append(f"'{key}' is empty in every step; leave it out")
    if anim["kind"] == "linked-list" and not any(s.get("pointers") for s in steps):
        errs.append("a linked-list animation must show its pointers")
    return errs


def check_animation(anim: dict, template: dict) -> list[str]:
    kind, inp = anim["kind"], anim.get("input")
    errs: list[str] = []
    allowed = COMMON_FIELDS | KIND_FIELDS[kind]
    for i, step in enumerate(anim["steps"], 1):
        extra = sorted(set(step) - allowed)
        if extra:
            errs.append(f"animation step {i}: fields {extra} are not used by kind '{kind}'; allowed: {sorted(allowed)}")

    # input shape
    if kind in ("array", "bits", "linked-list") and not (isinstance(inp, list) or (kind == "array" and isinstance(inp, str))):
        if not (kind == "linked-list" and isinstance(inp, dict) and isinstance(inp.get("values"), list)):
            errs.append(f"animation.input for kind '{kind}' must be a list" + (" or a string" if kind == "array" else ""))
    if kind == "bits" and isinstance(inp, list) and not all(isinstance(x, int) and not isinstance(x, bool) for x in inp):
        errs.append("animation.input for kind 'bits' must be a list of integers")
    if kind == "grid" and not (isinstance(inp, list) and inp and all(isinstance(r, (list, str)) for r in inp)):
        errs.append("animation.input for kind 'grid' must be a non-empty list of rows")
    if kind == "tree" and not parse_tree(inp):
        errs.append("animation.input for kind 'tree' must be a level-order list like [3, 9, 20, null, null, 15, 7]")
    if kind == "intervals" and not (isinstance(inp, list) and all(isinstance(x, list) and len(x) == 2 and x[0] <= x[1] for x in inp)):
        errs.append("animation.input for kind 'intervals' must be a list of [start, end] with start <= end")
    if kind == "graph":
        if not (isinstance(inp, dict) and isinstance(inp.get("nodes"), list) and isinstance(inp.get("edges"), list)):
            errs.append("animation.input for kind 'graph' must be {\"nodes\": [...], \"edges\": [[u, v] or [u, v, w], ...], \"directed\": true|false}")
            return errs
        ns = inp["nodes"]
        for e in inp["edges"]:
            if not (isinstance(e, list) and len(e) in (2, 3) and e[0] in ns and e[1] in ns):
                errs.append(f"animation.input edge {short(e)} must be [u, v] or [u, v, weight] with u and v in nodes")
                break
    if kind == "dp" and inp is not None and not isinstance(inp, dict):
        errs.append("animation.input for kind 'dp' must be an object with optional 'rows' and 'cols' label lists")
    if errs:
        return errs

    # input must be what the template runs on
    # A tree that is built has no input yet, and lines drawn from the start are given by their end points.
    own = (kind == "tree" and any("tree" in s for s in anim["steps"])) or (kind == "points" and anim["steps"][0].get("lines"))
    if kind in MATCH_KINDS and not own:
        try:
            _, args = sample_args(template["sample_call"])
        except ValueError:
            args = []
        # A linked list may start with a dummy node "D" that the sample call does not have.
        core = inp[1:] if kind == "linked-list" and isinstance(inp, list) and inp[:1] == ["D"] else inp
        if not any(equal(core, a) for a in args):
            errs.append(f"animation.input {short(inp)} is not one of the arguments of sample_call ({template['sample_call']}); animate the same input the template runs on")
    if kind == "graph":
        try:
            _, args = sample_args(template["sample_call"])
        except ValueError:
            args = []
        edge_lists = [a for a in args if isinstance(a, list) and a and all(isinstance(e, (list, tuple)) and len(e) in (2, 3) and e[0] in inp["nodes"] and e[1] in inp["nodes"] for e in a)]
        if edge_lists and not any(equal(inp["edges"], a) for a in edge_lists):
            errs.append("animation.input.edges must equal the edge list passed in sample_call")

    def idx_ok(x, n):
        return isinstance(x, int) and not isinstance(x, bool) and 0 <= x < n

    seen_dp = False
    for i, f in enumerate(frames(anim), 1):
        where = f"animation step {i}"
        def bad(what):
            errs.append(f"{where}: {what}")

        ptrs = f.get("pointers") or {}
        hl = f.get("highlight") or []
        if kind in ("array", "bits", "linked-list"):
            arr = f.get("array")
            if not isinstance(arr, list):
                bad("the main array is missing"); continue
            n = len(arr)
            for name, v in ptrs.items():
                if v is not None and not idx_ok(v, n):
                    bad(f"pointer '{name}' = {short(v)} is outside the array (0..{n - 1}); use null to hide a pointer")
            for key in ("highlight", "done") + (("visited",) if kind == "linked-list" else ()):
                for v in f.get(key) or []:
                    if not idx_ok(v, n):
                        bad(f"{key} index {short(v)} is outside the array (0..{n - 1})")
            w = f.get("window")
            if kind == "array" and w is not None and not (idx_ok(w[0], n) and idx_ok(w[1], n) and w[0] <= w[1]):
                bad(f"window {short(w)} must be [left, right] with 0 <= left <= right <= {n - 1}")
            if kind == "bits" and not all(isinstance(x, int) for x in arr):
                bad("bits values must be integers")
            if kind == "linked-list":
                nx = f.get("next") or []
                if len(nx) != n or any(x is not None and not idx_ok(x, n) for x in nx):
                    bad(f"next must have {n} entries, each a node index or null")
            aux = f.get("aux")
            for v in f.get("aux_highlight") or []:
                if not aux or not idx_ok(v, len(aux.get("values", []))):
                    bad(f"aux_highlight index {short(v)} is outside the aux row")
        elif kind == "grid":
            g = f.get("grid") or []
            def cell_ok(c):
                return isinstance(c, list) and len(c) == 2 and idx_ok(c[0], len(g)) and idx_ok(c[1], len(g[c[0]]))
            for name, v in ptrs.items():
                if v is not None and not cell_ok(v):
                    bad(f"pointer '{name}' = {short(v)} is not a [row, col] inside the grid")
            for key in ("highlight", "cells", "visited", "done"):
                for c in f.get(key) or []:
                    if not cell_ok(c):
                        bad(f"{key} cell {short(c)} is not a [row, col] inside the grid")
        elif kind == "points":
            for key in ("highlight", "done", "visited"):
                for v in f.get(key) or []:
                    if not idx_ok(v, len(inp)):
                        bad(f"{key} {short(v)} is not a point index")
            for v in [*ptrs.values(), *(x for l in (f.get("lines") or []) + (f.get("edges") or []) for x in l)]:
                if v is not None and not idx_ok(v, len(inp)):
                    bad(f"{short(v)} is not a point index")
            for k in f.get("labels") or {}:
                if not (k.isdigit() and int(k) < len(inp)):
                    bad(f"labels key {short(k)} is not a point index")
        elif kind in ("tree", "graph"):
            # The structure can change from step to step.
            shape = f[kind]
            tree_ids = parse_tree(shape) if kind == "tree" else set()
            t_edges = tree_edges(shape) if kind == "tree" else set()
            g_nodes = shape["nodes"] if kind == "graph" else []
            g_edges = {(e[0], e[1]) for e in shape["edges"]} if kind == "graph" else set()
            if any(x not in g_nodes for e in g_edges for x in e):
                bad("an edge joins a node that is not in the graph")
            if kind == "graph" and f.get("weights") and len(f["weights"]) != len(shape["edges"]):
                bad(f"weights needs one value for each of the {len(shape['edges'])} edges")
            if kind == "graph" and not shape.get("directed"):
                g_edges |= {(b, a) for a, b in g_edges}
            valid = tree_ids if kind == "tree" else set(map(lambda x: json.dumps(x), g_nodes))
            key_of = (lambda x: x if isinstance(x, int) else None) if kind == "tree" else json.dumps
            what = "node id (its position in the level-order input)" if kind == "tree" else "node in input.nodes"
            for name, v in ptrs.items():
                if v is not None and key_of(v) not in valid:
                    bad(f"pointer '{name}' = {short(v)} is not a {what}")
            for key in ("highlight", "visited", "done"):
                for v in f.get(key) or []:
                    if key_of(v) not in valid:
                        bad(f"{key} {short(v)} is not a {what}")
            for e in f.get("edges") or []:
                pair = (e[0], e[1])
                if (kind == "tree" and pair not in t_edges) or (kind == "graph" and pair not in g_edges):
                    bad(f"edge {short(e)} is not an edge of the input" + (" (tree edges go [parent, child])" if kind == "tree" else ""))
            labels = f.get("labels") or {}
            for k in labels:
                ok = (k.lstrip("-").isdigit() and int(k) in tree_ids) if kind == "tree" else (json.dumps(k) in valid or (k.lstrip("-").isdigit() and json.dumps(int(k)) in valid))
                if not ok:
                    bad(f"labels key {short(k)} is not a {what}")
        elif kind == "dp":
            dp = f.get("dp")
            if dp is None:
                if f.get("cell") or f.get("deps"):
                    bad("cell or deps given before any step set dp")
                continue
            seen_dp = True
            two_d = bool(dp) and isinstance(dp[0], list)
            def dp_ok(c):
                if not isinstance(c, list):
                    return False
                if two_d:
                    return len(c) == 2 and idx_ok(c[0], len(dp)) and idx_ok(c[1], len(dp[c[0]]))
                return len(c) == 1 and idx_ok(c[0], len(dp))
            if two_d and not all(isinstance(r, list) for r in dp):
                bad("a 2-D dp must be a list of rows")
            for c in ([f["cell"]] if f.get("cell") else []) + (f.get("deps") or []):
                if not dp_ok(c):
                    bad(f"dp index {short(c)} is outside the table (use [i] for 1-D, [i, j] for 2-D)")
            aux = f.get("aux")
            for v in f.get("aux_highlight") or []:
                if not aux or not idx_ok(v, len(aux.get("values", []))):
                    bad(f"aux_highlight index {short(v)} is outside the aux row")
        elif kind == "intervals":
            iv = f.get("intervals") or []
            for key in ("highlight", "done"):
                for v in f.get(key) or []:
                    if not idx_ok(v, len(iv)):
                        bad(f"{key} index {short(v)} is outside the intervals list (0..{len(iv) - 1})")
            for name, v in ptrs.items():
                if v is not None and not idx_ok(v, len(iv)):
                    bad(f"pointer '{name}' = {short(v)} is outside the intervals list")
    if kind == "dp" and not seen_dp:
        errs.append("kind 'dp' needs a 'dp' table in at least one step")
    errs += picture_problems(anim)
    notes = [s.get("note", "").strip() for s in anim["steps"]]
    if len(set(notes)) < len(notes):
        errs.append("two animation steps have the same note; each note must say what is new in that step")
    return errs[:12]


# ---------------------------------------------------------------- whole node
def empty_strings(v, path="") -> list[str]:
    if isinstance(v, str):
        bad = not v.strip() or bool(PLACEHOLDER.search(v))
        return [f"{path or 'value'} is empty or a placeholder: {short(v, 40)}"] if bad else []
    if isinstance(v, list):
        return [e for i, x in enumerate(v) for e in empty_strings(x, f"{path}[{i}]")]
    if isinstance(v, dict):
        return [e for k, x in v.items() for e in empty_strings(x, f"{path}.{k}" if path else k)]
    return []


def check_node(data, node_id: str, index: dict) -> list[str]:
    if not isinstance(data, dict):
        return ["the file must hold one JSON object"]
    errs = []
    schema_errs = sorted(VALIDATOR.iter_errors(data), key=lambda e: list(e.absolute_path))
    for e in schema_errs[:12]:
        where = "/".join(str(p) for p in e.absolute_path) or "(top level)"
        errs.append(f"schema: {where}: {e.message[:200]}")
    if schema_errs:
        return errs  # later checks assume the shape is right
    entry = index.get(node_id)
    if entry is None or entry["node"]["kind"] != "pattern":
        return [f"'{node_id}' is not a pattern id in tree.json"]
    if data["id"] != node_id:
        errs.append(f"id is '{data['id']}' but must be '{node_id}'")
    if data["path"] != entry["path"]:
        errs.append(f"path must be {json.dumps(entry['path'])}")
    errs += empty_strings({k: v for k, v in data.items() if k not in ("general_solution",)})
    gs = data["general_solution"]
    errs += empty_strings({k: v for k, v in gs.items() if k not in ("template", "animation")}, "general_solution")
    for r in data["related"]:
        if r not in index:
            errs.append(f"related id '{r}' does not exist in tree.json")
        elif r == node_id:
            errs.append("related must not list the node itself")
        elif r == "dsa":
            errs.append("related must not list the root")
    if len(set(data["related"])) != len(data["related"]):
        errs.append("related has duplicates")
    names = [p["name"].strip().lower() for p in data["problems"]]
    if len(set(names)) != len(names):
        errs.append("problems has the same problem twice")
    errs += run_template(gs["template"])
    errs += check_animation(gs["animation"], gs["template"])
    return errs


def check_file(path: Path, index: dict) -> list[str]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        return [f"not valid JSON: {e.msg} at line {e.lineno} column {e.colno}"]
    return check_node(data, path.stem, index)


def main(argv: list[str]) -> int:
    from bundle import bundle

    index = index_tree(load_tree())
    paths = [NODES_DIR / f"{a}.json" for a in argv] if argv else node_files()
    with ThreadPoolExecutor(8) as pool:  # each page runs its template in its own process
        results = dict(zip(paths, pool.map(lambda p: check_file(p, index) if p.exists() else [], paths)))
    passed, failed = [], {}
    for p in paths:
        if not p.exists():
            failed[p.stem] = ["file not found"]
            continue
        errs = results[p]
        (failed.__setitem__(p.stem, errs) if errs else passed.append(p.stem))
    for nid in passed:
        print(f"PASS {nid}")
    for nid, errs in failed.items():
        print(f"FAIL {nid}")
        for e in errs:
            print(f"     - {e}")
    script = narration.load()
    for p in paths:
        if p.stem in passed:
            steps = len(json.loads(p.read_text(encoding="utf-8"))["general_solution"]["animation"]["steps"])
            for e in narration.problems(script[p.stem], steps) if p.stem in script else ["no narration script, so the page has no reel"]:
                print(f"WARN {p.stem}: {e}")
            if p.stem in script and narration.timing(p.stem, script[p.stem]) is None:
                print(f"WARN {p.stem}: the script has no recorded track; run pipeline/voice.py {p.stem}")
    # The site shows only nodes that pass.
    all_passed = {p.stem for p in node_files() if not check_file(p, index)} if argv else set(passed)
    n = bundle(all_passed)
    print(f"\n{len(passed)} passed, {len(failed)} failed. Site bundle now has {n} pages.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
