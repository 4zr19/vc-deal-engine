// Opens and closes the deal-term menus, by mouse, touch or keyboard.
// A menu is a ".term-toggle" button followed by its hidden ".term-menu".

const openToggle = () => document.querySelector('.term-toggle[aria-expanded="true"]');

export function setOpen(toggle, open) {
  toggle.setAttribute("aria-expanded", String(open));
  toggle.nextElementSibling.hidden = !open;
}

export function closeMenu() {
  const toggle = openToggle();
  if (toggle) setOpen(toggle, false);
}

document.addEventListener("click", (event) => {
  // A best-move row with ties opens its term's menu.
  const opener = event.target.closest("[data-opens-term]");
  if (opener) {
    const target = opener.closest('[role="tabpanel"]')
      .querySelector(`[data-key="term-${opener.dataset.opensTerm}"]`);
    closeMenu();
    setOpen(target, true);
    target.nextElementSibling.querySelector("button:enabled").focus();
    return;
  }
  const toggle = event.target.closest(".term-toggle");
  const wasOpen = toggle?.getAttribute("aria-expanded") === "true";
  if (event.target.closest(".term-menu")) return;
  closeMenu();
  if (toggle && !wasOpen) setOpen(toggle, true);
});

document.addEventListener("keydown", (event) => {
  const dropdown = event.target.closest?.(".dropdown");
  if (!dropdown) return;
  const toggle = dropdown.querySelector(".term-toggle");
  if (event.key === "Escape" && toggle === openToggle()) {
    closeMenu();
    toggle.focus();
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  if (toggle !== openToggle()) {
    closeMenu();
    setOpen(toggle, true);
  }
  // The arrow keys step through the values you can choose, and wrap around.
  const choices = [...dropdown.querySelectorAll(".term-menu button:enabled")];
  if (choices.length === 0) return;
  const step = event.key === "ArrowDown" ? 1 : -1;
  const from = choices.indexOf(document.activeElement);
  const next = from === -1 ? (step === 1 ? 0 : choices.length - 1) : from + step;
  choices[(next + choices.length) % choices.length].focus();
});

document.addEventListener("focusout", (event) => {
  const dropdown = event.target.closest?.(".dropdown");
  if (dropdown && event.relatedTarget && !dropdown.contains(event.relatedTarget)) closeMenu();
});
