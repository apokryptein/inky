"""Persistent JSON storage for Loom trees."""

from __future__ import annotations

import json
import time
import uuid
from pathlib import Path
from typing import Any


DATA_DIR = Path(__file__).parent / "data" / "trees"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def _tree_path(tree_id: str) -> Path:
    safe_id = "".join(c for c in tree_id if c.isalnum() or c in ("-", "_"))
    if not safe_id:
        raise ValueError("Invalid tree id")
    return DATA_DIR / f"{safe_id}.json"


def create_default_tree(title: str = "Untitled Loom", root_text: str = "") -> dict[str, Any]:
    now = time.time()
    tree_id = f"tree_{uuid.uuid4().hex[:10]}"
    root_id = f"node_{uuid.uuid4().hex[:10]}"
    tree = {
        "id": tree_id,
        "title": title,
        "createdAt": now,
        "updatedAt": now,
        "rootId": root_id,
        "activeNodeId": root_id,
        "nodes": {
            root_id: {
                "id": root_id,
                "parentId": None,
                "children": [],
                "text": root_text,
                "tokens": [],
                "source": "human",
                "createdAt": now,
                "bookmarked": False,
                "collapsed": False,
                "sampler": None,
                "meta": {},
            }
        },
    }
    save_tree(tree)
    return tree


def list_trees() -> list[dict[str, Any]]:
    summaries = []
    for path in sorted(DATA_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            root_id = data.get("rootId")
            root_node = data.get("nodes", {}).get(root_id, {})
            summaries.append(
                {
                    "id": data["id"],
                    "title": data.get("title", "Untitled Loom"),
                    "nodeCount": len(data.get("nodes", {})),
                    "preview": (root_node.get("text") or "")[:120],
                    "createdAt": data.get("createdAt", 0),
                    "updatedAt": data.get("updatedAt", 0),
                }
            )
        except Exception:
            continue
    return summaries


def get_tree(tree_id: str) -> dict[str, Any] | None:
    path = _tree_path(tree_id)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def save_tree(tree: dict[str, Any]) -> dict[str, Any]:
    tree["updatedAt"] = time.time()
    path = _tree_path(tree["id"])
    tmp_path = path.with_suffix(".tmp")
    tmp_path.write_text(json.dumps(tree, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp_path.replace(path)
    return tree


def delete_tree(tree_id: str) -> bool:
    path = _tree_path(tree_id)
    if path.exists():
        path.unlink()
        return True
    return False
