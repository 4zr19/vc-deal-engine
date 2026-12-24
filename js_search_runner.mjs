// Used by test_website.py: reads positions, runs the website's search, prints the answers.
import { readFileSync } from "node:fs";
import { qualityLabel, rankMoves, scenarioScores } from "./docs/engine.js";

const { cases, losses } = JSON.parse(readFileSync(0, "utf-8"));
const table = JSON.parse(readFileSync(new URL("./docs/deal_scores.json", import.meta.url), "utf-8"));

const answers = cases.map(({ state, depth, scenario }) =>
  rankMoves(state, depth, scenarioScores(table, scenario)).map((r) => [r.score, r.move, r.reply]),
);
const labels = losses.map((loss) => [qualityLabel(5e6 - loss, 5e6), qualityLabel(5e6 + loss, 5e6)]);
console.log(JSON.stringify({ answers, labels }));
