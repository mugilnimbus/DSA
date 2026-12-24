"""Shared paths and tree helpers for the DSA Explorer pipeline."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TREE_FILE = ROOT / "data" / "tree.json"
NODES_DIR = ROOT / "nodes"
SCHEMA_FILE = ROOT / "schema" / "node.schema.json"
VAR_DIR = ROOT / "var"


def load_tree() -> dict:
    return json.loads(TREE_FILE.read_text(encoding="utf-8"))


def index_tree(tree: dict) -> dict[str, dict]:
    """Map each id to {node, path, parent_id}. path holds ids from the root."""
    out: dict[str, dict] = {}

    def walk(node: dict, path: list[str], parent: str | None) -> None:
        here = path + [node["id"]]
        if node["id"] in out:
            raise ValueError(f"duplicate id in tree.json: {node['id']}")
        out[node["id"]] = {"node": node, "path": here, "parent": parent}
        for child in node.get("children", []):
            walk(child, here, node["id"])

    walk(tree, [], None)
    return out


def pattern_ids(index: dict[str, dict]) -> list[str]:
    """Pattern (leaf page) ids in tree order."""
    return [i for i, e in index.items() if e["node"]["kind"] == "pattern"]


def node_files() -> list[Path]:
    return sorted(p for p in NODES_DIR.glob("*.json") if p.name != "index.json")
