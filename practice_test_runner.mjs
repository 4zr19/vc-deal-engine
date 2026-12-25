// Used by test_practice.py: runs the website's Practice code and reports what happened.
// Run with a scenario name, or with "custom" to read {scores, averageExit} from stdin.
import { readFileSync } from "node:fs";
import { BASE_TERMS, OPTIONS, play, scenarioScores, start } from "./docs/engine.js";
import { createFullGame } from "./docs/full_game.js";
import {
  ACCEPT, WALK, bestLine, canShowHints, canShowLabel, chooseEngineMove, engineChoices, isEngineTurn,
  isOver, makeMove, newGame, sideOf, summarize, viewSide,
} from "./docs/practice.js";

const read = (file) => JSON.parse(readFileSync(new URL(`./docs/${file}`, import.meta.url), "utf-8"));
const config = read("practice_config.json");
const [scenario] = process.argv.slice(2);
let scores;
let averageExit;
if (scenario === "custom") {
  ({ scores, averageExit } = JSON.parse(readFileSync(0, "utf-8")));
} else {
  const table = read("deal_scores.json");
  scores = scenarioScores(table, scenario);
  averageExit = table.average_exit[scenario];
}
const solved = createFullGame(scores, averageExit, config.walk_away_share);

// A short name for a position that Python can build too.
function nameOf({ terms, used, investorTurn }) {
  const places = terms.map((value, term) => OPTIONS[term].indexOf(value)).join("");
  const on = used.map((values, term) => OPTIONS[term].map((v) => (values.includes(v) ? 1 : 0)).join("")).join(".");
  return `${places}/${on}/${investorTurn ? "investor" : "founders"}`;
}

// Every position that can follow from here, with the best move and both payouts.
function solveEverything(first) {
  const found = {};
  const waiting = [first];
  while (waiting.length > 0) {
    const state = waiting.pop();
    const name = nameOf(state);
    if (name in found) continue;
    const ranked = solved.rank(state);
    found[name] = ranked.map(({ move, payouts }) => [move, payouts.investor, payouts.founders]);
    for (const { move } of ranked) if (Array.isArray(move)) waiting.push(play(state, move));
  }
  return found;
}

// The same numbers in the same order every time, so a failure can be repeated.
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Visit every position of a game against the engine: every move you could make, and
// every move the engine allows itself. Reports the range of your final payout.
function exploreEngine(role, level) {
  const { tolerance } = config.engine_levels[level];
  const report = {
    role, level, tolerance, positions: 0, largestGiveUp: 0,
    acceptedBelowWalkAway: false, walkedWhenNotBest: false, leftOutAMove: false, openedWithAccept: false,
    predicted: solved.rank(start(true))[0].payouts[role],
  };
  const explore = (pickMoves) => {
    const saved = new Map();
    const visit = (game) => {
      if (isOver(game)) return [game.outcome.payouts[role], game.outcome.payouts[role]];
      const name = nameOf(game.state);
      if (saved.has(name)) return saved.get(name);
      const ranked = solved.rank(game.state);
      let moves;
      if (isEngineTurn(game)) {
        const side = sideOf(game.state);
        const best = ranked[0].payouts[side];
        const floor = solved.walkAway[side];
        const choices = engineChoices(game, ranked, solved, tolerance);
        // chooseEngineMove must be able to pick each choice, and nothing else.
        moves = choices.map((_, i) =>
          chooseEngineMove(game, ranked, solved, tolerance, () => (i + 0.5) / choices.length));
        for (const move of moves) {
          const chosen = ranked.find((option) => option.move === move);
          report.largestGiveUp = Math.max(report.largestGiveUp, best - chosen.payouts[side]);
          report.acceptedBelowWalkAway ||= move === ACCEPT && solved.payouts(game.state.terms)[side] < floor;
          report.walkedWhenNotBest ||= move === WALK && floor < best;
          report.openedWithAccept ||= move === ACCEPT && game.turn === 1 && ranked[0].move !== ACCEPT;
        }
        report.leftOutAMove ||= ranked.some(({ move, payouts }) => !choices.some((c) => c.move === move)
          && move !== WALK && !(move === ACCEPT && game.turn === 1)
          && best - payouts[side] < tolerance - 0.01 && payouts[side] >= floor);
      } else {
        moves = pickMoves(ranked).map((option) => option.move);
      }
      const results = moves.map((move) => visit(makeMove(game, move, ranked, solved, config.turn_cap)));
      const range = [Math.min(...results.map((r) => r[0])), Math.max(...results.map((r) => r[1]))];
      saved.set(name, range);
      return range;
    };
    const range = visit(newGame(role, level));
    report.positions = Math.max(report.positions, saved.size);
    return range;
  };
  report.anyMoves = explore((ranked) => ranked);
  report.topHint = explore((ranked) => [ranked[0]]);
  return report;
}

// Play whole games with random moves, mostly changes so that games run long.
function playRandomGames(role, level, count) {
  const report = {
    role, level, outcomes: { signed: 0, walked: 0, error: 0 }, longest: 0, ranOutOfChanges: 0,
    summaryIsRight: true, earlyHint: false, earlyLabel: false, labelsAtEnd: true, viewIsRight: true,
  };
  const line = bestLine(solved, config.turn_cap);
  for (let i = 0; i < count; i += 1) {
    let game = newGame(role, level);
    while (!isOver(game)) {
      const ranked = solved.rank(game.state);
      const changes = ranked.filter(({ move }) => Array.isArray(move));
      if (role === "both") {
        report.earlyHint ||= canShowHints(game);
        report.earlyLabel ||= game.history.some((entry) => canShowLabel(game, entry));
      }
      report.viewIsRight &&= viewSide(game) === (role === "both" ? sideOf(game.state) : role);
      let move;
      if (isEngineTurn(game)) {
        move = chooseEngineMove(game, ranked, solved, config.engine_levels[level].tolerance, random);
      } else {
        const pool = changes.length > 0 && random() < 0.95 ? changes : ranked;
        move = pool[Math.floor(random() * pool.length)].move;
      }
      if (changes.length === 0) report.ranOutOfChanges += 1;
      game = makeMove(game, move, ranked, solved, config.turn_cap);
    }
    report.outcomes[game.outcome.kind] += 1;
    report.longest = Math.max(report.longest, game.turn);
    if (role === "both") report.labelsAtEnd &&= game.history.every((entry) => canShowLabel(game, entry));

    const summary = summarize(game, line);
    const expected = game.outcome.kind === "signed" ? solved.payouts(game.state.terms) : solved.walkAway;
    for (const side of ["investor", "founders"]) {
      const losses = game.history.filter((e) => sideOf(e.before) === side).map((e) => e.loss);
      report.summaryIsRight &&= game.outcome.payouts[side] === expected[side]
        && summary.gaveUp[side] === line.outcome.payouts[side] - expected[side]
        && (summary.biggestMistake[side]?.loss ?? 0) === Math.max(0, ...losses);
    }
  }
  return report;
}

// Keep changing terms with the cap set very low.
function hitTheCap(turnCap) {
  let game = newGame("both", null);
  while (!isOver(game)) {
    const ranked = solved.rank(game.state);
    const change = ranked.find(({ move }) => Array.isArray(move));
    game = makeMove(game, change.move, ranked, solved, turnCap);
  }
  return { outcome: game.outcome, movesPlayed: game.history.length };
}

const result = {
  positions: { ...solveEverything(start(true)), ...solveEverything(start(false)) },
  base: solved.payouts(BASE_TERMS),
};
if (scenario !== "custom") {
  const levels = Object.keys(config.engine_levels);
  const setups = ["investor", "founders"].flatMap((role) => levels.map((level) => [role, level]));
  result.engine = setups.map(([role, level]) => exploreEngine(role, level));
  result.games = [...setups, ["both", null]].map(([role, level]) => playRandomGames(role, level, 500));
  result.cap = hitTheCap(3);
}
console.log(JSON.stringify(result));
