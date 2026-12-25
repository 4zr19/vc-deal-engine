// Draws the bar, deal terms and move lists for both tabs. It only displays what engine.js decides.

import { OPTIONS, scoreOf } from "./engine.js";
import { closeMenu, setOpen } from "./dropdown.js";
import {
  TERM_NAMES, dollars, element, evaluation, moveName, participationPhrase, sideName, signed, valueName,
} from "./ui.js";

const TERM_KEYS = ["pre-money", "preference", "participation cap"];
// Chess notation beside each word, so labels never rely on color.
const MARKS = { best: "!!", good: "!", mistake: "?", blunder: "??" };

function qualityMark(label) {
  const node = element("span", `quality ${label}`);
  const mark = element("span", "mark", MARKS[label]);
  mark.setAttribute("aria-hidden", "true");
  node.append(mark, label[0].toUpperCase() + label.slice(1));
  return node;
}

// A word that explains itself on tap, hover or keyboard focus. See explain.js.
function explained(text, key) {
  const button = element("button", "explained", text);
  button.type = "button";
  button.dataset.explain = key;
  button.dataset.key = `explain-${key}-${text}`;
  return button;
}

// parts: { section, number, top, bottom, meaning }
// view is the side at the bottom of the bar. own is { side, value, note }: what that
// side would get by signing now, compared with the base deal in $ millions. Without it, the
// score is the investor's, as in the Chess-style search.
export function drawScore(parts, state, scores, view, own = null) {
  const payee = own?.side ?? "investor";
  // The bar needs the change from the investor's side. For the founders it is the opposite.
  let value = evaluation(scoreOf(state, scores), scores);
  if (own) value = payee === "founders" ? -own.value : own.value;
  const largest = Math.max(...Object.values(scores).map((s) => Math.abs(evaluation(s, scores))));
  const investorShare = Math.min(100, Math.max(0, 50 + (50 * value) / largest));
  const flipped = view === "founders";

  const shown = payee === "founders" ? -value : value;
  parts.number.textContent = dollars(shown);
  parts.number.classList.toggle("zero", dollars(shown) === "$0.00M");
  parts.section.style.setProperty("--share", investorShare);
  parts.section.style.setProperty("--line", flipped ? investorShare : 100 - investorShare);
  parts.section.classList.toggle("flipped", flipped);
  // The score sits on whichever side of the line has more room.
  parts.section.classList.toggle("in-founders", investorShare < 50);
  parts.top.textContent = flipped ? "Investor" : "Founders";
  parts.bottom.textContent = flipped ? "Founders" : "Investor";

  let text = `Worth the same to the ${payee} as the base deal.`;
  if (signed(value) !== "0.00") {
    const averages = payee === "founders" ? "The founders average" : "The investor averages";
    text = `${averages} $${Math.abs(value).toFixed(2)}M ${shown > 0 ? "more" : "less"} than in the base deal${own?.note ?? ""}. `
      + `That’s ${(value > 0) === !flipped ? "good" : "bad"} for the ${flipped ? "founders" : "investor"}.`;
  }
  parts.meaning.textContent = text;
}

export function drawDeal(container, [preMoney, preference, participation]) {
  // Keeps each comma on the same line as the word before it.
  const withComma = (text, key) => {
    const words = element("span", "nowrap");
    words.append(explained(text, key), ",");
    return words;
  };
  container.replaceChildren(
    `$2M at ${valueName(0, preMoney)} `, withComma("pre-money", TERM_KEYS[0]),
    ` ${valueName(1, preference)} `, withComma("liquidation preference", TERM_KEYS[1]),
    " ", explained(participationPhrase(participation), TERM_KEYS[2]),
  );
}

// One dropdown for each deal term.
// legal lists the moves that can be clicked. Every move in bestMoves is marked.
export function drawTerms(container, state, { legal, bestMoves, lastMove, view, onMove }) {
  const legalMoves = new Set(legal.map(String));
  const best = new Set(bestMoves.map(String));
  const openKey = container.querySelector('[aria-expanded="true"]')?.dataset.key;

  container.replaceChildren(...TERM_NAMES.map((name, position) => {
    // The values that suit your own side sit at the bottom.
    const values = view === "investor" ? OPTIONS[position] : [...OPTIONS[position]].reverse();
    const isLegal = (value) => legalMoves.has(String([position, value]));
    const isBest = (value) => isLegal(value) && best.has(String([position, value]));

    const menu = element("div", "term-menu");
    menu.id = `${container.id}-menu-${position}`;
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", `${name} values`);
    menu.append(...values.map((value) => {
      const move = [position, value];
      let status = ["", "Unavailable"];
      if (state.terms[position] === value) status = ["current", "Current"];
      else if (state.used[position].includes(value)) status = ["used", "Used"];
      else if (isBest(value)) status = ["legal best", "Best"];
      else if (isLegal(value)) status = ["legal", ""];

      const option = element("button", `square ${status[0]}`.trim());
      option.type = "button";
      option.dataset.key = `square-${move}`;
      option.disabled = !isLegal(value);
      option.append(element("span", "", valueName(position, value)));
      option.append(isBest(value) ? qualityMark("best") : element("small", "", status[1]));
      option.setAttribute("aria-label", `${moveName(move)}, ${(status[1] || "Available").toLowerCase()}`);
      option.addEventListener("click", () => {
        closeMenu();
        onMove(move);
      });
      return option;
    }));

    const choices = values.filter(isLegal).length;
    const hasBest = values.some(isBest);
    const current = valueName(position, state.terms[position]);
    let note = choices === 0 ? "No changes" : `${choices} ${choices === 1 ? "choice" : "choices"}`;
    if (hasBest) note = "Has best move";

    const toggle = element("button", "term-toggle");
    toggle.type = "button";
    toggle.dataset.key = `term-${position}`;
    toggle.setAttribute("aria-controls", menu.id);
    toggle.setAttribute("aria-label", `${name}: ${current}. ${note}`);
    toggle.classList.toggle("has-best", hasBest);
    toggle.classList.toggle("moved", String(lastMove) === String([position, state.terms[position]]));
    toggle.append(element("span", "term-value", current), element("small", "term-note", note));

    const dropdown = element("div", "dropdown");
    dropdown.append(toggle, menu);
    setOpen(toggle, toggle.dataset.key === openKey);

    const heading = element("div", "term-name");
    heading.append(explained(name, TERM_KEYS[position]));
    const term = element("div", "term");
    term.append(heading, dropdown);
    return term;
  }));
}

// rows comes from best_moves.js. A row with tied moves opens that term's menu, so you
// can choose between them (see dropdown.js).
export function drawBestMoves(container, rows, onMove) {
  container.replaceChildren(...rows.map(({ name, move, score, detail, label, tied }) => {
    const button = element("button", "move");
    button.type = "button";
    button.dataset.key = `move-${move}`;
    button.append(
      element("span", "move-name", name), element("span", "move-score", score),
      element("span", "move-reply", detail), qualityMark(label),
    );
    if (tied) button.dataset.opensTerm = move[0];
    else button.addEventListener("click", () => onMove(move));
    const item = element("li");
    item.append(button);
    return item;
  }));
}

// Facts above the board, as [name, value] pairs.
export function drawStatus(container, items) {
  container.replaceChildren(...items.map(([name, value]) => {
    const item = element("div");
    item.append(element("dt", "", name), element("dd", "", value));
    return item;
  }));
}

// Each entry is { before, move, label }. showLabel decides which moves get a label.
export function drawHistory(container, history, emptyText, showLabel = () => true) {
  const items = history.map((entry) => {
    const { before, move, label } = entry;
    const item = element("li");
    const words = element("span", "", `${sideName(before.investorTurn)}: ${moveName(move)}`);
    if (Array.isArray(move)) words.append(element("small", "", `was ${valueName(move[0], before.terms[move[0]])}`));
    item.append(words);
    if (showLabel(entry)) item.append(qualityMark(label));
    return item;
  });
  if (items.length === 0) items.push(element("li", "empty", emptyText));
  container.replaceChildren(...items);
}
