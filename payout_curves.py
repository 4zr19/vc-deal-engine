"""Chart data: what one change to the base deal pays the investor at each exit.

Run with: python payout_curves.py
"""

import json
from pathlib import Path

from payout import Deal, investor_payout

CURVES_FILE = Path(__file__).parent / "docs" / "payout_curves.json"

MILLION = 1_000_000
# Exits from $0 to $50M in steps of $0.5M. Every bend in the lines falls on a step.
EXITS = [step / 2 for step in range(101)]

CHANGES = {
    "price": Deal(pre_money=6_000_000),
    "participation": Deal(participating=True),
    "preference": Deal(preference_multiple=2.0),
}


def build_curves():
    """Return the base payout and the extra payout from each change, in $ millions."""
    base = [investor_payout(Deal(), exit_value * MILLION) / MILLION for exit_value in EXITS]
    extra = {
        name: [
            round(investor_payout(deal, exit_value * MILLION) / MILLION - base_payout, 6)
            for exit_value, base_payout in zip(EXITS, base)
        ]
        for name, deal in CHANGES.items()
    }
    return {"exits": EXITS, "base": [round(payout, 6) for payout in base], "extra": extra}


if __name__ == "__main__":
    CURVES_FILE.write_text(json.dumps(build_curves()) + "\n", encoding="utf-8")
    print(f"Saved {CURVES_FILE.name}")
