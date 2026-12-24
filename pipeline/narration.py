"""The spoken script of the reels: reads data/narration.txt and joins it with the recorded tracks.

A beat is one spoken line plus the picture (animation step) it belongs to. pipeline/voice.py records
the tracks. Standard library only: the site bundle and the checker use this file without the voice
dependencies.
"""

from __future__ import annotations

import hashlib
import json
import re

from common import ROOT

SCRIPT_FILE = ROOT / "data" / "narration.txt"
BEATS_FILE = ROOT / "data" / "narration.json"
AUDIO_DIR = ROOT / "audio"
VOICE, LANG, SPEED = "af_heart", "a", 1.0  # Kokoro voice, language (American English), speed

BEFORE = [("?", "The question"), ("~", "The slow way"), ("!", "The trick")]
AFTER = [("$", "The cost"), ("=", "Remember")]
MARKS = {m for m, _ in BEFORE + AFTER} | {"-"}
MAX_LINE = 220

# Text the voice would misread. Kokoro takes an exact pronunciation as [word](/phonemes/).
SAYINGS = [
    (r"\[[aA]\]", "[a](/ˈA/)"),  # [a] or [A] in the script is the letter, not the article
    (r"\bO\(([^)]*)\)", r"O of \1"),
    (r"\bX or\b", "[Xor](/ˈɛksˌɔɹ/)"),
    (r"\bn cubed\b", "N cubed"), (r"\bn squared\b", "N squared"),
    (r"\bn\b", "N"), (r"\bk\b", "K"), (r"\bb\b", "B"), (r"\bc\b", "C"), (r"\bd\b", "D"), (r"\be\b", "E"),
]


def spoken(text: str) -> str:
    """The text handed to the voice."""
    for pattern, repl in SAYINGS:
        text = re.sub(pattern, repl, text)
    return re.sub(r"\s+", " ", text).strip()


def shown(text: str) -> str:
    """The text shown on screen."""
    return text.replace("[a]", "a").replace("[A]", "A").replace("X or", "XOR")


def script_hash(block: dict[str, list[str]]) -> str:
    """Changes when anything the voice would say changes, so an old track is never used for a new script."""
    said = "\n".join(spoken(b["raw"]) for b in beats(block))
    return hashlib.sha256(f"{VOICE}|{SPEED}|{said}".encode()).hexdigest()[:12]


def timing(node_id: str, block: dict[str, list[str]]) -> dict | None:
    """The recorded times of a pattern, or None when there is no track for this script."""
    try:
        data = json.loads((AUDIO_DIR / f"{node_id}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    ok = data.get("hash") == script_hash(block) and (AUDIO_DIR / f"{node_id}.mp3").exists()
    return data if ok else None


def reel(node_id: str, block: dict[str, list[str]]) -> dict | None:
    """What the player needs: the track, its length, and every beat with [time, word] pairs."""
    rec = timing(node_id, block)
    if rec is None:
        return None
    out = []
    for b, line in zip(beats(block), rec["lines"]):
        out.append({"at": line["at"], "step": b["step"], **({"stage": b["stage"]} if "stage" in b else {}),
                    "words": [[at, w] for at, w in zip(line["words"], b["say"].split())]})
    return {"audio": f"audio/{node_id}.mp3?v={rec['hash']}", "seconds": rec["seconds"], "beats": out}


def parse(text: str) -> dict[str, dict[str, list[str]]]:
    """{pattern id: {mark: [lines]}}"""
    out: dict[str, dict[str, list[str]]] = {}
    cur = None
    for no, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("//"):
            continue
        mark, body = line[0], line[1:].strip()
        if mark == "#":
            if body in out:
                raise ValueError(f"narration.txt line {no}: '{body}' appears twice")
            cur = out[body] = {}
        elif mark in MARKS and cur is not None and body:
            cur.setdefault(mark, []).append(body)
        else:
            raise ValueError(f"narration.txt line {no}: expected # ? ~ ! - $ or = at the start: {line[:50]}")
    return out


def load() -> dict[str, dict[str, list[str]]]:
    return parse(SCRIPT_FILE.read_text(encoding="utf-8")) if SCRIPT_FILE.exists() else {}


def problems(block: dict[str, list[str]], steps: int) -> list[str]:
    """Why a script does not fit its animation."""
    errs = [f"narration needs exactly one '{m}' line ({name.lower()})" for m, name in BEFORE + AFTER if len(block.get(m, [])) != 1]
    said = len(block.get("-", []))
    if said != steps:
        errs.append(f"narration has {said} step lines, but the animation has {steps} steps")
    errs += [f"narration line is over {MAX_LINE} characters: {t[:50]}…" for lines in block.values() for t in lines if len(t) > MAX_LINE]
    return errs


def beats(block: dict[str, list[str]]) -> list[dict]:
    """Beats in playing order; step is the 0-based animation step on screen."""
    last = len(block["-"]) - 1

    def beat(say, step, stage=None):
        return {**({"stage": stage} if stage else {}), "step": step, "say": shown(say), "raw": say}

    return ([beat(block[m][0], 0, name) for m, name in BEFORE]
            + [beat(t, i) for i, t in enumerate(block["-"])]
            + [beat(block[m][0], last, name) for m, name in AFTER])
