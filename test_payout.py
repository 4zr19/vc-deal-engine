"""Tests for the payout calculator. Run with: python -m unittest -v"""

import unittest

from payout import Deal, founder_payout, investor_payout

MILLION = 1_000_000
EXITS = (1 * MILLION, 5 * MILLION, 10 * MILLION, 50 * MILLION)

BASE = Deal()
TWO_X = Deal(preference_multiple=2.0)
UNCAPPED = Deal(participating=True)
CAPPED_3X = Deal(participating=True, cap_multiple=3.0)


class TestPlanPayouts(unittest.TestCase):
    """The expected payouts set before the calculator was written. Never edit these to make a test pass."""

    def check(self, deal, expected_millions):
        for exit_value, expected in zip(EXITS, expected_millions, strict=True):
            with self.subTest(exit_value=exit_value):
                self.assertAlmostEqual(
                    investor_payout(deal, exit_value), expected * MILLION, places=2
                )

    def test_a_base_deal(self):
        self.check(BASE, (1, 2, 2, 10))

    def test_b_2x_non_participating(self):
        self.check(TWO_X, (1, 4, 4, 10))

    def test_c_1x_uncapped_participating(self):
        self.check(UNCAPPED, (1, 2.6, 3.6, 11.6))


class TestRules(unittest.TestCase):
    def test_base_deal_terms(self):
        self.assertEqual(BASE.post_money, 10 * MILLION)
        self.assertAlmostEqual(BASE.ownership_share, 0.20)

    def test_payouts_add_up_and_stay_in_bounds(self):
        for deal in (BASE, TWO_X, UNCAPPED, CAPPED_3X):
            for exit_value in (0, *EXITS):
                with self.subTest(deal=deal, exit_value=exit_value):
                    investor = investor_payout(deal, exit_value)
                    founders = founder_payout(deal, exit_value)
                    self.assertAlmostEqual(investor + founders, exit_value, places=2)
                    self.assertGreaterEqual(investor, 0)
                    self.assertLessEqual(investor, exit_value)

    def test_cap_has_three_stages(self):
        # $10M exit: below the cap, so $2M + 20% of $8M = $3.6M.
        self.assertAlmostEqual(investor_payout(CAPPED_3X, 10 * MILLION), 3.6 * MILLION, places=2)
        # $25M exit: $2M + 20% of $23M = $6.6M, so the $6M cap applies.
        self.assertAlmostEqual(investor_payout(CAPPED_3X, 25 * MILLION), 6 * MILLION, places=2)
        # $50M exit: plain ownership pays $10M, which beats the $6M cap.
        self.assertAlmostEqual(investor_payout(CAPPED_3X, 50 * MILLION), 10 * MILLION, places=2)

    def test_impossible_inputs_are_rejected(self):
        bad_terms = (
            {"investment": 0},
            {"pre_money": 0},
            {"preference_multiple": -1},
            {"cap_multiple": 3.0},  # a cap without participation
            {"participating": True, "preference_multiple": 2.0, "cap_multiple": 1.0},
        )
        for terms in bad_terms:
            with self.subTest(terms=terms), self.assertRaises(ValueError):
                Deal(**terms)
        with self.assertRaises(ValueError):
            investor_payout(BASE, -1)


if __name__ == "__main__":
    unittest.main()
