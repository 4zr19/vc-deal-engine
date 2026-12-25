// Turns the ranked moves into one line per deal term, for the Analysis tab.
// It only groups what the engine already ranked. There is no page code here,
// so test_best_moves.py can check it.

import { ACCEPT, OPTIONS } from "./engine.js";
import { TERM_NAMES, moveName, valueName } from "./ui.js";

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

// The best option for each term, best first. ranked comes from rankMoves in engine.js.
// Accepting is only listed when it is a best move. Each line is { name, score, reply, moves }.
export function bestByTerm(ranked, terms) {
  const lines = [];
  const listed = new Set();
  for (const { move, score, reply } of ranked) {
    if (move === ACCEPT) {
      if (score === ranked[0].score) lines.push({ name: moveName(ACCEPT), score, reply, moves: [ACCEPT] });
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
