"""Add hand-written patterns to the site from one file per batch.

    uv run python pipeline/grow.py var/batch.py

A batch file is Python that calls the helpers below. For each pattern it gives the page, the animation and
the spoken script together, so the three cannot disagree. This script runs the code template to fill in the
expected answer, writes nodes/<id>.json, adds the script to data/narration.txt, and adds the pattern to
data/tree.json. It never decides that a page is right: run pipeline/check.py and look at the video after it.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from check import norm, run_sample
from common import NODES_DIR, TREE_FILE, VAR_DIR
from narration import SCRIPT_FILE, shown

WANTED = VAR_DIR / "related.json"  # the links each page asked for, also to pages that do not exist yet
LEVELS = {"core": 1, "useful": 2, "advanced": 3}


def find(node: dict, nid: str, trail=()):
    """Return (node, path of ids) for an id in the tree."""
    trail = (*trail, node["id"])
    if node["id"] == nid:
        return node, list(trail)
    for child in node.get("children", []):
        if hit := find(child, nid, trail):
            return hit
    return None


def put(tree: dict, parent: str, entry: dict) -> list[str]:
    """Add or replace a node under parent. Returns its path."""
    hit = find(tree, parent)
    if not hit:
        sys.exit(f"no branch '{parent}' in the tree")
    kids = hit[0].setdefault("children", [])
    for i, k in enumerate(kids):
        if k["id"] == entry["id"]:
            kids[i] = {**k, **entry}
            break
    else:
        kids.append(entry)
    return [*hit[1], entry["id"]]


def lines(text: str) -> list[str]:
    return [s.strip() for s in text.strip().splitlines() if s.strip()]


def pairs(text: str) -> list[list[str]]:
    """'a | b' on each line -> [[a, b], ...]"""
    return [[p.strip() for p in s.split(" | ", 2)] for s in lines(text)]


class Batch:
    def __init__(self) -> None:
        self.tree = json.loads(TREE_FILE.read_text(encoding="utf-8"))
        self.script = SCRIPT_FILE.read_text(encoding="utf-8")
        self.ids: list[str] = []
        self.wanted = json.loads(WANTED.read_text(encoding="utf-8")) if WANTED.exists() else {}

    def group(self, parent, nid, title, summary, overview, choose, before=None):
        entry = {"id": nid, "title": title, "kind": "group", "summary": summary, "overview": overview, "choose": pairs(choose)}
        old = find(self.tree, nid)
        if old:
            entry["children"] = old[0].get("children", [])
        put(self.tree, parent, entry)
        if before:  # keep the branches in the order a learner meets them
            kids = find(self.tree, parent)[0]["children"]
            kids.insert([k["id"] for k in kids].index(before), kids.pop([k["id"] for k in kids].index(nid)))

    def move(self, nid, parent):
        """Put an existing pattern under another branch."""
        node, path = find(self.tree, nid)
        if path[-2] == parent:
            return
        find(self.tree, path[-2])[0]["children"].remove(node)
        file = NODES_DIR / f"{nid}.json"
        page = json.loads(file.read_text(encoding="utf-8"))
        page["path"] = put(self.tree, parent, node)
        file.write_text(json.dumps(page, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def choose(self, nid, text):
        """Add rows to a branch's 'which one fits' list."""
        node = find(self.tree, nid)[0]
        have = {t for _, t in node["choose"]}
        node["choose"] += [p for p in pairs(text) if p[1] not in have]

    def page(self, parent, nid, title, level, summary, *, solves, signals, brute, idea, state, steps, code, call,
             time, space, why, pitfalls, problems, related, kind, input, frames, ask, slow, trick, cost, keep, caption=None, names=None):
        """frames: [(spoken line, {fields})]"""
        code = code.strip("\n") + "\n"
        got, errs = run_sample({"code": code, "sample_call": call})
        if errs:
            sys.exit(f"{nid}: {errs}")
        got = norm(got)
        path = put(self.tree, parent, {"id": nid, "title": title, "kind": "pattern", "level": LEVELS[level], "summary": summary,
                                       "seed_problems": [p[0] for p in pairs(problems)]})
        anim = {"kind": kind, "input": input, "steps": [{"note": shown(say), **fields} for say, fields in frames]}
        if names:
            anim["names"] = names
        if caption:
            anim["caption"] = caption
        node = {"id": nid, "title": title, "path": path, "summary": summary,
                "core_problem": {"what_it_solves": " ".join(lines(solves)), "signals": lines(signals), "brute_force": " ".join(lines(brute))},
                "general_solution": {"idea": " ".join(lines(idea)), "state": [{"name": a, "meaning": b} for a, b in pairs(state)], "steps": lines(steps),
                                     "template": {"language": "python", "code": code, "sample_call": call, "expected": got},
                                     "complexity": {"time": time, "space": space, "why": " ".join(lines(why))}, "pitfalls": lines(pitfalls), "animation": anim},
                "problems": [{"name": a, "source": b, "how": c} for a, b, c in pairs(problems)], "related": []}  # save() fills it in
        self.wanted[nid] = related.split()
        (NODES_DIR / f"{nid}.json").write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        block = "\n".join([f"# {nid}", f"? {ask}", f"~ {slow}", f"! {trick}", *(f"- {say}" for say, _ in frames), f"$ {cost}", f"= {keep}"]) + "\n"
        old = re.compile(rf"^# {re.escape(nid)}\n(?:(?!# ).*\n)*", re.M)
        self.script = old.sub(lambda _: block + "\n", self.script) if old.search(self.script) else self.script.rstrip("\n") + "\n\n" + block
        self.ids.append(nid)
        print(f"wrote {nid}: {call} -> {json.dumps(got)[:110]}")

    def save(self) -> None:
        TREE_FILE.write_text(json.dumps(self.tree, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        SCRIPT_FILE.write_text(self.script, encoding="utf-8")
        WANTED.write_text(json.dumps(self.wanted, indent=1), encoding="utf-8")
        for nid, ids in self.wanted.items():
            file = NODES_DIR / f"{nid}.json"
            node = json.loads(file.read_text(encoding="utf-8"))
            now = [i for i in ids if find(self.tree, i)]
            if node["related"] != now:
                node["related"] = now
                file.write_text(json.dumps(node, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            if missing := [i for i in ids if i not in now]:
                print(f"{nid}: waits for {' '.join(missing)}")


if __name__ == "__main__":
    for file in sys.argv[1:]:
        batch = Batch()
        exec(compile(Path(file).read_text(encoding="utf-8"), file, "exec"), {"page": batch.page, "group": batch.group, "move": batch.move, "choose": batch.choose})
        batch.save()
        print(f"{file}: {len(batch.ids)} patterns: {' '.join(batch.ids)}")
