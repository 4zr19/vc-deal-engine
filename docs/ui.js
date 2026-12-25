// Words and controls shared by the Analysis and Practice tabs. The bar and deal terms are in board_view.js.

import { ACCEPT, BASE_TERMS } from "./engine.js";
import { WALK } from "./full_game.js";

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
  if (move === WALK) return "Walk away";
  return `${TERM_NAMES[move[0]]} ${valueName(...move)}`;
}

export function participationPhrase(value) {
  if (value === "none") return "no participation";
  if (value === "uncapped") return "uncapped participation";
  return `participation with a ${valueName(2, value)}`;
}

export const sideName = (investorTurn) => (investorTurn ? "Investor" : "Founders");

// A score compared with the base deal, in $ millions: +1.00 means +$1M.
export function evaluation(score, scores) {
  return (score - scores[BASE_TERMS.join("|")]) / 1e6;
}

export function signed(number, digits = 2) {
  const text = Math.abs(number).toFixed(digits);
  if (Number(text) === 0) return text;
  return (number > 0 ? "+" : "−") + text;
}

// A difference in $ millions as dollars: 0.47 becomes "+$0.47M".
export function dollars(number, digits = 2) {
  const text = signed(number, digits);
  return Number(text) === 0 ? `$${text}M` : `${text[0]}$${text.slice(1)}M`;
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

// Redrawing removes the focused button, so put keyboard focus back afterwards.
export function keepFocus(panel, draw) {
  const focused = panel.contains(document.activeElement) && document.activeElement.dataset.key;
  draw();
  if (focused) panel.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}
