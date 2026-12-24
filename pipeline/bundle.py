"""Write data.js, nodes/index.json and data/narration.json from data/tree.json, nodes/*.json and data/narration.txt.

The site reads nodes/index.json over http to know which pages exist, and data.js when it is
opened straight from disk (file://), where browsers block fetch.

    uv run python pipeline/bundle.py
"""

from __future__ import annotations

import json

import narration
from common import NODES_DIR, ROOT, TREE_FILE, node_files


def bundle(only_ids: set[str] | None = None) -> int:
    nodes = {}
    for path in node_files():
        if only_ids is not None and path.stem not in only_ids:
            continue
        try:
            nodes[path.stem] = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue  # the checker reports it
    tree = json.loads(TREE_FILE.read_text(encoding="utf-8"))
    (NODES_DIR / "index.json").write_text(json.dumps(sorted(nodes), indent=0) + "\n", encoding="utf-8")
    script = {i: b for i, b in narration.load().items()
              if i in nodes and not narration.problems(b, len(nodes[i]["general_solution"]["animation"]["steps"]))}
    spoken = {i: r for i, b in script.items() if (r := narration.reel(i, b))}
    narration.BEATS_FILE.write_text(json.dumps(spoken, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    payload = json.dumps({"tree": tree, "nodes": nodes, "narration": spoken}, ensure_ascii=False, separators=(",", ":"))
    (ROOT / "data.js").write_text(
        "// Written by pipeline/bundle.py. Do not edit: change data/tree.json or nodes/*.json.\n"
        f"window.DSA_DATA = {payload};\n",
        encoding="utf-8",
    )
    return len(nodes)


if __name__ == "__main__":
    print(f"Bundled {bundle()} node pages into data.js and nodes/index.json")
