"""Deal table: score all 125 deals under each exit scenario and save to JSON.

A deal's score is the investor's average payout in dollars. Within a scenario,
every deal is scored on the exact same list of simulated exits. The average exit
is saved too, because the founders receive whatever the investor does not.
"""

import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from statistics import fmean

from payout import Deal
from simulator import NUMBER_OF_EXITS, SCENARIOS, SEED, simulate_exits, summarize

# Saved inside the website folder so that the site and Python share one file.
SCORES_FILE = Path(__file__).parent / "docs" / "deal_scores.json"

# Each list runs from best for the founders to best for the investor.
PRE_MONEY = (10_000_000, 9_000_000, 8_000_000, 7_000_000, 6_000_000)
PREFERENCE = (1.0, 1.25, 1.5, 1.75, 2.0)
PARTICIPATION = ("none", "cap_2x", "cap_3x", "cap_5x", "uncapped")

BASE_TERMS = (8_000_000, 1.0, "none")

CAPS = {"cap_2x": 2.0, "cap_3x": 3.0, "cap_5x": 5.0}


def make_deal(pre_money, preference, participation):
    """Turn the three negotiable terms into a Deal."""
    return Deal(
        pre_money=pre_money,
        preference_multiple=preference,
        participating=participation != "none",
        cap_multiple=CAPS.get(participation),  # None when there is no cap
    )


def all_terms():
    """Return all 125 combinations of the three terms."""
    return [
        (pre_money, preference, participation)
        for pre_money in PRE_MONEY
        for preference in PREFERENCE
        for participation in PARTICIPATION
    ]


def score_scenario(scenario):
    """Return the average exit, then the scores of all 125 deals, for one scenario."""
    exits = simulate_exits(scenario)
    scores = [
        round(summarize(make_deal(*terms), exits)["average_payout"], 2) for terms in all_terms()
    ]
    return round(fmean(exits), 2), scores


def build_table():
    """Score every deal under every scenario, running the scenarios side by side."""
    with ProcessPoolExecutor(max_workers=len(SCENARIOS)) as pool:
        results = dict(zip(SCENARIOS, pool.map(score_scenario, SCENARIOS)))
    deals = [
        {
            "pre_money": pre_money,
            "preference": preference,
            "participation": participation,
            "scores": {scenario: results[scenario][1][row] for scenario in SCENARIOS},
        }
        for row, (pre_money, preference, participation) in enumerate(all_terms())
    ]
    return {
        "score_meaning": "investor's average payout in dollars",
        "investment": Deal().investment,
        "exits_per_scenario": NUMBER_OF_EXITS,
        "seed": SEED,
        "average_exit": {scenario: results[scenario][0] for scenario in SCENARIOS},
        "deals": deals,
    }


def load_scores():
    """Read the saved file as {(pre_money, preference, participation): scores}."""
    table = json.loads(SCORES_FILE.read_text(encoding="utf-8"))
    return {
        (d["pre_money"], d["preference"], d["participation"]): d["scores"] for d in table["deals"]
    }


def load_average_exits():
    """Read the average exit in dollars for each scenario."""
    return json.loads(SCORES_FILE.read_text(encoding="utf-8"))["average_exit"]


def print_single_changes(scores):
    """Show what changing one term of the base deal is worth, in $ millions."""
    base = scores[BASE_TERMS]
    print("Change from the base deal, in $ millions of average payout")
    print(f"{'One change':<24}" + "".join(f"{scenario:>13}" for scenario in SCENARIOS))
    for position, options in enumerate((PRE_MONEY, PREFERENCE, PARTICIPATION)):
        for option in options:
            if option == BASE_TERMS[position]:
                continue
            terms = list(BASE_TERMS)
            terms[position] = option
            if position == 0:
                label = f"pre-money ${option / 1e6:.0f}M"
            elif position == 1:
                label = f"preference {option}x"
            else:
                label = f"participation {option}"
            changes = (scores[tuple(terms)][s] - base[s] for s in SCENARIOS)
            print(f"{label:<24}" + "".join(f"{change / 1e6:>+13.2f}" for change in changes))


if __name__ == "__main__":
    print("Scoring 125 deals. This takes under a minute...")
    SCORES_FILE.write_text(json.dumps(build_table(), indent=1) + "\n", encoding="utf-8")
    print(f"Saved {SCORES_FILE.name}\n")
    print_single_changes(load_scores())
