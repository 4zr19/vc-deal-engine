// Loads the scores, switches tabs and runs the Analysis tab. The rules it follows are in
// analysis.js, and shared drawing code is in board_view.js and ui.js.

import {
  changeRules, fromPractice, playChessMove, rankChessMoves, replay, startAnalysis, undoMove,
} from "./analysis.js";
import { fullGameRows, moveRows } from "./best_moves.js";
import {
  drawBestMoves, drawDeal, drawHistory, drawScore, drawStatus, drawTerms,
} from "./board_view.js";
import { ACCEPT, BASE_TERMS, scenarioScores } from "./engine.js";
import { WALK, createSolver, isOver, makeMove, sideOf, viewSide } from "./practice.js";
import { startPractice } from "./practice_tab.js";
import { NOT_SIGNED, analysisStatus, signingNow } from "./practice_words.js";
import { drawChoiceGroup, keepFocus, sideName } from "./ui.js";

const CHOICES = {
  scenario: [["pessimistic", "Pessimistic"], ["normal", "Normal"], ["optimistic", "Optimistic"]],
  situation: [], // filled from practice_config.json
  view: [["investor", "Investor"], ["founders", "Founders"]],
  first: [["investor", "Investor"], ["founders", "Founders"]],
  depth: [["1", "1"], ["3", "3"], ["5", "5"]],
};

const settings = {
  scenario: "normal", situation: null, view: "investor", first: "investor", chess: false, depth: "3",
};
const byId = (id) => document.getElementById(id);
let table = null;
let config = null;
let solve = null; // solves one exit scenario, shared with the Practice tab
let game = startAnalysis(true);

const solution = () => solve(settings.scenario)[settings.situation];
const isFinished = () => isOver(game) || game.state.signed;

// Every legal move, best first, by whichever rules are in use.
function rankedMoves() {
  if (isFinished()) return [];
  if (!settings.chess) return solution().rank(game.state);
  return rankChessMoves(game, Number(settings.depth), scenarioScores(table, settings.scenario));
}

// ---------- Actions ----------

function playMove(move) {
  game = settings.chess
    ? playChessMove(game, move, rankedMoves())
    : makeMove(game, move, rankedMoves(), solution(), config.turn_cap);
  render();
}

function undo() {
  if (game.history.length > 0) game = undoMove(game);
  render();
}

function reset() {
  game = startAnalysis(settings.first === "investor");
  render();
}

function choose(name, value) {
  settings[name] = value;
  if (name === "first") game = startAnalysis(value === "investor");
  // New odds or a new situation can change how good the earlier moves were.
  if (!settings.chess && (name === "scenario" || name === "situation")) {
    game = replay(game, solution(), config.turn_cap);
  }
  render();
}

// Continue a finished Practice game with the same settings, turn and moves.
function openInAnalysis(practiceGame, scenario) {
  Object.assign(settings, {
    scenario, situation: practiceGame.situation, view: viewSide(practiceGame), first: "investor", chess: false,
  });
  byId("chess").checked = false;
  game = fromPractice(practiceGame, solution(), config.turn_cap);
  render();
  selectTab("analysis");
  byId("analysis-tab").focus();
}

// ---------- Drawing ----------

function turnTitle() {
  if (game.outcome?.kind === "walked") return "No deal";
  if (isFinished()) return "Deal signed";
  const title = `${sideName(game.state.investorTurn)} to move`;
  return game.state.otherSideAccepted
    ? `${title} (${sideName(!game.state.investorTurn).toLowerCase()} accepted)` : title;
}

function movesNote() {
  if (isFinished()) {
    const ending = game.outcome?.kind === "walked"
      ? `The ${sideName(game.outcome.by === "investor").toLowerCase()} walked away, so there is no deal.` : "The deal is signed.";
    return `${ending} Undo to explore another line, or reset to start again.`;
  }
  if (!settings.chess) {
    const owner = game.state.investorTurn ? "investor’s" : "founders’";
    return `The best option for each term. Scores are the ${owner} payout compared with the base deal, if both sides play their best from here.`;
  }
  const turns = settings.depth === "1" ? "this turn" : `${settings.depth} turns of best play`;
  return `The best option for each term. Scores are the investor’s payout after ${turns}, compared with the base deal.`;
}

function draw() {
  const { state, history } = game;
  const { chess, view } = settings;
  const scores = scenarioScores(table, settings.scenario);
  const ranked = rankedMoves();
  const finished = isFinished();

  for (const [name, options] of Object.entries(CHOICES)) {
    drawChoiceGroup(byId(name), name, options, settings[name], (value) => choose(name, value));
  }
  byId("situation-group").hidden = chess;
  byId("depth-group").hidden = !chess;
  byId("status").hidden = chess;
  byId("walk").hidden = chess;

  const scoreParts = {
    section: byId("evaluation"), number: byId("eval-number"),
    top: byId("bar-top"), bottom: byId("bar-bottom"), meaning: byId("meaning"),
  };
  let rows;
  if (chess) {
    drawScore(scoreParts, state, scores, view);
    rows = moveRows(ranked, state.terms, scores[BASE_TERMS.join("|")]);
  } else {
    const solved = solution();
    drawStatus(byId("status"), analysisStatus(game, solved, config, view));
    drawScore(scoreParts, state, scores, view, signingNow(game, solved, view));
    rows = fullGameRows(state, ranked, solved.base);
  }
  if (game.outcome?.kind === "walked") byId("meaning").textContent = NOT_SIGNED;

  const scoreOf = (item) => (chess ? item.score : item.payouts[sideOf(state)]);
  const best = ranked.filter((item) => scoreOf(item) === scoreOf(ranked[0]));
  drawDeal(byId("deal"), state.terms);
  drawTerms(byId("board"), state, {
    legal: ranked.map(({ move }) => move).filter(Array.isArray),
    bestMoves: best.map(({ move }) => move),
    lastMove: history.at(-1)?.move, view, onMove: playMove,
  });
  drawBestMoves(byId("moves"), rows, playMove);
  drawHistory(byId("history"), history, "None yet. Open a term to change it, or pick a best move.");

  byId("moves-title").textContent = finished
    ? "What next?" : `Best moves for the ${sideName(state.investorTurn).toLowerCase()}`;
  byId("moves-hint").textContent = movesNote();
  byId("analysis-panel").classList.remove("waiting");
  byId("analysis-panel").classList.toggle("signed", finished && game.outcome?.kind !== "walked");
  byId("turn").textContent = turnTitle();
  byId("accept").disabled = finished;
  byId("walk").disabled = finished;
  byId("undo").disabled = history.length === 0;
  byId("reset").disabled = false;
}

function render() {
  const panel = byId("analysis-panel");
  const hadFocus = panel.contains(document.activeElement);
  keepFocus(panel, draw);
  // A played value or a disabled button can't keep focus, so keyboard users continue from the heading.
  const focused = document.activeElement;
  if (hadFocus && (!panel.contains(focused) || focused.disabled)) byId("turn").focus({ preventScroll: true });
}

// ---------- Tabs ----------

const TABS = ["analysis", "practice"];

// Tabs only hide and show their panels, so nothing inside them is reset.
function selectTab(name) {
  for (const tab of TABS) {
    const isSelected = tab === name;
    byId(`${tab}-panel`).hidden = !isSelected;
    byId(`${tab}-tab`).setAttribute("aria-selected", String(isSelected));
    byId(`${tab}-tab`).tabIndex = isSelected ? 0 : -1;
  }
}

for (const tab of TABS) {
  byId(`${tab}-tab`).addEventListener("click", () => selectTab(tab));
  byId(`${tab}-tab`).addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const other = TABS.find((name) => name !== tab);
    selectTab(other);
    byId(`${other}-tab`).focus();
  });
}

// ---------- Start ----------

byId("accept").addEventListener("click", () => playMove(ACCEPT));
byId("walk").addEventListener("click", () => playMove(WALK));
byId("chess").addEventListener("change", (event) => {
  settings.chess = event.target.checked;
  game = changeRules(game);
  render();
});
byId("undo").addEventListener("click", undo);
byId("reset").addEventListener("click", reset);
byId("retry").addEventListener("click", () => location.reload());

async function loadJson(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response.json();
}

try {
  const [scores, practiceConfig] = await Promise.all(
    ["deal_scores.json", "practice_config.json"].map(loadJson),
  );
  table = scores;
  config = practiceConfig;
  solve = createSolver(table, config);
  settings.situation = config.default_situation;
  CHOICES.situation = Object.entries(config.founder_situations).map(([key, { name }]) => [key, name]);
  render();
  startPractice(table, config, solve, openInAnalysis);
} catch (error) {
  console.error(error);
  const message = "Couldn't load the deal scores. Refresh the page to try again.";
  byId("turn").textContent = "Couldn’t load the deal scores";
  byId("meaning").textContent = "Check your connection, then try again.";
  byId("analysis-panel").classList.add("failed");
  byId("retry").hidden = false;
  byId("practice-loading").textContent = message;
}
