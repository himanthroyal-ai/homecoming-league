"""Build the Kaggle notebook from ml/train.py and ml/audit.py so notebook, repo and app share one codebase."""
import pathlib, nbformat as nbf
R = pathlib.Path(__file__).resolve().parents[1]; nb = nbf.v4.new_notebook(); C = nb.cells
md = lambda s: C.append(nbf.v4.new_markdown_cell(s.strip())); code = lambda s: C.append(nbf.v4.new_code_cell(s.strip()))
md("""# Homecoming League: the model behind the pledge
Homecoming League lets supporters pick eight rescue animals and pledge a small amount for each one that finds a home within 30 days.

The app needs one thing from a model: **an honest probability that an animal goes home within 30 days**. That number sets the league points, the supporter's likely bill, the sponsor's budget and the false-claim check. This notebook trains the model, tests it, and exports the exact file the app runs.

**Data:** PetFinder.my Adoption Prediction, credited to PetFinder.my. We do not use Pawpularity, photos, sentiment files or any live PetFinder.my data. The word "synthetic" below refers only to made-up fraud claims and random inputs for software tests.""")
md("## 1. Setup\nThe three files below are the same ones in the project repository. It needs only a CPU. It took about 90 seconds on a 24-core laptop, so allow several minutes on Kaggle.\n\n**Library versions matter slightly.** The project site shows results from scikit-learn 1.9.0. Version 1.8 changed how `StratifiedGroupKFold` draws shuffled folds, so with an older version the cross-validation scores and the false-claim check move a little (for example, 73% instead of 74% of full fakers caught). In our runs the held-out results, squads, leagues and exported model were identical.")
code("import os, sys, json, pathlib\nos.makedirs('app/ml', exist_ok=True); os.makedirs('app/web', exist_ok=True)")
for f in ("train", "audit", "compare"):
    code(f"%%writefile app/ml/{f}.py\n" + (R / f"ml/{f}.py").read_text(encoding="utf-8"))
code("""sys.path.insert(0, 'app/ml')
import numpy as np, pandas as pd, matplotlib.pyplot as plt, sklearn, lightgbm
import train as T, audit as A, compare as K
TAIL = 'petfinder-adoption-prediction/train/train.csv'   # exact patterns, so we never walk 174,000 image files
hits = [p for base in ('/kaggle/input', os.environ.get('PETFINDER_DATA', '../data/csv')) for deep in ('', '*/', '*/*/') for p in pathlib.Path(base).glob(deep + TAIL)]
assert hits, 'Add the competition data to this notebook first.'
CSV = str(hits[0]); d = pd.read_csv(CSV)
BLUE, GREY, GOLD = '#1f5fa8', '#9aa5b1', '#c98a00'
plt.rcParams.update({'font.size': 11, 'axes.spines.top': False, 'axes.spines.right': False, 'figure.dpi': 110})
print(d.shape, '| scikit-learn', sklearn.__version__, '| LightGBM', lightgbm.__version__)""")
md("""## 2. What the label means
`AdoptionSpeed` has five ordered classes: 0 same day, 1 days 1-7, 2 days 8-30, 3 days 31-90, 4 not adopted by day 100. "Home within 30 days" is therefore exactly classes 0, 1 and 2, with no extra mapping.

What it does **not** tell us: the exact day, whether an adoption lasted, or anything about donations.""")
code("""share = d.AdoptionSpeed.value_counts(normalize=True).sort_index()
fig, ax = plt.subplots(figsize=(7, 3)); ax.bar(['Same day', 'Days 1-7', 'Days 8-30', 'Days 31-90', 'Not by 100'], share, color=[BLUE]*3 + [GREY]*2)
for i, v in enumerate(share): ax.text(i, v + .005, f'{v:.0%}', ha='center')
ax.set_yticks([]); ax.spines['left'].set_visible(False); ax.set_title('Half of listed animals go home within 30 days (blue)', loc='left'); plt.show()""")
code("""per = d.RescuerID.value_counts()
quality = {'rows': len(d), 'rescuers': len(per), 'rescuers with one listing': int((per == 1).sum()), 'share of rows from the 20 largest rescuers': round(per.head(20).sum() / len(d), 3),
 'missing names': int(d.Name.isna().sum()), 'missing descriptions': int(d.Description.isna().sum()), 'age over 20 years': int((d.Age > 240).sum()), 'no photo': int((d.PhotoAmt == 0).sum()), 'several animals in one listing': int((d.Quantity > 1).sum())}
pd.Series(quality)""")
md("""## 3. Avoiding leakage
- **Split by rescuer.** 15% of rescuers are held out. No rescuer is on both sides, because one rescuer's animals share photos, writing style and luck.
- **Weight by rescuer.** Each animal counts 1/sqrt(its rescuer's listings). Our first model skipped this and was too optimistic for individual rescuers. We picked the weighting by cross-validation on the 85%.
- **No outcome fields.** `PetID` and `RescuerID` are never inputs.
- **Settings.** We compared six configurations on the 85%. They are nearly tied, so we kept the original.

**Held-out rescuers were looked at more than once.** We found the optimism problem there, confirmed it on the 85%, fixed it, then scored the held-out rescuers again. Read those scores as a fair check, not as a perfectly untouched test.""")
code("r = T.clean(A.run(CSV)); json.dump(r, open('app/ml/audit.json', 'w'), indent=1); r['rows']")
code("""pd.DataFrame(r['grid']).T.rename(columns={'rps': 'RPS, rescuers equal (lower is better)', 'auc30': 'AUC'}).round(4)""")
md("""## 4. Does the model beat simple alternatives?
- **Average rate:** the same probability for every animal.
- **Paper rule:** past rates by species, age band and sterilised status.
- **Logistic regression** on the same inputs.
- **LightGBM:** the model we ship.

*RPS* scores all five time ranges at once and *Brier* scores the 30-day probability. Lower is better for both. *AUC* measures ranking only: 0.5 is chance. It is not accuracy.""")
code("""names = {'base': 'Average rate', 'rule': 'Paper rule', 'logit': 'Logistic regression', 'model': 'LightGBM (shipped)'}
def table(part, view): return pd.DataFrame({names[k]: r[part][k][view] for k in names}).T[['rps', 'brier30', 'ece30', 'auc30', 'prauc30', 'gap30']].round(3)
print('Cross-validation, animals equal'); display(table('cv', 'animals')); print('Held-out rescuers, animals equal'); display(table('test', 'animals')); print('Held-out rescuers, each rescuer equal'); display(table('test', 'rescuers'))
print('Fold-to-fold AUC spread', r['cv_fold_auc_sd']); print('AUC across five random seeds', r['seed_auc'])
print('95% intervals, resampling whole rescuers:'); display(pd.DataFrame(r['test_ci'], index=['low', 'high']).T)""")
md("The model beats every baseline, and each interval for its Brier gain stays above zero. The gain is real but modest: **one animal's result is still hard to predict.**")
code("""rel = pd.DataFrame(r['reliability']); fig, ax = plt.subplots(figsize=(4.6, 4.4)); ax.plot([.1, .9], [.1, .9], color=GREY, lw=1, ls='--'); ax.plot(rel.predicted, rel.actual, 'o-', color=BLUE)
ax.set(xlabel='Forecast chance of a home in 30 days', ylabel='Share that went home', xlim=(.1, .9), ylim=(.1, .9)); ax.set_title('Forecasts are close to what happened', loc='left'); plt.show()
c = r['at_half']; pd.DataFrame([[c['tp'], c['fn']], [c['fp'], c['tn']]], index=['Went home', 'Did not'], columns=['Forecast 50% or more', 'Forecast under 50%'])""")
md("""### Would a different model or a calibration step help?
This comparison uses cross-validation on the 85% only. `gain_vs_shipped_ci` is the 95% interval for the improvement in Brier score over the shipped model. Below zero means worse. Including zero means no clear difference. CatBoost was not tested.""")
code("""k = T.clean(K.run(CSV)); cols = ['brier_animals', 'brier_rescuers', 'ece_rescuers', 'auc', 'gap_single_listing', 'gain_vs_shipped_ci']
display(pd.DataFrame(k['models']).T[cols]); display(pd.DataFrame(k['calibration']).T[cols])""")
md("Logistic regression and both forests are clearly worse. XGBoost and a blend are level with LightGBM. Platt scaling changes nothing measurable and isotonic regression makes things worse, even with dogs and cats handled apart. **We kept LightGBM with no calibration step**, because it is small and runs in a browser.")
md("## 5. Leakage checks\nIf we ignore rescuers when splitting, scores look better than they should. We also drop every field a rescuer could edit after listing (photos, description, fee, health), because the dataset stores only their final values.")
code("""x = r['cv']; print(pd.Series({'Split by rescuer (what we report)': x['model']['animals']['auc30'], 'Random split (leaky)': x['random_split']['animals']['auc30'], 'Without editable fields': x['no_editable']['animals']['auc30']}).round(3)); print(r['duplicates'])
print('Optimism for the average rescuer, before and after weighting:', x['unweighted']['rescuers']['gap30'], '->', x['model']['rescuers']['gap30'])""")
md("""## 6. Does it change a product decision?
**The supporter's bill.** We deal held-out animals into squads of eight, one animal per rescuer, and compare the forecast count with the real count. The app shows a 5%-95% range. Counts are whole numbers, so that range should contain about 95% of results, not 90%.""")
code("""lab = {'any': 'Any animals', 'favourites': 'Quickest to go home', 'long_shots': 'Longest to wait', 'young': 'Up to 2 months', 'older': 'Over 1 year'}
rows = [dict(Squad=lab[k], Actual=v['actual'], **{f'{names[m]} {q}': v['models'][m][c] for q, c in [('forecast', 'expected'), ('in range', 'coverage')] for m in ['base', 'rule', 'model']}) for k, v in r['squads'].items()]
display(pd.DataFrame(rows).set_index('Squad').round(2))
print('Shipped model, any squad:', r['squads']['any']['models']['model'])""")
md("The groups 'quickest' and 'longest' are chosen by the model itself, which favours it. The age groups are not. Squads are redrawn many times from the same 840 rescuers, so they are not independent samples.\n\n**The points.** An animal is worth 10 divided by its forecast chance. Fair points mean no type of animal is an easy win.")
code("""pts = pd.DataFrame(r['points']).T.rename(columns={'flat': 'Same points for all', 'rule': 'Paper rule', 'model': 'League points'}); o = ['favourites', 'long_shots', 'young', 'older', 'dogs', 'cats']
lab |= {'dogs': 'Dogs', 'cats': 'Cats'}; ax = pts.loc[o[::-1]].rename(index=lab).plot.barh(figsize=(7, 4.4), color=[GREY, GOLD, BLUE], width=.78); ax.set_xlabel('Average points per pick'); ax.set_ylabel(''); ax.legend(frameon=False, loc='lower right', bbox_to_anchor=(1.3, 0))
ax.set_title('League points shrink the advantage of easy picks', loc='left'); plt.show(); print('Sponsor budget, whole leagues of 48:', r['league'])""")
md("## 7. Where it goes wrong\n`gap_ci` is the 95% interval for forecast minus actual. If it excludes zero, the error is unlikely to be chance.")
code("s = pd.DataFrame(r['segments']).T; s['clear error'] = [not (a <= 0 <= b) for a, b in s.gap_ci]; s")
md("""- **Single-listing rescuers:** forecasts are still too high, even after weighting.
- **Dogs and cats:** dogs are over-forecast and cats under-forecast among held-out rescuers. We chose not to patch this using held-out data.
- **Rare breeds:** ranking is weak and the sample is small.

## 8. False homecoming check
A rescuer could report adoptions that never happened. We compare claims with the forecast total for each rescuer who has 8 or more animals.

**This is a stress test, not measured fraud.** The real records contain no known fraud. We add made-up claims, set the threshold on half the rescuers, test on the other half, and repeat 200 times.""")
code("f = pd.DataFrame(r['fraud']).rename(columns={'model': 'With the model', 'no_model': 'Average rate only'}); f.round(3)")
md("""The model helps, but most partial cheating slips through. If 5% of rescuers cheated, more than half of all flags would be honest people. A flag should therefore start a human review, never an automatic penalty. `recall` is the share of cheats caught, so 1 minus recall is the share missed. `false_alarm` is the share of honest rescuers flagged. The main protection is that an adopter or a reviewer must confirm each homecoming before anyone is billed.

## 9. Export and test the app's model
The same function that builds the app's file runs here.""")
code("""T.main(CSV); m = json.load(open('app/web/model.json')); fx = json.load(open('app/tests/parity.json'))
def predict(x):   # the same few lines the browser runs
    raw = [0.] * m['classes']
    for t, (nodes, leaves) in enumerate(m['trees']):
        i = 0 if nodes else -1
        while i >= 0: f, thr, a, b = nodes[i]; i = a if x[f] <= thr else b
        raw[t % m['classes']] += leaves[-i - 1]
    e = np.exp(np.array(raw) - max(raw)); return e / e.sum()
print('Largest gap between exported and original model:', max(abs(predict(x) - np.array(p)).max() for x, p in zip(fx['x'], fx['p'])))
pup = dict(Type=1, Age=3, Gender=1, Color1=2, Color2=7, MaturitySize=2, FurLength=1, Vaccinated=2, Dewormed=1, Sterilized=2, Health=1, Quantity=1, Fee=0, State=41326, VideoAmt=0, PhotoAmt=1, Breed1=307, Breed2=0, desc_len=80, has_name=1)
one = predict([pup[k] for k in m['features']]); more = predict([{**pup, 'PhotoAmt': 5, 'desc_len': 400}[k] for k in m['features']])
print(f'New 3-month-old puppy: {one[:3].sum():.0%} chance of a home in 30 days. Similar listings with 5 photos and a longer description: {more[:3].sum():.0%}')""")
md("""## 10. Limits
- **No donation data exists here.** Nothing in this notebook shows that people will give more. That needs a pilot.
- **Old data.** Adoption patterns may have changed. Retrain on recent listings before real use.
- **Patterns, not causes.** More photos go with faster adoption. That does not prove adding photos speeds it up.
- **No dates.** The dataset has no listing dates, so we could not test on later listings.
- **Beyond day 90.** The app's odds for animals that have already waited longer than 60 days are a rough guess.""")
nb.metadata = {"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}, "language_info": {"name": "python"}}
nbf.write(nb, R / "notebook/homecoming-league.ipynb"); print(len(C), "cells")
