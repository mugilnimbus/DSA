# DSA Explorer

**Which pattern solves this problem, and why does it work?**

DSA Explorer is a map of 158 data structure and algorithm patterns. Each one has a short video with voice, a plain explanation and Python code.

### [Open DSA Explorer](https://mugilnimbus.github.io/DSA/)

It runs in the browser, on a phone or a computer. There is nothing to install and no account.

![The home page: a metro map. Each topic is a coloured line, each pattern is a stop, and a card explains the chosen one](docs/images/home.jpg)

## What you get for each pattern

| Part | What it answers |
|---|---|
| **Video** | How does it work? About one minute, with voice, captions and a moving picture |
| **Core problem** | When do I need this pattern, and what clues point to it? |
| **General solution** | What is the idea, what are the steps, and what does the code look like? |
| **Classic problems** | Which known problems use it, and how does the pattern apply to each? |

Each video follows the same order: the question, the slow way, the trick, how it works, the cost, and one line to remember.

![A video explanation of Dijkstra's algorithm: a graph, the heap, and the caption being spoken](docs/images/video.jpg)

## What it covers

| Branch | Examples |
|---|---|
| Linear data | Two pointers, sliding window, prefix sums, hashing |
| Strings | KMP, rolling hash, suffix array |
| Sorting | Merge sort, quicksort, heapsort, radix sort |
| Ordered search | Binary search on an index, binary search on the answer, quickselect |
| Stacks and queues | Monotonic stack, monotonic deque, two heaps |
| Linked lists | Fast and slow pointers, list reversal |
| Core structures | Hash table, binary heap, LRU cache, skip list |
| Trees | Traversal, balanced trees, segment trees, queries on trees |
| Graphs | Shortest paths, topological sort, cycles, flow, matching |
| Recursion and search | Backtracking, divide and conquer, branch and bound |
| Dynamic programming | 1-D, grids, knapsack, trees, bitmasks, faster transitions |
| Greedy | Huffman coding, jobs with deadlines |
| Bits and maths | XOR tricks, remainders, primes, counting, fast Fourier transform |
| Geometry | Convex hull, segment intersection, sweep line |
| Randomised | Reservoir sampling, fair shuffle |

## How to use it

The home page is a metro map. Each topic is a line, and each pattern is a stop.

1. Choose a stop. A card says what the pattern does and lists the related patterns.
2. Click **Watch** for the video, or **Read the page** for the explanation and the code.

| To find a pattern | Do this |
|---|---|
| By name or by problem | Type in the filter, for example `cycle` or `coins` |
| By level | Choose **Core**, **Useful** or **Advanced**. Core patterns come first for a beginner |
| From any page | Press **Ctrl K** |

A filled stop is a page you have opened. Only your browser keeps this list.

| In the video | Touch or mouse | Key |
|---|---|---|
| Pause or play | Tap the video | Space |
| Next or previous pattern | Swipe up or down, or scroll | ↓ ↑ |
| Jump | Drag the bar at the bottom | ← → for 5 seconds |
| Sound on or off | Speaker button | M |
| Close | ✕ | Esc |

New to this? Start with **Two pointers**, then **Sliding window**, then **Prefix sums**.

## Run it on your own computer

The site is plain HTML, CSS and JavaScript.

1. Download the repository: **Code → Download ZIP**, then unpack it.
2. Open a terminal in the unpacked folder and start a local web server:

```
python -m http.server 8417 --bind 127.0.0.1
```

3. Open http://127.0.0.1:8417.

## Need to know

- Every code template is run and its result is checked. The explanations and problem lists are not proven in this way, so a mistake is possible.
- Most page text was written by a language model and then checked. The voice is computer-generated.
- Code templates are in Python only.
- The site loads its fonts from Google Fonts. It has no analytics and no login.

Found a mistake? Open an issue with the name of the pattern.

## Docs

| Page | For |
|---|---|
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | People who want to change the site, add a page or record a video |
| [docs/VIDEO_PLAYBOOK.md](docs/VIDEO_PLAYBOOK.md) | People who want to build a video |

## Credits

| Item | Use |
|---|---|
| Qwen (`qwen/qwen4-35b-a3b`) in LM Studio | Wrote part of the pages |
| Kokoro (`hexgrad/Kokoro-82M`, voice `af_heart`) | Speaks the videos |
| jsonschema | Checks the page files |
| Source Sans 3, Source Serif 4, JetBrains Mono (Google Fonts) | Text and code fonts |
