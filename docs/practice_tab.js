// Draws the Practice tab and responds to clicks. The game rules live in practice.js.

import { scenarioScores } from "./engine.js";
import { createFullGame } from "./full_game.js";
import {
  ACCEPT, WALK, bestLine, canShowHints, canShowLabel, chooseEngineMove, isEngineTurn, isOver,
  makeMove, newGame, otherSide, sideOf, summarize, viewSide,
} from "./practice.js";
import {
  dollars, drawBestMoves, drawDeal, drawHistory, drawScore, drawTerms,
} from "./board_view.js";
import {
  drawChoiceGroup, element, keepFocus, moveName, participationPhrase, valueName,
} from "./ui.js";

const ROLES = [["investor", "VC investor"], ["founders", "Founder"], ["both", "Both"]];
const ODDS = [["pessimistic", "Pessimistic"], ["normal", "Normal"], ["optimistic", "Optimistic"]];
const SIDE_NAMES = { investor: "investor", founders: "founder" };
const ENGINE_PAUSE = 700; // milliseconds, so you can see your own move land first

const settings = { role: "investor", odds: "normal", level: "firm" };
const byId = (id) => document.getElementById(`practice-${id}`);
let table = null;
let config = null;
let openInAnalysis = null;
let scores = null;
let solved = null; // the whole game, solved for the chosen exit odds
let game = null;
let ranked = null; // every move for the side to play, best first
let engineTimer = null;

// ---------- Words ----------

const labelOf = (choices, value) => choices.find(([key]) => key === value)[1];
const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
const percent = (share) => `${Math.round(share * 100)}%`;
const levels = () => Object.keys(config.engine_levels); // from easiest to toughest

const millions = (amount) => {
  if (amount > 0 && amount < 5000) return "less than $0.01M";
  return `$${(amount / 1e6).toFixed(2)}M`;
};

// "You" for the side you play, otherwise "The founder" or "The investor".
const who = (side) => (side === game.role ? "You" : `The ${SIDE_NAMES[side]}`);
const ownScore = (payouts, side) => dollars((payouts[side] - solved.base[side]) / 1e6);

function dealName([preMoney, preference, participation]) {
  return `${valueName(0, preMoney)} pre-money, ${valueName(1, preference)} preference, `
    + participationPhrase(participation);
}

// One plain-English sentence about the latest move.
function explainMove({ before, move }) {
  const side = sideOf(before);
  if (move === ACCEPT) return `${who(side)} accepted, so the deal is signed.`;
  if (move === WALK) return `${who(side)} walked away, so there is no deal.`;

  const [term, value] = move;
  const from = valueName(term, before.terms[term]);
  const to = valueName(term, value);
  const changes = side === "investor" ? [
    `cut the pre-money price from ${from} to ${to}`,
    `raised the preference from ${from} to ${to}`,
    `asked for ${participationPhrase(value)}`,
  ] : [
    `raised the pre-money price from ${from} to ${to}`,
    `cut the preference from ${from} to ${to}`,
    value === "none" ? "removed participation" : `limited participation to a ${to}`,
  ];
  const sentence = `${who(side)} ${changes[term]}`;
  if (game.role === "both") return `${sentence}. Pass to the ${SIDE_NAMES[otherSide(side)]}.`;

  const drop = Math.abs(scores[before.terms.join("|")] - scores[game.state.terms.join("|")]);
  return `${sentence}, which lowers your average payout by ${millions(drop)}.`;
}

// ---------- Actions ----------

function startGame() {
  clearTimeout(engineTimer);
  scores = scenarioScores(table, settings.odds);
  solved = createFullGame(scores, table.average_exit[settings.odds], config.walk_away_share);
  game = newGame(settings.role, settings.level);
  byId("reply").textContent = {
    investor: "You move first. Change one term, accept the deal, or walk away.",
    founders: "The investor moves first.",
    both: "The investor moves first. Pass the device after each move.",
  }[game.role];
  continueGame();
}

function backToSetup() {
  clearTimeout(engineTimer);
  game = null;
  render();
  byId("start").focus();
}

// Redraw, then let the engine play if it is its turn.
function continueGame() {
  ranked = isOver(game) ? [] : solved.rank(game.state);
  render();
  byId(isOver(game) ? "summary-title" : "turn").focus();
  if (isEngineTurn(game)) engineTimer = setTimeout(engineReply, ENGINE_PAUSE);
}

function playMove(move) {
  game = makeMove(game, move, ranked, solved, config.turn_cap);
  byId("reply").textContent = isEngineTurn(game)
    ? `The ${SIDE_NAMES[otherSide(game.role)]} is thinking…` : explainMove(game.history.at(-1));
  continueGame();
}

function engineReply() {
  const { tolerance } = config.engine_levels[game.level];
  playMove(chooseEngineMove(game, ranked, solved, tolerance));
}

// ---------- Drawing ----------

function drawSetup() {
  const choices = {
    role: ROLES, odds: ODDS, level: levels().map((key) => [key, config.engine_levels[key].name]),
  };
  for (const [name, options] of Object.entries(choices)) {
    drawChoiceGroup(byId(name), name, options, settings[name], (value) => {
      settings[name] = value;
      render();
    });
  }
  const shared = settings.role === "both";
  byId("level-group").hidden = shared;
  let note = "Take turns on one device. Hints and move labels stay hidden until the game ends.";
  if (!shared) {
    const opponent = SIDE_NAMES[otherSide(settings.role)];
    byId("level-title").textContent = `How stubborn the ${opponent} is`;
    const { tolerance } = config.engine_levels[settings.level];
    note = tolerance === 0
      ? `This ${opponent} always plays its best move.`
      : `This ${opponent} picks at random from moves that cost it up to ${millions(tolerance)} compared with its best one.`;
    if (tolerance > 0 && settings.odds === "pessimistic") {
      note += " With pessimistic odds, payouts are close together, so it will feel easier.";
    }
  }
  const { investor, founders } = config.walk_away_share;
  note += investor === founders
    ? ` If either side walks away, each gets ${percent(investor)} of its own base-deal payout.`
    : ` If either side walks away, the investor gets ${percent(investor)} of its base-deal payout and the founder gets ${percent(founders)}.`;
  byId("note").textContent = note;
}

function describeOutcome({ kind, by }) {
  const terms = dealName(game.state.terms);
  if (kind === "signed") return `${terms}. ${who(by)} accepted on turn ${game.turn}.`;
  return `${who(by)} walked away on turn ${game.turn}. The last offer was ${terms}.`;
}

function describeMistake(mistake) {
  if (!mistake) return "None. Every move was a best move.";
  return `Turn ${mistake.turn}, ${moveName(mistake.move)}, cost ${millions(mistake.loss)}. `
    + `The best move was ${moveName(mistake.bestMove)}.`;
}

function describeGap(side, gaveUp) {
  const verb = side === game.role ? "You" : capitalize(SIDE_NAMES[side]);
  if (Math.abs(gaveUp) < 5000) return `${verb}: the same.`;
  return `${verb}: ${millions(Math.abs(gaveUp))} ${gaveUp > 0 ? "less" : "more"}.`;
}

function bestLineNodes(line) {
  const list = element("ol");
  list.append(...line.history.map(({ before, move }) => {
    const side = sideOf(before);
    return element("li", "", `${side === game.role ? "You" : capitalize(SIDE_NAMES[side])}: ${moveName(move)}`);
  }));
  const end = (side) => element("span", "nowrap", ownScore(line.outcome.payouts, side));
  return [list, "This ends at ", end("investor"), " for the investor and ", end("founders"), " for the founder."];
}

function drawSummary() {
  const failed = game.outcome.kind === "error";
  const shared = game.role === "both";
  const details = [];
  const finals = [];
  const add = (title, ...content) => {
    const row = element("div");
    const value = element("dd");
    value.append(...content);
    row.append(element("dt", "", title), value);
    details.push(row);
  };

  let title = shared ? "How it ended" : "How you did";
  if (failed) {
    title = "Something went wrong";
    add("No result", `This game passed ${config.turn_cap} turns, which should never happen. Please start again.`);
  } else {
    if (game.outcome.kind === "walked") title = "No deal";
    const result = summarize(game, bestLine(solved, config.turn_cap));
    const players = shared ? ["investor", "founders"] : [game.role];
    for (const side of players) {
      const line = element("p", "final-score");
      line.append(element("strong", "", ownScore(game.outcome.payouts, side)),
        `${shared ? capitalize(SIDE_NAMES[side]) : "Your payout"}, compared with the base deal`);
      finals.push(line);
    }
    add(game.outcome.kind === "walked" ? "Who walked" : "Final deal", describeOutcome(game.outcome));
    add("Compared with both sides playing their best", ...["investor", "founders"].map((side) =>
      element("span", "line", describeGap(side, result.gaveUp[side]))));
    for (const side of players) {
      add(shared ? `Biggest mistake: ${SIDE_NAMES[side]}` : "Biggest mistake",
        describeMistake(result.biggestMistake[side]));
    }
    if (!shared) {
      const opponent = otherSide(game.role);
      const loss = result.moveLosses[opponent];
      add(`What the ${SIDE_NAMES[opponent]}’s moves cost it`, loss > 0
        ? `${millions(loss)} compared with its best moves.` : "Nothing. It played a best move every time.");
    }
    add("Best line for both sides", ...bestLineNodes(result.bestLine));
  }
  byId("summary-title").textContent = title;
  byId("final-scores").replaceChildren(...finals);
  byId("summary-details").replaceChildren(...details);
  byId("tougher").hidden = failed || shared || game.level === levels().at(-1);
  byId("open").hidden = failed;
  byId("open-note").hidden = failed;
}

function turnTitle(side) {
  if (isOver(game)) return { signed: "Deal signed", walked: "No deal", error: "Game stopped" }[game.outcome.kind];
  if (side === game.role) return "Your move";
  return `${capitalize(SIDE_NAMES[side])}’s move`;
}

function drawGame() {
  const over = isOver(game);
  const shared = game.role === "both";
  const side = sideOf(game.state);
  const view = viewSide(game);
  const playing = !over && !isEngineTurn(game);
  const showHints = canShowHints(game) && byId("hints-on").checked;

  byId("turn-number").textContent = game.turn;
  byId("role-now").textContent = labelOf(ROLES, game.role);
  byId("opponent").hidden = shared;
  if (!shared) {
    byId("opponent-title").textContent = capitalize(SIDE_NAMES[otherSide(game.role)]);
    byId("level-now").textContent = config.engine_levels[game.level].name;
  }
  byId("odds-now").textContent = labelOf(ODDS, settings.odds);
  byId("walk-title").textContent = shared
    ? `${capitalize(SIDE_NAMES[view])}’s walk-away value` : "Your walk-away value";
  byId("walk-value").textContent = ownScore(solved.walkAway, view);
  byId("turn").textContent = turnTitle(side);
  drawDeal(byId("deal"), game.state.terms);

  const scoreParts = {
    section: byId("evaluation"), number: byId("eval-number"),
    top: byId("bar-top"), bottom: byId("bar-bottom"), meaning: byId("meaning"),
  };
  drawScore(scoreParts, game.state, scores, view, view);
  if (over && game.outcome.kind !== "signed") {
    byId("meaning").textContent = "This deal was not signed. It was the last offer on the table.";
  }

  const best = ranked.filter((item) => item.payouts[side] === ranked[0].payouts[side]);
  drawTerms(byId("board"), game.state, {
    legal: playing ? ranked.map(({ move }) => move).filter(Array.isArray) : [],
    bestMoves: showHints ? best.map(({ move }) => move) : [],
    lastMove: game.history.at(-1)?.move,
    view,
    onMove: playMove,
  });
  byId("accept").disabled = !playing;
  byId("walk").disabled = !playing;

  byId("coach").hidden = over || shared;
  byId("hints-area").hidden = !byId("hints-on").checked;
  if (showHints) {
    const notes = { [ACCEPT]: "Signs the deal now", [WALK]: "Ends with no deal" };
    const hints = ranked.map((item) => ({ ...item, score: item.payouts[side], note: notes[item.move] }));
    drawBestMoves(byId("hints"), hints, solved.base[side], playMove);
  } else {
    byId("hints").replaceChildren(element("li", "empty", "Hints return on your next move."));
  }

  drawHistory(byId("history"), game.history, "None yet.", (entry) => canShowLabel(game, entry));
  byId("summary").hidden = !over;
  if (over) drawSummary();
}

function draw() {
  byId("setup").hidden = game !== null;
  byId("game").hidden = game === null;
  if (game === null) drawSetup();
  else drawGame();
}

const render = () => keepFocus(byId("panel-content"), draw);

// ---------- Start ----------

export function startPractice(loadedTable, loadedConfig, showInAnalysis) {
  table = loadedTable;
  config = loadedConfig;
  openInAnalysis = showInAnalysis;
  byId("start").addEventListener("click", startGame);
  byId("again").addEventListener("click", startGame);
  byId("new").addEventListener("click", backToSetup);
  byId("accept").addEventListener("click", () => playMove(ACCEPT));
  byId("walk").addEventListener("click", () => playMove(WALK));
  byId("hints-on").addEventListener("change", render);
  byId("tougher").addEventListener("click", () => {
    settings.level = levels()[levels().indexOf(game.level) + 1];
    startGame();
  });
  byId("open").addEventListener("click", () => openInAnalysis(game.state.terms, settings.odds));
  byId("start").disabled = false;
  render();
}
