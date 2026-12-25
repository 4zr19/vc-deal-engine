"""Tests for the website's Practice game. Run with: python -m unittest -v

Against the engine, these visit EVERY position: every move you could make, and
every move the engine allows itself. Needs Node.js (https://nodejs.org).
"""

import json
import shutil
import subprocess
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from engine import OPTIONS, play, start
from full_game import ACCEPT, load_settings, scenario_game
from simulator import SCENARIOS
from test_full_game import SITUATIONS, TEST_EXITS, four_exit_game, in_millions

RUNNER = Path(__file__).with_name("practice_test_runner.mjs")
CENT = 0.01  # payouts are rounded to the nearest cent
# (founder's walk-away share, time cost per change): expected gain when the VC moves first
NUMBER_CHECKS = {(0.90, 0.0): 0.91, (0.80, 0.01): 0.95, (0.90, 0.01): 0.71, (0.97, 0.01): 0.01}


def name_of(state):
    """Write a position the way practice_test_runner.mjs does."""
    places = "".join(str(options.index(v)) for options, v in zip(OPTIONS, state.terms))
    used = ".".join(
        "".join("1" if value in values else "0" for value in options)
        for options, values in zip(OPTIONS, state.used)
    )
    return f"{places}/{used}/{'investor' if state.investor_turn else 'founders'}"


def run_website(name, custom):
    """Run the website's code in Node.js and return its report."""
    text = json.dumps(custom) if name == ("custom",) else None
    done = subprocess.run(["node", str(RUNNER), *name], input=text, stdout=subprocess.PIPE, text=True)
    if done.returncode != 0:
        raise RuntimeError(f"The {' '.join(name)} games crashed")
    return json.loads(done.stdout)


@unittest.skipUnless(shutil.which("node"), "Node.js is not installed")
class TestPractice(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # One Node.js process for each scenario and situation, one for each scenario with
        # a hidden limit, and one for the four test exits.
        cls.python = {(s, situation): scenario_game(s, situation) for s in SCENARIOS for situation in SITUATIONS}
        custom_games = [four_exit_game(*case) for case in NUMBER_CHECKS]
        custom = {
            "scores": {
                f"{price}|{preference:g}|{participation}": score
                for (price, preference, participation), score in custom_games[0].scores.items()
            },
            "averageExit": sum(TEST_EXITS) / len(TEST_EXITS),
            "cases": list(NUMBER_CHECKS),
        }
        names = [*cls.python, *((scenario, "hidden") for scenario in SCENARIOS), ("custom",)]
        with ThreadPoolExecutor(max_workers=6) as pool:
            cls.website = dict(zip(names, pool.map(lambda name: run_website(name, custom), names)))
        cls.custom = list(zip(NUMBER_CHECKS, custom_games, cls.website["custom",]))

    def check_each(self, report_name, check, levels=("flexible", "firm", "stubborn", None), hidden=(False, True)):
        """Run a check on every setup of this kind, naming any that fail."""
        checked = 0
        for name in self.python:
            for report in self.website[name][report_name]:
                if report["level"] in levels and report["hidden"] in hidden:
                    with self.subTest(game=name, role=report["role"], level=report["level"], hidden=report["hidden"]):
                        check(report)
                    checked += 1
        self.assertGreater(checked, 0)

    # ---------- Python and JavaScript agree ----------

    def check_positions(self, game, positions):
        game.best(start(investor_first=True))
        game.best(start(investor_first=False))
        self.assertEqual(len(positions), len(game.saved))
        for state in game.saved:
            # Going through JSON turns Python tuples into lists, like the website's.
            expected = [[o.move, o.investor, o.founders] for o in game.rank(state)]
            self.assertEqual(positions[name_of(state)], json.loads(json.dumps(expected)))

    def test_every_position_matches_python(self):
        for name, game in self.python.items():
            with self.subTest(game=name):
                self.check_positions(game, self.website[name]["positions"])
        for case, game, website in self.custom:
            with self.subTest(case=case):
                self.check_positions(game, website["positions"])

    def test_number_checks_on_the_website(self):
        def gain(website, state):
            best = website["positions"][name_of(state)][0]
            return best[0], in_millions(best[1] - website["base"]["investor"])

        for case, _, website in self.custom:
            with self.subTest(case=case):
                self.assertEqual(gain(website, start(investor_first=True))[1], NUMBER_CHECKS[case])
        self.assertEqual(gain(self.custom[0][2], start(investor_first=False)), (ACCEPT, 0.00))

    def test_time_cost_on_screen(self):
        for (scenario, situation), game in self.python.items():
            state = start()
            expected = []
            for changes, move in enumerate([(0, 7_000_000), (0, 9_000_000), (1, 2.0)], start=1):
                state = play(state, move)
                cost = game.payouts(state.terms)[0] * changes / 100
                expected.append(f"{changes}% (${cost / 1e6:.2f}M)")
            self.assertEqual(self.website[scenario, situation]["timeCosts"], expected)

    # ---------- How the engine plays ----------

    def test_every_setup_was_played(self):
        for name in self.python:
            self.assertEqual(len(self.website[name]["engine"]), 9)  # 2 roles x 3 levels, and 3 hidden
            self.assertEqual(len(self.website[name]["games"]), 10)  # those, plus Both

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

        self.check_each("engine", check, levels=("stubborn",), hidden=(False,))

    def test_stubborn_cannot_be_beaten_by_any_sequence_of_moves(self):
        def check(report):
            self.assertEqual(report["anyMoves"][1], report["predicted"])

        self.check_each("engine", check, levels=("stubborn",), hidden=(False,))

    def test_top_hint_never_ends_below_your_walk_away_value(self):
        # An opponent that plays badly can still cost you money, because every extra
        # change costs both sides. So the prediction is not a minimum, but this is.
        def check(report):
            self.assertGreaterEqual(report["topHint"][0], report["walkAway"])

        self.check_each("engine", check)

    # ---------- Whole games in all three modes ----------

    def test_games_end_by_accepting_or_walking_and_never_hit_the_cap(self):
        def check(report):
            self.assertEqual(report["outcomes"]["error"], 0)
            self.assertEqual(report["outcomes"]["signed"] + report["outcomes"]["walked"], 200)
            self.assertLessEqual(report["longest"], 13)

        self.check_each("games", check)

    def test_some_games_run_out_of_changes(self):
        endings = [r["ranOutOfChanges"] for name in self.python for r in self.website[name]["games"]]
        self.assertGreater(sum(endings), 0)

    def test_low_cap_stops_the_game_with_an_error_and_no_result(self):
        for name in self.python:
            cap = self.website[name]["cap"]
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

    # ---------- Hidden limits ----------

    def test_hidden_limit_never_shows_before_the_game_ends(self):
        # The same moves, played in all three situations, must give identical screens.
        for scenario in SCENARIOS:
            report = self.website[scenario, "hidden"]
            self.assertGreater(report["screens"], report["games"])
            self.assertTrue(report["sameScreens"])
            self.assertTrue(report["sameSetup"])

    def test_hidden_limit_is_revealed_at_the_end(self):
        for scenario in SCENARIOS:
            self.assertTrue(self.website[scenario, "hidden"]["revealed"])

    def test_every_situation_can_be_picked(self):
        for scenario in SCENARIOS:
            self.assertEqual(self.website[scenario, "hidden"]["picks"], list(SITUATIONS))

    def test_reveal_shows_how_the_real_limit_changes_your_best_move(self):
        changed = 0
        for (scenario, situation), game in self.python.items():
            hinted = self.python[scenario, "normal"].rank(start())[0].move
            ranked = game.rank(start())
            hint = next(option for option in ranked if option.move == hinted)
            gain = round(ranked[0].investor - hint.investor, 2)
            expected = []
            if gain > 0:
                expected = [{"turn": 1, "hinted": list(hinted), "best": list(ranked[0].move), "gain": gain}]
                changed += 1
            with self.subTest(scenario=scenario, situation=situation):
                self.assertEqual(self.website[scenario, "hidden"]["reveals"][situation], expected)
        self.assertGreater(changed, 0)


if __name__ == "__main__":
    unittest.main()
