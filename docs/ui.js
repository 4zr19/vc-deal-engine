// Drawing code shared by the Analysis and Practice tabs.

import { ACCEPT, BASE_TERMS, OPTIONS, qualityLabel, scoreOf } from "./engine.js";

export const TERM_NAMES = ["Pre-money", "Preference", "Participation"];
const PARTICIPATION_NAMES = {
  none: "None", cap_2x: "2x cap", cap_3x: "3x cap", cap_5x: "5x cap", uncapped: "Uncapped",
};

// ---------- Words and numbers ----------

export function valueName(position, value) {
  if (position === 0) return `$${value / 1e6}M`;
  if (position === 1) return `${value}x`;
  return PARTICIPATION_NAMES[value];
}

export function moveName(move) {
  if (move === ACCEPT) return "Accept deal";
  return `${TERM_NAMES[move[0]]} ${valueName(...move)}`;
}

export const sideName = (investorTurn) => (investorTurn ? "Investor" : "Founders");

// A score compared with the base deal, in $ millions: +1.00 means +$1M.
export function evaluation(score, scores) {
  return (score - scores[BASE_TERMS.join("|")]) / 1e6;
}

export function signed(number) {
  const text = Math.abs(number).toFixed(2);
  if (text === "0.00") return text;
  return (number > 0 ? "+" : "−") + text;
}

// ---------- Page elements ----------

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Fill a group with buttons where one is selected.
export function drawChoiceGroup(container, name, options, selected, onChoose) {
  const buttons = options.map(([value, label]) => {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.key = `${name}-${value}`;
    button.setAttribute("aria-pressed", String(selected === value));
    button.addEventListener("click", () => onChoose(value));
    return button;
  });
  container.replaceChildren(...buttons);
}

export function drawEvaluation({ number, bar, fill, meaning }, state, scores, view) {
  const value = evaluation(scoreOf(state, scores), scores);
  const largest = Math.max(...Object.values(scores).map((s) => Math.abs(evaluation(s, scores))));
  const investorShare = 50 + (50 * value) / largest;
  number.textContent = signed(value);
  bar.classList.toggle("flipped", view === "founders");
  fill.style.height = `${investorShare}%`;

  let text = "This is worth the same to the investor as the base deal.";
  if (signed(value) !== "0.00") {
    const amount = `$${Math.abs(value).toFixed(2)}M`;
    const goodForInvestor = value > 0;
    const goodForYou = goodForInvestor === (view === "investor");
    text = `The investor averages ${amount} ${goodForInvestor ? "more" : "less"} than in the base deal. `
      + `That's ${goodForYou ? "good" : "bad"} for you as ${view === "investor" ? "the investor" : "the founders"}.`;
  }
  meaning.textContent = text;
}

// legal lists the moves that can be clicked. bestMove is outlined, if there is one.
export function drawBoard(container, state, { legal, bestMove, view, onMove }) {
  const legalMoves = new Set(legal.map(String));
  // Your own side sits at the bottom, as on a chess board.
  const ranks = view === "investor" ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0];
  const sides = ["Founders’ side", "Investor’s side"];
  if (view === "founders") sides.reverse();
  const nodes = [element("div", "side-name", sides[0])];
  nodes.push(...TERM_NAMES.map((name) => element("div", "column-name", name)));

  ranks.forEach((rank, row) => {
    OPTIONS.forEach((options, position) => {
      const value = options[rank];
      const move = [position, value];
      const isCurrent = state.terms[position] === value;
      const isUsed = state.used[position].includes(value) && !isCurrent;
      const isLegal = legalMoves.has(String(move));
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
      square.addEventListener("click", () => onMove(move));
      nodes.push(square);
    });
  });
  nodes.push(element("div", "side-name", sides[1]));
  container.replaceChildren(...nodes);
}

// The top 3 moves as buttons, with scores, labels and expected replies.
export function drawTopMoves(container, ranked, scores, onMove) {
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
    button.addEventListener("click", () => onMove(move));
    const item = element("li");
    item.append(button);
    return item;
  });
  container.replaceChildren(...items);
}

// Each entry is { before, move, label }. showLabel decides which moves get a label.
export function drawMoveHistory(container, history, emptyText, showLabel = () => true) {
  const items = history.map((entry) => {
    const { before, move, label } = entry;
    const item = element("li");
    const from = move === ACCEPT ? "" : ` (was ${valueName(move[0], before.terms[move[0]])})`;
    item.append(element("span", "", `${sideName(before.investorTurn)}: ${moveName(move)}${from}`));
    if (showLabel(entry)) item.append(element("span", `quality ${label}`, label));
    return item;
  });
  if (items.length === 0) items.push(element("li", "empty", emptyText));
  container.replaceChildren(...items);
}

// Redrawing removes the focused button, so put keyboard focus back afterwards.
export function keepFocus(panel, draw) {
  const focused = panel.contains(document.activeElement) && document.activeElement.dataset.key;
  draw();
  if (focused) panel.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}
