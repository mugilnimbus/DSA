# Video playbook

How to build one video, from the idea to the finished track. Finish one pattern before the next: video, page text and code belong together and must say the same thing.

Run every command from the repository root. [DEVELOPMENT.md](DEVELOPMENT.md) explains the setup.

## What a finished video does

| The viewer | Because the video |
|---|---|
| Wants to know the answer | Opens with something they use every day and asks how it is possible |
| Sees why a clever idea is needed | Shows with a number why the simple way is too slow |
| Remembers the idea | Shows it as one picture, and ends with the same picture |
| Can follow the computer | Sees real values move between a hash map, a list or a set. No code on screen |
| Can trust it | Every number was computed and every fact has a source |

## The order of a video

The content decides the length, not the clock. A video usually takes 2 to 4 minutes. These things matter, in this order:

1. The question makes people curious.
2. The way to the answer is clear, one step after the other.
3. Everything is true.
4. The picture stays in the memory.
5. The boxes show how the computer really does it.

| Part | Mark | What to show | In the Dijkstra video |
|---|---|---|---|
| 1. The question | `?` | A famous or daily use, and how it can be possible | How does your phone know the fastest way to work? |
| 2. The slow way | `~` | What anyone would try first, and the number that defeats it | A city of 20 by 20 blocks has 137,846,528,820 shortest ways |
| 3. The trick | `!` | The one idea, as a picture | Let all ways grow at once, like ink |
| 4. How it works | `-` | The picture solves a small example, step by step | Ink runs through five places and reaches work after 7 minutes |
| 5. The result and the use | `$` | The slow number beside the new one. Then where it is used | 441 crossings, not 137 billion ways |
| 6. Remember | `=` | The same picture and one short sentence | Always go on from the place you reach first |
| 7. In the computer | `>` | The same example as boxes with real values | Two hash maps, a priority queue and a set find the way |

## Build it

### 1. Understand it first

1. Write the answer to each question in one sentence. If one sentence is not enough, the idea is not clear yet.

| Question | Dijkstra |
|---|---|
| What goes in, and what must come out? | Roads with minutes go in. The time **and the way** come out |
| What would anyone try first? | Compare every way |
| Why is that too slow? | The number of ways explodes |
| What is the trick? | Go on from the place you reach first |
| Why is the trick correct? | Every other way goes through a place that is reached later or at the same time |
| When does it fail? | When a road can cost less than zero |

2. List every part of the answer. For each part, name the structure that holds it. A part without a structure is a mistake in the video.

### 2. Find a true opening

1. Choose a use that people know without being programmers.
2. Find a source for it: an official page, a standard, a paper or an interview.
3. Say only what the source says. "It is at the heart of route planners" and "every map app runs exactly this" are different claims.
4. If there is no source, leave the claim out.

### 3. Compute the number for the slow way

1. Calculate it with code, not in your head. For 20 by 20 blocks: `math.comb(40, 20)`.
2. Say what the number counts: the *shortest* ways, from corner to corner.
3. Do not turn "too slow" into "impossible". A computer could try 137 billion ways, but not while you wait.

### 4. Choose one small example

The same example is used in the picture, in the boxes, in the code sample and in the page animation.

| Rule | Reason |
|---|---|
| 4 to 6 items with short names | They fit on a phone |
| Small whole numbers | The viewer can check each sum |
| The first guess gets corrected once | It shows why the algorithm is needed. A goes from 4 to 3 |
| The special case happens once | It shows what each structure is for. The old note for A comes out and is thrown away |

### 5. Find the one picture

The picture must behave like the algorithm, not only decorate it. Test it with one question: if a viewer remembers only the picture, can they work out the next step?

| Pattern | Picture | Why it fits |
|---|---|---|
| Hash table | Numbered shelves | The name itself gives the shelf number |
| Dijkstra | Ink in the roads | The ink arrives first along the fastest way |
| Huffman | Columns of bits, and a tree | Frequent letters stay near the top and get short codes |

### 6. Choose the boxes for "In the computer"

Name each structure by what it really does. State what it can tell you, and what it can not.

| Structure | Holds | Can tell you | Can not tell you |
|---|---|---|---|
| List (array) | Values in order, each with a position | What stands at position 3 | Where a value is, without looking through it. Exception: a sorted list, where you can halve the search |
| Hash map | A value for each key | The value for this key, at once on average | Which key has the smallest value, without looking at all |
| Set | Keys only, each one once | Whether something is in it, at once on average | An order, or how you got there |
| Stack | Values, last in, first out | What came last | What came first, without taking the others off |
| Queue | Values, first in, first out | What waits longest | Which value is smallest |
| Priority queue | Values with a priority | The smallest one, always in front | The full order of the others. A heap keeps only the front one certain |

Then follow every part of the answer back to its box:

| Part of the answer | Box | How it is read |
|---|---|---|
| The time, 7 | `best` | The value for "Work" |
| The way | `came_from` | Start at "Work" and go back: C, A, B, "Home" |
| Not the way | `done` | A set has no order. It can also hold places that are not on the way |

### 7. Write the script

Write the block in `data/narration.txt`. Every line starts with a mark from the table above. `& kind part | part` above a line gives that line its picture.

```text
# dijkstra
& ink hook
? You ask your phone for the way to work, and it answers in a blink. But how does it know that this way is the fastest?
```

| Rule | Example |
|---|---|
| One idea in each sentence, in words a child knows | "Three. Better than four!" |
| Explain a technical word when it first comes | "This is called a collision" |
| The voice says what is happening on screen at that moment | "Home goes into the set", and the box moves |
| Numbers as words, at most 220 characters in a line | "a hundred and thirty seven billion" |
| `[a]` or `[A]` for the letter A | "From there to [A] takes two" |
| One `-` line for each step of the page animation | The checker rejects any other number |

### 8. Draw the pictures

| Need | Use |
|---|---|
| A big number, a phone, a comparison, a list of uses | A ready scene of `js/scenes.js`. A comment above each one shows how to write it |
| The picture of this pattern | `board`, drawn by `js/board.js`. It has boxes, dots, icons, lines, arrows and text |
| A picture that `board` can not draw | A new `add(name, width, height, draw)` in `js/stories.js`. Add its name to `SCENES` in `pipeline/narration.py` |
| The boxes | `memory`, drawn by `js/memory.js` |

A picture is a function of time: the same second always gives the same picture. `beat.cue('seven')` gives the second when the voice says "seven", so things move on the word.

A `board` line puts things on a canvas of 340 by 420. They stay there for the next lines, until `clear`:

```text
& board clear | boxes s 60 120 60x44 74 0 3 9 4 | mark s0 good | text t 170 220 the smallest so far | at nine | mark s1 bad
```

| Part | Does |
|---|---|
| `box a 60 120 60x44 Tom` | A box with its middle at 60, 120 |
| `boxes s 60 120 60x44 74 0 3 9 4` | A row of boxes `s0`, `s1`, `s2`. The next one stands 74 to the right and 0 below |
| `dot`, `dots`, `text`, `icon`, `line` | Circles, words, small drawings and lines. The head of `js/board.js` lists them all |
| `link a b`, `arrow a b 7` | A line between two things, with words if needed. Its name is `a-b` |
| `move a 100 200`, `shift a,b 20 0`, `size a 40x40` | Moves or resizes. It is seen moving |
| `say a 5` | New words in a box or text |
| `mark a,b good` | Colours: `on good bad warn dim plain`. Sizes: `big small` |
| `gone a`, `clear` | Takes one thing away, or all of them |

A `memory` line names only what changes:

```text
& memory sum 1 + 2 = 3 | at better | sum 3 < 4 | map best +A:3 | at comes | map came_from +A:B
> From there to [A] takes two. One plus two is three. Better than four! So [A] gets a new time, and now it comes from B.
```

| Part | Does |
|---|---|
| `map best A:4` | Changes the value for "A". The other keys stay |
| `queue waiting b=B:1 a4=A:4` | Writes the whole priority queue, smallest first. `b` and `a4` are keys: a box with the same key is seen moving |
| `list way w=Work`, `set done h=Home` | Write the whole list or set. `-` makes it empty |
| `now b=B:1` | The box being worked on |
| `sum 1 + 2 = 3` | A calculation under it |
| `pic ink 0 1` | Runs the small picture from minute 0 to minute 1 |
| `at better` | The next changes wait for this word. `at from 2` waits for the second "from" |
| `vars range low:0 high:14` | Single values, such as counters and positions |
| `cells a 3 9 . 4 ^i=1 *1 !2 [0-2]` | A list with its positions. `.` is an empty place, `^i=1` a pointer, `*` good, `!` bad, `[0-2]` a range |
| `grid d 2 3 1 2 3 4 5 6 *0,2` | A table: name, rows, columns, then the values row by row |
| `map best A:` | Takes the key "A" out of the map |
| `strip names 15 0 14 7` | The positions of a long list: size, low, high, middle |
| `shelves shelves 5 @3 0:Anna 3:Tom` | A list of small lists: size, the place looked at, then place and value |
| `drop done` | Takes a structure away |
| `+` or `!` before an item | Marks it as changed, or as rejected |

Design rules:

- One font, few sizes, thin lines, and much empty space.
- Everything stands on the same columns. Every label has its own space.
- Only what changes has colour.
- Text values stand in quotes, such as "Tom". Numbers do not.
- An old value stays visible for a moment, crossed out, beside the new one.
- Three structures fit well. Four is the limit.

### 9. Bring the page in line

Edit `nodes/<id>.json`: summary, problem, uses, idea, steps, code, line explanations and mistakes to avoid. The code must return everything the video promises, and use the same names as the boxes.

### 10. Search for mistakes

Read the script line by line and ask each question. The wrong lines are examples of how a sentence can sound right and be false.

| Question | Wrong | Right |
|---|---|---|
| Does every part of the answer come out of a box on screen? | "A hash map, a list and a set find your way" | They find only the time. The way needs `came_from` |
| Does the structure really do that? | "The set shows the way" | A set has no order |
| Is "all", "every", "never" or "no" true for each case? | "With ten shelves, everybody gets a new place" | Three names stay, and Tom moves |
| Is there a tie? | "The two smallest are the pair and I" | S and I both have four, so either one is fine |
| Is "impossible" only "too slow"? | "No phone can try them all" | "No phone can try them all while you wait" |
| Does the claim need a condition? | "The place in front is final" | True only if no road costs less than zero. The page must say so |
| Is a simplified part marked as simplified? | Real hash tables add up letters | "Real ones only mix the letters in a smarter way" |

Then compare the boxes with the real algorithm: print the values of the code after each round, and compare them with each `memory` line. Do not fill in the boxes from memory.

### 11. Record and check

| Step | Command or page | Pass when |
|---|---|---|
| 1. Record | `uv run --group voice python pipeline/voice.py` | The track is written. Only changed scripts are recorded |
| 2. Check the page and rebuild the bundle | `uv run python pipeline/check.py` | 0 failed, no warnings |
| 3. Test | `uv run pytest` | All pass |
| 4. Serve the site | `uv run python -m http.server 8417 --bind 127.0.0.1` | The site opens |
| 5. Look at all pictures | `http://127.0.0.1:8417/pipeline/scenes.html#dijkstra` | "no overlaps", and every picture looks right |

The checker proves form, code and sample result. It can not prove that a sentence is true. Step 10 does that.

A changed picture needs no new recording. A changed word does.

### 12. Watch it

1. Watch the video from start to end with sound, at phone size.
2. Watch it again without sound. The pictures must still tell the story.
3. Ask someone who does not program: "What was the trick?" If they describe the picture, the video is finished.

## Checklist

- [ ] The opening is a real use, and its source is known.
- [ ] Every number was computed.
- [ ] One example runs through the picture, the boxes, the page and the code.
- [ ] Every part of the answer comes out of a box on screen.
- [ ] Every structure has its true name and does only what it can do.
- [ ] Every "all", "never" and "impossible" was tested.
- [ ] The boxes match the values of the running code.
- [ ] The checker and the tests pass, and the picture page shows no overlaps.
- [ ] The whole video was watched with sound and without.
