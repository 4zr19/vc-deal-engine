"""Prints every number used in the memo. Run with: python memo_numbers.py"""

from deal_table import BASE_TERMS, load_scores, make_deal, print_single_changes
from engine import Search, describe, scenario_scores, start
from payout import investor_payout
from simulator import SCENARIOS, simulate_exits

MILLION = 1_000_000
BASE = make_deal(*BASE_TERMS)
CHANGES = {
    "pre-money $6M": make_deal(6_000_000, 1.0, "none"),
    "preference 2x": make_deal(8_000_000, 2.0, "none"),
    "2x cap": make_deal(8_000_000, 1.0, "cap_2x"),
    "3x cap": make_deal(8_000_000, 1.0, "cap_3x"),
    "5x cap": make_deal(8_000_000, 1.0, "cap_5x"),
    "uncapped": make_deal(8_000_000, 1.0, "uncapped"),
}


def print_gains_by_exit():
    """What one change adds to the investor's payout at a single, known exit."""
    print("\n2. Extra investor payout at one exit value, in $ millions")
    print(f"{'Exit':>8} {'Base pays':>10}" + "".join(f"{name:>15}" for name in CHANGES))
    for millions in (1, 2, 5, 10, 15, 20, 30, 50, 100, 500):
        exit_value = millions * MILLION
        base = investor_payout(BASE, exit_value)
        gains = (investor_payout(deal, exit_value) - base for deal in CHANGES.values())
        print(
            f"{f'${millions}M':>8} {base / MILLION:>10.2f}"
            + "".join(f"{gain / MILLION:>+15.2f}" for gain in gains)
        )


def print_exit_shares():
    """How often exits land where the preference matters, and where gains come from."""
    print("\n3. Where the gains come from")
    for scenario in SCENARIOS:
        exits = simulate_exits(scenario)
        below = sum(e <= 2 * MILLION for e in exits) / len(exits)
        zone = sum(2 * MILLION < e < 20 * MILLION for e in exits) / len(exits)
        print(f"{scenario}: {below:.1%} of exits at or below $2M, {zone:.1%} between $2M and $20M")
        for name in ("pre-money $6M", "uncapped", "preference 2x"):
            gains = [investor_payout(CHANGES[name], e) - investor_payout(BASE, e) for e in exits]
            large = sum(gain for gain, e in zip(gains, exits) if e > 100 * MILLION)
            print(f"   {name}: {large / sum(gains):.0%} of its value comes from exits above $100M")


def print_best_moves():
    """The engine's top moves from the base deal."""
    print("\n4. Best opening moves (score compared with the base deal, in $ millions)")
    for investor_first in (True, False):
        print("Investor first" if investor_first else "Founders first")
        for depth in (1, 3, 5):
            for scenario in SCENARIOS:
                scores = scenario_scores(scenario)
                top = Search(scores).rank_moves(start(investor_first), depth)[:4]
                text = ", ".join(
                    f"{describe(move)} {(score - scores[BASE_TERMS]) / MILLION:+.3f}"
                    for score, move, _ in top
                )
                print(f"   depth {depth} {scenario:<12} {text}")


if __name__ == "__main__":
    print("1. ", end="")
    print_single_changes(load_scores())
    print_gains_by_exit()
    print_exit_shares()
    print_best_moves()
