// Draws the "What each change adds" chart. The numbers come from payout_curves.py.

const SERIES = [
  { key: "price", name: "Lower price ($6M)", short: "Lower price", phrase: "a lower price" },
  { key: "participation", name: "Uncapped participation", short: "Participation", phrase: "uncapped participation" },
  { key: "preference", name: "2x preference", short: "2x preference", phrase: "a 2x preference" },
];
const X_TICKS = [0, 10, 20, 30, 40, 50];
const Y_TICKS = [0, 0.5, 1, 1.5, 2, 2.5];
const HEIGHT = 300;
const TABLE_EXITS = [1, 2, 5, 10, 16, 20, 32, 50];

const byId = (id) => document.getElementById(id);
let curves = null;
let toExit = null; // turns a horizontal position on the chart into an exit value

function svg(tag, attributes, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function html(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const money = (millions) => `$${millions.toFixed(2)}M`;
const extraAt = (key, index) => curves.extra[key][index];

function draw() {
  const index = Number(byId("exit-slider").value);
  const exit = curves.exits[index];
  const width = byId("chart").clientWidth;
  // Lines are named at their right-hand ends when there is room for the words.
  const isWide = width >= 560;
  const box = { left: 48, right: width - (isWide ? 112 : 22), top: 12, bottom: HEIGHT - 44 };
  const x = (value) => box.left + (value / 50) * (box.right - box.left);
  const y = (value) => box.bottom - (value / 2.5) * (box.bottom - box.top);
  toExit = (position) => ((position - box.left) / (box.right - box.left)) * 50;

  const picture = svg("svg", { width, height: HEIGHT, "aria-hidden": "true" });
  for (const tick of Y_TICKS) {
    picture.append(
      svg("line", { class: "grid", x1: box.left, x2: box.right, y1: y(tick), y2: y(tick) }),
      svg("text", { x: box.left - 8, y: y(tick) + 4, "text-anchor": "end" }, tick === 0 ? "$0" : `$${tick}M`),
    );
  }
  for (const tick of X_TICKS) {
    picture.append(svg("text", { x: x(tick), y: box.bottom + 18, "text-anchor": "middle" }, tick === 0 ? "$0" : `$${tick}M`));
  }
  picture.append(
    svg("text", { x: (box.left + box.right) / 2, y: HEIGHT - 6, "text-anchor": "middle" }, "Company sells for"),
    svg("line", { class: "crosshair", x1: x(exit), x2: x(exit), y1: box.top, y2: box.bottom }),
  );
  for (const { key, short } of SERIES) {
    const points = curves.exits.map((value, i) => `${x(value).toFixed(1)},${y(extraAt(key, i)).toFixed(1)}`);
    picture.append(svg("polyline", { class: `line ${key}`, points: points.join(" ") }));
    if (isWide) {
      picture.append(svg("text", { class: "end-label", x: box.right + 10, y: y(curves.extra[key].at(-1)) + 4 }, short));
    }
  }
  for (const { key } of SERIES) {
    picture.append(svg("circle", { class: `dot ${key}`, cx: x(exit), cy: y(extraAt(key, index)), r: 5 }));
  }
  byId("chart").replaceChildren(picture);

  // The legend doubles as the readout for the selected exit.
  byId("chart-legend").replaceChildren(...SERIES.map(({ key, name }) => {
    const item = html("li");
    item.append(html("span", `key ${key}`), html("strong", "", `+${money(extraAt(key, index))}`), html("span", "", name));
    return item;
  }));
  byId("exit-value").textContent = `$${exit}M`;
  byId("exit-slider").setAttribute("aria-valuetext", `$${exit}M exit`);
  byId("chart-sentence").textContent = describe(exit, index);
}

// One plain-English sentence about the selected exit.
function describe(exit, index) {
  if (exit === 0) return "If the company is worth nothing, nobody gets paid, whatever the terms say.";
  const start = `In a $${exit}M sale, the base deal pays the investor ${money(curves.base[index])}.`;
  const ranked = SERIES.map(({ key, phrase }) => ({ phrase, extra: extraAt(key, index) }))
    .sort((a, b) => b.extra - a.extra);
  if (ranked[0].extra === 0) return `${start} The investor already takes everything, so no term adds anything.`;
  const tied = ranked[0].extra - ranked[1].extra < 1e-6;
  const best = tied ? `${ranked[0].phrase} and ${ranked[1].phrase} add` : `${ranked[0].phrase} adds`;
  return `${start} Here, ${best} the most: ${money(ranked[0].extra)}${tied ? " each" : ""}.`;
}

function drawTable() {
  const rows = TABLE_EXITS.map((exit) => {
    const index = curves.exits.indexOf(exit);
    const row = html("tr");
    const heading = html("th", "", `$${exit}M`);
    heading.scope = "row";
    row.append(heading, html("td", "", money(curves.base[index])));
    row.append(...SERIES.map(({ key }) => html("td", "", `+${money(extraAt(key, index))}`)));
    return row;
  });
  byId("chart-table").replaceChildren(...rows);
}

function followPointer(event) {
  const exit = toExit(event.clientX - byId("chart").getBoundingClientRect().left);
  byId("exit-slider").value = Math.round(Math.min(50, Math.max(0, exit)) * 2);
  draw();
}

try {
  const response = await fetch("payout_curves.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  curves = await response.json();
  byId("exit-slider").disabled = false;
  byId("exit-slider").addEventListener("input", draw);
  byId("chart").addEventListener("pointermove", followPointer);
  byId("chart").addEventListener("pointerdown", followPointer);
  new ResizeObserver(draw).observe(byId("chart"));
  drawTable();
  draw();
} catch (error) {
  console.error(error);
  byId("chart-sentence").textContent = "Couldn't load the chart. Refresh the page to try again.";
}
