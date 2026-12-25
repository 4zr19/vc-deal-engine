"""Practice engine: solve the whole negotiation by working backward from the end.

RULES
- On your turn, change ONE term, accept the current deal, or walk away.
- One acceptance signs the deal. Both sides then get their average payout from it.
- Every term change lowers both sides' payouts from the final deal by 1%. Two
  changes cost 2%, three cost 3%, and so on.
- If either side walks away, each side gets its own walk-away value instead. It is
  a share of that side's base-deal payout, and time doesn't lower it. The founders'
  share depends on their situation.
- A term can never return to a value it already had, so changes run out. A change
  must also help the side making it. Both rules come from engine.py.

Each side wants the highest payout FOR ITSELF. Walking away can leave both sides
worse off, so hurting the other side is not the same as helping yourself.

The shares and the 1% are game assumptions, kept in docs/practice_config.json.
The Analysis tab uses engine.py instead, which looks a few turns ahead.
"""

import json
from math import floor
from pathlib import Path
from typing import NamedTuple

from deal_table import BASE_TERMS, load_average_exits
from engine import ACCEPT, describe, legal_moves, play, scenario_scores, start
from simulator import SCENARIOS

WALK = "walk"
SETTINGS_FILE = Path(__file__).parent / "docs" / "practice_config.json"


class Option(NamedTuple):
    """One legal move, and what both sides end up with if they then play their best."""

    move: object  # ACCEPT, WALK, or (term position, new value)
    investor: float
    founders: float

    def payout_of(self, investor_side):
        return self.investor if investor_side else self.founders


def load_settings():
    """Read the Practice settings that Python and the website share."""
    return json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))


def changes_made(state):
    """Count the term changes so far. Each one uses up a value, and three start used."""
    return sum(len(values) for values in state.used) - len(state.used)


def to_cents(dollars):
    """Round to the cent, exactly as the website does, so that ties are real ties."""
    return floor(dollars * 100 + 0.5) / 100


class FullGame:
    """Solves every position that can follow from a starting position."""

    def __init__(self, scores, average_exit, walk_away_share, time_cost):
        self.scores = scores
        self.average_exit = average_exit
        self.time_cost = time_cost  # the share of the payouts lost with each change
        investor, founders = self.payouts(BASE_TERMS)
        self.walk_away = (
            to_cents(investor * walk_away_share["investor"]),
            to_cents(founders * walk_away_share["founders"]),
        )
        self.saved = {}  # position: its best option

    def payouts(self, terms, changes=0):
        """Return (investor, founders) if this deal is signed after some changes."""
        kept = 1 - self.time_cost * changes
        score = self.scores[terms]
        return to_cents(score * kept), to_cents((self.average_exit - score) * kept)

    def rank(self, state):
        """List every legal move, best first for the side to play.

        Ties keep this order: accept, walk away, then changes.
        """
        options = [
            Option(ACCEPT, *self.payouts(state.terms, changes_made(state))),
            Option(WALK, *self.walk_away),
        ]
        for move in legal_moves(state, self.scores):
            if move != ACCEPT:
                _, investor, founders = self.best(play(state, move))
                options.append(Option(move, investor, founders))
        return sorted(options, key=lambda option: -option.payout_of(state.investor_turn))

    def best(self, state):
        """Return the best option, solving each position only once."""
        if state not in self.saved:
            self.saved[state] = self.rank(state)[0]
        return self.saved[state]

    def best_line(self, state):
        """Follow best play to the end. Returns the list of best options taken."""
        line = [self.best(state)]
        while line[-1].move not in (ACCEPT, WALK):
            state = play(state, line[-1].move)
            line.append(self.best(state))
        return line


def scenario_game(scenario, situation=None):
    """Set up the game for one exit scenario and founder situation, with the saved settings."""
    settings = load_settings()
    founder = settings["founder_situations"][situation or settings["default_situation"]]
    shares = {
        "investor": settings["investor_walk_away_share"],
        "founders": founder["walk_away_share"],
    }
    average_exit = load_average_exits()[scenario]
    return FullGame(
        scenario_scores(scenario), average_exit, shares, settings["time_cost_per_change"]
    )


if __name__ == "__main__":
    print("Best play in Practice, compared with the base deal, in $ millions")
    for scenario in SCENARIOS:
        for situation, details in load_settings()["founder_situations"].items():
            game = scenario_game(scenario, situation)
            base = game.payouts(BASE_TERMS)
            line = game.best_line(start(investor_first=True))
            investor, founders = line[-1].investor - base[0], line[-1].founders - base[1]
            print(
                f"{scenario}, founder {details['name'].lower()}: "
                f"investor {investor / 1e6:+.2f}, founders {founders / 1e6:+.2f}"
            )
            for turn, option in enumerate(line):
                side = "founders" if turn % 2 else "investor"
                print(f"  {side}: {'walk away' if option.move == WALK else describe(option.move)}")
