"""Exit simulator: how does a deal perform across many possible company sales?

All money amounts are in dollars.

SOURCES
[1] Correlation Ventures, 27,878 US financings in companies that exited or shut
    down in 2009-2018. Chart published by Seth Levine:
    https://sethlevine.com/archives/2019/09/the-markets-are-great-but-venture-outcomes-havent-changed-much.html
[2] AngelList, money-losing deals (average loss 81%, median loss 100%):
    https://www.angellist.com/blog/failed-startup-investment-return
[3] AngelList, power law for winning deals (alpha of about 2.3):
    https://www.angellist.com/blog/what-angellist-data-says-about-power-law-returns-in-venture-capital
[4] Farina et al., who limit maximum returns to between 50x and 1,000x:
    https://arxiv.org/html/2303.11013

ASSUMPTIONS THAT ARE OURS, NOT PUBLISHED
- The pessimistic and optimistic shares. They change the MIX of wins: huge exits
  become much rarer or much more common, while small wins change less. They are
  loosely guided by weak and strong years in the yearly chart in [1].
- How exits are spread inside each range (smaller exits are more likely).
- The $5B maximum exit, which is a 500x return on the base deal.
- Exits are chosen so that the BASE DEAL reproduces the published returns.
"""

import random
from statistics import fmean

from payout import Deal, investor_payout

MILLION = 1_000_000
SEED = 42
NUMBER_OF_EXITS = 100_000

# The exit values that give the base deal each range of returns. (A 1x return
# needs a $2M exit because of the preference; above that, 3x needs $30M.)
WINNING_RANGES = (
    # lowest exit, highest exit
    (2 * MILLION, 30 * MILLION),  # 1-3x
    (30 * MILLION, 50 * MILLION),  # 3-5x
    (50 * MILLION, 100 * MILLION),  # 5-10x
    (100 * MILLION, 200 * MILLION),  # 10-20x
)
TOP_LOWEST_EXIT = 200 * MILLION  # over 20x
TOP_HIGHEST_EXIT = 5_000 * MILLION
POWER_LAW_ALPHA = 2.3  # [3]

# Share of companies in each range. The rest return less than 1x: exits below $2M.
SCENARIOS = {
    # 1-3x, 3-5x, 5-10x, 10-20x, over 20x
    "pessimistic": (0.126, 0.03, 0.021, 0.006, 0.002),  # our assumption
    "normal": (0.18, 0.06, 0.07, 0.03, 0.02),  # published [1]
    "optimistic": (0.216, 0.09, 0.119, 0.06, 0.05),  # our assumption
}

LOSING_HIGHEST_EXIT = 2 * MILLION
SHARE_OF_LOSERS_WORTH_ZERO = 0.62  # gives an average loss of 81% [2]


def random_losing_exit(rng):
    """Most losing companies are worth nothing; the rest sell for under $2M."""
    if rng.random() < SHARE_OF_LOSERS_WORTH_ZERO:
        return 0.0
    return rng.random() * LOSING_HIGHEST_EXIT


def random_exit_between(rng, lowest, highest):
    """Pick an exit in a range, with smaller exits more likely (log-uniform)."""
    return lowest * (highest / lowest) ** rng.random()


def random_top_exit(rng):
    """Pick a huge exit from a power law that stops at the highest exit."""
    power = POWER_LAW_ALPHA - 1
    chance_above_highest = (TOP_LOWEST_EXIT / TOP_HIGHEST_EXIT) ** power
    u = rng.random() * (1 - chance_above_highest)
    return TOP_LOWEST_EXIT * (1 - u) ** (-1 / power)


def simulate_exits(scenario, count=NUMBER_OF_EXITS, seed=SEED):
    """Return a list of random exit values. The same seed gives the same list."""
    rng = random.Random(seed)
    *range_shares, top_share = SCENARIOS[scenario]
    exits = []
    for _ in range(count):
        # Use one random number to choose which range this company lands in.
        remaining = rng.random()

        if remaining < top_share:
            exits.append(random_top_exit(rng))
            continue
        remaining -= top_share

        for share, (lowest, highest) in zip(range_shares, WINNING_RANGES):
            if remaining < share:
                exits.append(random_exit_between(rng, lowest, highest))
                break
            remaining -= share
        else:  # no winning range was chosen
            exits.append(random_losing_exit(rng))
    return exits


def summarize(deal, exits):
    """Return the average payout, average multiple and chance of losing money."""
    payouts = [investor_payout(deal, exit_value) for exit_value in exits]
    average_payout = fmean(payouts)
    losses = sum(payout < deal.investment for payout in payouts)
    return {
        "average_payout": average_payout,
        "average_multiple": average_payout / deal.investment,
        "chance_of_loss": losses / len(payouts),
    }


if __name__ == "__main__":
    # Change the terms here to try a different deal.
    deal = Deal()

    print(deal)
    print(f"{NUMBER_OF_EXITS:,} simulated exits per scenario, seed {SEED}")
    print(f"{'Scenario':<12} {'Avg payout':>12} {'Avg multiple':>13} {'Chance of loss':>15}")
    for scenario in SCENARIOS:
        result = summarize(deal, simulate_exits(scenario))
        print(
            f"{scenario:<12} {result['average_payout']:>12,.0f}"
            f" {result['average_multiple']:>12.2f}x {result['chance_of_loss']:>15.1%}"
        )
