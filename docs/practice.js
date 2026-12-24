// Rules for a Practice game: you are the investor, the engine is the founder.
// There is no page code here, so test_practice.py can check it with Node.js.

import { legalMoves, play, qualityLabel, rankMoves, scoreOf, start } from "./engine.js";
import { FOUNDER_LEVELS } from "./practice_config.js";

// totalMoves counts both sides. You always move first from the base deal.
export function newGame(totalMoves, founder) {
  return { totalMoves, founder, state: start(true), movesLeft: totalMoves, history: [] };
}

export function isOver(game, scores) {
  return game.movesLeft === 0 || legalMoves(game.state, scores).length === 0;
}

// Every legal move for the side to play, best first, searched to the end of the game.
export function rankedMoves(game, scores) {
  return rankMoves(game.state, game.movesLeft, scores);
}

// How much worse a move is than the best one, in dollars (rounded to the cent).
function lossOf(item, best) {
  return Math.round(Math.abs(item.score - best.score) * 100) / 100;
}

// Play one of the ranked moves and remember how good it was.
function makeMove(game, item, best) {
  const entry = {
    before: game.state,
    move: item.move,
    label: qualityLabel(item.score, best.score),
    loss: lossOf(item, best),
    bestMove: best.move,
  };
  return {
    ...game,
    state: play(game.state, item.move),
    movesLeft: game.movesLeft - 1,
    history: [...game.history, entry],
  };
}

export function investorMove(game, move, ranked) {
  const item = ranked.find((candidate) => String(candidate.move) === String(move));
  return makeMove(game, item, ranked[0]);
}

// The replies a founder is willing to play: those within its tolerance of the best.
export function founderChoices(game, ranked) {
  const { tolerance } = FOUNDER_LEVELS[game.founder];
  return ranked.filter((item) => lossOf(item, ranked[0]) <= tolerance * 1e6);
}

export function founderMove(game, ranked, random = Math.random) {
  const choices = founderChoices(game, ranked);
  // With no tolerance, ties always go to the first move in the engine's fixed order.
  const isExact = FOUNDER_LEVELS[game.founder].tolerance === 0;
  const pick = isExact ? 0 : Math.floor(random() * choices.length);
  return makeMove(game, choices[pick], ranked[0]);
}

// The best play for both sides from the base deal.
export function bestLine(totalMoves, scores) {
  let game = newGame(totalMoves, "stubborn");
  while (!isOver(game, scores)) {
    const ranked = rankedMoves(game, scores);
    game = makeMove(game, ranked[0], ranked[0]);
  }
  return { history: game.history, score: scoreOf(game.state, scores) };
}

export function summarize(game, scores, line = bestLine(game.totalMoves, scores)) {
  const yours = game.history.filter((entry) => entry.before.investorTurn);
  const founders = game.history.filter((entry) => !entry.before.investorTurn);
  const worst = yours.reduce((a, b) => (b.loss > a.loss ? b : a));
  return {
    terms: game.state.terms,
    signed: game.state.signed,
    score: scoreOf(game.state, scores),
    biggestMistake: worst.loss > 0 ? { ...worst, number: game.history.indexOf(worst) + 1 } : null,
    bestLine: line,
    founderGaveUp: founders.reduce((sum, entry) => sum + entry.loss, 0),
  };
}
