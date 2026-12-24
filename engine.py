"""Negotiation engine: search ahead for the best next move, like a chess engine.

The investor wants the highest score and the founders want the lowest. A score is
the investor's average payout in dollars, read from docs/deal_scores.json.

RULES
- On your turn, change ONE term to any allowed value, or accept the current deal.
- A change must help the side making it. Without this rule, the search would give
  a value away just to stop the other side from using it later.
- A term can never return to a value it already had, including its starting value.
- The deal is signed when both sides accept in a row, or when no changes are left.
- Search depth counts turns. Accepting uses up a turn, just like changing a term.
"""

from typing import NamedTuple

from deal_table import BASE_TERMS, PARTICIPATION, PRE_MONEY, PREFERENCE, load_scores
from simulator import SCENARIOS

ACCEPT = "accept"
OPTIONS = (PRE_MONEY, PREFERENCE, PARTICIPATION)


class State(NamedTuple):
    """Everything needed to continue a negotiation from this point."""

    terms: tuple  # (pre_money, preference, participation)
    used: tuple  # for each term, the set of values it has already had
    investor_turn: bool
    other_side_accepted: bool = False
    signed: bool = False


def start(investor_first=True, terms=BASE_TERMS):
    """Begin a negotiation. Starting values count as already used."""
    return State(terms, tuple(frozenset([value]) for value in terms), investor_first)


def scenario_scores(scenario):
    """Return {terms: score} for one exit scenario."""
    return {terms: scores[scenario] for terms, scores in load_scores().items()}


def legal_moves(state, scores):
    """List the legal moves. A change is written as (term position, new value)."""
    if state.signed:
        return []
    unused = [
        (position, value)
        for position, options in enumerate(OPTIONS)
        for value in options
        if value not in state.used[position]
    ]
    if not unused:
        return []  # nothing is left to change, so the current deal is signed

    def helps_the_mover(move):
        gain = scores[play(state, move).terms] - scores[state.terms]
        return gain > 0 if state.investor_turn else gain < 0

    return [*filter(helps_the_mover, unused), ACCEPT]


def play(state, move):
    """Return the new state after a move."""
    if move == ACCEPT:
        return state._replace(
            investor_turn=not state.investor_turn,
            other_side_accepted=True,
            signed=state.other_side_accepted,  # signed if the other side just accepted
        )
    position, value = move
    terms = list(state.terms)
    used = list(state.used)
    terms[position] = value
    used[position] = used[position] | {value}
    return State(tuple(terms), tuple(used), not state.investor_turn)


class Search:
    """Searches one scenario and counts how many positions it looks at."""

    def __init__(self, scores):
        self.scores = scores
        self.nodes = 0
        self.memory = {}  # (state, depth): (score, move, kind of score)
        self.best_so_far = {}  # state: best move found by a shallower search

    def brute_force(self, state, depth):
        """Try every possible line of play. Returns (score, best move)."""
        self.nodes += 1
        moves = legal_moves(state, self.scores) if depth > 0 else []
        if not moves:
            return self.scores[state.terms], None

        results = [(self.brute_force(play(state, move), depth - 1)[0], move) for move in moves]
        choose = max if state.investor_turn else min
        return choose(results, key=lambda result: result[0])

    def ordered_moves(self, state):
        """Put the most promising moves first, judged by the score right after each."""

        def score_after(move):
            return self.scores[play(state, move).terms]

        return sorted(legal_moves(state, self.scores), key=score_after, reverse=state.investor_turn)

    def alpha_beta(self, state, depth, alpha=float("-inf"), beta=float("inf")):
        """Find the same score as brute force, skipping lines that cannot matter.

        alpha is the score the investor can already guarantee elsewhere.
        beta is the score the founders can already guarantee elsewhere.
        """
        self.nodes += 1
        moves = self.ordered_moves(state) if depth > 0 else []
        if not moves:
            return self.scores[state.terms], None

        best_score, best_move = None, None
        for move in moves:
            score, _ = self.alpha_beta(play(state, move), depth - 1, alpha, beta)
            if state.investor_turn:
                if best_score is None or score > best_score:
                    best_score, best_move = score, move
                alpha = max(alpha, best_score)
            else:
                if best_score is None or score < best_score:
                    best_score, best_move = score, move
                beta = min(beta, best_score)
            if alpha >= beta:
                break  # the other side would never allow this line
        return best_score, best_move

    def alpha_beta_with_memory(self, state, depth, alpha=float("-inf"), beta=float("inf")):
        """Alpha-beta that remembers positions reached by a different order of moves.

        The memory is called a transposition table. When a line is cut short, we
        only know the score is "at least" or "at most" a number, so we save that too.
        """
        self.nodes += 1
        saved = self.memory.get((state, depth))
        if saved:
            score, move, kind = saved
            if (
                kind == "exact"
                or (kind == "at least" and score >= beta)
                or (kind == "at most" and score <= alpha)
            ):
                return score, move

        moves = self.ordered_moves(state) if depth > 0 else []
        if not moves:
            return self.scores[state.terms], None
        if state in self.best_so_far:
            # Try the best move from the shallower search first.
            moves.sort(key=lambda move: move != self.best_so_far[state])

        first_alpha, first_beta = alpha, beta
        best_score, best_move = None, None
        for move in moves:
            score, _ = self.alpha_beta_with_memory(play(state, move), depth - 1, alpha, beta)
            if state.investor_turn:
                if best_score is None or score > best_score:
                    best_score, best_move = score, move
                alpha = max(alpha, best_score)
            else:
                if best_score is None or score < best_score:
                    best_score, best_move = score, move
                beta = min(beta, best_score)
            if alpha >= beta:
                break

        if best_score <= first_alpha:
            kind = "at most"
        elif best_score >= first_beta:
            kind = "at least"
        else:
            kind = "exact"
        self.memory[state, depth] = (best_score, best_move, kind)
        self.best_so_far[state] = best_move
        return best_score, best_move

    def iterative_deepening(self, state, depth):
        """Search depth 1, then 2, and so on, reusing what was learned each time."""
        result = self.scores[state.terms], None
        for current_depth in range(1, depth + 1):
            result = self.alpha_beta_with_memory(state, current_depth)
        return result

    def rank_moves(self, state, depth):
        """List every legal move as (score, move, expected reply), best move first."""
        results = []
        for move in self.ordered_moves(state):
            score, reply = self.alpha_beta(play(state, move), depth - 1)
            results.append((score, move, reply))
        return sorted(results, key=lambda result: result[0], reverse=state.investor_turn)


def describe(move):
    """Write a move in plain words."""
    if move is None:
        return "none (deal signed)"
    if move == ACCEPT:
        return "accept"
    position, value = move
    if position == 0:
        return f"pre-money ${value / 1e6:.0f}M"
    return f"{('', 'preference', 'participation')[position]} {value}" + "x" * (position == 1)


def print_report():
    """Compare the searches, then compare depths and who moves first."""
    print("Positions checked (normal scenario, investor first)")
    print(f"{'Depth':>5} {'Brute force':>12} {'Alpha-beta':>11} {'+ memory':>9}")
    scores = scenario_scores("normal")
    for depth in range(1, 6):
        counts = []
        for method in ("brute_force", "alpha_beta", "iterative_deepening"):
            search = Search(scores)
            getattr(search, method)(start(), depth)
            counts.append(search.nodes)
        print(f"{depth:>5} {counts[0]:>12,} {counts[1]:>11,} {counts[2]:>9,}")

    print("\nScore compared with the base deal, in $ millions, and the best first move")
    for scenario in SCENARIOS:
        scores = scenario_scores(scenario)
        for investor_first in (True, False):
            print(f"{scenario}, {'investor' if investor_first else 'founders'} first")
            for depth in range(1, 6):
                score, move = Search(scores).iterative_deepening(start(investor_first), depth)
                change = (score - scores[BASE_TERMS]) / 1e6
                print(f"  depth {depth}: {change:+.2f}  {describe(move)}")


if __name__ == "__main__":
    print_report()
