// Used by test_tabs_agree.py: compares the Analysis and Practice tabs.
//   node tabs_test_runner.mjs normal out_of_cash   every position for one scenario and situation
//   node tabs_test_runner.mjs chess                the Chess-style search
import { readFileSync } from "node:fs";
import {
  changeRules, fromPractice, playChessMove, rankChessMoves, replay, startAnalysis, undoMove,
} from "./docs/analysis.js";
import { fullGameRows, moveRows } from "./docs/best_moves.js";
import { BASE_TERMS, OPTIONS, play, rankMoves as searchAhead, scenarioScores, start } from "./docs/engine.js";
import {
  createSolver, isOver, makeMove, newGame, rankMoves, sideOf,
} from "./docs/practice.js";

const read = (file) => JSON.parse(readFileSync(new URL(`./docs/${file}`, import.meta.url), "utf-8"));
const table = read("deal_scores.json");
const config = read("practice_config.json");
const solve = createSolver(table, config);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// The same short name for a position as test_practice.py uses.
function nameOf({ terms, used, investorTurn }) {
  const places = terms.map((value, term) => OPTIONS[term].indexOf(value)).join("");
  const on = used.map((values, term) => OPTIONS[term].map((v) => (values.includes(v) ? 1 : 0)).join("")).join(".");
  return `${places}/${on}/${investorTurn ? "investor" : "founders"}`;
}

// Reach every position in both tabs and compare the list, its labels and the label that
// each move gets once it is played.
function compareEveryPosition(scenario, situation) {
  const solved = solve(scenario)[situation]; // what Analysis uses
  const report = { rows: {}, different: [] };
  const waiting = [startAnalysis(true), startAnalysis(false)];
  while (waiting.length > 0) {
    const analysis = waiting.pop();
    const name = nameOf(analysis.state);
    if (name in report.rows) continue;
    // The same position in Practice, with you as the side to move.
    const practice = {
      ...newGame(sideOf(analysis.state), "firm", situation), state: analysis.state, turn: analysis.turn,
    };
    const ranked = solved.rank(analysis.state);
    const hints = rankMoves(practice, solve(scenario));
    const rows = fullGameRows(analysis.state, ranked, solved.base);
    let agree = same(rows, fullGameRows(practice.state, hints, solve(scenario)[practice.assumed].base));
    for (const { move } of ranked) {
      const inAnalysis = makeMove(analysis, move, ranked, solved, config.turn_cap);
      const inPractice = makeMove(practice, move, hints, solved, config.turn_cap);
      agree &&= same(inAnalysis.history, inPractice.history) && same(inAnalysis.outcome, inPractice.outcome);
      // A move in the list keeps its label once it is played.
      const row = rows.find((item) => same(item.move, move));
      agree &&= !row || row.label === inAnalysis.history[0].label;
      if (Array.isArray(move)) waiting.push({ ...inAnalysis, history: [] });
    }
    if (!agree) report.different.push(name);
    report.rows[name] = rows.map((row) => [row.name, row.move, row.score, row.label]);
  }
  return report;
}

// Finish random Practice games, then open each one in Analysis.
function openFinishedGames(scenario, situation, count) {
  const report = { games: count, walked: 0, hidden: 0, problems: [] };
  const expect = (isRight, problem) => { if (!isRight) report.problems.push(problem); };
  for (let i = 0; i < count; i += 1) {
    const role = ["investor", "founders", "both"][i % 3];
    const hidden = role === "investor" && i % 2 === 0;
    const solutions = solve(scenario);
    const solved = solutions[situation];
    let game = newGame(role, "firm", situation, hidden ? config.default_situation : null);
    while (!isOver(game)) {
      const ranked = rankMoves(game, solutions);
      const changes = ranked.filter(({ move }) => Array.isArray(move));
      const pool = changes.length > 0 && random() < 0.8 ? changes : ranked;
      game = makeMove(game, pool[Math.floor(random() * pool.length)].move, ranked, solved, config.turn_cap);
    }
    report.walked += game.outcome.kind === "walked";
    report.hidden += hidden;

    let opened = fromPractice(game, solved, config.turn_cap);
    expect(!isOver(opened), "it should open before the ending");
    expect(same(opened.state, game.state), "the deal, used values or side to move changed");
    expect(opened.turn === game.turn, "the turn changed");
    expect(opened.history.length === game.history.length - 1, "a move is missing");
    expect(same(solved.payouts(opened.state), solved.payouts(game.state)), "the time cost changed");
    // Playing the same ending again gives the same result.
    const ending = game.history.at(-1).move;
    const ended = makeMove(opened, ending, solved.rank(opened.state), solved, config.turn_cap);
    expect(same(ended.outcome, game.outcome), "the ending pays something else");
    // Undo walks back through the game, one turn at a time, to the base deal.
    for (let place = game.history.length - 2; place >= 0; place -= 1) {
      opened = undoMove(opened);
      expect(same(opened.state, game.history[place].before) && opened.turn === place + 1, "undo went wrong");
    }
    expect(same(opened.state, start(true)) && opened.history.length === 0, "undo did not reach the base deal");
  }
  return report;
}

// New odds or a new situation must relabel the moves already played.
function relabel(count) {
  const report = { checked: 0, changed: 0, right: true };
  const combinations = Object.keys(config.founder_situations)
    .flatMap((situation) => ["pessimistic", "normal", "optimistic"].map((scenario) => [scenario, situation]));
  for (let i = 0; i < count; i += 1) {
    const [before, after] = [0, 0].map(() => combinations[Math.floor(random() * 9)]);
    const [oldSolved, solved] = [before, after].map(([scenario, situation]) => solve(scenario)[situation]);
    let game = startAnalysis(i % 2 === 0);
    for (let turn = 0; turn < 4 && !isOver(game); turn += 1) {
      const ranked = oldSolved.rank(game.state);
      game = makeMove(game, ranked[Math.floor(random() * ranked.length)].move, ranked, oldSolved, config.turn_cap);
    }
    const next = replay(game, solved, config.turn_cap);
    report.right &&= same(next.state, game.state) && next.turn === game.turn
      && next.outcome?.kind === game.outcome?.kind;
    next.history.forEach(({ before: state, move, label }, place) => {
      const [fresh] = makeMove({ ...startAnalysis(true), state }, move, solved.rank(state), solved, 99).history;
      report.right &&= label === fresh.label;
      report.changed += label !== game.history[place].label;
      report.checked += 1;
    });
  }
  return report;
}

// The Chess-style search must still give the old answers, under its old rules.
function checkChess(count) {
  const report = { positions: 0, sameAnswers: true, cleanSwitch: true, rows: [] };
  for (let i = 0; i < count; i += 1) {
    const scenario = ["pessimistic", "normal", "optimistic"][i % 3];
    const depth = [1, 3, 5][Math.floor(i / 3) % 3];
    const scores = scenarioScores(table, scenario);
    let game = startAnalysis(i % 2 === 0);
    let state = start(i % 2 === 0); // played by the engine's own rules
    for (let turn = 0; turn < 6 && !state.signed; turn += 1) {
      const ranked = rankChessMoves(game, depth, scores);
      report.sameAnswers &&= same(game.state, state) && same(ranked, searchAhead(state, depth, scores));
      report.positions += 1;
      report.rows.push(moveRows(ranked, state.terms, scores[BASE_TERMS.join("|")])
        .map((row) => [row.name, row.move, row.score, row.label]));
      if (ranked.length === 0) break;
      const { move } = ranked[Math.floor(random() * ranked.length)];
      game = playChessMove(game, move, ranked);
      state = play(state, move);
    }
    const switched = changeRules(game);
    report.cleanSwitch &&= same(switched.state.terms, game.state.terms)
      && same(switched.state.used, game.state.used)
      && switched.state.investorTurn === game.state.investorTurn
      && !switched.state.signed && !switched.state.otherSideAccepted
      && switched.history.length === 0 && !isOver(switched);
  }
  return report;
}

const [scenario, situation] = process.argv.slice(2);
const result = scenario === "chess"
  ? { chess: checkChess(120), relabel: relabel(600) }
  : { ...compareEveryPosition(scenario, situation), opened: openFinishedGames(scenario, situation, 300) };
console.log(JSON.stringify(result));
