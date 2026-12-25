// Draws the Practice tab and responds to clicks. The game rules live in practice.js,
// and the sentences in practice_words.js.

import { scenarioScores } from "./engine.js";
import {
  ACCEPT, WALK, bestLine, canShowHints, canShowLabel, changedBestMoves, changesMade,
  chooseEngineMove, isEngineTurn, isOver, makeMove, newGame, otherSide, pickSituation, rankMoves,
  sideOf, solveSituations, summarize, viewSide,
} from "./practice.js";
import * as words from "./practice_words.js";
import { drawBestMoves, drawDeal, drawHistory, drawScore, drawTerms } from "./board_view.js";
import { drawChoiceGroup, element, keepFocus, moveName } from "./ui.js";

const { ODDS, ROLES, SIDE_NAMES, capitalize, ownScore } = words;
const ENGINE_PAUSE = 700; // milliseconds, so you can see your own move land first

const settings = {
  role: "investor", odds: "normal", level: "firm", situation: null, hideLimit: false,
};
const byId = (id) => document.getElementById(`practice-${id}`);
let table = null;
let config = null;
let openInAnalysis = null;
let scores = null;
let solutions = null; // the whole game, solved for each founder situation
let game = null;
let ranked = null; // every move for the side to play, best first
let engineTimer = null;

const levels = () => Object.keys(config.engine_levels); // from easiest to toughest
// Only the VC can play against a hidden limit.
const hidesLimit = () => settings.role === "investor" && settings.hideLimit;

// ---------- Actions ----------

function startGame() {
  clearTimeout(engineTimer);
  scores = scenarioScores(table, settings.odds);
  solutions = solveSituations(scores, table.average_exit[settings.odds], config);
  game = hidesLimit()
    ? newGame(settings.role, settings.level, pickSituation(config), config.default_situation)
    : newGame(settings.role, settings.level, settings.situation);
  byId("reply").textContent = words.openingMessage(game);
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
  ranked = isOver(game) ? [] : rankMoves(game, solutions);
  render();
  byId(isOver(game) ? "summary-title" : "turn").focus();
  if (isEngineTurn(game)) engineTimer = setTimeout(engineReply, ENGINE_PAUSE);
}

function playMove(move) {
  game = makeMove(game, move, ranked, solutions[game.situation], config.turn_cap);
  byId("reply").textContent = isEngineTurn(game)
    ? words.thinkingMessage(game) : words.explainMove(game, solutions[game.assumed]);
  continueGame();
}

function engineReply() {
  const { tolerance } = config.engine_levels[game.level];
  playMove(chooseEngineMove(game, ranked, solutions[game.situation], tolerance));
}

// ---------- Drawing ----------

function drawSetup() {
  const named = (group) => Object.entries(group).map(([key, { name }]) => [key, name]);
  const choices = {
    role: ROLES, odds: ODDS, situation: named(config.founder_situations), level: named(config.engine_levels),
  };
  for (const [name, options] of Object.entries(choices)) {
    drawChoiceGroup(byId(name), name, options, settings[name], (value) => {
      settings[name] = value;
      render();
    });
  }
  const chosen = { ...settings, hidden: hidesLimit() };
  byId("situation-title").textContent = settings.role === "founders" ? "Your situation" : "Founder’s situation";
  byId("situation").hidden = chosen.hidden;
  byId("story").textContent = words.situationStory(chosen, config);
  byId("hide-limit-label").hidden = settings.role !== "investor";
  byId("level-group").hidden = settings.role === "both";
  if (settings.role !== "both") {
    byId("level-title").textContent = `How stubborn the ${SIDE_NAMES[otherSide(settings.role)]} is`;
  }
  byId("options-title").textContent = words.optionsTitle(chosen, config);
  byId("note").textContent = words.setupNote(chosen, config);
}

function bestLineNodes(line, solved) {
  const list = element("ol");
  list.append(...line.history.map(({ before, move }) => {
    const side = sideOf(before);
    return element("li", "", `${side === game.role ? "You" : capitalize(SIDE_NAMES[side])}: ${moveName(move)}`);
  }));
  const end = (side) => element("span", "nowrap", ownScore(solved, line.outcome.payouts, side));
  return [list, "This ends at ", end("investor"), " for the investor and ", end("founders"), " for the founder."];
}

function drawSummary() {
  const solved = solutions[game.situation];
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
  const lines = (sentences) => sentences.map((text) => element("span", "line", text));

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
      line.append(element("strong", "", ownScore(solved, game.outcome.payouts, side)),
        `${shared ? capitalize(SIDE_NAMES[side]) : "Your payout"}, compared with the base deal`);
      finals.push(line);
    }
    add(game.outcome.kind === "walked" ? "Who walked" : "Final deal", words.describeOutcome(game));
    if (game.hidden) {
      add("The founder’s real situation", words.describeSituation(game, config));
      add("How it changes your best move",
        ...lines(words.describeChangedMoves(game, changedBestMoves(game, solutions))));
    }
    add("Time cost", words.describeTimeCost(game, solved));
    add("Compared with both sides playing their best",
      ...lines(["investor", "founders"].map((side) => words.describeGap(game, side, result.gaveUp[side]))));
    for (const side of players) {
      let heading = shared ? `Biggest mistake: ${SIDE_NAMES[side]}` : "Biggest mistake";
      if (game.hidden) heading += ", going by the hints";
      add(heading, words.describeMistake(result.biggestMistake[side]));
    }
    if (!shared) {
      const opponent = otherSide(game.role);
      add(`What the ${SIDE_NAMES[opponent]}’s moves cost it`,
        words.describeOpponentLoss(result.moveLosses[opponent]));
    }
    add("Best line for both sides", ...bestLineNodes(result.bestLine, solved));
  }
  byId("summary-title").textContent = title;
  byId("final-scores").replaceChildren(...finals);
  byId("summary-details").replaceChildren(...details);
  byId("tougher").hidden = failed || shared || game.level === levels().at(-1);
  byId("open").hidden = failed;
  byId("open-note").hidden = failed;
}

function drawGame() {
  const over = isOver(game);
  const shared = game.role === "both";
  const side = sideOf(game.state);
  const view = viewSide(game);
  const playing = !over && !isEngineTurn(game);
  const showHints = canShowHints(game) && byId("hints-on").checked;

  const solved = solutions[game.assumed]; // nothing on screen uses the real limit until the end

  byId("status").replaceChildren(...words.statusItems(game, solved, settings.odds, config).map(([name, value]) => {
    const item = element("div");
    item.append(element("dt", "", name), element("dd", "", value));
    return item;
  }));
  byId("turn").textContent = words.turnTitle(game);
  drawDeal(byId("deal"), game.state.terms);

  const scoreParts = {
    section: byId("evaluation"), number: byId("eval-number"),
    top: byId("bar-top"), bottom: byId("bar-bottom"), meaning: byId("meaning"),
  };
  drawScore(scoreParts, game.state, scores, view, {
    side: view,
    value: (solved.payouts(game.state)[view] - solved.base[view]) / 1e6,
    note: changesMade(game.state) > 0 ? ", after the time cost" : "",
  });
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
  byId("hints-note").textContent = words.hintNote(game, config);
  if (showHints) {
    const notes = { [ACCEPT]: "Signs the deal now", [WALK]: "Ends with no deal" };
    const hints = ranked.slice(0, 3).map((item) => ({ ...item, score: item.payouts[side], note: notes[item.move] }));
    drawBestMoves(byId("hints"), hints, solved.base[side], playMove);
  } else {
    byId("hints").replaceChildren(element("li", "empty", "Hints return on your next move."));
  }

  drawHistory(byId("history"), game.history, "None yet.", (entry) => canShowLabel(game, entry));
  byId("summary").hidden = !over;
  if (over) {
    drawSummary();
  } else {
    // Clear the last game's result, so nothing on the page is about another game.
    for (const part of ["summary-title", "final-scores", "summary-details"]) byId(part).replaceChildren();
  }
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
  settings.situation = config.default_situation;
  byId("start").addEventListener("click", startGame);
  byId("again").addEventListener("click", startGame);
  byId("new").addEventListener("click", backToSetup);
  byId("accept").addEventListener("click", () => playMove(ACCEPT));
  byId("walk").addEventListener("click", () => playMove(WALK));
  byId("hints-on").addEventListener("change", render);
  byId("hide-limit").addEventListener("change", (event) => {
    settings.hideLimit = event.target.checked;
    render();
  });
  byId("tougher").addEventListener("click", () => {
    settings.level = levels()[levels().indexOf(game.level) + 1];
    startGame();
  });
  byId("open").addEventListener("click", () => openInAnalysis(game.state.terms, settings.odds));
  byId("start").disabled = false;
  byId("loading").hidden = true;
  render();
}
