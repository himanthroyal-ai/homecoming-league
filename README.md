# Homecoming League

Pick eight rescue animals. Pledge a small amount for each one that finds a home within 30 days. Pay nothing if none do.

A model trained on past PetFinder.my listings sets the points, forecasts the bill, quotes sponsors a likely cost,
and flags rescuers whose reported adoptions look implausible. It runs in the visitor's browser, so there is no server.

![Squad page](submission/media/1-squad.png)

## Run it
```
python serve.py --open                    # picks a free port and opens the site
node --test tests/engine.test.mjs tests/ledger.test.mjs         # Node 22 or later
```

## Rebuild the model
Download the competition data from Kaggle, then:
```
pip install -r requirements.txt
python ml/train.py path/to/train.csv      # web/model.json, web/season.json, tests/parity.json
python ml/audit.py path/to/train.csv      # ml/audit.json, web/metrics.json
python ml/compare.py path/to/train.csv    # ml/compare.json
python notebook/build.py                  # notebook/homecoming-league.ipynb
```
To retrain on newer listings, supply a CSV with the same columns. `AdoptionSpeed` is the label.

## What is where
| Path | Purpose |
|---|---|
| `ml/train.py` | Inputs, split, weights, model, export |
| `ml/audit.py` | Baselines, leakage checks, squad and league tests, fraud stress test |
| `ml/compare.py` | Other models and calibration methods, on development rescuers only |
| `web/engine.js` | Browser model, forecasts, points, running-cost model. No page code |
| `web/ledger.js` | Claims, review, bills, payments, refunds, tamper check. No page code |
| `web/app.js` | Pages: Squad, Season, Review, Ledger, List an animal, Sponsor, Numbers |
| `web/model.json` | Shipped model: tree arrays, 363 KB, about 78 KB compressed |
| `notebook/` | Kaggle notebook, built from the same `ml/` files |

There is no API and no secrets. Pushing to `main` runs the tests and publishes `web/` to GitHub Pages
(set Settings > Pages > Source to "GitHub Actions" first).

## How the ledger works
Everything is an event in one append-only list. Claims, bills and balances are recomputed from it, never stored.
- Money is held in whole sen. Bill = min(confirmed x pledge, cap). After the fee, 85% goes to rescuers and 15% to PetFinder.my. The split is a proposal, set in `TERMS`.
- Every action has a key, so repeating it does nothing. That stops double claims, bills and payments.
- Each event includes a code from the one before, so edits and deletions show up. In the demo the list lives in the browser, so a determined user could rebuild it. A live version must keep it on a server and sign it with HMAC-SHA-256.
- Claim states: Reported, Awaiting confirmation, Under review, Confirmed, Disputed, Rejected. Time passing never confirms a claim.

## Simulated or missing
Payments, payouts, adopter replies, sponsors, and results for animals added in the demo are simulated. There are no
accounts, no shared league between visitors, no rescuer identity checks and no rate limits. A live version needs all of these.

## Data and licence
Code: MIT. Written material: CC BY 4.0. Training data and animal records: PetFinder.my Adoption Prediction dataset,
credited to PetFinder.my. The demo includes 144 held-out records with made-up names, and no photos, descriptions or IDs.
The raw dataset is not included and must not be committed.
