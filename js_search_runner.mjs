// Used by test_website.py and test_best_moves.py: reads positions, runs the website's
// search, then prints the answers and the best-move lines shown in the Analysis tab.
import { readFileSync } from "node:fs";
import { bestByTerm } from "./docs/best_moves.js";
import { qualityLabel, rankMoves, scenarioScores } from "./docs/engine.js";

const { cases, losses } = JSON.parse(readFileSync(0, "utf-8"));
const table = JSON.parse(readFileSync(new URL("./docs/deal_scores.json", import.meta.url), "utf-8"));

const rankings = cases.map(({ state, depth, scenario }) =>
  rankMoves(state, depth, scenarioScores(table, scenario)));
const answers = rankings.map((ranked) => ranked.map((r) => [r.score, r.move, r.reply]));
const lines = rankings.map((ranked, i) => bestByTerm(ranked, cases[i].state.terms));
const labels = losses.map((loss) => [qualityLabel(5e6 - loss, 5e6), qualityLabel(5e6 + loss, 5e6)]);
console.log(JSON.stringify({ answers, labels, lines }));
