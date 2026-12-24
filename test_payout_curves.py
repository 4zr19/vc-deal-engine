"""Tests for the website's chart data. Run with: python -m unittest -v"""

import json
import unittest

from payout_curves import CURVES_FILE, build_curves


class TestPayoutCurves(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.saved = json.loads(CURVES_FILE.read_text(encoding="utf-8"))

    def extra_at(self, name, exit_value):
        return self.saved["extra"][name][self.saved["exits"].index(exit_value)]

    def test_saved_file_matches_the_calculator(self):
        self.assertEqual(self.saved, build_curves())

    def test_values_worked_out_by_hand(self):
        # $10M exit: the base deal pays $2M. A 2x preference pays $4M, participation
        # pays $2M + 20% of $8M = $3.6M, and 25% ownership pays $2.5M.
        self.assertAlmostEqual(self.extra_at("preference", 10), 2.0)
        self.assertAlmostEqual(self.extra_at("participation", 10), 1.6)
        self.assertAlmostEqual(self.extra_at("price", 10), 0.5)

    def test_website_claims_about_which_change_adds_most(self):
        # The page says: 2x preference up to $12M, participation to $32M, then lower price.
        # Up to $2M the investor already takes everything, so all three add nothing.
        for exit_value in self.saved["exits"]:
            extras = {name: self.extra_at(name, exit_value) for name in self.saved["extra"]}
            leaders = {name for name, extra in extras.items() if max(extras.values()) - extra < 1e-6}
            if exit_value <= 2:
                expected = {"preference", "participation", "price"}
            elif exit_value < 12:
                expected = {"preference"}
            elif exit_value == 12:
                expected = {"preference", "participation"}
            elif exit_value < 32:
                expected = {"participation"}
            elif exit_value == 32:
                expected = {"participation", "price"}
            else:
                expected = {"price"}
            self.assertEqual(leaders, expected, exit_value)


if __name__ == "__main__":
    unittest.main()
