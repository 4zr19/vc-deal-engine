"""Tests for the website's Practice game. Run with: python -m unittest -v

Against the engine, these visit EVERY position: every move you could make, and
every move the engine allows itself. Needs Node.js (https://nodejs.org).
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

from engine import OPTIONS, start
from full_game import load_settings, scenario_game
from simulator import SCENARIOS
from test_full_game import TEST_EXITS, four_exit_game

RUNNER = Path(__file__).with_name("practice_test_runner.mjs")
CENT = 0.01  # payouts are rounded to the nearest cent


def name_of(state):
    """Write a position the way practice_test_runner.mjs does."""
    places = "".join(str(options.index(v)) for options, v in zip(OPTIONS, state.terms))
    used = ".".join(
        "".join("1" if value in values else "0" for value in options)
        for options, values in zip(OPTIONS, state.used)
    )
    return f"{places}/{used}/{'investor' if state.investor_turn else 'founders'}"


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class TestPractice(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # One Node.js process per exit scenario, plus one for the four test exits.
        cls.python = {"custom": four_exit_game()}
        processes = {
            name: subprocess.Popen(
                ["node", str(RUNNER), name], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
            )
            for name in ("custom", *SCENARIOS)
        }
        custom_scores = {
            f"{price}|{preference:g}|{participation}": score
            for (price, preference, participation), score in cls.python["custom"].scores.items()
        }
        custom = {"scores": custom_scores, "averageExit": sum(TEST_EXITS) / len(TEST_EXITS)}
        cls.website = {}
        for name, process in processes.items():
            output, _ = process.communicate(json.dumps(custom) if name == "custom" else None)
            if process.returncode != 0:
                raise RuntimeError(f"The {name} games crashed")
            cls.website[name] = json.loads(output)
        cls.python |= {scenario: scenario_game(scenario) for scenario in SCENARIOS}

    def check_each(self, report_name, check, levels=("flexible", "firm", "stubborn", None)):
        """Run a check on every setup with these engine levels, naming any that fail."""
        checked = 0
        for scenario in SCENARIOS:
            for report in self.website[scenario][report_name]:
                if report["level"] in levels:
                    with self.subTest(scenario=scenario, role=report["role"], level=report["level"]):
                        check(report)
                    checked += 1
        self.assertGreater(checked, 0)

    # ---------- Python and JavaScript agree ----------

    def test_every_position_matches_python(self):
        for name, game in self.python.items():
            positions = self.website[name]["positions"]
            game.best(start(investor_first=True))
            game.best(start(investor_first=False))
            with self.subTest(game=name):
                self.assertEqual(len(positions), len(game.saved))
                for state in game.saved:
                    # Going through JSON turns Python tuples into lists, like the website's.
                    expected = [[o.move, o.investor, o.founders] for o in game.rank(state)]
                    self.assertEqual(positions[name_of(state)], json.loads(json.dumps(expected)))

    def test_number_checks_on_the_website(self):
        custom = self.website["custom"]
        for investor_first, move, expected in ((True, None, 0.91), (False, "accept", 0.00)):
            best = custom["positions"][name_of(start(investor_first))][0]
            self.assertEqual(round((best[1] - custom["base"]["investor"]) / 1e6, 2), expected)
            if move:
                self.assertEqual(best[0], move)

    # ---------- How the engine plays ----------

    def test_every_setup_was_played(self):
        for scenario in SCENARIOS:
            self.assertEqual(len(self.website[scenario]["engine"]), 6)  # 2 roles x 3 levels
            self.assertEqual(len(self.website[scenario]["games"]), 7)  # those, plus Both

    def test_engine_never_gives_up_more_than_its_tolerance(self):
        tolerances = {k: v["tolerance"] for k, v in load_settings()["engine_levels"].items()}

        def check(report):
            self.assertLessEqual(report["largestGiveUp"], tolerances[report["level"]] + CENT)

        self.check_each("engine", check)

    def test_engine_never_accepts_a_deal_worth_less_than_walking_away(self):
        self.check_each("engine", lambda report: self.assertFalse(report["acceptedBelowWalkAway"]))

    def test_engine_walks_away_only_when_that_is_best(self):
        self.check_each("engine", lambda report: self.assertFalse(report["walkedWhenNotBest"]))

    def test_engine_considers_every_move_inside_its_tolerance(self):
        self.check_each("engine", lambda report: self.assertFalse(report["leftOutAMove"]))

    def test_engine_does_not_end_the_game_before_you_play(self):
        self.check_each("engine", lambda report: self.assertFalse(report["openedWithAccept"]))

    def test_stubborn_top_hint_ends_exactly_on_the_prediction(self):
        def check(report):
            self.assertEqual(report["topHint"], [report["predicted"], report["predicted"]])

        self.check_each("engine", check, levels=("stubborn",))

    def test_stubborn_cannot_be_beaten_by_any_sequence_of_moves(self):
        def check(report):
            self.assertEqual(report["anyMoves"][1], report["predicted"])

        self.check_each("engine", check, levels=("stubborn",))

    def test_flexible_and_firm_top_hint_never_ends_below_the_prediction(self):
        def check(report):
            self.assertGreaterEqual(report["topHint"][0], report["predicted"])

        self.check_each("engine", check, levels=("flexible", "firm"))

    # ---------- Whole games in all three modes ----------

    def test_games_end_by_accepting_or_walking_and_never_hit_the_cap(self):
        def check(report):
            self.assertEqual(report["outcomes"]["error"], 0)
            self.assertEqual(report["outcomes"]["signed"] + report["outcomes"]["walked"], 500)
            self.assertLessEqual(report["longest"], 13)

        self.check_each("games", check)

    def test_some_games_run_out_of_changes(self):
        endings = [r["ranOutOfChanges"] for s in SCENARIOS for r in self.website[s]["games"]]
        self.assertGreater(sum(endings), 0)

    def test_low_cap_stops_the_game_with_an_error_and_no_result(self):
        for scenario in SCENARIOS:
            cap = self.website[scenario]["cap"]
            self.assertEqual(cap, {"outcome": {"kind": "error"}, "movesPlayed": 3})

    def test_both_mode_hides_hints_and_labels_until_the_game_ends(self):
        def check(report):
            self.assertFalse(report["earlyHint"])
            self.assertFalse(report["earlyLabel"])
            self.assertTrue(report["labelsAtEnd"])

        self.check_each("games", check, levels=(None,))

    def test_bar_faces_the_player(self):
        self.check_each("games", lambda report: self.assertTrue(report["viewIsRight"]))

    def test_summary_adds_up(self):
        self.check_each("games", lambda report: self.assertTrue(report["summaryIsRight"]))


if __name__ == "__main__":
    unittest.main()
