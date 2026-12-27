"""Homecoming model: definition, scoring helpers and browser export. ml/audit.py holds the evaluation.

Target   AdoptionSpeed, five ordered classes: 0 same day, 1 days 1-7, 2 days 8-30, 3 days 31-90, 4 not adopted by day 100.
Output   P(home within 30 days) = P(0) + P(1) + P(2). A plain sum of classes, with no extra mapping.
Split    15% of RESCUERS are held out. The shipped model is fitted on the other 85%, so the demo replays
         animals, and rescuers, that the model has never seen.
Weights  Each animal counts 1/sqrt(listings by its rescuer), so a few big shelters do not drown out individual
         rescuers. Chosen by cross-validation on the 85% only.
Run:     python ml/train.py path/to/train.csv
"""
import json, sys, pathlib
import numpy as np, pandas as pd, lightgbm as lgb
from sklearn.compose import make_column_transformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, log_loss, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ROOT = pathlib.Path(__file__).resolve().parents[1]
FEATURES = ["Type", "Age", "Gender", "Color1", "Color2", "MaturitySize", "FurLength", "Vaccinated",
            "Dewormed", "Sterilized", "Health", "Quantity", "Fee", "State", "VideoAmt", "PhotoAmt",
            "Breed1", "Breed2", "desc_len", "has_name"]
CAT = ["Type", "Gender", "Color1", "MaturitySize", "FurLength", "Vaccinated", "Dewormed", "Sterilized",
       "Health", "State", "Breed1"]
PARAMS = dict(objective="multiclass", n_estimators=130, learning_rate=.06, num_leaves=15,
              min_child_samples=40, subsample=.8, subsample_freq=1, colsample_bytree=.6,
              reg_lambda=5, verbose=-1, n_jobs=4, random_state=7)


def features(d):
    x = d.copy()
    x["desc_len"] = d.Description.fillna("").str.len()
    x["has_name"] = d.Name.notna().astype(int)
    return x[FEATURES].astype(float)


def split(d):
    X, y, g = features(d), d.AdoptionSpeed.values, d.RescuerID.values
    dev, test = next(GroupShuffleSplit(1, test_size=.15, random_state=11).split(X, y, g))
    return X, y, g, dev, test


def weights(g):
    w = pd.Series(g).map(pd.Series(g).value_counts()).values ** -.5
    return w / w.mean()


def logit():
    num = ["Age", "Fee", "desc_len", "PhotoAmt", "VideoAmt", "Quantity", "has_name"]
    pre = make_column_transformer((OneHotEncoder(handle_unknown="ignore", min_frequency=40), CAT),
                                  (StandardScaler(), num))
    return make_pipeline(pre, LogisticRegression(C=.3, max_iter=400))


def loglin(x):
    return x.assign(**{c: np.log1p(x[c]) for c in ["Age", "Fee", "desc_len"]})


def ece(p, t, n=10, w=None):
    """Average gap between predicted and actual rates over ten equal-sized bins."""
    w = np.ones(len(p)) if w is None else w
    q = pd.DataFrame(dict(b=pd.Series(pd.qcut(p, n, labels=False, duplicates="drop")).fillna(0).values, p=p * w, t=t * w, w=w)).groupby("b").sum()
    return float(abs(q.p - q.t).sum() / w.sum()), q.assign(p=q.p / q.w, t=q.t / q.w)


def score(p, y, w=None):
    c, o = p.cumsum(1)[:, :4], (y[:, None] <= np.arange(4)).astype(float)
    p30, y30 = p[:, :3].sum(1), (y <= 2).astype(int); flat = p30.std() < 1e-9
    return dict(logloss=log_loss(y, p, sample_weight=w), rps=np.average(((c - o) ** 2).sum(1), weights=w),
                brier30=np.average((p30 - y30) ** 2, weights=w), ece30=ece(p30, y30, w=w)[0],
                auc30=.5 if flat else roc_auc_score(y30, p30, sample_weight=w),
                prauc30=average_precision_score(y30, p30, sample_weight=w), gap30=np.average(p30 - y30, weights=w))


def poisson_binomial(ps):
    f = np.ones(1)
    for q in ps:
        f = np.convolve(f, [1 - q, q])
    return f


def compact(model):
    """Flatten LightGBM trees to [feature, threshold, left, right] arrays; negative child = ~leaf."""
    trees = []
    for t in model.booster_.dump_model()["tree_info"]:
        nodes, leaves = [], []
        def walk(n):
            if "leaf_value" in n and "split_feature" not in n:
                leaves.append(round(n["leaf_value"], 6)); return -len(leaves)
            assert n["decision_type"] == "<="
            k = len(nodes); nodes.append(None)
            l, r = walk(n["left_child"]), walk(n["right_child"])
            nodes[k] = [n["split_feature"], n["threshold"], l, r]; return k
        walk(t["tree_structure"]); trees.append([nodes, leaves])
    return trees


def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [clean(v) for v in o]
    if isinstance(o, (np.integer,)): return int(o)
    if isinstance(o, (float, np.floating)): return round(float(o), 5)
    return o


def main(csv):
    d = pd.read_csv(csv); rng = np.random.default_rng(1)
    X, y, g, dev, test = split(d)
    final = lgb.LGBMClassifier(**PARAMS).fit(X.iloc[dev], y[dev], sample_weight=weights(g[dev]))
    web = ROOT / "web"; web.mkdir(exist_ok=True); (ROOT / "tests").mkdir(exist_ok=True)
    (web / "model.json").write_text(json.dumps(dict(features=FEATURES, classes=5, trees=compact(final)), separators=(",", ":")))

    # Parity fixtures use random synthetic inputs, not dataset rows.
    syn = pd.DataFrame({c: rng.choice(np.unique(X[c]), 200) for c in FEATURES})
    (ROOT / "tests/parity.json").write_text(json.dumps(dict(x=syn.values.tolist(), p=final.predict_proba(syn).tolist())))

    # Demo replay: three leagues of 48 held-out animals, one per rescuer. No names, IDs, text or photos.
    t = d.iloc[test]; t = t[t.Quantity == 1].drop_duplicates("RescuerID").sample(144, random_state=3)
    pets = [dict(x=X.loc[i].tolist(), speed=int(d.AdoptionSpeed[i])) for i in t.index]
    (web / "season.json").write_text(json.dumps(dict(source="PetFinder.my Adoption Prediction dataset (Kaggle)", leagues=[pets[k:k + 48] for k in (0, 48, 96)])))
    gain = sorted(zip(final.booster_.feature_importance("gain").round(), FEATURES), reverse=True)
    print("model.json", (web / "model.json").stat().st_size, "bytes; strongest inputs:", [k for _, k in gain[:8]])


if __name__ == "__main__":
    main(sys.argv[1])
