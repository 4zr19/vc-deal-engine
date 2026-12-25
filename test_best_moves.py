"""Tests for the best-move lines in the Analysis tab. Run with: python -m unittest -v

Python works out the best values of each term by itself, then checks that every line
on the website says exactly that. Needs Node.js (https://nodejs.org).
"""

import json
import random
import shutil
import subprocess
import unittest

from engine import ACCEPT, OPTIONS, Search, scenario_scores, start
from simulator import SCENARIOS
from test_website import DEPTHS, RUNNER, as_json, random_position

TERMS = ("Pre-money", "Preference", "Participation")
CAPS = {"none": "None", "cap_2x": "2x cap", "cap_3x": "3x cap", "cap_5x": "5x cap", "uncapped": "Uncapped"}


def name_of(term, value):
    if term == 0:
        return f"${value / 1e6:g}M"
    return f"{value:g}x" if term == 1 else CAPS[value]


def lowest_first(term):
    return sorted(OPTIONS[term]) if term < 2 else list(CAPS)


def values_meant_by(text, term, available):
    """Turn a line such as "2x cap or higher" back into the values it promises."""
    order = lowest_first(term)
    by_name = {name_of(term, value): value for value in order}
    for ending in (" or higher", " or lower"):
        if text.endswith(ending):
            place = order.index(by_name[text.removesuffix(ending)])
            promised = order[place:] if ending == " or higher" else order[: place + 1]
            return {value for value in promised if value in available}
    return {by_name[name] for name in text.replace(" or ", ", ").split(", ")}


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class TestBestMoves(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rng = random.Random(11)
        cases, cls.rankings = [], []
        for scenario in SCENARIOS:
            scores = scenario_scores(scenario)
            positions = [start(True), start(False), *(random_position(rng, scores) for _ in range(40))]
            for state in positions:
                for depth in DEPTHS:
                    cases.append({"state": as_json(state), "depth": depth, "scenario": scenario})
                    cls.rankings.append(Search(scores).rank_moves(state, depth))
        result = subprocess.run(
            ["node", str(RUNNER)], input=json.dumps({"cases": cases, "losses": []}),
            capture_output=True, text=True, check=True, encoding="utf-8",
        )
        cls.cases, cls.lines = cases, json.loads(result.stdout)["lines"]

    def test_each_line_names_exactly_the_best_values_of_its_term(self):
        endings = {"or higher": 0, "or lower": 0}
        for case, ranked, lines in zip(self.cases, self.rankings, self.lines):
            with self.subTest(case=case):
                changes = [(score, *move) for score, move, _ in ranked if move != ACCEPT]
                shown = {}
                for line in lines:
                    if line["name"] != "Accept deal":
                        term, values = line["name"].split(": ")
                        self.assertNotIn(term, shown)  # one line per term
                        shown[term] = (line["score"], values, line["moves"])
                self.assertEqual(set(shown), {TERMS[term] for _, term, _ in changes})
                for name, (score, text, moves) in shown.items():
                    term = TERMS.index(name)
                    options = {value: s for s, t, value in changes if t == term}
                    pick = max if case["state"]["investorTurn"] else min
                    best = {value for value, s in options.items() if s == pick(options.values())}
                    self.assertEqual(score, pick(options.values()))
                    self.assertEqual(values_meant_by(text, term, options), best)
                    self.assertEqual({value for _, value in moves}, best)
                    for ending in endings:
                        endings[ending] += text.endswith(ending)
        self.assertGreater(min(endings.values()), 0)  # both kinds of line were checked

    def test_lines_are_ranked_and_the_first_is_the_best_move(self):
        for case, ranked, lines in zip(self.cases, self.rankings, self.lines):
            with self.subTest(case=case):
                scores = [line["score"] for line in lines]
                self.assertEqual(scores, sorted(scores, reverse=case["state"]["investorTurn"]))
                if ranked:
                    self.assertEqual(scores[0], ranked[0][0])

    def test_accept_is_listed_only_when_it_is_a_best_move(self):
        listed = 0
        for ranked, lines in zip(self.rankings, self.lines):
            is_best = any(move == ACCEPT and score == ranked[0][0] for score, move, _ in ranked)
            self.assertEqual("Accept deal" in [line["name"] for line in lines], is_best)
            listed += is_best
        self.assertGreater(listed, 0)

    def test_opening_lines(self):
        place = next(
            i for i, case in enumerate(self.cases)
            if case["scenario"] == "normal" and case["depth"] == 3
        )
        self.assertEqual(
            [line["name"] for line in self.lines[place]],
            ["Participation: 2x cap or higher", "Preference: 1.25x or higher", "Pre-money: $7M"],
        )


if __name__ == "__main__":
    unittest.main()
