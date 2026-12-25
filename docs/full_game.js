// Practice engine for the website. It follows the same rules, in the same order,
// as full_game.py. test_practice.py checks that both give the same answers.
//
// It solves the whole negotiation by working backward from the end. Each side wants
// the highest payout for itself, and either side can accept or walk away. Every term
// change lowers both sides' payouts from the final deal, but not their walk-away values.
//
// To stay fast on a phone, a position is stored as three numbers:
//   deal: which of the 125 deals is on the table
//   used: one on/off bit for each of the 15 values, on once the value has been used
//   investorTurn: whose turn it is

import { ACCEPT, BASE_TERMS, OPTIONS } from "./engine.js";

export const WALK = "walk";
const STEPS = [25, 5, 1]; // how far one place in each term moves the deal number

export const sideOf = (state) => (state.investorTurn ? "investor" : "founders");
export const otherSide = (side) => (side === "investor" ? "founders" : "investor");

// Round to the cent, exactly as Python does, so that ties are real ties.
const toCents = (dollars) => Math.floor(dollars * 100 + 0.5) / 100;

const dealNumber = (terms) =>
  terms.reduce((sum, value, term) => sum + OPTIONS[term].indexOf(value) * STEPS[term], 0);
const MOST_CHANGES = 12; // five values in each of three terms, and one of each starts used
// Each change uses up a value, and three values start used.
export const changesMade = (state) => state.used.flat().length - state.used.length;
const usedBit = (term, place) => 1 << (term * 5 + place);

// walkAwayShare is { investor, founders }. timeCost is the share of the payouts lost with each change.
export function createFullGame(scores, averageExit, walkAwayShare, timeCost) {
  const scoreList = OPTIONS[0].flatMap((price) => OPTIONS[1].flatMap((preference) =>
    OPTIONS[2].map((participation) => scores[[price, preference, participation].join("|")])));
  // payoutLists[changes][deal]: what each side gets if the deal is signed after some changes.
  const payoutLists = Array.from({ length: MOST_CHANGES + 1 }, (_, changes) => {
    const kept = 1 - timeCost * changes;
    return scoreList.map((score) =>
      ({ investor: toCents(score * kept), founders: toCents((averageExit - score) * kept) }));
  });

  const base = payoutLists[0][dealNumber(BASE_TERMS)];
  const walkAway = {
    investor: toCents(base.investor * walkAwayShare.investor),
    founders: toCents(base.founders * walkAwayShare.founders),
  };
  const saved = new Map(); // position: its best option

  function rankPosition(deal, used, investorTurn, changes) {
    const options = [
      { move: ACCEPT, payouts: payoutLists[changes][deal], reply: null },
      { move: WALK, payouts: walkAway, reply: null },
    ];
    for (let term = 0; term < 3; term += 1) {
      const current = Math.floor(deal / STEPS[term]) % 5;
      for (let place = 0; place < 5; place += 1) {
        if (used & usedBit(term, place)) continue; // a value can't return
        const nextDeal = deal + (place - current) * STEPS[term];
        const gain = scoreList[nextDeal] - scoreList[deal];
        if (investorTurn ? gain <= 0 : gain >= 0) continue; // a change must help its maker
        const next = bestPosition(nextDeal, used | usedBit(term, place), !investorTurn, changes + 1);
        options.push({ move: [term, OPTIONS[term][place]], payouts: next.payouts, reply: next.move });
      }
    }
    const side = investorTurn ? "investor" : "founders";
    return options.sort((a, b) => b.payouts[side] - a.payouts[side]);
  }

  // Each position is solved only once. The used values also fix the number of changes.
  function bestPosition(deal, used, investorTurn, changes) {
    const key = (used * 125 + deal) * 2 + (investorTurn ? 1 : 0);
    let best = saved.get(key);
    if (!best) {
      [best] = rankPosition(deal, used, investorTurn, changes);
      saved.set(key, best);
    }
    return best;
  }

  return {
    base,
    walkAway,
    // What each side gets if this deal is signed now, with and without the time cost.
    payouts: (state) => payoutLists[changesMade(state)][dealNumber(state.terms)],
    payoutsBeforeTimeCost: (state) => payoutLists[0][dealNumber(state.terms)],

    // Every legal move, best first for the side to play. Each has the payouts that
    // follow if both sides then play their best, and the reply to expect.
    // Ties keep this order: accept, walk away, then changes.
    rank(state) {
      let used = 0;
      state.used.forEach((values, term) => values.forEach((value) => {
        used |= usedBit(term, OPTIONS[term].indexOf(value));
      }));
      return rankPosition(dealNumber(state.terms), used, state.investorTurn, changesMade(state));
    },
  };
}
