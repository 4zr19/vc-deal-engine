# VC Deal Engine

**When do deal terms actually matter to a VC?**

**[Try the live site](https://4zr19.github.io/vc-deal-engine/)**

VC Deal Engine treats a venture deal like a chess position. It works out what each deal term is worth to the investor, then searches ahead to suggest what to negotiate next.

**Status:** work in progress. The calculator, simulator, negotiation engine and website all work.

## What it found

These results start from one base deal: $2M invested at $8M pre-money, for 20% ownership and a 1x non-participating preference. Values are changes in the investor's average payout.

| Change one term | Pessimistic | Normal | Optimistic |
|---|---|---|---|
| Pre-money $8M → $6M | +$0.27M | +$1.18M | +$2.46M |
| No participation → uncapped | +$0.22M | +$0.47M | +$0.73M |
| Preference 1x → 2x | +$0.15M | +$0.21M | +$0.26M |

- **Price is worth the most on average** in all three scenarios.
- **A 2x preference only pays extra between a $2M and a $20M exit.** Below that the investor takes everything either way. Above it, converting to 20% ownership pays more.
- **Price keeps paying as exits grow.** In the normal scenario, 63% of the value of a $6M pre-money comes from exits above $100M.

These are results from a simple model, not facts about the market. See [Limitations](#limitations).

## How it works

1. **Payout calculator** (`payout.py`): splits one exit between the investor and the founders.
2. **Exit simulator** (`simulator.py`): creates 100,000 random exits for each of three scenarios.
3. **Deal table** (`deal_table.py`): scores 125 combinations of price, preference and participation on the same exits.
4. **Main engine** (`full_game.py`): solves a whole negotiation, including walking away, by working backward from the end. Both website tabs use it.
5. **Chess-style search** (`engine.py`): an optional second engine for simpler rules. It looks a few turns ahead with minimax and alpha-beta pruning.
6. **Website** (`docs/`): runs both engines in the browser, with two tabs. **Analysis** lets you explore any deal and see the best moves, and **Practice** lets you negotiate as either side, or against a friend. The same deal gets the same advice in both. Below them, a chart shows when each term pays off, followed by plain-English definitions.

`memo_numbers.py` prints the results quoted above.

### The rules

Both tabs follow the same rules. On each turn, a side changes one term, accepts the deal, or walks away. In Practice, you play as the VC investor, the founder, or both on one device, and the VC moves first from the base deal. In Analysis, you make every move for both sides, and either side can go first.

- **Accepting** signs the deal at once. Both sides get their average payout from it. The founders' payout is the average exit minus the investor's payout.
- **Walking away** ends the game with no deal. Each side gets a share of its own base-deal payout: 90% for the VC, and 80% to 97% for the founder, depending on the situation you choose.
- **Time pressure:** each term change lowers both sides' payouts from the final deal by 1%. Two changes cost 2%, three cost 3%, and so on. Walk-away values don't change.
- A term can never return to a value it has already had, and a change must help the side making it. That allows at most 12 changes, so every game ends.
- Each side wants the highest payout for itself. That is not the same as wanting the other side to do badly, because walking away can cost both sides.

The engine solves every position exactly, with no depth limit. If moves tie, it prefers to accept, then to walk away, then to change a term.

The founder's situation sets the founder's walk-away value:

| Situation | Share of the base-deal payout |
|---|---|
| Running out of cash | 80% |
| Normal | 90% |
| Has another offer | 97% |

**Hidden limits** is an optional switch for when you play the VC. The game picks one of the three situations at random and doesn't tell you. The founder plays with its real limit, while your hints assume 90% and say they are estimates. When the game ends, you see the real situation and whether it would have changed your best move.

How stubborn the engine is sets how much of its own payout it may give up in one move. It picks at random from the moves inside that limit:

| Level | Most it gives up per move |
|---|---|
| Flexible | $0.50M |
| Firm | $0.20M |
| Stubborn | $0, so it always plays its best move |

The engine never accepts a deal worth less to it than walking away, and it walks away only when that is its best move. It also won't accept on turn 1 unless that is best, so you always get to play.

With real exit odds, best play is usually short: the VC asks for one change and the founder accepts. Longer games come from mistakes or a flexible opponent. For the same reason, the 80% and 90% founders usually play alike: with normal or optimistic odds, the VC's best first request is one that both would accept. The 97% founder is clearly harder to move.

**The walk-away shares, the 1% time cost and the levels are game assumptions that we chose, not real-world data.** They are all in `docs/practice_config.json`, which Python and the website share. If you change one, update the matching check in `test_full_game.py` too. The file also has a 20-turn cap, which only guards against bugs.

**Move labels** come from the unrounded scores: Best, Good (up to $0.10M worse than the best move), Mistake (up to $0.50M) and Blunder. If two rounded scores would seem to disagree with a label, the list shows more decimals.

**Open in Analysis**, at the end of a Practice game, keeps the exit odds, founder's situation, turn, time cost and used values. It opens just before the final move, so you can try something else.

### Chess-style search

This is a switch in Analysis, off by default. It was the first version of the engine, and it plays by simpler rules, so its advice can differ:

- Both sides must accept in a row, nobody can walk away, and changes cost nothing.
- It looks 1, 3 or 5 turns ahead instead of solving the whole negotiation.
- The investor wants a higher score and the founders want a lower one.
- As in the main rules, a term can never return to a value it has already had, and a change must help the side making it.

## How to run it

You need [Python](https://www.python.org/downloads/). It was built and tested with Python 3.14, and there are no packages to install. The website tests also need [Node.js](https://nodejs.org); they are skipped if it is missing.

```
python -m unittest -v      # run all the tests
python payout.py           # payouts for one deal
python simulator.py        # results for each exit scenario
python deal_table.py       # score all 125 deals again
python full_game.py        # best play for each scenario and founder situation
python engine.py           # Chess-style search: compare methods and depths
python payout_curves.py    # rebuild the data for the website chart
python memo_numbers.py     # print the main results
```

To run the website on your own computer, use this and go to http://localhost:8000:

```
python -m http.server 8000 --directory docs
```

## Data and assumptions

**Published data**

| What | Source |
|---|---|
| Shares of returns in the normal scenario | [Correlation Ventures](https://sethlevine.com/archives/2019/09/the-markets-are-great-but-venture-outcomes-havent-changed-much.html): 27,878 US financings in companies that exited or shut down in 2009–2018. This is the last chart in Seth Levine's article |
| Money-losing deals lose 81% on average and 100% at the median | [AngelList](https://www.angellist.com/blog/failed-startup-investment-return) |
| Power law for the largest wins (alpha of about 2.3) | [AngelList](https://www.angellist.com/blog/what-angellist-data-says-about-power-law-returns-in-venture-capital) |
| Range used for the largest possible return (50x to 1,000x) | [Farina et al.](https://arxiv.org/html/2303.11013) |

**From returns to sale prices**

The Correlation Ventures chart gives investor returns, not company sale prices. The simulator works backward from the base deal, where $2M buys 20%:

- **Wins:** a 5x return means the investor got $10M. That is 20% of the sale, so the company sold for $50M.
- **1x returns:** any sale from $2M to $10M pays exactly 1x, because the investor takes the $2M back.
- **Losses:** these are sales under $2M. We treat 62% of them as worth nothing, which gives AngelList's average loss of 81%.

The real deals had many sizes and terms, so these are sale prices that fit the returns, not real ones. The article's text says less than 4% of financings returned 10x or more, but its chart adds up to 5%. We use the chart.

**Our own assumptions**

- The pessimistic and optimistic scenarios, which make huge exits rarer or more common.
- How exits are spread inside each published range. Smaller exits are treated as more likely.
- A maximum exit of $5B, which is a 500x return on the base deal.
- Exits are chosen so that the base deal reproduces the published returns.
- The cut-offs for move labels on the website: $0.10M and $0.50M.
- The walk-away values, time cost and engine levels. These are game assumptions.

The simulated results for the base deal are:

| Scenario | Average multiple | Chance of losing money |
|---|---|---|
| Pessimistic | 0.77x | 81.4% |
| Normal | 2.58x | 64.0% |
| Optimistic | 5.13x | 46.6% |

The chance of losing money is an input taken from the assumptions above, not a finding.

## Limitations

- **Money only.** The model leaves out founder trust, control terms, later rounds and company selection. A competing offer only raises the founder's walk-away value.
- **One investor and one round.** There is no option pool, debt, fees or dilution.
- **Timing is ignored.** A payout in ten years counts the same as one today. The 1% time cost is a game rule, not an estimate of what delay really costs.
- **The data is not an exact match.** It covers all stages, ends in 2018, and already reflects real deal terms and dilution.
- **Small exits are uncertain.** The published chart says how many deals returned 1x to 3x, but not how many returned exactly 1x. Our assumption that smaller exits are more likely puts 10.7% of normal exits between $2M and $10M. Spreading that range evenly instead would give 5.1%. In the normal scenario, a 2x preference would then be worth +$0.15M instead of +$0.21M, uncapped participation +$0.53M instead of +$0.47M, and a $6M pre-money +$1.24M instead of +$1.18M. The order stays the same.
- **Averages depend on rare wins.** Even with 100,000 exits, the normal average multiple could be off by about 0.07x from random sampling alone.
- **Scores are not a forecast.** They assume that both sides know the odds and play perfectly. In the Chess-style search, whoever has the last turn also looks stronger, so scores change with search depth.
