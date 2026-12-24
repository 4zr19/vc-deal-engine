"""Tests for the negotiation engine. Run with: python -m unittest -v"""

import unittest

from engine import ACCEPT, OPTIONS, Search, legal_moves, play, scenario_scores, start
from simulator import SCENARIOS

DEPTHS = (1, 2, 3, 4, 5)


class TestRules(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scores = scenario_scores("normal")

    def test_first_turn_moves(self):
        # Investor: 2 lower pre-moneys, 4 preferences, 4 participation types, accept.
        self.assertEqual(len(legal_moves(start(True), self.scores)), 11)
        # Founders: only the 2 higher pre-moneys help them, plus accept.
        self.assertEqual(
            set(legal_moves(start(False), self.scores)), {(0, 9_000_000), (0, 10_000_000), ACCEPT}
        )

    def test_changes_always_help_the_side_making_them(self):
        for scenario in SCENARIOS:
            scores = scenario_scores(scenario)
            for terms in scores:
                for investor_turn in (True, False):
                    state = start(investor_turn, terms)
                    for move in legal_moves(state, scores):
                        if move != ACCEPT:
                            gain = scores[play(state, move).terms] - scores[terms]
                            self.assertGreater(gain if investor_turn else -gain, 0)

    def test_a_term_can_never_return_to_a_used_value(self):
        state = play(start(), (0, 6_000_000))
        state = play(state, (0, 9_000_000))
        pre_money_moves = {m[1] for m in legal_moves(state, self.scores) if m != ACCEPT and m[0] == 0}
        # $8M was the start, $6M and $9M were played, and $10M would hurt the investor.
        self.assertEqual(pre_money_moves, {7_000_000})

    def test_turns_alternate(self):
        self.assertFalse(play(start(investor_first=True), (0, 6_000_000)).investor_turn)
        self.assertTrue(play(start(investor_first=False), ACCEPT).investor_turn)

    def test_deal_is_signed_only_when_both_accept_in_a_row(self):
        one = play(start(), ACCEPT)
        self.assertFalse(one.signed)
        both = play(one, ACCEPT)
        self.assertTrue(both.signed)
        self.assertEqual(legal_moves(both, self.scores), [])
        # A change in between cancels the earlier acceptance.
        changed = play(play(one, (0, 9_000_000)), ACCEPT)
        self.assertFalse(changed.signed)

    def test_deal_is_signed_when_no_changes_are_left(self):
        state = start()
        for position, options in enumerate(OPTIONS):
            for value in options:
                if value not in state.used[position]:
                    self.assertNotEqual(legal_moves(state, self.scores), [])
                    state = play(state, (position, value))
        self.assertEqual(legal_moves(state, self.scores), [])


class TestSearch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        """Run brute force once for every scenario, first mover and depth."""
        cls.scores = {scenario: scenario_scores(scenario) for scenario in SCENARIOS}
        cls.brute = {}
        for scenario in SCENARIOS:
            for investor_first in (True, False):
                for depth in DEPTHS:
                    search = Search(cls.scores[scenario])
                    score, _ = search.brute_force(start(investor_first), depth)
                    cls.brute[scenario, investor_first, depth] = (score, search.nodes)

    def test_depth_1_picks_the_best_single_change(self):
        for scenario, scores in self.scores.items():
            for investor_first, best in ((True, max), (False, min)):
                state = start(investor_first)
                after = [scores[play(state, move).terms] for move in legal_moves(state, scores)]
                self.assertEqual(self.brute[scenario, investor_first, 1][0], best(after))

    def test_alpha_beta_matches_brute_force(self):
        for (scenario, investor_first, depth), (expected, brute_nodes) in self.brute.items():
            with self.subTest(scenario=scenario, investor_first=investor_first, depth=depth):
                search = Search(self.scores[scenario])
                score, _ = search.alpha_beta(start(investor_first), depth)
                self.assertEqual(score, expected)
                self.assertLessEqual(search.nodes, brute_nodes)

    def test_iterative_deepening_with_memory_matches_brute_force(self):
        for (scenario, investor_first, depth), (expected, _) in self.brute.items():
            with self.subTest(scenario=scenario, investor_first=investor_first, depth=depth):
                search = Search(self.scores[scenario])
                score, _ = search.iterative_deepening(start(investor_first), depth)
                self.assertEqual(score, expected)


if __name__ == "__main__":
    unittest.main()
