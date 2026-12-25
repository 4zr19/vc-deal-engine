"""Tests for the Practice engine. Run with: python -m unittest -v"""

import unittest
from math import floor
from statistics import fmean

from deal_table import BASE_TERMS, all_terms, load_average_exits, make_deal
from engine import ACCEPT, OPTIONS, legal_moves, play, start
from full_game import WALK, FullGame, changes_made, load_settings, scenario_game
from payout import investor_payout
from simulator import SCENARIOS, simulate_exits

TEST_EXITS = (1_000_000, 5_000_000, 10_000_000, 50_000_000)
SITUATIONS = ("out_of_cash", "normal", "other_offer")


def in_millions(dollars):
    """Round to 2 decimals of $1M, with halves going up: $705,000 is 0.71.

    Python's round() can turn an exact half into the lower number, here 0.70.
    """
    return floor(dollars / 10_000 + 0.5) / 100


def four_exit_game(founder_share=0.9, time_cost=0.0):
    """The small game used for the number checks: four exits, weighted equally."""
    scores = {
        terms: fmean(investor_payout(make_deal(*terms), exit_value) for exit_value in TEST_EXITS)
        for terms in all_terms()
    }
    shares = {"investor": 0.9, "founders": founder_share}
    return FullGame(scores, fmean(TEST_EXITS), shares, time_cost)


def made_up_game(special_scores, others):
    """A game with invented scores, for checking one rule at a time."""
    scores = {terms: others for terms in all_terms()} | special_scores
    return FullGame(scores, 1000, {"investor": 0.9, "founders": 0.9}, time_cost=0.0)


def after_price_rise():
    """Investor to move at $10M pre-money. The base price of $8M is already used."""
    state = start(investor_first=True, terms=(10_000_000, 1.0, "none"))
    return state._replace(used=(frozenset([8_000_000, 10_000_000]), *state.used[1:]))


def without_saving(game, state):
    """Solve a position the slow way: no saved results, and its own tie-breaking."""
    side = 0 if state.investor_turn else 1
    best = (*game.payouts(state.terms, changes_made(state)), ACCEPT)
    if game.walk_away[side] > best[side]:
        best = (*game.walk_away, WALK)
    for move in legal_moves(state, game.scores):
        if move != ACCEPT:
            result = without_saving(game, play(state, move))
            if result[side] > best[side]:
                best = (*result[:2], move)
    return best


class TestNumberChecks(unittest.TestCase):
    def check_investor_first(self, game, expected):
        gain = game.best(start(investor_first=True)).investor - game.payouts(BASE_TERMS)[0]
        self.assertEqual(in_millions(gain), expected)

    def test_investor_first_gains_0_91(self):
        self.check_investor_first(four_exit_game(), 0.91)

    def test_time_cost_with_founder_at_80_percent_gains_0_95(self):
        self.check_investor_first(four_exit_game(0.80, time_cost=0.01), 0.95)

    def test_time_cost_with_founder_at_90_percent_gains_0_71(self):
        self.check_investor_first(four_exit_game(0.90, time_cost=0.01), 0.71)

    def test_time_cost_with_founder_at_97_percent_gains_0_01(self):
        self.check_investor_first(four_exit_game(0.97, time_cost=0.01), 0.01)

    def test_founder_first_accepts_at_once_for_0_00(self):
        game = four_exit_game()
        best = game.best(start(investor_first=False))
        self.assertEqual(best.move, ACCEPT)
        self.assertEqual(best.investor - game.payouts(BASE_TERMS)[0], 0)


class TestFullGame(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.games = {(s, situation): scenario_game(s, situation) for s in SCENARIOS for situation in SITUATIONS}
        for game in cls.games.values():
            game.best(start(investor_first=True))

    def test_settings(self):
        settings = load_settings()
        self.assertEqual(settings["investor_walk_away_share"], 0.90)
        shares = {k: v["walk_away_share"] for k, v in settings["founder_situations"].items()}
        self.assertEqual(shares, {"out_of_cash": 0.80, "normal": 0.90, "other_offer": 0.97})
        self.assertEqual(settings["default_situation"], "normal")
        self.assertEqual(settings["time_cost_per_change"], 0.01)
        self.assertEqual(settings["turn_cap"], 20)
        tolerances = {k: v["tolerance"] for k, v in settings["engine_levels"].items()}
        self.assertEqual(tolerances, {"flexible": 500_000, "firm": 200_000, "stubborn": 0})

    def test_saved_average_exits_match_a_fresh_calculation(self):
        for scenario, saved in load_average_exits().items():
            self.assertAlmostEqual(saved, fmean(simulate_exits(scenario)), places=1)

    def test_both_payouts_add_up_to_the_average_exit(self):
        for (scenario, _), game in self.games.items():
            for terms in all_terms():
                investor, founders = game.payouts(terms)
                self.assertAlmostEqual(investor + founders, load_average_exits()[scenario], places=1)

    def test_each_change_lowers_both_payouts_by_1_percent(self):
        for game in self.games.values():
            for terms in all_terms():
                for changes in range(13):
                    for now, before in zip(game.payouts(terms, changes), game.payouts(terms)):
                        self.assertAlmostEqual(now, before * (100 - changes) / 100, places=1)

    def test_accepting_later_includes_the_time_cost(self):
        game = self.games["normal", "normal"]
        state = play(play(start(), (0, 7_000_000)), (0, 9_000_000))
        accept = next(option for option in game.rank(state) if option.move == ACCEPT)
        investor, founders = game.payouts(state.terms)
        self.assertAlmostEqual(accept.investor, 0.98 * investor, places=1)
        self.assertAlmostEqual(accept.founders, 0.98 * founders, places=1)

    def test_walk_away_values_depend_on_the_situation_and_not_on_time(self):
        shares = {"out_of_cash": 0.80, "normal": 0.90, "other_offer": 0.97}
        for (_, situation), game in self.games.items():
            investor, founders = game.payouts(BASE_TERMS)
            self.assertAlmostEqual(game.walk_away[0], 0.90 * investor, places=1)
            self.assertAlmostEqual(game.walk_away[1], shares[situation] * founders, places=1)
            for state in list(game.saved)[::500]:
                walk = next(option for option in game.rank(state) if option.move == WALK)
                self.assertEqual((walk.investor, walk.founders), game.walk_away)

    def test_every_position_lets_you_accept_or_walk_away(self):
        for game in self.games.values():
            for state in game.saved:
                moves = {option.move for option in game.rank(state)}
                self.assertLessEqual({ACCEPT, WALK}, moves)

    def test_no_game_can_last_longer_than_13_turns(self):
        # 12 changes at most, then one side accepts or walks away.
        for game in self.games.values():
            changes = {sum(len(values) - 1 for values in state.used) for state in game.saved}
            self.assertLessEqual(max(changes), 12)

    def test_with_no_changes_left_the_player_must_accept_or_walk_away(self):
        everything = tuple(frozenset(values) for values in OPTIONS)
        for game in self.games.values():
            for investor_turn in (True, False):
                state = start(investor_turn)._replace(used=everything)
                self.assertEqual({option.move for option in game.rank(state)}, {ACCEPT, WALK})

    def test_saved_results_match_solving_without_saving(self):
        checked = 0
        for game in self.games.values():
            late = [s for s in game.saved if sum(len(values) - 1 for values in s.used) == 7]
            for state in late[::120]:
                best = game.best(state)
                investor, founders, move = without_saving(game, state)
                self.assertEqual((best.investor, best.founders, best.move), (investor, founders, move))
                checked += 1
        self.assertGreater(checked, 300)

    def test_founders_protect_their_own_payout_instead_of_hurting_the_investor(self):
        game = self.games["normal", "normal"]
        state = play(start(), (2, "cap_5x"))
        # Walking away would leave the investor with less, but it costs the founders more.
        self.assertLess(game.walk_away[0], game.payouts(state.terms, changes=1)[0])
        self.assertEqual(game.best(state).move, ACCEPT)

    def test_a_side_walks_away_from_a_deal_worth_less_than_leaving(self):
        # The investor's base payout is 100, so leaving is worth 90 and this deal only 80.
        game = made_up_game({BASE_TERMS: 100}, others=80)
        self.assertEqual(game.best(after_price_rise()).move, WALK)

    def test_ties_go_to_accept_then_walk_away_then_a_change(self):
        state = after_price_rise()
        # Accepting and walking away are both worth 90.
        game = made_up_game({BASE_TERMS: 100, state.terms: 90}, others=80)
        self.assertEqual([option.move for option in game.rank(state)[:2]], [ACCEPT, WALK])
        # Now walking away and changing the price to $9M are both worth 90.
        game = made_up_game({BASE_TERMS: 100, (9_000_000, 1.0, "none"): 90}, others=80)
        ranked = game.rank(state)
        self.assertEqual([option.move for option in ranked[:2]], [WALK, (0, 9_000_000)])
        self.assertEqual(ranked[0].investor, ranked[1].investor)


if __name__ == "__main__":
    unittest.main()
