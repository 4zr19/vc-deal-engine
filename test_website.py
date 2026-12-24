"""Tests that the website's JavaScript search matches the Python engine.

Needs Node.js (https://nodejs.org). Run with: python -m unittest -v
"""

import json
import random
import shutil
import subprocess
import unittest
from pathlib import Path

from engine import Search, legal_moves, play, scenario_scores, start
from simulator import SCENARIOS

DEPTHS = (1, 3, 5)  # the choices offered on the website
RUNNER = Path(__file__).with_name("js_search_runner.mjs")


def random_position(rng, scores):
    """Play a few random legal moves from the base deal."""
    state = start(investor_first=rng.random() < 0.5)
    for _ in range(rng.randrange(7)):
        moves = legal_moves(state, scores)
        if not moves:
            break
        state = play(state, rng.choice(moves))
    return state


def as_json(state):
    """Write a Python state the way the website stores it."""
    return {
        "terms": state.terms,
        "used": [list(values) for values in state.used],
        "investorTurn": state.investor_turn,
        "otherSideAccepted": state.other_side_accepted,
        "signed": state.signed,
    }


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class TestWebsiteSearch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rng = random.Random(7)
        cls.cases, cls.expected = [], []
        for scenario in SCENARIOS:
            scores = scenario_scores(scenario)
            positions = [start(True), start(False)]
            positions += [random_position(rng, scores) for _ in range(30)]
            for state in positions:
                for depth in DEPTHS:
                    cls.cases.append(
                        {"state": as_json(state), "depth": depth, "scenario": scenario}
                    )
                    cls.expected.append(Search(scores).rank_moves(state, depth))
        request = json.dumps({"cases": cls.cases, "losses": [0, 1, 100_000, 100_001, 500_000, 500_001]})
        result = subprocess.run(
            ["node", str(RUNNER)], input=request, capture_output=True, text=True, check=True
        )
        cls.website = json.loads(result.stdout)

    def test_every_move_score_and_reply_matches_python(self):
        self.assertEqual(len(self.website["answers"]), len(self.cases))
        for case, expected, actual in zip(self.cases, self.expected, self.website["answers"]):
            with self.subTest(case=case):
                # Going through JSON turns Python tuples into lists, like the website's.
                self.assertEqual(actual, json.loads(json.dumps(expected)))

    def test_quality_labels(self):
        expected = ["best", "good", "good", "mistake", "mistake", "blunder"]
        self.assertEqual(self.website["labels"], [[label, label] for label in expected])


if __name__ == "__main__":
    unittest.main()
