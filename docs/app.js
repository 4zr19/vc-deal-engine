// Loads the scores, switches tabs and runs the Analysis tab.
// The rules and search live in engine.js, and shared drawing code in board_view.js and ui.js.

import { ACCEPT, BASE_TERMS, legalMoves, play, qualityLabel, rankMoves, scenarioScores, start } from "./engine.js";
import { startPractice } from "./practice_tab.js";
import { drawBestMoves, drawDeal, drawHistory, drawScore, drawTerms } from "./board_view.js";
import { bestByTerm } from "./best_moves.js";
import { drawChoiceGroup, keepFocus, sideName } from "./ui.js";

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
  const scoreParts = {
    section: byId("evaluation"), number: byId("eval-number"),
    top: byId("bar-top"), bottom: byId("bar-bottom"), meaning: byId("meaning"),
  };
  drawScore(scoreParts, state, scores, settings.view);
  drawDeal(byId("deal"), state.terms);
  const bestMoves = ranked.filter(({ score }) => score === ranked[0].score).map(({ move }) => move);
  drawTerms(byId("board"), state, {
    legal: legalMoves(state, scores),
    bestMoves,
    lastMove: history.at(-1)?.move, view: settings.view, onMove: makeMove,
  });
  const rows = bestByTerm(ranked, state.terms).map(({ moves, ...line }) => (moves.length === 1
    ? { ...line, move: moves[0] }
    : { ...line, move: moves[0], reply: null, note: `${moves.length} choices tie. Pick one.`, opensTerm: moves[0][0] }));
  drawBestMoves(byId("moves"), rows, scores[BASE_TERMS.join("|")], makeMove);
  drawHistory(byId("history"), history, "None yet. Open a term to change it, or pick a best move.");

  const turns = settings.depth === "1" ? "this turn" : `${settings.depth} turns of best play`;
  byId("moves-title").textContent = state.signed
    ? "What next?" : `Best moves for the ${sideName(state.investorTurn).toLowerCase()}`;
  byId("moves-hint").textContent = state.signed
    ? "The deal is signed. Undo to explore another line, or reset to start again."
    : `The best option for each term. Scores are after ${turns}, compared with the base deal.`;
  byId("analysis-panel").classList.remove("waiting");
  byId("analysis-panel").classList.toggle("signed", state.signed);

  let turn = `${sideName(state.investorTurn)} to move`;
  if (state.signed) turn = "Deal signed";
  else if (state.otherSideAccepted) turn += ` (${sideName(!state.investorTurn).toLowerCase()} accepted)`;
  byId("turn").textContent = turn;
  byId("accept").disabled = state.signed;
  byId("undo").disabled = history.length === 0;
  byId("reset").disabled = false;
}

function render() {
  const panel = byId("analysis-panel");
  const hadFocus = panel.contains(document.activeElement);
  keepFocus(panel, draw);
  // A played value can't be focused again, so keyboard users continue from the heading.
  if (hadFocus && !panel.contains(document.activeElement)) byId("turn").focus({ preventScroll: true });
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

byId("accept").addEventListener("click", () => makeMove(ACCEPT));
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
  render();
  startPractice(table, practiceConfig, openInAnalysis);
} catch (error) {
  console.error(error);
  const message = "Couldn't load the deal scores. Refresh the page to try again.";
  byId("turn").textContent = "Couldn’t load the deal scores";
  byId("meaning").textContent = "Check your connection, then try again.";
  byId("analysis-panel").classList.add("failed");
  byId("retry").hidden = false;
  byId("practice-loading").textContent = message;
}
