// Rules for a Practice game. There is no page code here, so test_practice.py can
// check it with Node.js. The settings come from practice_config.json.

import { ACCEPT, play, qualityLabel, scenarioScores, start } from "./engine.js";
import { WALK, changesMade, createFullGame, otherSide, sideOf } from "./full_game.js";

const SIDES = ["investor", "founders"];

// The founder's situation sets the founder's walk-away value, so each one is its own game.
export function solveSituations(scores, averageExit, config) {
  return Object.fromEntries(Object.entries(config.founder_situations).map(([key, situation]) => {
    const shares = { investor: config.investor_walk_away_share, founders: situation.walk_away_share };
    return [key, createFullGame(scores, averageExit, shares, config.time_cost_per_change)];
  }));
}

// Solves each scenario once, the first time it is needed, for both tabs.
export function createSolver(table, config) {
  const saved = {};
  return (scenario) => {
    saved[scenario] ??= solveSituations(
      scenarioScores(table, scenario), table.average_exit[scenario], config);
    return saved[scenario];
  };
}

export function pickSituation(config, random = Math.random) {
  const keys = Object.keys(config.founder_situations);
  return keys[Math.floor(random() * keys.length)];
}

// role is "investor", "founders" or "both". level is how stubborn the engine is.
// The investor always moves first, from the base deal.
// situation is the founder's real one. To hide it, pass the one your hints should assume.
export function newGame(role, level, situation, assumed = null) {
  return {
    role, level, situation, assumed: assumed ?? situation, hidden: assumed !== null,
    state: start(true), turn: 1, history: [], outcome: null,
  };
}

// The outcome is null while the game goes on. After that it is one of:
//   { kind: "signed" or "walked", by, payouts: { investor, founders } }
//   { kind: "error" } if the turn cap is passed, which normal play can't do
export const isOver = (game) => game.outcome !== null;
export const isEngineTurn = (game) =>
  !isOver(game) && game.role !== "both" && sideOf(game.state) !== game.role;

// The side the screen is drawn for: yours, or in a shared game, whoever is playing.
export const viewSide = (game) => (game.role === "both" ? sideOf(game.state) : game.role);

// In a shared game, hints and labels would help the other player, so they wait.
export const canShowHints = (game) => game.role !== "both" && !isOver(game) && !isEngineTurn(game);
export const canShowLabel = (game, entry) =>
  game.role === "both" ? isOver(game) : sideOf(entry.before) === game.role;

// Every move for the side to play, best first. The engine knows the founder's real
// situation. You see the assumed one.
export function rankMoves(game, solutions) {
  return solutions[isEngineTurn(game) ? game.situation : game.assumed].rank(game.state);
}

// How much a move costs the side making it, in dollars of its own payout.
function lossOf(option, best, side) {
  return Math.round((best.payouts[side] - option.payouts[side]) * 100) / 100;
}

// Play one of the ranked moves and remember how good it was.
// solved is the game for the founder's real situation.
export function makeMove(game, move, ranked, solved, turnCap) {
  const side = sideOf(game.state);
  const option = ranked.find((candidate) => String(candidate.move) === String(move));
  const loss = lossOf(option, ranked[0], side);
  const entry = {
    before: game.state, move: option.move, label: qualityLabel(loss, 0), loss, bestMove: ranked[0].move,
  };
  const next = { ...game, history: [...game.history, entry] };

  if (move === ACCEPT) {
    next.outcome = { kind: "signed", by: side, payouts: solved.payouts(game.state) };
  } else if (move === WALK) {
    next.outcome = { kind: "walked", by: side, payouts: solved.walkAway };
  } else {
    next.state = play(game.state, move);
    next.turn = game.turn + 1;
    if (next.turn > turnCap) next.outcome = { kind: "error" };
  }
  return next;
}

// The moves the engine is willing to play: close enough to its best one, and never
// worth less to it than walking away. It walks away only when that is its best move.
// It won't accept on turn 1 unless that is best, so you always get to play.
export function engineChoices(game, ranked, solved, tolerance) {
  const side = sideOf(game.state);
  return ranked.filter((option) =>
    option === ranked[0]
    || (option.move !== WALK
      && !(option.move === ACCEPT && game.turn === 1)
      && lossOf(option, ranked[0], side) <= tolerance
      && option.payouts[side] >= solved.walkAway[side]));
}

export function chooseEngineMove(game, ranked, solved, tolerance, random = Math.random) {
  // With no tolerance, ties always go to the first move in the engine's fixed order.
  if (tolerance === 0) return ranked[0].move;
  const choices = engineChoices(game, ranked, solved, tolerance);
  return choices[Math.floor(random() * choices.length)].move;
}

// The best play for both sides from the base deal.
export function bestLine(solved, turnCap) {
  let game = newGame("both", null, null);
  while (!isOver(game)) {
    const ranked = solved.rank(game.state);
    game = makeMove(game, ranked[0].move, ranked, solved, turnCap);
  }
  return { history: game.history, outcome: game.outcome };
}

export function summarize(game, line) {
  const summary = { outcome: game.outcome, bestLine: line, biggestMistake: {}, moveLosses: {}, gaveUp: {} };
  for (const side of SIDES) {
    const own = game.history.filter((entry) => sideOf(entry.before) === side);
    const worst = own.reduce((a, b) => (a && a.loss >= b.loss ? a : b), null);
    summary.biggestMistake[side] = worst?.loss > 0
      ? { ...worst, turn: game.history.indexOf(worst) + 1 } : null;
    summary.moveLosses[side] = own.reduce((sum, entry) => sum + entry.loss, 0);
    // Compared with both sides playing their best. Below zero means it did better.
    summary.gaveUp[side] = line.outcome.payouts[side] - game.outcome.payouts[side];
  }
  return summary;
}

// After a game with a hidden limit: your turns where the real limit changes your best move.
export function changedBestMoves(game, solutions) {
  return game.history.flatMap(({ before, bestMove }, index) => {
    if (sideOf(before) !== game.role) return [];
    const ranked = solutions[game.situation].rank(before);
    const hinted = ranked.find((option) => String(option.move) === String(bestMove));
    const gain = lossOf(hinted, ranked[0], game.role);
    return gain > 0 ? [{ turn: index + 1, hinted: bestMove, best: ranked[0].move, gain }] : [];
  });
}

export { ACCEPT, WALK, changesMade, otherSide, sideOf };
