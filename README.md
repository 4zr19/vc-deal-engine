# VC Deal Engine

**When do deal terms actually matter to a VC?**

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
4. **Negotiation engine** (`engine.py`): a two-player game searched with minimax and alpha-beta pruning.
5. **Website** (`docs/`): runs the same search in the browser, with two tabs. **Analysis** lets you explore moves one deal term at a time, and **Practice** lets you negotiate as the investor against the engine. Below them, a chart shows when each term pays off, followed by plain-English definitions.

`memo_numbers.py` prints the results quoted above.

### Negotiation rules

- The investor wants a higher score and the founders want a lower one.
- On each turn, a side changes one term or accepts the current deal.
- A term can never return to a value it has already had.
- A change must help the side making it.
- The deal is signed when both sides accept in a row, or when no changes are left.

### Practice tab

You play the VC investor and the engine plays the founder. Choose 2, 4 or 6 total moves, the exit odds and a founder level. You move first from the base deal, and a summary at the end shows your score, your biggest mistake and the best line.

The founder scores every legal reply over the moves remaining, then picks at random from those close enough to its best one:

| Founder | Tolerance per turn |
|---|---|
| Flexible | $0.50M |
| Firm | $0.20M |
| Stubborn | $0, so it always plays its best reply |

**These tolerances are game settings that we chose, not data about real founders.** You can change them in `docs/practice_config.js`. If you do, update the matching check in `test_practice.py` too.

## How to run it

You need [Python](https://www.python.org/downloads/). It was built and tested with Python 3.14, and there are no packages to install. The website and Practice tests also need [Node.js](https://nodejs.org); they are skipped if it is missing.

```
python -m unittest -v      # run all the tests
python payout.py           # payouts for one deal
python simulator.py        # results for each exit scenario
python deal_table.py       # score all 125 deals again
python engine.py           # compare search methods and depths
python payout_curves.py    # rebuild the data for the website chart
python memo_numbers.py     # print the main results
```

To open the website, run this and go to http://localhost:8000:

```
python -m http.server 8000 --directory docs
```

## Data and assumptions

**Published data**

| What | Source |
|---|---|
| Shares of returns in the normal scenario | [Correlation Ventures: 27,878 US financings, 2009–2018](https://sethlevine.com/archives/2019/09/the-markets-are-great-but-venture-outcomes-havent-changed-much.html), published by Seth Levine |
| Money-losing deals lose 81% on average and 100% at the median | [AngelList](https://www.angellist.com/blog/failed-startup-investment-return) |
| Power law for the largest wins (alpha of about 2.3) | [AngelList](https://www.angellist.com/blog/what-angellist-data-says-about-power-law-returns-in-venture-capital) |
| Range used for the largest possible return (50x to 1,000x) | [Farina et al.](https://arxiv.org/html/2303.11013) |

**Our own assumptions**

- The pessimistic and optimistic scenarios, which make huge exits rarer or more common.
- How exits are spread inside each published range. Smaller exits are treated as more likely.
- A maximum exit of $5B, which is a 500x return on the base deal.
- Exits are chosen so that the base deal reproduces the published returns.
- The cut-offs for move labels on the website: $0.10M and $0.50M.
- The founder tolerances in the Practice tab.

The simulated results for the base deal are:

| Scenario | Average multiple | Chance of losing money |
|---|---|---|
| Pessimistic | 0.77x | 81.4% |
| Normal | 2.58x | 64.0% |
| Optimistic | 5.13x | 46.6% |

The chance of losing money is an input taken from the assumptions above, not a finding.

## Limitations

- **Money only.** The model leaves out founder trust, competing offers, control terms, later rounds and company selection.
- **One investor and one round.** There is no option pool, debt, fees or dilution.
- **Timing is ignored.** A payout in ten years counts the same as one today.
- **The data is not an exact match.** It covers all stages, ends in 2018, and already reflects real deal terms and dilution.
- **Small exits are uncertain.** The share of exits between $2M and $10M comes from our assumption, and it affects how preferences and caps compare.
- **Averages depend on rare wins.** Even with 100,000 exits, the normal average multiple could be off by about 0.07x from random sampling alone.
- **The last turn is an advantage.** Scores change with search depth, so they do not predict the final deal.
