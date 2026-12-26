# Development

How the site is built, how pages are made, and how to change them. Run every command from the repository root.

## Set up

You need [uv](https://docs.astral.sh/uv/) and Python 3.11 or later. The site itself needs neither.

| Task | Command |
|---|---|
| Install | `uv sync` |
| Serve the site | `uv run python -m http.server 8417 --bind 127.0.0.1` |
| Test | `uv run pytest` |
| Check every page and rebuild the bundle | `uv run python pipeline/check.py` |
| Record changed voice tracks | `uv run --group voice python pipeline/voice.py` |

## Repository layout

| Part | Path | Holds |
|---|---|---|
| Site | `index.html`, `js/app.js`, `css/app.css` | Routing, page template, search |
| Home map | `js/map.js` | One line per branch of the tree, one stop per pattern, filter, card, links to related patterns |
| Video pictures | `js/scenes.js`, `js/board.js`, `js/stories.js`, `js/memory.js` | Real-life openings, the memorable picture of an algorithm, and the boxes with real values |
| Video player | `js/reel.js` | One voice track, captions word by word, the picture in time with the voice |
| Drawings | `js/anim.js` | 9 kinds: array, bits, grid, tree, graph, linked-list, dp, intervals, points |
| UI kit | `css/tokens.css`, `css/kit.css`, `js/kit.js` | Shared kit files, copied unchanged |
| Tree | `data/tree.json` | Every node: id, title, summary, kind (`group` or `pattern`), level (1 core, 2 useful, 3 advanced), branch overviews, seed problems |
| Pattern pages | `nodes/<id>.json` | Page content, one file per pattern |
| Page contract | `schema/node.schema.json` | JSON Schema that every page file must meet |
| Script | `data/narration.txt` | What the voice says, one line per picture |
| Voice tracks | `audio/<id>.mp3`, `audio/<id>.json` | One finished track per pattern, and the time of every word |
| Bundle | `data.js`, `nodes/index.json`, `data/narration.json` | Written by the checker. Do not edit |
| Pipeline | `pipeline/` | Builder for hand-written pages, generator, checker, voice recorder, and `scenes.html`, which shows and checks the pictures of a video |
| Tests | `tests/` | Tests of the checker and the script |

- Page files hold data only. An animation is a list of pictures. The player shows each one while its line is spoken.
- Branch pages come from `tree.json`. Pattern pages need a file in `nodes/`.
- The site shows only pages that pass the checker.
- Over `http` the site reads the JSON files. From disk it reads `data.js`, because browsers block `fetch` there.
- After a change to a `.js` or `.css` file, raise its `?v=` number in `index.html`.

## Change a page

1. Edit `nodes/<id>.json`.
2. Run `uv run python pipeline/check.py`.
3. If the number of animation steps changed, update the pattern's block in `data/narration.txt`.

## Change what a video says

1. Edit the pattern's block in `data/narration.txt`. It needs one `-` line for each animation step. The other marks may have several lines.
2. Run `uv run --group voice python pipeline/voice.py`. It records only the patterns whose script changed.

[VIDEO_PLAYBOOK.md](VIDEO_PLAYBOOK.md) explains how to build a good video, its pictures and its checks.

- Recording needs Python 3.11 or 3.12.
- The first run installs Kokoro and PyTorch and downloads the voice model, about 330 MB.
- Recording runs on the processor.

## Add patterns by hand

Write one Python file per batch, outside git in `var/`. It holds the text, the code, the pictures and the script together.

| Call in the batch file | Does |
|---|---|
| `group(parent, id, title, summary, overview, choose, before=None)` | Adds a branch |
| `choose(id, rows)` | Adds rows to a branch's list "which one fits" |
| `move(pattern, parent)` | Puts a pattern under another branch |
| `page(parent, id, title, level, summary, ...)` | Adds a pattern. `frames` is a list of (spoken line, fields of the picture) |

1. Run `uv run python pipeline/grow.py var/<batch>.py`. It runs each code template to fill in the expected result, then writes the page, the script and the tree.
2. Run `uv run python pipeline/check.py` and fix what it rejects.
3. Compare each algorithm with a simple slow version on random inputs. The checker runs only the sample.
4. Look at every picture, then record the voice.

- `page` takes each list as text, one item per line, with ` | ` between columns. The code of `grow.py` names every field.
- Running a batch again replaces its pages.
- A related pattern that does not exist yet is added to the page later, when it does.

## Generate pages with a local model

A local model writes a page as JSON. The checker accepts or rejects it.

| Step | Command |
|---|---|
| 1. Start the model in LM Studio. If it runs on another machine, open a tunnel to it | `ssh -N -L 1234:127.0.0.1:1234 <model-host>` |
| 2. Check prompt sizes, with no model call | `uv run python pipeline/generate.py --branch linear-data --dry-run` |
| 3. Generate one branch | `uv run python pipeline/generate.py --branch linear-data` |
| 4. Generate the rest | `uv run python pipeline/generate.py --all` |
| 5. Read the review list | `var/report.md` |

For each pattern the generator sends three things: the rules in `pipeline/prompt.md`, two finished pages as examples, and the pattern's place in the tree. A reply that fails the checker goes back with its errors, up to 3 attempts. Raw replies stay in `var/raw/`.

The generator skips patterns that have a page. `--force` replaces pages, also those made with `grow.py`. Only the four example pages are always safe: `two-pointers`, `prefix-sums`, `tree-bfs`, `dp-1d`.

### Settings

Copy `.env.example` to `.env`.

| Variable | Value |
|---|---|
| `LLM_BASE_URL` | `http://127.0.0.1:1234/v1` |
| `LLM_MODEL` | `qwen/qwen4-35b-a3b`, loaded with a 24k context |
| `LLM_TIMEOUT` | Seconds per call, default 900 |

## What the checker rejects

| Check | Example of a rejected page |
|---|---|
| JSON and schema | Missing field, empty list, complexity not written as `O(...)` |
| Placement | `id` or `path` that does not match `tree.json` |
| Links | `related` id that does not exist |
| Code template | Fails to run, imports a module that is not allowed, runs over 10 s, or returns a value other than `expected` |
| Animation data | Field that the kind does not draw, pointer outside the array, edge that is not in the graph, cell outside the table, input that is not the template's sample input |
| Pictures | Blank picture, the same picture twice in a row, linked list without pointers |
| Text | Placeholder text such as `TODO` |

- The checker proves format, code and animation data. It cannot prove facts, so a person must read complexity and problem names.
- The checker runs each page's Python code in a separate process, with a time limit and an import allowlist. This guards against mistakes. It is not a sandbox.

## Publish on GitHub Pages

1. In the repository, open **Settings → Pages**.
2. Set the source to **Deploy from a branch**.
3. Select `main` and `/ (root)`, then save.

The `.nojekyll` file tells GitHub to serve the files as they are.
