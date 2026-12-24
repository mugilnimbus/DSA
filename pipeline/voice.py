"""Make the narration tracks with Kokoro, on this PC. Run it once; the site only plays the files.

    uv run --group voice python pipeline/voice.py                # every pattern whose script changed
    uv run --group voice python pipeline/voice.py two-pointers   # one or more patterns

Each pattern gets audio/<id>.mp3 (one continuous track) and audio/<id>.json (when each line and
each word is spoken). Then the site bundle is written again.
"""

from __future__ import annotations

import json
import sys
import time

from common import NODES_DIR
from narration import AUDIO_DIR, LANG, SPEED, VOICE, beats, load, problems, script_hash, spoken, timing

RATE = 24_000  # Kokoro's sample rate
GAP = 0.32     # seconds of quiet between two lines
TAIL = 0.8     # seconds of quiet at the end


def word_starts(results, offset: float) -> list[float]:
    """Start time of each spoken word. Kokoro times tokens; tokens without a space between them are one word."""
    out, fresh, base = [], True, offset
    for r in results:
        for t in r.tokens or []:
            if fresh and t.start_ts is not None:
                out.append(round(base + t.start_ts, 2))
                fresh = False
            if t.whitespace:
                fresh = True
        fresh = True
        base += len(r.audio) / RATE
    return out


def spread(words: list[str], start: float, end: float) -> list[float]:
    """Fallback when the spoken words differ from the shown ones, e.g. O(n) is read "O of n"."""
    total, at, out = sum(len(w) + 1 for w in words), 0, []
    for w in words:
        out.append(round(start + (end - start) * at / total, 2))
        at += len(w) + 1
    return out


def main(argv: list[str]) -> int:
    script = load()
    unknown = [a for a in argv if a not in script]
    if unknown:
        print(f"No narration for: {', '.join(unknown)}")
        return 1
    AUDIO_DIR.mkdir(exist_ok=True)
    todo = [i for i in (argv or script) if timing(i, script[i]) is None]
    print(f"{len(argv or script)} patterns, {len(todo)} to record", flush=True)
    if todo:
        try:
            import numpy as np
            import soundfile as sf
            from kokoro import KPipeline
        except ImportError as e:
            print(f"{e.name} is not installed. Run: uv run --group voice python pipeline/voice.py")
            return 1
        pipe = KPipeline(lang_code=LANG, repo_id="hexgrad/Kokoro-82M")
    for i in todo:
        steps = len(json.loads((NODES_DIR / f"{i}.json").read_text(encoding="utf-8"))["general_solution"]["animation"]["steps"])
        errs = problems(script[i], steps)
        if errs:
            print(f"SKIP {i}: {'; '.join(errs)}")
            continue
        t0, now, sound, lines = time.time(), 0.0, [], []
        for b in beats(script[i]):
            results = list(pipe(spoken(b["raw"]), voice=VOICE, speed=SPEED))
            pcm = np.concatenate([np.asarray(r.audio, dtype=np.float32).reshape(-1) for r in results])
            words, end = b["say"].split(), now + len(pcm) / RATE
            starts = word_starts(results, now)
            if len(starts) != len(words):
                starts = spread(words, now, end)
            lines.append({"at": round(now, 2), "words": starts})
            sound += [pcm, np.zeros(int(GAP * RATE), dtype=np.float32)]
            now = end + int(GAP * RATE) / RATE
        sound.append(np.zeros(int(TAIL * RATE), dtype=np.float32))
        part = AUDIO_DIR / f"{i}.part"  # rename when complete, so a stop never leaves half a track
        sf.write(str(part), np.concatenate(sound), RATE, format="MP3")
        part.replace(AUDIO_DIR / f"{i}.mp3")
        (AUDIO_DIR / f"{i}.json").write_text(json.dumps({"hash": script_hash(script[i]), "seconds": round(now + TAIL, 2), "lines": lines}) + "\n", encoding="utf-8")
        print(f"DONE {i}: {now:.0f} s of audio in {time.time() - t0:.0f} s", flush=True)
    return 0


if __name__ == "__main__":
    code = main(sys.argv[1:])
    if code == 0:
        from check import main as check
        code = check([])
    sys.exit(code)
