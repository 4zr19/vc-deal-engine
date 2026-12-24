// Practice settings. Change the numbers here to make founders easier or tougher.
//
// Tolerance is how much worse than its best reply a founder may play in one turn,
// in $ millions of the investor's average payout. A founder picks at random from
// the replies inside its tolerance. At 0, it always plays its best reply.
//
// These are game settings that we chose, not data about real founders.

export const FOUNDER_LEVELS = {
  flexible: { name: "Flexible", tolerance: 0.5 },
  firm: { name: "Firm", tolerance: 0.2 },
  stubborn: { name: "Stubborn", tolerance: 0 },
};
