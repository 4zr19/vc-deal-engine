// Draws the Practice tab and responds to clicks. The game rules live in practice.js.

import { ACCEPT, scenarioScores } from "./engine.js";
import { founderMove, investorMove, isOver, newGame, rankedMoves, summarize } from "./practice.js";
import { FOUNDER_LEVELS } from "./practice_config.js";
import {
  dollars, drawBestMoves, drawDeal, drawHistory, drawScore, drawTerms,
} from "./board_view.js";
import {
  drawChoiceGroup, element, evaluation, keepFocus, moveName, participationPhrase, valueName,
} from "./ui.js";

const LEVELS = Object.keys(FOUNDER_LEVELS); // from easiest to toughest
const CHOICES = {
  total: [["2", "2"], ["4", "4"], ["6", "6"]],
  odds: [["pessimistic", "Pessimistic"], ["normal", "Normal"], ["optimistic", "Optimistic"]],
  founder: LEVELS.map((level) => [level, FOUNDER_LEVELS[level].name]),
};
const FOUNDER_PAUSE = 700; // milliseconds, so you can see your own move land first

const settings = { total: "4", odds: "normal", founder: "firm" };
const byId = (id) => document.getElementById(`practice-${id}`);
let table = null;
let openInAnalysis = null;
let scores = null;
let game = null;
let ranked = null; // every move for the side to play, best first
let founderTimer = null;

// ---------- Words ----------

const millions = (dollars) => {
  if (dollars > 0 && dollars < 5000) return "less than $0.01M";
  return `$${(dollars / 1e6).toFixed(2)}M`;
};

function dealName([preMoney, preference, participation]) {
  return `${valueName(0, preMoney)} pre-money, ${valueName(1, preference)} preference, `
    + participationPhrase(participation);
}

// One plain-English sentence about the founder's latest reply.
function explainReply({ before, move }, after) {
  if (move === ACCEPT) {
    return after.signed
      ? "The founder accepted too, so the deal is signed."
      : "The founder accepted the current deal.";
  }
  const [position, value] = move;
  const from = valueName(position, before.terms[position]);
  const to = valueName(position, value);
  const change = [
    `raised the pre-money price from ${from} to ${to}`,
    `cut your preference from ${from} to ${to}`,
    value === "none" ? "removed your participation" : `limited your participation to a ${to}`,
  ][position];
  const drop = scores[before.terms.join("|")] - scores[after.terms.join("|")];
  return `The founder ${change}, which lowers your average payout by ${millions(drop)}.`;
}

// ---------- Actions ----------

function startGame() {
  clearTimeout(founderTimer);
  scores = scenarioScores(table, settings.odds);
  game = newGame(Number(settings.total), settings.founder);
  ranked = rankedMoves(game, scores);
  byId("reply").textContent = "You move first. Change one term or accept the deal.";
  render();
  byId("turn").focus();
}

function backToSetup() {
  clearTimeout(founderTimer);
  game = null;
  render();
  byId("start").focus();
}

function afterMove() {
  ranked = isOver(game, scores) ? [] : rankedMoves(game, scores);
  render();
  if (ranked.length === 0) byId("summary-title").focus();
}

function yourMove(move) {
  game = investorMove(game, move, ranked);
  byId("reply").textContent = "The founder is thinking…";
  afterMove();
  if (ranked.length > 0) {
    byId("turn").focus();
    founderTimer = setTimeout(founderReply, FOUNDER_PAUSE);
  } else {
    byId("reply").textContent = "You accepted too, so the deal is signed.";
  }
}

function founderReply() {
  game = founderMove(game, ranked);
  byId("reply").textContent = explainReply(game.history.at(-1), game.state);
  afterMove();
}

// ---------- Drawing ----------

function drawSetup() {
  for (const [name, options] of Object.entries(CHOICES)) {
    drawChoiceGroup(byId(name), name, options, settings[name], (value) => {
      settings[name] = value;
      render();
    });
  }
  const { tolerance } = FOUNDER_LEVELS[settings.founder];
  let note = tolerance === 0
    ? "This founder always plays its best reply."
    : `This founder picks at random from replies within ${millions(tolerance * 1e6)} of its best one.`;
  if (settings.odds === "pessimistic") {
    note += " With pessimistic odds, scores are close together, so founder levels feel more alike.";
  }
  byId("note").textContent = note;
}

function drawSummary() {
  const result = summarize(game, scores);
  const score = evaluation(result.score, scores);
  const best = evaluation(result.bestLine.score, scores);
  const mistake = result.biggestMistake;

  byId("final-deal").textContent = `${dealName(result.terms)}. `
    + (result.signed ? "Signed by both sides." : "The moves ran out.");
  byId("final-score").textContent = dollars(score);
  byId("mistake").textContent = mistake
    ? `Move ${mistake.number}, ${moveName(mistake.move)}, cost you ${millions(mistake.loss)}. `
      + `The best move was ${moveName(mistake.bestMove)}.`
    : "None. You found a best move every time.";
  byId("gave-up").textContent = result.founderGaveUp > 0
    ? `${millions(result.founderGaveUp)} compared with its best replies.`
    : "Nothing. It played a best reply every time.";

  byId("best-line").replaceChildren(...result.bestLine.history.map(({ before, move }) =>
    element("li", "", `${before.investorTurn ? "You" : "Founder"}: ${moveName(move)}`)));
  let comparison = `This ends at ${dollars(best)} if both sides play their best.`;
  if (result.score > result.bestLine.score) {
    comparison += " You did better because the founder gave up value.";
  }
  byId("best-score").textContent = comparison;
  byId("tougher").hidden = game.founder === LEVELS.at(-1);
}

function drawGame() {
  const over = ranked.length === 0;
  const yourTurn = !over && game.state.investorTurn;
  const hintsOn = byId("hints-on").checked;

  byId("level").textContent = FOUNDER_LEVELS[game.founder].name;
  byId("odds-now").textContent = CHOICES.odds.find(([value]) => value === settings.odds)[1];
  byId("left").textContent = `${game.movesLeft} of ${game.totalMoves}`;
  drawDeal(byId("deal"), game.state.terms);
  byId("turn").textContent = over ? "Game over" : yourTurn ? "Your move" : "Founder’s move";

  const scoreParts = {
    section: byId("evaluation"), number: byId("eval-number"),
    top: byId("bar-top"), bottom: byId("bar-bottom"), meaning: byId("meaning"),
  };
  drawScore(scoreParts, game.state, scores, "investor");
  const bestMoves = ranked.filter(({ score }) => score === ranked[0].score).map(({ move }) => move);
  drawTerms(byId("board"), game.state, {
    legal: yourTurn ? ranked.map((item) => item.move).filter((move) => move !== ACCEPT) : [],
    bestMoves: yourTurn && hintsOn ? bestMoves : [],
    lastMove: game.history.at(-1)?.move,
    view: "investor",
    onMove: yourMove,
  });
  byId("accept").disabled = !yourTurn;

  byId("coach").hidden = over;
  byId("hints-area").hidden = !hintsOn;
  if (yourTurn) drawBestMoves(byId("hints"), ranked, scores, yourMove);
  else byId("hints").replaceChildren(element("li", "empty", "Hints return on your next move."));

  drawHistory(byId("history"), game.history, "None yet.", (entry) => entry.before.investorTurn);
  byId("summary").hidden = !over;
  if (over) drawSummary();
}

function draw() {
  byId("setup").hidden = game !== null;
  byId("game").hidden = game === null;
  if (game === null) drawSetup();
  else drawGame();
}

const render = () => keepFocus(byId("panel-content"), draw);

// ---------- Start ----------

export function startPractice(loadedTable, showInAnalysis) {
  table = loadedTable;
  openInAnalysis = showInAnalysis;
  byId("start").addEventListener("click", startGame);
  byId("again").addEventListener("click", startGame);
  byId("new").addEventListener("click", backToSetup);
  byId("accept").addEventListener("click", () => yourMove(ACCEPT));
  byId("hints-on").addEventListener("change", render);
  byId("tougher").addEventListener("click", () => {
    settings.founder = LEVELS[LEVELS.indexOf(game.founder) + 1];
    startGame();
  });
  byId("open").addEventListener("click", () => openInAnalysis(game.state.terms, settings.odds));
  byId("start").disabled = false;
  render();
}
