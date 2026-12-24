// Loads the scores, switches tabs and runs the Analysis tab.
// The rules and search live in engine.js, and shared drawing code in ui.js.

import { ACCEPT, legalMoves, play, qualityLabel, rankMoves, scenarioScores, start } from "./engine.js";
import { startPractice } from "./practice_tab.js";
import {
  drawBoard, drawChoiceGroup, drawEvaluation, drawMoveHistory, drawTopMoves, keepFocus, sideName,
} from "./ui.js";

const CHOICES = {
  scenario: [["pessimistic", "Pessimistic"], ["normal", "Normal"], ["optimistic", "Optimistic"]],
  view: [["investor", "Investor"], ["founders", "Founders"]],
  first: [["investor", "Investor"], ["founders", "Founders"]],
  depth: [["1", "1"], ["3", "3"], ["5", "5"]],
};

const settings = { scenario: "normal", view: "investor", first: "investor", depth: "3" };
const byId = (id) => document.getElementById(id);
let table = null;
let state = start();
let history = []; // each entry: { before, move, label }

// ---------- Actions ----------

function makeMove(move) {
  const scores = scenarioScores(table, settings.scenario);
  const ranked = rankMoves(state, Number(settings.depth), scores);
  const chosen = ranked.find((item) => String(item.move) === String(move));
  history.push({ before: state, move, label: qualityLabel(chosen.score, ranked[0].score) });
  state = play(state, move);
  render();
}

function undo() {
  if (history.length > 0) state = history.pop().before;
  render();
}

function reset() {
  state = start(settings.first === "investor");
  history = [];
  render();
}

function choose(name, value) {
  settings[name] = value;
  if (name === "first") reset();
  else render();
}

// Show a finished Practice deal as a fresh position, with the investor to move.
function openInAnalysis(terms, scenario) {
  settings.scenario = scenario;
  settings.first = "investor";
  state = { ...start(true), terms: [...terms], used: terms.map((value) => [value]) };
  history = [];
  render();
  selectTab("analysis");
  byId("analysis-tab").focus();
}

// ---------- Drawing ----------

function draw() {
  const scores = scenarioScores(table, settings.scenario);
  const ranked = rankMoves(state, Number(settings.depth), scores);

  for (const [name, options] of Object.entries(CHOICES)) {
    drawChoiceGroup(byId(name), name, options, settings[name], (value) => choose(name, value));
  }
  const evaluationParts = {
    number: byId("eval-number"), bar: byId("bar"), fill: byId("bar-investor"), meaning: byId("meaning"),
  };
  drawEvaluation(evaluationParts, state, scores, settings.view);
  drawBoard(byId("board"), state, {
    legal: legalMoves(state, scores), bestMove: ranked[0]?.move, view: settings.view, onMove: makeMove,
  });
  drawTopMoves(byId("moves"), ranked, scores, makeMove);
  drawMoveHistory(byId("history"), history, "None yet. Pick a square or a top move.");

  const turns = settings.depth === "1" ? "this turn" : `${settings.depth} turns of best play`;
  byId("moves-hint").textContent = state.signed
    ? "The deal is signed. Undo to explore another line, or reset to start again."
    : `Scores are after ${turns}. Plus favors the investor, minus favors the founders.`;

  let turn = `${sideName(state.investorTurn)} to move`;
  if (state.signed) turn = "Deal signed";
  else if (state.otherSideAccepted) turn += ` (${sideName(!state.investorTurn).toLowerCase()} accepted)`;
  byId("turn").textContent = turn;
  byId("accept").disabled = state.signed;
  byId("undo").disabled = history.length === 0;
}

const render = () => keepFocus(byId("analysis-panel"), draw);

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

byId("accept").addEventListener("click", () => makeMove(ACCEPT));
byId("undo").addEventListener("click", undo);
byId("reset").addEventListener("click", reset);

try {
  const response = await fetch("deal_scores.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  table = await response.json();
  render();
  startPractice(table, openInAnalysis);
} catch (error) {
  console.error(error);
  const message = "Couldn't load the deal scores. Refresh the page to try again.";
  byId("turn").textContent = message;
  byId("practice-note").textContent = message;
}
