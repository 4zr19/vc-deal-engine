"""Tests for the exit simulator. Run with: python -m unittest -v"""

import unittest
from statistics import fmean, median

from payout import Deal, investor_payout
from simulator import SCENARIOS, TOP_HIGHEST_EXIT, simulate_exits, summarize

MILLION = 1_000_000
BASE = Deal()

# Share of financings by return: below 1x, 1-3x, 3-5x, 5-10x, 10-20x, over 20x.
# "normal" is the published chart. The other two are our assumptions.
EXPECTED_SHARES = {
    "pessimistic": (0.815, 0.126, 0.03, 0.021, 0.006, 0.002),
    "normal": (0.64, 0.18, 0.06, 0.07, 0.03, 0.02),
    "optimistic": (0.465, 0.216, 0.09, 0.119, 0.06, 0.05),
}
RETURN_RANGES = ((0, 1), (1, 3), (3, 5), (5, 10), (10, 20), (20, float("inf")))

# Average multiples worked out with formulas instead of random numbers, each with
# an allowed gap of four standard errors (the normal luck of random sampling).
EXPECTED_AVERAGES = {
    "pessimistic": (0.787, 0.050),
    "normal": (2.624, 0.146),
    "optimistic": (5.178, 0.225),
}


class TestSimulator(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.exits = {scenario: simulate_exits(scenario) for scenario in SCENARIOS}

    def test_same_seed_gives_same_exits(self):
        self.assertEqual(simulate_exits("normal", 1000), simulate_exits("normal", 1000))
        self.assertNotEqual(
            simulate_exits("normal", 1000, seed=1), simulate_exits("normal", 1000, seed=2)
        )

    def test_exits_stay_in_bounds(self):
        for scenario, exits in self.exits.items():
            with self.subTest(scenario=scenario):
                self.assertEqual(len(exits), 100_000)
                self.assertGreaterEqual(min(exits), 0)
                self.assertLessEqual(max(exits), TOP_HIGHEST_EXIT * 1.000001)

    def test_base_deal_reproduces_the_return_shares(self):
        for scenario, shares in EXPECTED_SHARES.items():
            multiples = [investor_payout(BASE, e) / BASE.investment for e in self.exits[scenario]]
            for (low, high), expected in zip(RETURN_RANGES, shares, strict=True):
                with self.subTest(scenario=scenario, low=low):
                    actual = sum(low <= m < high for m in multiples) / len(multiples)
                    self.assertAlmostEqual(actual, expected, delta=0.007)

    def test_average_multiples_match_the_formulas(self):
        for scenario, (expected, allowed_gap) in EXPECTED_AVERAGES.items():
            with self.subTest(scenario=scenario):
                actual = summarize(BASE, self.exits[scenario])["average_multiple"]
                self.assertAlmostEqual(actual, expected, delta=allowed_gap)

    def test_losing_deals_match_angellist(self):
        # AngelList: money-losing deals lose 81% on average and 100% at the median.
        losers = [e / (2 * MILLION) for e in self.exits["normal"] if e < 2 * MILLION]
        self.assertAlmostEqual(fmean(losers), 0.19, delta=0.01)
        self.assertEqual(median(losers), 0)

    def test_summary_on_a_small_example(self):
        # Base deal payouts are $1M, $2M, $2M and $10M: an average of $3.75M.
        # Only the $1M payout is a loss. Getting exactly $2M back is not a loss.
        result = summarize(BASE, [1 * MILLION, 5 * MILLION, 10 * MILLION, 50 * MILLION])
        self.assertAlmostEqual(result["average_payout"], 3.75 * MILLION, places=2)
        self.assertAlmostEqual(result["average_multiple"], 1.875)
        self.assertEqual(result["chance_of_loss"], 0.25)


if __name__ == "__main__":
    unittest.main()
