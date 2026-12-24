"""Tests for the website's Practice game. Run with: python -m unittest -v

These play out EVERY possible game: every move you could make, and every reply
the founder's level allows. Needs Node.js (https://nodejs.org).
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

from engine import Search, scenario_scores, start
from simulator import SCENARIOS

RUNNER = Path(__file__).with_name("practice_test_runner.mjs")
CENT = 0.01  # scores are saved to the nearest cent


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class TestPractice(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # One Node.js process per scenario, running side by side.
        processes = {
            scenario: subprocess.Popen(
                ["node", str(RUNNER), scenario], stdout=subprocess.PIPE, text=True
            )
            for scenario in SCENARIOS
        }
        cls.reports = []
        for scenario, process in processes.items():
            output, _ = process.communicate()
            if process.returncode != 0:
                raise RuntimeError(f"The {scenario} games crashed")
            cls.reports += [{"scenario": scenario, **report} for report in json.loads(output)]

    def check_each(self, founders, check):
        """Run a check on every setup with these founders, naming any that fail."""
        for report in self.reports:
            if report["founder"] in founders:
                case = {key: report[key] for key in ("scenario", "founder", "totalMoves")}
                with self.subTest(**case):
                    check(report)

    def test_every_setup_was_played(self):
        self.assertEqual(len(self.reports), 27)  # 3 scenarios x 3 founders x 3 lengths
        self.assertTrue(all(report["games"] > 0 for report in self.reports))

    def test_founder_levels_have_the_requested_tolerances(self):
        tolerances = {report["founder"]: report["tolerance"] for report in self.reports}
        self.assertEqual(tolerances, {"flexible": 0.5, "firm": 0.2, "stubborn": 0})

    def test_founder_never_gives_up_more_than_its_tolerance(self):
        def check(report):
            self.assertLessEqual(report["largestGiveUp"], report["tolerance"] * 1e6 + CENT)

        self.check_each(("flexible", "firm", "stubborn"), check)

    def test_founder_considers_every_legal_reply(self):
        def check(report):
            self.assertTrue(report["scoredEveryLegalReply"])
            self.assertFalse(report["leftOutAReply"])

        self.check_each(("flexible", "firm", "stubborn"), check)

    def test_stubborn_top_hint_ends_exactly_on_the_prediction(self):
        def check(report):
            self.assertEqual(report["topHint"], [report["predicted"], report["predicted"]])

        self.check_each(("stubborn",), check)

    def test_stubborn_cannot_be_beaten_by_any_sequence_of_moves(self):
        def check(report):
            self.assertEqual(report["anyMoves"][1], report["predicted"])

        self.check_each(("stubborn",), check)

    def test_flexible_and_firm_top_hint_never_ends_below_the_prediction(self):
        def check(report):
            self.assertGreaterEqual(report["topHint"][0], report["predicted"])

        self.check_each(("flexible", "firm"), check)

    def test_prediction_matches_the_python_engine(self):
        def check(report):
            search = Search(scenario_scores(report["scenario"]))
            score, _ = search.alpha_beta(start(investor_first=True), report["totalMoves"])
            self.assertEqual(report["predicted"], score)
            self.assertEqual(report["bestLineScore"], score)

        self.check_each(("flexible", "firm", "stubborn"), check)

    def test_summary_adds_up(self):
        # Final score = best line + what the founder gave up - what your mistakes cost.
        def check(report):
            self.assertLess(report["worstScoreGap"], 0.10)
            self.assertFalse(report["wrongBiggestMistake"])

        self.check_each(("flexible", "firm", "stubborn"), check)


if __name__ == "__main__":
    unittest.main()
