"""Tests that Analysis and Practice give the same advice. Run with: python -m unittest -v

These visit EVERY position for all nine mixes of exit odds and founder situation. Node.js
compares the two tabs, and Python works out the best moves, scores and labels by itself.
Needs Node.js (https://nodejs.org).
"""

import json
import shutil
import subprocess
import unittest
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from deal_table import BASE_TERMS
from engine import start
from full_game import ACCEPT, WALK, scenario_game
from simulator import SCENARIOS
from test_best_moves import TERMS, values_meant_by
from test_full_game import SITUATIONS
from test_practice import name_of

RUNNER = Path(__file__).with_name("tabs_test_runner.mjs")
CENTS = 100
ENDINGS = {"Accept deal": ACCEPT, "Walk away": WALK}


def run_website(*name):
    done = subprocess.run(["node", str(RUNNER), *name], stdout=subprocess.PIPE, text=True, encoding="utf-8")
    if done.returncode != 0:
        raise RuntimeError(f"The {' '.join(name)} comparison crashed")
    return json.loads(done.stdout)


def label_for(cents_lost):
    """The README's cut-offs: $0.10M and $0.50M below the best move."""
    if cents_lost == 0:
        return "best"
    if cents_lost <= 100_000 * CENTS:
        return "good"
    return "mistake" if cents_lost <= 500_000 * CENTS else "blunder"


def read_score(text):
    """Turn "+$0.264M" into whole cents, and count its decimals."""
    digits = len(text.split(".")[1]) - 1
    size = round(float(text.lstrip("+−").strip("$M")) * 1e8)
    return (-size if text.startswith("−") else size), digits


def labels_fit(rows):
    """Does every label match what a reader works out from the numbers on screen?"""
    best = read_score(rows[0][2])[0]
    return all(label_for(abs(best - read_score(score)[0])) == label for _, _, score, label in rows)


def rounded(cents, digits):
    """Round $ millions half away from zero, in whole cents."""
    step = 10 ** (8 - digits)
    size = (2 * abs(cents) + step) // (2 * step) * step
    return -size if cents < 0 else size


def check_rows(rows, true_scores):
    """Check one list on screen against the true scores in cents. Returns its decimals."""
    problems = []
    if any(label != label_for(abs(true_scores[0] - true)) for (*_, label), true in zip(rows, true_scores)):
        problems.append("a label does not match the unrounded scores")
    if not labels_fit(rows):
        problems.append("a label seems to contradict the numbers on screen")
    digits = {read_score(row[2])[1] for row in rows}
    if len(digits) != 1:
        problems.append("scores in one list have different decimals")
    # Halfway cases can round either way, because computers store decimals in binary.
    if any(abs(read_score(row[2])[0] - true) * 2 > 10 ** (8 - max(digits)) for row, true in zip(rows, true_scores)):
        problems.append("a score is not rounded correctly")
    if max(digits) > 2:  # extra decimals only appear when they are needed
        fewer = [rounded(true, max(digits) - 1) for true in true_scores]
        if all(label_for(abs(fewer[0] - score)) == row[3] for row, score in zip(rows, fewer)):
            problems.append("it shows more decimals than it needs")
    return max(digits), problems


def check_combination(scenario, situation):
    """Compare every position of one game with Python's own answers."""
    website = run_website(scenario, situation)
    game = scenario_game(scenario, situation)
    game.best(start(investor_first=True))
    game.best(start(investor_first=False))
    problems, decimals, endings = [], {}, set()
    for state in game.saved:
        name, ranked = name_of(state), game.rank(state)
        rows = website["rows"].get(name)
        if rows is None:
            problems.append(f"{name}: missing from the website")
            continue
        base = game.payouts(BASE_TERMS)[0 if state.investor_turn else 1]
        value = {option.move: round((option.payout_of(state.investor_turn) - base) * CENTS) for option in ranked}
        top = max(value.values())

        expected = {}  # line name: (score, best values)
        for move, score in value.items():
            if move in ENDINGS.values():
                if score == top:
                    expected[move] = (score, None)
                continue
            line = expected.setdefault(TERMS[move[0]], [score, set()])
            if score > line[0]:
                line[:] = [score, set()]
            if score == line[0]:
                line[1].add(move[1])
        shown, true_scores = set(), []
        for text, _, _, _ in rows:
            if text in ENDINGS:
                key = ENDINGS[text]
                endings.add(text)
            else:
                key, values = text.split(": ")
                term = TERMS.index(key)
                legal = {move[1] for move in value if move not in ENDINGS.values() and move[0] == term}
                if values_meant_by(values, term, legal) != expected[key][1]:
                    problems.append(f"{name}: {text} is not the best choice of its term")
            shown.add(key)
            true_scores.append(expected[key][0] if key in expected else None)
        if shown != set(expected) or len(rows) != len(expected):
            problems.append(f"{name}: the lines are {sorted(shown)}")
            continue
        if true_scores[0] != top or true_scores != sorted(true_scores, reverse=True):
            problems.append(f"{name}: the lines are not ranked best first")
        digits, issues = check_rows(rows, true_scores)
        problems += [f"{name}: {issue}" for issue in issues]
        decimals[digits] = decimals.get(digits, 0) + 1
    return {
        "positions": len(game.saved), "on_website": len(website["rows"]), "problems": problems,
        "different": website["different"], "opened": website["opened"],
        "decimals": decimals, "endings": endings,
    }


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class TestTabsAgree(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        names = [(scenario, situation) for scenario in SCENARIOS for situation in SITUATIONS]
        with ProcessPoolExecutor(max_workers=5) as pool:
            chess = pool.submit(run_website, "chess")
            cls.results = dict(zip(names, pool.map(check_combination, *zip(*names))))
            cls.chess = chess.result()

    def test_both_tabs_agree_in_every_position(self):
        self.assertEqual(len(self.results), 9)
        for name, result in self.results.items():
            with self.subTest(game=name):
                self.assertEqual(result["different"], [])

    def test_best_moves_scores_and_labels_match_python(self):
        for name, result in self.results.items():
            with self.subTest(game=name):
                self.assertGreater(result["positions"], 10_000)
                self.assertEqual(result["on_website"], result["positions"])
                self.assertEqual(result["problems"][:5], [])
        listed = set().union(*(result["endings"] for result in self.results.values()))
        self.assertEqual(listed, set(ENDINGS))  # both endings were best somewhere

    def test_some_lists_needed_extra_decimals(self):
        extra = sum(count for result in self.results.values()
                    for digits, count in result["decimals"].items() if digits > 2)
        self.assertGreater(extra, 0)

    def test_open_in_analysis_keeps_the_game(self):
        for name, result in self.results.items():
            with self.subTest(game=name):
                self.assertEqual(result["opened"]["problems"][:5], [])
                self.assertGreater(result["opened"]["walked"], 0)
                self.assertGreater(result["opened"]["hidden"], 0)

    def test_new_settings_relabel_the_moves_already_played(self):
        self.assertTrue(self.chess["relabel"]["right"])
        self.assertGreater(self.chess["relabel"]["changed"], 0)

    def test_chess_style_search_gives_its_old_answers(self):
        self.assertTrue(self.chess["chess"]["sameAnswers"])
        self.assertTrue(self.chess["chess"]["cleanSwitch"])

    def test_chess_style_labels_fit_the_numbers_on_screen(self):
        lists = [rows for rows in self.chess["chess"]["rows"] if rows]
        self.assertGreater(len(lists), 100)
        for rows in lists:
            self.assertTrue(labels_fit(rows), rows)


if __name__ == "__main__":
    unittest.main()
