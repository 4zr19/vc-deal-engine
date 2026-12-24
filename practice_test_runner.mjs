// Used by test_practice.py: plays out Practice games and reports what happened.
// Instead of sampling a few random games, it follows EVERY founder reply allowed.
import { readFileSync } from "node:fs";
import { legalMoves, scenarioScores, scoreOf } from "./docs/engine.js";
import {
  bestLine, founderChoices, founderMove, investorMove, isOver, newGame, rankedMoves, summarize,
} from "./docs/practice.js";
import { FOUNDER_LEVELS } from "./docs/practice_config.js";

const table = JSON.parse(readFileSync(new URL("./docs/deal_scores.json", import.meta.url), "utf-8"));
const [scenario] = process.argv.slice(2);
const scores = scenarioScores(table, scenario);

// The same position comes up in many games, so search each one only once.
const searched = new Map();
function ranking(game) {
  const { terms, used, investorTurn, otherSideAccepted } = game.state;
  const key = JSON.stringify([terms, used, investorTurn, otherSideAccepted, game.movesLeft]);
  if (!searched.has(key)) searched.set(key, rankedMoves(game, scores));
  return searched.get(key);
}

// Every game the founder could steer into from here, using founderMove itself.
function founderReplies(game, ranked, report) {
  const choices = founderChoices(game, ranked);
  report.founderTurns += 1;
  report.scoredEveryLegalReply &&= ranked.length === legalMoves(game.state, scores).length;
  report.leftOutAReply ||= ranked.some(
    (r) => !choices.includes(r) && r.score - ranked[0].score < report.tolerance * 1e6 - 0.01,
  );
  return choices.map((_, i) => {
    const next = founderMove(game, ranked, () => (i + 0.5) / choices.length);
    // Measured from the scores, not from the loss that the game itself records.
    const chosen = ranked.find((r) => String(r.move) === String(next.history.at(-1).move));
    report.largestGiveUp = Math.max(report.largestGiveUp, chosen.score - ranked[0].score);
    return next;
  });
}

function finish(game, report) {
  const { score, biggestMistake, founderGaveUp } = summarize(game, scores, report.line);
  const mistakes = game.history.filter((e) => e.before.investorTurn).map((e) => e.loss);
  const expected = report.predicted + founderGaveUp - mistakes.reduce((a, b) => a + b, 0);
  report.worstScoreGap = Math.max(report.worstScoreGap, Math.abs(score - expected));
  report.wrongBiggestMistake ||= (biggestMistake?.loss ?? 0) !== Math.max(...mistakes);
  report.games += 1;
  return score;
}

// Returns the lowest and highest final score. pickMoves chooses which moves you try.
function explore(game, pickMoves, report) {
  if (isOver(game, scores)) {
    const score = finish(game, report);
    return [score, score];
  }
  const ranked = ranking(game);
  const next = game.state.investorTurn
    ? pickMoves(ranked).map((item) => investorMove(game, item.move, ranked))
    : founderReplies(game, ranked, report);
  const results = next.map((g) => explore(g, pickMoves, report));
  return [Math.min(...results.map((r) => r[0])), Math.max(...results.map((r) => r[1]))];
}

const reports = [];
for (const [founder, { tolerance }] of Object.entries(FOUNDER_LEVELS)) {
  for (const totalMoves of [2, 4, 6]) {
    const game = newGame(totalMoves, founder);
    const line = bestLine(totalMoves, scores);
    const report = {
      founder, totalMoves, tolerance, line,
      predicted: rankedMoves(game, scores)[0].score,
      bestLineScore: line.score,
      games: 0, founderTurns: 0, largestGiveUp: 0, worstScoreGap: 0,
      scoredEveryLegalReply: true, leftOutAReply: false, wrongBiggestMistake: false,
    };
    report.anyMoves = explore(game, (ranked) => ranked, report);
    report.topHint = explore(game, (ranked) => [ranked[0]], report);
    reports.push(report);
  }
}
console.log(JSON.stringify(reports));
