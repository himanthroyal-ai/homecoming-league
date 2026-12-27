"""Would another model or a calibration step do better? Uses the 85% development rescuers only, never the held-out ones.
Run:  python ml/compare.py path/to/train.csv   -> ml/compare.json"""
import json, sys, time, pathlib
import numpy as np, pandas as pd, xgboost as xgb
from joblib import Parallel, delayed
from sklearn.ensemble import ExtraTreesClassifier, RandomForestClassifier
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold
import train as T
from audit import boot, gbm

FOREST = dict(n_estimators=400, min_samples_leaf=8, max_features=.4, n_jobs=3, random_state=7)
MODELS = {
    "Logistic regression": lambda A, y, B, w: T.logit().fit(T.loglin(A), y, logisticregression__sample_weight=w).predict_proba(T.loglin(B)),
    "Random forest": lambda A, y, B, w: RandomForestClassifier(**FOREST).fit(A, y, sample_weight=w).predict_proba(B),
    "Extra trees": lambda A, y, B, w: ExtraTreesClassifier(**FOREST).fit(A, y, sample_weight=w).predict_proba(B),
    "XGBoost": lambda A, y, B, w: xgb.XGBClassifier(n_estimators=130, learning_rate=.06, max_depth=4, min_child_weight=20, subsample=.8, colsample_bytree=.6, reg_lambda=5, n_jobs=3, random_state=7, objective="multi:softprob").fit(A, y, sample_weight=w).predict_proba(B),
    "LightGBM (shipped)": gbm}
lo = lambda p: np.log(np.clip(p, .01, .99) / (1 - np.clip(p, .01, .99))).reshape(-1, 1)
platt = lambda p, t, w, q: LogisticRegression(C=1e6).fit(lo(p), t, sample_weight=w).predict_proba(lo(q))[:, 1]
iso = lambda p, t, w, q: IsotonicRegression(out_of_bounds="clip", y_min=.02, y_max=.98).fit(p, t, sample_weight=w).predict(q)


def bench(p, t, g):
    w = T.weights(g) ** 2; one = pd.Series(g).map(pd.Series(g).value_counts()).values == 1
    return dict(brier_animals=np.mean((p - t) ** 2), brier_rescuers=np.average((p - t) ** 2, weights=w), ece_animals=T.ece(p, t)[0], ece_rescuers=T.ece(p, t, w=w)[0],
                auc=T.roc_auc_score(t, p), prauc=T.average_precision_score(t, p), gap_single_listing=(p - t)[one].mean())


def run(csv):
    d = pd.read_csv(csv); X, y, g, dev, _ = T.split(d); X, y, g = X.iloc[dev], y[dev], g[dev]; t, w = (y <= 2).astype(int), T.weights(g)
    folds = list(StratifiedGroupKFold(5, shuffle=True, random_state=0).split(X, y, g))
    res = Parallel(7, prefer="threads")(delayed(lambda n, a, b: (n, b, MODELS[n](X.iloc[a], y[a], X.iloc[b], T.weights(g[a]))))(n, a, b) for n in MODELS for a, b in folds)
    oof = {n: np.zeros(len(y)) for n in MODELS}
    for n, b, p in res: oof[n][b] = p[:, :3].sum(1)
    base = oof["LightGBM (shipped)"]; blend = (oof["Random forest"] + base) / 2
    # Calibrators are fitted on the other folds' out-of-fold forecasts, then applied to the fold being scored.
    cal = {"none (shipped)": base}; species, single = X.Type.values, None
    for name, fn in [("Platt", platt), ("Isotonic", iso)]:
        q, s = np.zeros(len(y)), np.zeros(len(y))
        for a, b in folds:
            q[b] = fn(base[a], t[a], w[a], base[b])
            for k in (1, 2): i, j = a[species[a] == k], b[species[b] == k]; s[j] = fn(base[i], t[i], w[i], base[j])
        cal[name] = q; cal[name + ", dogs and cats apart"] = s
    gain = lambda p: boot(g, lambda i: np.average(((base - t) ** 2 - (p - t) ** 2)[i], weights=w[i]), 200)
    return dict(models={n: dict(bench(p, t, g), gain_vs_shipped_ci=gain(p)) for n, p in {**oof, "Forest + LightGBM blend": blend}.items()},
                calibration={n: dict(bench(p, t, g), gain_vs_shipped_ci=gain(p)) for n, p in cal.items()})


if __name__ == "__main__":
    t0 = time.time(); r = T.clean(run(sys.argv[1])); (pathlib.Path(__file__).parent / "compare.json").write_text(json.dumps(r, indent=1))
    pd.set_option("display.width", 250); pd.set_option("display.max_columns", 20)
    for k in r: print(pd.DataFrame(r[k]).T.to_string())
    print("seconds", round(time.time() - t0))
