"""The checker must pass the gold pages and reject each kind of broken page."""

import copy
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))

import narration  # noqa: E402
from check import check_node  # noqa: E402
from common import index_tree, load_tree, node_files  # noqa: E402

INDEX = index_tree(load_tree())
GOLD = ["two-pointers", "prefix-sums", "tree-bfs", "dp-1d"]


def gold(nid):
    return json.loads((ROOT / "nodes" / f"{nid}.json").read_text(encoding="utf-8"))


def errors_after(nid, change):
    data = copy.deepcopy(gold(nid))
    change(data)
    return check_node(data, nid, INDEX)


@pytest.mark.parametrize("nid", GOLD)
def test_gold_pages_pass(nid):
    assert check_node(gold(nid), nid, INDEX) == []


def test_every_pattern_in_tree_has_unique_id():
    assert len(INDEX) == len({*INDEX})


def test_missing_field_is_rejected():
    errs = errors_after("two-pointers", lambda d: d["core_problem"].pop("signals"))
    assert any("signals" in e for e in errs)


def test_wrong_path_is_rejected():
    errs = errors_after("two-pointers", lambda d: d.__setitem__("path", ["dsa", "two-pointers"]))
    assert any("path must be" in e for e in errs)


def test_unknown_related_id_is_rejected():
    errs = errors_after("two-pointers", lambda d: d["related"].append("made-up-pattern"))
    assert any("made-up-pattern" in e for e in errs)


def test_wrong_expected_value_is_rejected():
    errs = errors_after("two-pointers", lambda d: d["general_solution"]["template"].__setitem__("expected", [0, 5]))
    assert any("expected is" in e for e in errs)


def test_code_that_crashes_is_rejected():
    def change(d):
        d["general_solution"]["template"]["code"] = d["general_solution"]["template"]["code"].replace("nums[left] + nums[right]", "nums[left] + nums[right + 1]")
    assert any("raised an error" in e for e in errors_after("two-pointers", change))


def test_endless_loop_is_stopped():
    def change(d):
        d["general_solution"]["template"]["code"] = "def pair_sum_sorted(nums, target):\n    while True:\n        pass\n    return []  # never reached at all"
    assert any("did not finish" in e for e in errors_after("two-pointers", change))


def test_forbidden_import_is_rejected():
    def change(d):
        d["general_solution"]["template"]["code"] = "import os\n" + d["general_solution"]["template"]["code"]
    assert any("imports 'os'" in e for e in errors_after("two-pointers", change))


def test_pointer_outside_array_is_rejected():
    def change(d):
        d["general_solution"]["animation"]["steps"][2]["pointers"]["right"] = 9
    assert any("outside the array" in e for e in errors_after("two-pointers", change))


def test_animation_input_must_match_sample_call():
    def change(d):
        d["general_solution"]["animation"]["input"] = [1, 2, 3, 4, 5, 6]
    assert any("not one of the arguments" in e for e in errors_after("two-pointers", change))


def test_field_of_another_kind_is_rejected():
    def change(d):
        d["general_solution"]["animation"]["steps"][0]["dp"] = [0]
    assert any("not used by kind 'array'" in e for e in errors_after("two-pointers", change))


def test_tree_node_id_must_exist():
    def change(d):
        d["general_solution"]["animation"]["steps"][1]["highlight"] = [3]  # position 3 is a null gap
    assert any("is not a node id" in e for e in errors_after("tree-bfs", change))


def test_tree_edge_must_be_parent_child():
    def change(d):
        d["general_solution"]["animation"]["steps"][1]["edges"] = [[1, 2]]
    assert any("not an edge of the input" in e for e in errors_after("tree-bfs", change))


def test_dp_cell_outside_table_is_rejected():
    def change(d):
        d["general_solution"]["animation"]["steps"][2]["cell"] = [9]
    assert any("outside the table" in e for e in errors_after("dp-1d", change))


def test_placeholder_text_is_rejected():
    errs = errors_after("prefix-sums", lambda d: d["core_problem"].__setitem__("brute_force", "TODO: write the brute force part here"))
    assert any("placeholder" in e for e in errs)


def test_ellipsis_inside_real_text_is_allowed():
    errs = errors_after("prefix-sums", lambda d: d["core_problem"]["signals"].append("prefix queries like 'words that start with ...'"))
    assert not any("placeholder" in e for e in errs)


# ---------------------------------------------------------------- pictures that show nothing
def test_rejects_step_that_changes_nothing():
    def change(d):
        steps = d["general_solution"]["animation"]["steps"]
        steps.insert(2, {**steps[1], "note": "A new note over the same picture as before."})
    assert any("same picture" in e for e in errors_after("two-pointers", change))


def test_rejects_blank_table():
    def change(d):
        d["general_solution"]["animation"]["steps"][3].update(dp=[], cell=None, deps=[])
        d["general_solution"]["animation"]["steps"][3].pop("cell")
    assert any("blank" in e for e in errors_after("dp-1d", change))


def test_rejects_panel_that_is_always_empty():
    def change(d):
        d["general_solution"]["animation"]["steps"][0]["heap"] = []
    assert any("'heap' is empty in every step" in e for e in errors_after("two-pointers", change))


# ---------------------------------------------------------------- narration
def test_every_pattern_has_a_script_that_fits_its_animation():
    script = narration.load()
    for path in node_files():
        steps = json.loads(path.read_text(encoding="utf-8"))["general_solution"]["animation"]["steps"]
        assert path.stem in script, path.stem
        assert narration.problems(script[path.stem], len(steps)) == [], path.stem


def test_beats_follow_the_story_and_the_steps():
    block = {"?": ["Why?"], "~": ["Slow."], "!": ["Trick."], "-": ["One.", "Two."], "$": ["Cost."], "=": ["Keep this."]}
    beats = narration.beats(block)
    assert [b["step"] for b in beats] == [0, 0, 0, 0, 1, 1, 1]
    assert [b.get("stage") for b in beats] == ["The question", "The slow way", "The trick", None, None, "The cost", "Remember"]
    assert narration.beats({**block, ">": ["Code."]})[-1]["stage"] == "In the computer"


def test_a_scene_belongs_to_the_line_below_it():
    block = narration.parse("# x\n& big 5 | people\n? One.\n? Two.\n~ Slow.\n! Trick.\n& ink 0\n- Step.\n$ Cost.\n= Keep.")["x"]
    assert [b.get("scene") for b in narration.beats(block)] == ["big 5 | people", None, None, None, "ink 0", None, None]
    assert narration.problems(block, 1) == []


def test_a_memory_change_must_wait_for_a_word_of_its_line():
    text = "# x\n? A.\n~ B.\n! C.\n- D.\n$ E.\n= F.\n& memory set done a | at yes | now -\n> Is it there? {}."
    assert narration.problems(narration.parse(text.format("Yes"))["x"], 1) == []
    assert any("'yes'" in e for e in narration.problems(narration.parse(text.format("No"))["x"], 1))


def test_every_scene_name_is_drawn_by_a_script():
    code = "".join((ROOT / "js" / f).read_text(encoding="utf-8") for f in ("scenes.js", "stories.js", "memory.js", "board.js"))
    for kind in narration.SCENES:
        assert f"    {kind}: {{" in code or f"add('{kind}'" in code, kind


def test_wrong_number_of_step_lines_is_reported():
    block = {"?": ["Why?"], "~": ["Slow."], "!": ["Trick."], "-": ["One."], "$": ["Cost."], "=": ["Keep this."]}
    assert any("1 step lines" in e for e in narration.problems(block, 2))


def test_spoken_text_reads_symbols_as_words():
    assert narration.spoken("It costs O(n log n).") == "It costs O of N log N."
    assert narration.shown("[a] matches [a]") == "a matches a"
    assert "/ˈA/" in narration.spoken("the letter [a]")


def test_every_pattern_has_a_track_that_matches_its_script():
    for i, block in narration.load().items():
        reel = narration.reel(i, block)
        assert reel is not None, f"{i}: no track for the current script; run pipeline/voice.py {i}"
        times = [at for b in reel["beats"] for at, _ in b["words"]]
        assert times == sorted(times), f"{i}: word times go backwards"
        assert times[-1] < reel["seconds"], i
        assert all(len(b["words"]) > 0 for b in reel["beats"]), i
