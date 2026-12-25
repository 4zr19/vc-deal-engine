// Shows a plain-English definition when a term is tapped, hovered or focused.
// The words come from the "What the terms mean" list, so there is one copy of each.

const tip = document.createElement("div");
tip.id = "explanation";
tip.className = "explanation";
tip.setAttribute("role", "tooltip");
tip.hidden = true;
document.body.append(tip);

let owner = null; // the word being explained
let pinned = false; // true after a tap or click, so moving the mouse away keeps it open
let timer = 0;

function show(trigger, pin = false) {
  clearTimeout(timer);
  close();
  owner = trigger;
  pinned = pin;
  for (const key of trigger.dataset.explain.split(" ")) {
    const entry = document.getElementById(`term-${key}`);
    const title = document.createElement("strong");
    title.textContent = entry.querySelector("dt").textContent;
    const text = document.createElement("p");
    text.textContent = entry.querySelector("dd").textContent;
    tip.append(title, text);
  }
  trigger.setAttribute("aria-describedby", tip.id);
  tip.hidden = false;

  // Sit under the word, or above it when there is no room below.
  const word = trigger.getBoundingClientRect();
  const left = Math.min(word.left, document.documentElement.clientWidth - tip.offsetWidth - 12);
  const below = word.bottom + 6;
  const fits = below + tip.offsetHeight < window.innerHeight;
  tip.style.left = `${Math.max(12, left)}px`;
  tip.style.top = `${fits ? below : Math.max(12, word.top - tip.offsetHeight - 6)}px`;
}

function close() {
  owner?.removeAttribute("aria-describedby");
  owner = null;
  tip.hidden = true;
  tip.replaceChildren();
}

const closeSoon = () => {
  if (!pinned) timer = setTimeout(close, 150);
};
const triggerOf = (event) => event.target.closest?.("[data-explain]");

document.addEventListener("pointerover", (event) => {
  if (event.pointerType !== "mouse") return;
  const trigger = triggerOf(event);
  if (trigger && trigger !== owner) show(trigger);
  else if (trigger || tip.contains(event.target)) clearTimeout(timer);
});
document.addEventListener("pointerout", (event) => {
  if (event.pointerType === "mouse" && (triggerOf(event) || tip.contains(event.target))) closeSoon();
});
document.addEventListener("click", (event) => {
  const trigger = triggerOf(event);
  if (trigger && !(trigger === owner && pinned)) show(trigger, true);
  else if (!tip.contains(event.target)) close();
});
document.addEventListener("focusin", (event) => {
  const trigger = triggerOf(event);
  if (trigger?.matches(":focus-visible") && trigger !== owner) show(trigger);
});
document.addEventListener("focusout", (event) => {
  if (triggerOf(event) === owner && !pinned) close();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") close();
});
window.addEventListener("scroll", () => owner && close(), { passive: true });
