// The list of best moves shown in both tabs: one line per deal term, with a score and a
// label. It only describes what the engines already ranked. There is no page code here,
// so test_best_moves.py and test_tabs_agree.py can check it.

import { ACCEPT, OPTIONS, qualityLabel } from "./engine.js";
import { WALK, sideOf } from "./full_game.js";
import { TERM_NAMES, dollars, moveName, valueName } from "./ui.js";

// Where a value sits in its term, from lowest to highest. Prices are stored highest first.
function height(term, value) {
  const place = OPTIONS[term].indexOf(value);
  return term === 0 ? -place : place;
}

// Name some values of one term: "$7M", "2x cap or higher", "1.25x or 1.5x".
// "or higher" is only used when it is true of every value that can still be chosen.
function nameValues(term, tied, available, current) {
  const byHeight = (a, b) => height(term, a) - height(term, b);
  const values = [...tied].sort(byHeight);
  const names = values.map((value) => valueName(term, value));
  if (values.length === 1) return names[0];

  const raises = height(term, values[0]) > height(term, current);
  const isIncluded = raises
    ? (value) => height(term, value) >= height(term, values[0])
    : (value) => height(term, value) <= height(term, values.at(-1));
  if (available.filter(isIncluded).length === values.length) {
    return raises ? `${names[0]} or higher` : `${names.at(-1)} or lower`;
  }
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}

// The best option for each term, best first. ranked lists every legal move, best first.
// Accepting and walking away are only listed when they are a best move. Each line is { name, score, reply, moves }.
export function bestByTerm(ranked, terms) {
  const lines = [];
  const listed = new Set();
  for (const { move, score, reply } of ranked) {
    if (move === ACCEPT || move === WALK) {
      if (score === ranked[0].score) lines.push({ name: moveName(move), score, reply, moves: [move] });
      continue;
    }
    const [term] = move;
    if (listed.has(term)) continue; // a better option for this term is already listed
    listed.add(term);
    const options = ranked.filter((item) => Array.isArray(item.move) && item.move[0] === term);
    const tied = options.filter((item) => item.score === score).map((item) => item.move);
    const values = nameValues(
      term, tied.map(([, value]) => value), options.map((item) => item.move[1]), terms[term]);
    lines.push({ name: `${TERM_NAMES[term]}: ${values}`, score, reply, moves: tied });
  }
  return lines;
}

// Label a move from the unrounded scores, in dollars. Differences too small to be money
// (under a hundredth of a cent) are only how computers store decimals, so they are ignored.
export function moveLabel(score, bestScore) {
  return qualityLabel(Math.round((score - bestScore) * 1e4) / 1e4, 0);
}

// Scores are shown in $ millions with 2 decimals. If two of them would then seem to
// disagree with a label, show the whole list with as many decimals as it takes.
function decimalsNeeded(lines, baseScore) {
  const best = lines[0].score;
  const shown = (score, digits) => Number(((score - baseScore) / 1e6).toFixed(digits)) * 1e6;
  const agrees = (digits) => lines.every(({ score }) =>
    moveLabel(shown(score, digits), shown(best, digits)) === moveLabel(score, best));
  let digits = 2;
  while (digits < 8 && !agrees(digits)) digits += 1; // 8 decimals of $1M is one cent
  return digits;
}

// The lines as they appear on screen. endings says what a move does when it has no reply.
export function moveRows(ranked, terms, baseScore, endings = {}) {
  const lines = bestByTerm(ranked, terms);
  if (lines.length === 0) return [];
  const digits = decimalsNeeded(lines, baseScore);
  return lines.map(({ name, score, reply, moves }) => {
    const [move] = moves;
    let detail = reply ? `Then expect ${moveName(reply)}` : endings[move] ?? "No reply searched";
    if (moves.length > 1) detail = `${moves.length} choices tie. Pick one.`;
    return {
      name, move, detail, tied: moves.length > 1,
      score: dollars((score - baseScore) / 1e6, digits), label: moveLabel(score, lines[0].score),
    };
  });
}

// The rows for a position in the full game. ranked and base come from full_game.js.
// Scores are the payout of the side to move.
export function fullGameRows(state, ranked, base) {
  const side = sideOf(state);
  const own = ranked.map((option) => ({ ...option, score: option.payouts[side] }));
  return moveRows(own, state.terms, base[side], {
    [ACCEPT]: "Signs the deal now", [WALK]: "Ends with no deal",
  });
}
