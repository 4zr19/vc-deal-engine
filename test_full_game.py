"""Tests for the Practice engine. Run with: python -m unittest -v"""

import unittest
from statistics import fmean

from deal_table import BASE_TERMS, all_terms, load_average_exits, make_deal
from engine import ACCEPT, OPTIONS, legal_moves, play, start
from full_game import WALK, FullGame, load_settings, scenario_game
from payout import investor_payout
from simulator import SCENARIOS, simulate_exits

TEST_EXITS = (1_000_000, 5_000_000, 10_000_000, 50_000_000)
NINETY_PERCENT = {"investor": 0.9, "founders": 0.9}


def four_exit_game():
    """The small game used for the number checks: four exits, weighted equally."""
    scores = {
        terms: fmean(investor_payout(make_deal(*terms), exit_value) for exit_value in TEST_EXITS)
        for terms in all_terms()
    }
    return FullGame(scores, fmean(TEST_EXITS), NINETY_PERCENT)


def made_up_game(special_scores, others):
    """A game with invented scores, for checking one rule at a time."""
    scores = {terms: others for terms in all_terms()} | special_scores
    return FullGame(scores, 1000, NINETY_PERCENT)


def after_price_rise():
    """Investor to move at $10M pre-money. The base price of $8M is already used."""
    state = start(investor_first=True, terms=(10_000_000, 1.0, "none"))
    return state._replace(used=(frozenset([8_000_000, 10_000_000]), *state.used[1:]))


def without_saving(game, state):
    """Solve a position the slow way: no saved results, and its own tie-breaking."""
    side = 0 if state.investor_turn else 1
    best = (*game.payouts[state.terms], ACCEPT)
    if game.walk_away[side] > best[side]:
        best = (*game.walk_away, WALK)
    for move in legal_moves(state, game.scores):
        if move != ACCEPT:
            result = without_saving(game, play(state, move))
            if result[side] > best[side]:
                best = (*result[:2], move)
    return best


class TestNumberChecks(unittest.TestCase):
    def test_investor_first_gains_0_91(self):
        game = four_exit_game()
        gain = game.best(start(investor_first=True)).investor - game.payouts[BASE_TERMS][0]
        self.assertEqual(round(gain / 1e6, 2), 0.91)

    def test_founder_first_accepts_at_once_for_0_00(self):
        game = four_exit_game()
        best = game.best(start(investor_first=False))
        self.assertEqual(best.move, ACCEPT)
        self.assertEqual(best.investor - game.payouts[BASE_TERMS][0], 0)


class TestFullGame(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.games = {scenario: scenario_game(scenario) for scenario in SCENARIOS}
        for game in cls.games.values():
            game.best(start(investor_first=True))

    def test_settings(self):
        settings = load_settings()
        self.assertEqual(settings["walk_away_share"], NINETY_PERCENT)
        self.assertEqual(settings["turn_cap"], 20)
        tolerances = {k: v["tolerance"] for k, v in settings["engine_levels"].items()}
        self.assertEqual(tolerances, {"flexible": 500_000, "firm": 200_000, "stubborn": 0})

    def test_saved_average_exits_match_a_fresh_calculation(self):
        for scenario, saved in load_average_exits().items():
            self.assertAlmostEqual(saved, fmean(simulate_exits(scenario)), places=1)

    def test_both_payouts_add_up_to_the_average_exit(self):
        for scenario, game in self.games.items():
            for investor, founders in game.payouts.values():
                self.assertAlmostEqual(investor + founders, load_average_exits()[scenario], places=1)

    def test_walk_away_values_are_90_percent_of_the_base_deal(self):
        for game in self.games.values():
            for walk_away, base in zip(game.walk_away, game.payouts[BASE_TERMS]):
                self.assertAlmostEqual(walk_away, 0.9 * base, places=1)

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
            for state in late[::40]:
                best = game.best(state)
                investor, founders, move = without_saving(game, state)
                self.assertEqual((best.investor, best.founders, best.move), (investor, founders, move))
                checked += 1
        self.assertGreater(checked, 300)

    def test_founders_protect_their_own_payout_instead_of_hurting_the_investor(self):
        game = self.games["normal"]
        state = play(start(), (2, "cap_5x"))
        # Walking away would leave the investor with less, but it costs the founders more.
        self.assertLess(game.walk_away[0], game.payouts[state.terms][0])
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
