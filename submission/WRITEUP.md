# Homecoming League: give when they go home

**Pick eight rescue animals. Pledge a small amount for each one that finds a home within 30 days. If none do, you pay nothing.**

## The problem

A donate button asks for money at a random moment, with no story and no end. Rescuers feel the result: most pay for food and vet bills themselves.

Rescue already produces moments people love: an animal going home. PetFinder.my reports 89,000 of them. Homecoming League turns that moment into the reason to give.

Supporters need to know what they will probably pay. Long-waiting animals must be worth picking. Sponsors need a budget. All three depend on one number: **the chance that an animal goes home within 30 days**. That is the job of our model.

## What we built

1. **List an animal.** A rescuer fills in a short form and sees the chance of a home within 30 days straight away.
2. **Pick a squad.** A supporter chooses eight animals, a pledge and a cap. Animals likely to wait longer earn more points. The page shows the likely bill before anyone commits.
3. **Follow the season.** Rescuers report homecomings over 30 days. A homecoming counts only when the adopter confirms it. If they say no or stay silent, or a supporter questions it, it goes to a review desk where a person decides.
4. **Settle once.** One capped bill, recorded in a ledger that shows every step, each rescuer's share, failed payments and refunds.
5. **Sponsor a league.** A brand gives a fixed amount per homecoming, sees its likely cost first, and gets a report afterwards.

| A typical donate button | Homecoming League |
|---|---|
| Asks at any time | Asks when there is good news |
| Fixed amount, no forecast | Likely bill and a hard cap, shown first |
| One visit | A season to come back to |

The animals are real historical records with made-up names, from rescuers the model never saw. A season replays what happened to them. Payments, payouts, adopter replies and sponsors are simulated, and each season includes one made-up false report. No money moves.

## Data and model

We use 14,993 listings from the PetFinder.my Adoption Prediction dataset, credited to PetFinder.my. We did not use Pawpularity, photos or live site data.

**Target.** The dataset records adoption speed in five ranges. "Home within 30 days" is exactly the first three, so our probability is their sum. No conversion is needed.

**Model.** LightGBM with 20 inputs from the listing form, such as age, breed, health, photo count and description length. XGBoost and a blend with random forest tied with it. Logistic regression and two forests were worse. Platt and isotonic calibration did not help, so we added neither.

**Split.** We held out 15% of rescuers: 2,366 animals from 840 people who never appear in training. A random split would have flattered our cross-validated AUC (0.70 instead of 0.69).

**A mistake we fixed.** Our first model was too optimistic for individual rescuers, because large shelters dominated the data. We now give each listing less weight when its rescuer has many. In cross-validation, that cut the average rescuer's forecast error from almost 4 points too high to under 2. We first noticed the problem on the held-out rescuers, so treat those scores as a fair check, not an untouched test.

## Results

Held-out rescuers. A lower Brier score means better probabilities. AUC measures ranking, where 0.5 is chance.

| Method | Brier | AUC |
|---|---:|---:|
| Average rate | 0.250 | 0.50 |
| Paper rule: species, age, sterilised | 0.241 | 0.61 |
| Logistic regression | 0.237 | 0.64 |
| **Our model** | **0.226** | **0.67** |

The 95% interval for our AUC is 0.61 to 0.74. **One animal is hard to predict.** So the product relies on squads and leagues, where errors partly cancel.

- **Bills.** Squads of eight had 3.58 homecomings on average against 3.72 forecast. The range we show held the real count 96% of the time. It is about four homecomings wide.
- **Easy squads.** For the animals the model rates quickest, the range held 95% of the time. With the paper rule it was 86%, so supporters would have met more surprise bills.
- **Points.** If all animals scored the same, picking the longest-waiting ones would earn 63% less than picking the quickest. League points cut that to 18%.
- **Sponsor budgets.** Across leagues of 48 animals we forecast 22.4 homecomings and saw 21.2. The range held 91% of the time.

**Where it fails.** Forecasts are still too high for rescuers with a single listing: 45% forecast, 40% actual. Among held-out rescuers, dogs were overrated and cats underrated. Ranking is weak for rare breeds. The data has no dates, so we could not test on later listings.

## Who pays, and who receives

**Supporters** pay because they chose those animals and followed them home. **Brands** pay for good news they can point to, within a budget they set.

**A worked example.** Three confirmed homecomings at RM5 make RM15. After a RM1 payment fee, RM14 is shared: RM11.90 to rescuers for their other animals and RM2.10 to PetFinder.my. This 85/15 split is our proposal, not an agreement.

**The ledger.** Every pledge, claim, bill, payment and refund is added to one list and never edited. Each record is locked to the one before, so changes show up. Repeating a claim or payment does nothing. We tested failed payments, double clicks, two open tabs, refunds and edited records. In this demo the ledger lives in the visitor's browser. A live version must keep it on a server.

**Abuse.** Paying on adoption gives rescuers a reason to report false ones. The first defence is that waiting never confirms a claim: an adopter or a reviewer must. The second is a statistical check comparing each rescuer's claims with the forecast. We tested it by adding made-up claims to real records. It caught about three quarters of rescuers who faked everything, but only just over a quarter who faked half, and it wrongly flagged about 6% of honest ones. So a flag only asks a person to look. The review desk never shows the forecast, because a low chance of adoption is not evidence of a lie.

**Before real money.** The system needs accounts, rescuer identity checks, real adopter messages and rate limits. PetFinder.my would also need to confirm whether the Securities Commission's 2025 rules for social fundraising platforms apply.

## Cost and funds

The model runs in the visitor's browser. The whole site is about 110 KB compressed, and scoring an animal takes well under a millisecond on a laptop. **Inference costs nothing, and the demo needs only free static hosting.**

A live version needs a server and people. We budget RM25 a month for hosting, based on Cloudflare's US$5 plan, plus staff time for reviewing claims and helping supporters at RM20 an hour. The RM1 payment fee matches the bank transfer price published by CHIP, a Malaysian provider.

Monthly, per 1,000 active users, with an RM5 pledge and RM30 cap:

| | Cautious | Base | Hopeful |
|---|---:|---:|---:|
| Join a season | 0.5% | 1.6% | 5% |
| Bills paid | 60% | 80% | 90% |
| Sponsor, per homecoming | none | none | RM10 |
| Collected | RM55 | RM236 | RM1,055 |
| Fees and refunds | RM6 | RM18 | RM53 |
| **To rescuers** | **RM42** | **RM186** | **RM851** |
| PetFinder.my's 15% | RM7 | RM33 | RM150 |
| Running costs | RM56 | RM67 | RM101 |
| Left for PetFinder.my | -RM49 | -RM34 | RM49 |

**The join, payment and staff figures are assumptions**, because no one has used this with real money. The base join rate borrows a reported nonprofit benchmark: 1.6% of website visitors give (M+R Benchmarks 2026). Every figure can be changed on the site.

The base case does not cover its running costs until about 3,100 users. At 1,000 users, one brand giving RM10 per homecoming almost closes that gap and doubles the money for rescuers. PetFinder.my should therefore run one league that every rescuer joins free, and sign a sponsor first.

## Limits and next step

This project does not show that people will give more. No donation data was available to test that.

The next step is a small pilot. Show half of visitors Homecoming League and half a normal donate button, then compare money received per visitor, bills paid and return visits. If the league does not raise more per visitor, it should not replace the button.

If it does, every animal that goes home helps feed one still waiting.

## Links

- Live demo: https://himanthroyal-ai.github.io/homecoming-league/
- Notebook: https://www.kaggle.com/code/bondalakuntahimanth/homecoming-league-model
- Code (MIT): https://github.com/himanthroyal-ai/homecoming-league
- Video: [YOUTUBE URL]

Built with help from Claude, an AI coding assistant.
