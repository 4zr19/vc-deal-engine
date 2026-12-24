"""Tests for the saved deal table. Run with: python -m unittest -v"""

import unittest

from deal_table import (
    BASE_TERMS,
    PARTICIPATION,
    PRE_MONEY,
    PREFERENCE,
    all_terms,
    load_scores,
    make_deal,
)
from payout import Deal
from simulator import SCENARIOS, simulate_exits, summarize


class TestDealTable(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scores = load_scores()

    def test_has_all_125_deals_and_every_scenario(self):
        self.assertEqual(len(self.scores), 125)
        self.assertEqual(set(self.scores), set(all_terms()))
        for scores in self.scores.values():
            self.assertEqual(set(scores), set(SCENARIOS))

    def test_base_terms_are_the_base_deal(self):
        self.assertEqual(make_deal(*BASE_TERMS), Deal())

    def test_better_investor_terms_never_lower_the_score(self):
        comparisons = 0
        for terms in all_terms():
            for position, options in enumerate((PRE_MONEY, PREFERENCE, PARTICIPATION)):
                next_place = options.index(terms[position]) + 1
                if next_place == len(options):
                    continue  # already the best value for the investor
                better = list(terms)
                better[position] = options[next_place]
                for scenario in SCENARIOS:
                    with self.subTest(terms=terms, better=better, scenario=scenario):
                        self.assertGreaterEqual(
                            self.scores[tuple(better)][scenario], self.scores[terms][scenario]
                        )
                    comparisons += 1
        self.assertEqual(comparisons, 900)  # 3 terms x 100 steps x 3 scenarios

    def test_saved_scores_match_a_fresh_calculation(self):
        # Fails if the calculator or simulator changes but the file is not rebuilt.
        samples = (BASE_TERMS, (6_000_000, 2.0, "uncapped"), (10_000_000, 1.5, "cap_3x"))
        for scenario in SCENARIOS:
            exits = simulate_exits(scenario)
            for terms in samples:
                with self.subTest(terms=terms, scenario=scenario):
                    fresh = summarize(make_deal(*terms), exits)["average_payout"]
                    self.assertAlmostEqual(self.scores[terms][scenario], fresh, places=1)

    def test_2x_preference_with_2x_cap_equals_non_participating(self):
        for pre_money in PRE_MONEY:
            self.assertEqual(
                self.scores[(pre_money, 2.0, "cap_2x")], self.scores[(pre_money, 2.0, "none")]
            )


if __name__ == "__main__":
    unittest.main()
