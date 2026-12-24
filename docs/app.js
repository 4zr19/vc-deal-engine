// Draws the page and responds to clicks. The rules and search live in engine.js.

import {
  ACCEPT, BASE_TERMS, OPTIONS, legalMoves, play, qualityLabel, rankMoves, scenarioScores, scoreOf, start,
} from "./engine.js";

const TERM_NAMES = ["Pre-money", "Preference", "Participation"];
const PARTICIPATION_NAMES = {
  none: "None", cap_2x: "2x cap", cap_3x: "3x cap", cap_5x: "5x cap", uncapped: "Uncapped",
};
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

// ---------- Small helpers ----------

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function valueName(position, value) {
  if (position === 0) return `$${value / 1e6}M`;
  if (position === 1) return `${value}x`;
  return PARTICIPATION_NAMES[value];
}

function moveName(move) {
  if (move === ACCEPT) return "Accept deal";
  return `${TERM_NAMES[move[0]]} ${valueName(...move)}`;
}

// A score compared with the base deal, in $ millions: +1.00 means +$1M.
function evaluation(score, scores) {
  return (score - scores[BASE_TERMS.join("|")]) / 1e6;
}

function signed(number) {
  const text = Math.abs(number).toFixed(2);
  if (text === "0.00") return text;
  return (number > 0 ? "+" : "−") + text;
}

const sideName = (investorTurn) => (investorTurn ? "Investor" : "Founders");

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

// ---------- Drawing ----------

function drawChoices() {
  for (const [name, options] of Object.entries(CHOICES)) {
    const buttons = options.map(([value, label]) => {
      const button = element("button", "", label);
      button.type = "button";
      button.dataset.key = `${name}-${value}`;
      button.setAttribute("aria-pressed", String(settings[name] === value));
      button.addEventListener("click", () => choose(name, value));
      return button;
    });
    byId(name).replaceChildren(...buttons);
  }
}

function drawEvaluation(scores) {
  const value = evaluation(scoreOf(state, scores), scores);
  const largest = Math.max(...Object.values(scores).map((s) => Math.abs(evaluation(s, scores))));
  const investorShare = 50 + (50 * value) / largest;
  byId("eval-number").textContent = signed(value);
  byId("bar").classList.toggle("flipped", settings.view === "founders");
  byId("bar-investor").style.height = `${investorShare}%`;

  let text = "This is worth the same to the investor as the base deal.";
  if (signed(value) !== "0.00") {
    const amount = `$${Math.abs(value).toFixed(2)}M`;
    const goodForInvestor = value > 0;
    const goodForYou = goodForInvestor === (settings.view === "investor");
    text = `The investor averages ${amount} ${goodForInvestor ? "more" : "less"} than in the base deal. `
      + `That's ${goodForYou ? "good" : "bad"} for you as ${settings.view === "investor" ? "the investor" : "the founders"}.`;
  }
  byId("meaning").textContent = text;
}

function drawBoard(scores, bestMove) {
  const legal = new Set(legalMoves(state, scores).map(String));
  // Your own side sits at the bottom, as on a chess board.
  const ranks = settings.view === "investor" ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0];
  const nodes = TERM_NAMES.map((name) => element("div", "column-name", name));
  const sides = ["Founders’ side", "Investor’s side"];
  if (settings.view === "founders") sides.reverse();
  nodes.unshift(element("div", "side-name", sides[0]));

  ranks.forEach((rank, row) => {
    OPTIONS.forEach((options, position) => {
      const value = options[rank];
      const move = [position, value];
      const isCurrent = state.terms[position] === value;
      const isUsed = state.used[position].includes(value) && !isCurrent;
      const isLegal = legal.has(String(move));
      const isBest = String(move) === String(bestMove);

      const square = element("button", "square", valueName(position, value));
      square.type = "button";
      square.dataset.key = `square-${move}`;
      square.classList.toggle("dark", (row + position) % 2 === 1);
      square.classList.toggle("current", isCurrent);
      square.classList.toggle("used", isUsed);
      square.classList.toggle("legal", isLegal);
      square.classList.toggle("best", isBest);
      square.disabled = !isLegal;

      let status = "not available this turn";
      if (isCurrent) status = "current value";
      else if (isUsed) status = "already used";
      else if (isBest) status = "best move";
      else if (isLegal) status = "available";
      square.setAttribute("aria-label", `${moveName(move)}, ${status}`);
      square.addEventListener("click", () => makeMove(move));
      nodes.push(square);
    });
  });
  nodes.push(element("div", "side-name", sides[1]));
  byId("board").replaceChildren(...nodes);
}

function drawMoves(ranked, scores) {
  const items = ranked.slice(0, 3).map(({ score, move, reply }) => {
    const label = qualityLabel(score, ranked[0].score);
    const button = element("button", "move");
    button.type = "button";
    button.dataset.key = `move-${move}`;
    button.append(
      element("span", "move-name", moveName(move)),
      element("span", "move-score", signed(evaluation(score, scores))),
      element("span", `quality ${label}`, label),
      element("span", "move-reply", reply ? `Expected reply: ${moveName(reply)}` : "No reply searched"),
    );
    button.addEventListener("click", () => makeMove(move));
    const item = element("li");
    item.append(button);
    return item;
  });
  byId("moves").replaceChildren(...items);

  const turns = settings.depth === "1" ? "this turn" : `${settings.depth} turns of best play`;
  byId("moves-hint").textContent = state.signed
    ? "The deal is signed. Undo to explore another line, or reset to start again."
    : `Scores are after ${turns}. Plus favors the investor, minus favors the founders.`;
}

function drawHistory() {
  const items = history.map(({ before, move, label }) => {
    const item = element("li");
    const from = move === ACCEPT ? "" : ` (was ${valueName(move[0], before.terms[move[0]])})`;
    item.append(
      element("span", "", `${sideName(before.investorTurn)}: ${moveName(move)}${from}`),
      element("span", `quality ${label}`, label),
    );
    return item;
  });
  if (items.length === 0) items.push(element("li", "empty", "None yet. Pick a square or a top move."));
  byId("history").replaceChildren(...items);
}

function render() {
  const focused = document.activeElement?.dataset?.key;
  const scores = scenarioScores(table, settings.scenario);
  const ranked = rankMoves(state, Number(settings.depth), scores);

  drawChoices();
  drawEvaluation(scores);
  drawBoard(scores, ranked[0]?.move);
  drawMoves(ranked, scores);
  drawHistory();

  let turn = `${sideName(state.investorTurn)} to move`;
  if (state.signed) turn = "Deal signed";
  else if (state.otherSideAccepted) turn += ` (${sideName(!state.investorTurn).toLowerCase()} accepted)`;
  byId("turn").textContent = turn;
  byId("accept").disabled = state.signed;
  byId("undo").disabled = history.length === 0;

  // Redrawing removes the focused button, so put keyboard focus back.
  if (focused) document.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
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
} catch (error) {
  console.error(error);
  byId("turn").textContent = "Couldn't load the deal scores. Refresh the page to try again.";
}
