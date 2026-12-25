// The position explored in the Analysis tab. There is no page code here, so
// test_tabs_agree.py can check it.
//
// By default it is a Practice game (see practice.js) in which you play both sides, so
// both tabs follow the same rules and use the same solver. The optional Chess-style
// search uses the simpler rules in engine.js and looks a few turns ahead.

import { moveLabel } from "./best_moves.js";
import { ACCEPT, play, rankMoves, start } from "./engine.js";
import { changesMade } from "./full_game.js";
import { WALK, makeMove, newGame } from "./practice.js";

// A game with nothing played yet, from any position.
const gameFrom = (state) => ({ ...newGame("both", null, null), state, turn: changesMade(state) + 1 });

export const startAnalysis = (investorFirst) => gameFrom(start(investorFirst));

export function undoMove(game) {
  const last = game.history.at(-1);
  return { ...gameFrom(last.before), history: game.history.slice(0, -1) };
}

// Play the same moves again, so that every label fits the current odds and situation.
export function replay(game, solved, turnCap) {
  const first = game.history[0]?.before ?? game.state;
  return game.history.reduce(
    (next, { move }) => makeMove(next, move, solved.rank(next.state), solved, turnCap), gameFrom(first));
}

// Continue a finished Practice game from just before the final accept or walk-away.
// Undo then steps back through the rest of that game.
export function fromPractice(game, solved, turnCap) {
  const changes = game.history.filter(({ move }) => move !== ACCEPT && move !== WALK);
  return replay({ ...game, history: changes }, solved, turnCap);
}

// ---------- Chess-style search ----------

export const rankChessMoves = (game, depth, scores) => rankMoves(game.state, depth, scores);

export function playChessMove(game, move, ranked) {
  const chosen = ranked.find((item) => String(item.move) === String(move));
  const entry = { before: game.state, move, label: moveLabel(chosen.score, ranked[0].score) };
  return { ...game, state: play(game.state, move), history: [...game.history, entry] };
}

// The two kinds of search follow different rules. Switching keeps the deal and the turn,
// but starts a new move list, because the old labels no longer apply.
export function changeRules(game) {
  return gameFrom({ ...game.state, otherSideAccepted: false, signed: false });
}
