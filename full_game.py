"""Practice engine: solve the whole negotiation by working backward from the end.

RULES
- On your turn, change ONE term, accept the current deal, or walk away.
- One acceptance signs the deal. Both sides then get their average payout from it.
- If either side walks away, each side gets its own walk-away value instead.
- A term can never return to a value it already had, so changes run out. A change
  must also help the side making it. Both rules come from engine.py.

Each side wants the highest payout FOR ITSELF. Walking away can leave both sides
worse off, so hurting the other side is not the same as helping yourself.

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


def to_cents(dollars):
    """Round to the cent, exactly as the website does, so that ties are real ties."""
    return floor(dollars * 100 + 0.5) / 100


class FullGame:
    """Solves every position that can follow from a starting position."""

    def __init__(self, scores, average_exit, walk_away_share):
        self.scores = scores
        self.payouts = {
            terms: (to_cents(score), to_cents(average_exit - score))
            for terms, score in scores.items()
        }
        investor, founders = self.payouts[BASE_TERMS]
        self.walk_away = (
            to_cents(investor * walk_away_share["investor"]),
            to_cents(founders * walk_away_share["founders"]),
        )
        self.saved = {}  # position: its best option

    def rank(self, state):
        """List every legal move, best first for the side to play.

        Ties keep this order: accept, walk away, then changes.
        """
        options = [
            Option(ACCEPT, *self.payouts[state.terms]),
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


def scenario_game(scenario):
    """Set up the game for one exit scenario with the saved settings."""
    shares = load_settings()["walk_away_share"]
    return FullGame(scenario_scores(scenario), load_average_exits()[scenario], shares)


if __name__ == "__main__":
    print("Best play in Practice, compared with the base deal, in $ millions")
    for scenario in SCENARIOS:
        game = scenario_game(scenario)
        base = game.payouts[BASE_TERMS]
        line = game.best_line(start(investor_first=True))
        investor, founders = line[-1].investor - base[0], line[-1].founders - base[1]
        print(f"{scenario}: investor {investor / 1e6:+.2f}, founders {founders / 1e6:+.2f}")
        for turn, option in enumerate(line):
            side = "founders" if turn % 2 else "investor"
            print(f"  {side}: {'walk away' if option.move == WALK else describe(option.move)}")
