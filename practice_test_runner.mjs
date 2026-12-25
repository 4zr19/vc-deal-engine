// Used by test_practice.py: runs the website's Practice code and reports what happened.
//   node practice_test_runner.mjs normal out_of_cash   play one scenario and founder situation
//   node practice_test_runner.mjs normal hidden        check what a hidden limit gives away
//   node practice_test_runner.mjs custom               read {scores, averageExit, cases} from stdin
import { readFileSync } from "node:fs";
import { OPTIONS, play, scenarioScores, start } from "./docs/engine.js";
import { createFullGame } from "./docs/full_game.js";
import {
  ACCEPT, WALK, bestLine, canShowHints, canShowLabel, changedBestMoves,
  chooseEngineMove, engineChoices, isEngineTurn, isOver, makeMove, newGame, pickSituation,
  rankMoves, sideOf, solveSituations, summarize, viewSide,
} from "./docs/practice.js";
import {
  describeSituation, explainMove, hintNote, openingMessage, setupNote, situationStory,
  statusItems, thinkingMessage, turnTitle,
} from "./docs/practice_words.js";

const read = (file) => JSON.parse(readFileSync(new URL(`./docs/${file}`, import.meta.url), "utf-8"));
const config = read("practice_config.json");
const [scenario, situation] = process.argv.slice(2);
const table = read("deal_scores.json");
const solutions = scenario === "custom" ? null
  : solveSituations(scenarioScores(table, scenario), table.average_exit[scenario], config);
const solved = solutions?.[situation]; // the game for the founder's real situation
const levels = Object.keys(config.engine_levels);

// What your hints assume: the truth, or the default if the limit is hidden.
const newTestGame = (role, level, hidden) =>
  newGame(role, level, situation, hidden ? config.default_situation : null);

// A short name for a position that Python can build too.
function nameOf({ terms, used, investorTurn }) {
  const places = terms.map((value, term) => OPTIONS[term].indexOf(value)).join("");
  const on = used.map((values, term) => OPTIONS[term].map((v) => (values.includes(v) ? 1 : 0)).join("")).join(".");
  return `${places}/${on}/${investorTurn ? "investor" : "founders"}`;
}

// Every position that can follow from here, with the best move and both payouts.
function solveEverything(solved, first) {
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
function exploreEngine(role, level, hidden) {
  const { tolerance } = config.engine_levels[level];
  const report = {
    role, level, hidden, tolerance, positions: 0, largestGiveUp: 0,
    acceptedBelowWalkAway: false, walkedWhenNotBest: false, leftOutAMove: false, openedWithAccept: false,
    predicted: solved.rank(start(true))[0].payouts[role], walkAway: solved.walkAway[role],
  };
  const explore = (pickMoves) => {
    const saved = new Map();
    const visit = (game) => {
      if (isOver(game)) return [game.outcome.payouts[role], game.outcome.payouts[role]];
      const name = nameOf(game.state);
      if (saved.has(name)) return saved.get(name);
      const ranked = rankMoves(game, solutions);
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
          report.acceptedBelowWalkAway ||= move === ACCEPT && solved.payouts(game.state)[side] < floor;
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
    const range = visit(newTestGame(role, level, hidden));
    report.positions = Math.max(report.positions, saved.size);
    return range;
  };
  report.anyMoves = explore((ranked) => ranked);
  report.topHint = explore((ranked) => [ranked[0]]);
  return report;
}

// Play whole games with random moves, mostly changes so that games run long.
function playRandomGames(role, level, hidden, count) {
  const report = {
    role, level, hidden, outcomes: { signed: 0, walked: 0, error: 0 }, longest: 0, ranOutOfChanges: 0,
    summaryIsRight: true, earlyHint: false, earlyLabel: false, labelsAtEnd: true, viewIsRight: true,
  };
  const line = bestLine(solved, config.turn_cap);
  for (let i = 0; i < count; i += 1) {
    let game = newTestGame(role, level, hidden);
    while (!isOver(game)) {
      const ranked = rankMoves(game, solutions);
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
    const expected = game.outcome.kind === "signed" ? solved.payouts(game.state) : solved.walkAway;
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
  let game = newTestGame("both", null, false);
  while (!isOver(game)) {
    const ranked = solved.rank(game.state);
    const change = ranked.find(({ move }) => Array.isArray(move));
    game = makeMove(game, change.move, ranked, solved, turnCap);
  }
  return { outcome: game.outcome, movesPlayed: game.history.length };
}

// Everything the VC can see on a turn: hints, labels and every sentence.
function screenOf(game, message) {
  const assumed = solutions[game.assumed];
  const hints = canShowHints(game)
    ? rankMoves(game, solutions).map(({ move, payouts, reply }) => [move, payouts.investor, reply]) : [];
  return JSON.stringify({
    message, hints, title: turnTitle(game), hintNote: hintNote(game, config),
    status: statusItems(game, assumed, scenario, config),
    labels: game.history.filter((entry) => canShowLabel(game, entry)).map((entry) => [entry.label, entry.move]),
  });
}

// Play the same moves in all three hidden situations. The screens must be identical
// until the game ends. Then the real situation must be named.
function playHiddenGames(count) {
  const situations = Object.keys(config.founder_situations);
  const report = { games: count, screens: 0, sameScreens: true, revealed: true };
  for (let i = 0; i < count; i += 1) {
    let games = situations.map((real) =>
      newGame("investor", levels[i % 3], real, config.default_situation));
    let screens = games.map((game) => screenOf(game, openingMessage(game)));
    while (!isOver(games[0])) {
      report.screens += 1;
      report.sameScreens &&= new Set(screens).size === 1;
      const options = rankMoves(games[0], solutions).map(({ move }) => move);
      const changes = options.filter(Array.isArray);
      const pool = changes.length > 0 && random() < 0.8 ? changes : options;
      const move = pool[Math.floor(random() * pool.length)];
      games = games.map((game) => makeMove(
        game, move, rankMoves(game, solutions), solutions[game.situation], config.turn_cap));
      screens = games.map((game) => screenOf(game, isEngineTurn(game)
        ? thinkingMessage(game) : explainMove(game, solutions[game.assumed])));
    }
    report.revealed &&= games.every((game, index) =>
      describeSituation(game, config).startsWith(config.founder_situations[situations[index]].name));
  }
  // The setup screen must not depend on the situation that was chosen before hiding it.
  const setups = situations.map((choice) => {
    const chosen = { role: "investor", odds: scenario, level: "firm", situation: choice, hidden: true };
    return setupNote(chosen, config) + situationStory(chosen, config);
  });
  report.sameSetup = new Set(setups).size === 1;
  report.picks = [0, 0.34, 0.99].map((number) => pickSituation(config, () => number));
  return report;
}

// Accept at once, then ask how the real situation would have changed that turn.
function revealAfterOneTurn(real) {
  const first = newGame("investor", "firm", real, config.default_situation);
  const over = makeMove(first, ACCEPT, rankMoves(first, solutions), solutions[real], config.turn_cap);
  return changedBestMoves(over, solutions);
}

// The time cost shown above the board after each of three changes.
function timeCostsShown() {
  let game = newTestGame("investor", "firm", false);
  return [[0, 7000000], [0, 9000000], [1, 2]].map((move) => {
    game = makeMove(game, move, solved.rank(game.state), solved, config.turn_cap);
    return Object.fromEntries(statusItems(game, solved, scenario, config))["Time cost so far"];
  });
}

const allPositions = (game) =>
  ({ ...solveEverything(game, start(true)), ...solveEverything(game, start(false)) });

let result;
if (scenario === "custom") {
  const { scores, averageExit, cases } = JSON.parse(readFileSync(0, "utf-8"));
  result = cases.map(([founders, timeCost]) => {
    const game = createFullGame(scores, averageExit, { investor: 0.9, founders }, timeCost);
    return { base: game.base, positions: allPositions(game) };
  });
} else if (situation === "hidden") {
  result = playHiddenGames(500);
  result.reveals = Object.fromEntries(
    Object.keys(config.founder_situations).map((real) => [real, revealAfterOneTurn(real)]));
} else {
  // Every role and level, then the VC again with the founder's limit hidden.
  const setups = [["investor", false], ["founders", false], ["investor", true]]
    .flatMap(([role, hidden]) => levels.map((level) => [role, level, hidden]));
  result = {
    positions: allPositions(solved),
    engine: setups.map((setup) => exploreEngine(...setup)),
    games: [...setups, ["both", null, false]].map((setup) => playRandomGames(...setup, 200)),
    cap: hitTheCap(3),
    timeCosts: timeCostsShown(),
  };
}
console.log(JSON.stringify(result));
