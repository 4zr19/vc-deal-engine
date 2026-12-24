// Negotiation engine for the website. It follows the same rules, in the same
// order, as engine.py. test_website.py checks that both give the same answers.

export const ACCEPT = "accept";

// Each list runs from best for the founders to best for the investor.
export const OPTIONS = [
  [10000000, 9000000, 8000000, 7000000, 6000000],
  [1, 1.25, 1.5, 1.75, 2],
  ["none", "cap_2x", "cap_3x", "cap_5x", "uncapped"],
];
export const BASE_TERMS = [8000000, 1, "none"];

// Turn the saved table into {"8000000|1|none": score} for one scenario.
export function scenarioScores(table, scenario) {
  const scores = {};
  for (const deal of table.deals) {
    const terms = [deal.pre_money, deal.preference, deal.participation];
    scores[terms.join("|")] = deal.scores[scenario];
  }
  return scores;
}

export function scoreOf(state, scores) {
  return scores[state.terms.join("|")];
}

export function start(investorTurn = true) {
  return {
    terms: [...BASE_TERMS],
    used: BASE_TERMS.map((value) => [value]), // starting values count as used
    investorTurn,
    otherSideAccepted: false,
    signed: false,
  };
}

export function play(state, move) {
  if (move === ACCEPT) {
    return {
      ...state,
      investorTurn: !state.investorTurn,
      otherSideAccepted: true,
      signed: state.otherSideAccepted, // signed if the other side just accepted
    };
  }
  const [position, value] = move;
  return {
    terms: state.terms.with(position, value),
    used: state.used.with(position, [...state.used[position], value]),
    investorTurn: !state.investorTurn,
    otherSideAccepted: false,
    signed: false,
  };
}

export function legalMoves(state, scores) {
  if (state.signed) return [];
  const unused = OPTIONS.flatMap((options, position) =>
    options
      .filter((value) => !state.used[position].includes(value))
      .map((value) => [position, value]),
  );
  if (unused.length === 0) return []; // nothing is left to change

  // A change must help the side making it.
  const helpful = unused.filter((move) => {
    const gain = scoreOf(play(state, move), scores) - scoreOf(state, scores);
    return state.investorTurn ? gain > 0 : gain < 0;
  });
  return [...helpful, ACCEPT];
}

function orderedMoves(state, scores) {
  const direction = state.investorTurn ? -1 : 1;
  return legalMoves(state, scores)
    .map((move) => ({ move, after: scoreOf(play(state, move), scores) }))
    .sort((a, b) => direction * (a.after - b.after))
    .map((item) => item.move);
}

// Search ahead, skipping lines the other side would never allow.
export function alphaBeta(state, depth, scores, alpha = -Infinity, beta = Infinity) {
  const moves = depth > 0 ? orderedMoves(state, scores) : [];
  if (moves.length === 0) return { score: scoreOf(state, scores), move: null };

  let best = null;
  for (const move of moves) {
    const { score } = alphaBeta(play(state, move), depth - 1, scores, alpha, beta);
    if (best === null || (state.investorTurn ? score > best.score : score < best.score)) {
      best = { score, move };
    }
    if (state.investorTurn) alpha = Math.max(alpha, best.score);
    else beta = Math.min(beta, best.score);
    if (alpha >= beta) break;
  }
  return best;
}

// Every legal move with its score and the expected reply, best move first.
export function rankMoves(state, depth, scores) {
  const direction = state.investorTurn ? -1 : 1;
  return orderedMoves(state, scores)
    .map((move) => {
      const reply = alphaBeta(play(state, move), depth - 1, scores);
      return { score: reply.score, move, reply: reply.move };
    })
    .sort((a, b) => direction * (a.score - b.score));
}

// Label a move by how much worse it is than the best move, in dollars. The cut-offs
// are our own choice: 5% and 25% of the $2M investment.
export function qualityLabel(score, bestScore) {
  const loss = Math.abs(bestScore - score);
  if (loss === 0) return "best";
  if (loss <= 100000) return "good";
  if (loss <= 500000) return "mistake";
  return "blunder";
}
