// The words shown in the Practice tab. There is no page code here, so test_practice.py
// can check that they never give away a hidden limit before the game ends.

import { ACCEPT, WALK, changesMade, isOver, otherSide, sideOf, viewSide } from "./practice.js";
import { dollars, moveName, participationPhrase, valueName } from "./ui.js";

export const SIDE_NAMES = { investor: "investor", founders: "founder" };
export const ROLES = [["investor", "VC investor"], ["founders", "Founder"], ["both", "Both"]];
export const ODDS = [["pessimistic", "Pessimistic"], ["normal", "Normal"], ["optimistic", "Optimistic"]];

const labelOf = (choices, value) => choices.find(([key]) => key === value)[1];
export const capitalize = (text) => text[0].toUpperCase() + text.slice(1);
const percent = (share) => `${Math.round(share * 100)}%`;

const millions = (amount) => {
  if (amount > 0 && amount < 5000) return "less than $0.01M";
  return `$${(amount / 1e6).toFixed(2)}M`;
};

// "You" for the side you play, otherwise "The founder" or "The investor".
const who = (game, side) => (side === game.role ? "You" : `The ${SIDE_NAMES[side]}`);

// One side's payout compared with the base deal.
export const ownScore = (solved, payouts, side) => dollars((payouts[side] - solved.base[side]) / 1e6);

function dealName([preMoney, preference, participation]) {
  return `${valueName(0, preMoney)} pre-money, ${valueName(1, preference)} preference, `
    + participationPhrase(participation);
}

// ---------- Before the game ----------

export function situationStory({ hidden, situation }, config) {
  return hidden
    ? "One of the three situations is picked at random. You find out which when the game ends."
    : config.founder_situations[situation].story;
}

// Says what is chosen under "More options", so nothing is hidden while it is closed.
export function optionsTitle({ role, odds, level }, config) {
  const chosen = [`${labelOf(ODDS, odds)} odds`];
  if (role !== "both") chosen.push(`${config.engine_levels[level].name} ${SIDE_NAMES[otherSide(role)]}`);
  return `More options: ${chosen.join(", ")}`;
}

export function setupNote({ role, odds, level, situation, hidden }, config) {
  const notes = [];
  if (role === "both") {
    notes.push("Take turns on one device. Hints and move labels stay hidden until the game ends.");
  } else {
    const opponent = SIDE_NAMES[otherSide(role)];
    const { tolerance } = config.engine_levels[level];
    notes.push(tolerance === 0
      ? `This ${opponent} always plays its best move.`
      : `This ${opponent} picks at random from moves that cost it up to ${millions(tolerance)} compared with its best one.`);
    if (tolerance > 0 && odds === "pessimistic") {
      notes.push("With pessimistic odds, payouts are close together, so it will feel easier.");
    }
  }
  notes.push(`Each term change lowers both sides’ payouts from the final deal by ${percent(config.time_cost_per_change)}.`);

  const investor = percent(config.investor_walk_away_share);
  const shares = Object.values(config.founder_situations).map((s) => percent(s.walk_away_share));
  const founder = hidden
    ? `${shares.slice(0, -1).join(", ")} or ${shares.at(-1)}`
    : percent(config.founder_situations[situation].walk_away_share);
  notes.push(`If either side walks away, the investor gets ${investor} of its base-deal payout and the founder gets ${founder}.`);
  notes.push("These numbers are game assumptions.");
  return notes.join(" ");
}

// ---------- During the game ----------

export function openingMessage(game) {
  return {
    investor: "You move first. Change one term, accept the deal, or walk away.",
    founders: "The investor moves first.",
    both: "The investor moves first. Pass the device after each move.",
  }[game.role];
}

export const thinkingMessage = (game) => `The ${SIDE_NAMES[otherSide(game.role)]} is thinking…`;

export function turnTitle(game) {
  if (isOver(game)) return { signed: "Deal signed", walked: "No deal", error: "Game stopped" }[game.outcome.kind];
  const side = sideOf(game.state);
  return side === game.role ? "Your move" : `${capitalize(SIDE_NAMES[side])}’s move`;
}

// The facts above the board, as [name, value] pairs.
export function statusItems(game, solved, odds, config) {
  const view = viewSide(game);
  const shared = game.role === "both";
  const items = [["Turn", String(game.turn)], ["Playing as", labelOf(ROLES, game.role)]];
  if (!shared) {
    items.push([capitalize(SIDE_NAMES[otherSide(game.role)]), config.engine_levels[game.level].name]);
  }
  items.push(
    [game.role === "founders" ? "Your situation" : "Founder’s situation",
      game.hidden && !isOver(game) ? "Hidden" : config.founder_situations[game.situation].name],
    ["Exit odds", labelOf(ODDS, odds)],
    [shared ? `${capitalize(SIDE_NAMES[view])}’s walk-away value` : "Your walk-away value",
      ownScore(solved, solved.walkAway, view)],
    ["Time cost so far", timeCostSoFar(game, solved, config, view)],
  );
  return items;
}

// The same facts for the Analysis tab, where the other choices are already on screen.
export function analysisStatus(game, solved, config, view) {
  return [
    ["Turn", String(game.turn)],
    [`${capitalize(SIDE_NAMES[view])}’s walk-away value`, ownScore(solved, solved.walkAway, view)],
    ["Time cost so far", timeCostSoFar(game, solved, config, view)],
  ];
}

// What one side would get by signing now, for the big number and the bar.
export function signingNow(game, solved, side) {
  return {
    side,
    value: (solved.payouts(game.state)[side] - solved.base[side]) / 1e6,
    note: changesMade(game.state) > 0 ? ", after the time cost" : "",
  };
}

const timeCostOf = (game, solved, side) =>
  solved.payoutsBeforeTimeCost(game.state)[side] - solved.payouts(game.state)[side];

function timeCostSoFar(game, solved, config, view) {
  const changes = changesMade(game.state);
  if (changes === 0) return "0%";
  return `${percent(changes * config.time_cost_per_change)} (${millions(timeCostOf(game, solved, view))})`;
}

// One plain-English sentence about the latest move.
export function explainMove(game, solved) {
  const { before, move } = game.history.at(-1);
  const side = sideOf(before);
  if (move === ACCEPT) return `${who(game, side)} accepted, so the deal is signed.`;
  if (move === WALK) return `${who(game, side)} walked away, so there is no deal.`;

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
  const sentence = `${who(game, side)} ${changes[term]}`;
  if (game.role === "both") return `${sentence}. Pass to the ${SIDE_NAMES[otherSide(side)]}.`;

  const drop = solved.payouts(before)[game.role] - solved.payouts(game.state)[game.role];
  return `${sentence}. With the time cost, that lowers your average payout by ${millions(drop)}.`;
}

export const NOT_SIGNED = "This deal was not signed. It was the last offer on the table.";

export function hintNote(game, config) {
  if (!game.hidden) return "The best option for each term. Scores are your payout compared with the base deal, if both sides play their best from here.";
  const share = percent(config.founder_situations[game.assumed].walk_away_share);
  return `These are estimates. The founder’s limit is hidden, so they assume it walks away with ${share} of its base-deal payout.`;
}

// ---------- After the game ----------

export function describeOutcome(game) {
  const { kind, by } = game.outcome;
  const terms = dealName(game.state.terms);
  if (kind === "signed") return `${terms}. ${who(game, by)} accepted on turn ${game.turn}.`;
  return `${who(game, by)} walked away on turn ${game.turn}. The last offer was ${terms}.`;
}

export function describeSituation(game, config) {
  const { name, story, walk_away_share: share } = config.founder_situations[game.situation];
  return `${name}. ${story} Walking away was worth ${percent(share)} of its base-deal payout.`;
}

// changed comes from changedBestMoves in practice.js.
export function describeChangedMoves(game, changed) {
  if (game.situation === game.assumed) return ["It doesn’t. The hints assumed the right limit."];
  if (changed.length === 0) return ["It doesn’t. Your best move was the same on every turn you played."];
  return changed.map(({ turn, hinted, best, gain }) =>
    `Turn ${turn}: ${moveName(best)} instead of ${moveName(hinted)}, worth ${millions(gain)} more to you.`);
}

export function describeTimeCost(game, solved) {
  const changes = changesMade(game.state);
  if (game.outcome.kind === "walked") return "None. Time doesn’t lower the walk-away values.";
  if (changes === 0) return "None. No terms were changed.";
  const cost = (side) => `${side === game.role ? "you" : `the ${SIDE_NAMES[side]}`} ${millions(timeCostOf(game, solved, side))}`;
  return `${changes} ${changes === 1 ? "change" : "changes"} cost ${cost("investor")} and ${cost("founders")}.`;
}

export function describeMistake(mistake) {
  if (!mistake) return "None. Every move was a best move.";
  return `Turn ${mistake.turn}, ${moveName(mistake.move)}, cost ${millions(mistake.loss)}. `
    + `The best move was ${moveName(mistake.bestMove)}.`;
}

export function describeGap(game, side, gaveUp) {
  const name = side === game.role ? "You" : capitalize(SIDE_NAMES[side]);
  if (Math.abs(gaveUp) < 5000) return `${name}: the same.`;
  return `${name}: ${millions(Math.abs(gaveUp))} ${gaveUp > 0 ? "less" : "more"}.`;
}

export function describeOpponentLoss(loss) {
  return loss > 0 ? `${millions(loss)} compared with its best moves.` : "Nothing. It played a best move every time.";
}
