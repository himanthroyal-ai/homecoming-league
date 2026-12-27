"""Stress-test every number the app shows. Uses the same split, features and settings as train.py.
Run:  python ml/audit.py path/to/train.csv   -> ml/audit.json"""
import json, sys, time, pathlib
import numpy as np, pandas as pd, lightgbm as lgb
from joblib import Parallel, delayed
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedGroupKFold, StratifiedKFold
import train as T

EDITABLE = ["PhotoAmt", "VideoAmt", "desc_len", "has_name", "Fee", "Vaccinated", "Dewormed", "Sterilized", "Health"]
GRID = {"shipped (15 leaves, 130 trees)": {}, "7 leaves, 250 trees": dict(num_leaves=7, n_estimators=250),
        "31 leaves, 80 trees": dict(num_leaves=31, n_estimators=80), "15 leaves, 70 trees": dict(n_estimators=70),
        "15 leaves, 220 trees": dict(n_estimators=220), "15 leaves, 260 trees, slow": dict(n_estimators=260, learning_rate=.03)}


def rule_table(xtr, ytr, xte, w):
    """Hand rule a shelter could keep on paper: adoption-speed rates by species, age band and sterilised."""
    key = lambda x: (x.Type * 100 + pd.cut(x.Age, [-1, 2, 6, 12, 36, 999], labels=False) * 10 + x.Sterilized).values
    prior = np.bincount(ytr, w, 5) / w.sum(); ktr, kte = key(xtr), key(xte); out = np.tile(prior, (len(xte), 1))
    for k in np.unique(ktr):
        c = np.bincount(ytr[ktr == k], w[ktr == k], 5); out[kte == k] = (c + 20 * prior) / (c.sum() + 20)
    return out


def gbm(xtr, ytr, xte, w, **over):
    return lgb.LGBMClassifier(**{**T.PARAMS, "n_jobs": 2, **over}).fit(xtr, ytr, sample_weight=w).predict_proba(xte)


def both(p, y, g):
    """Every metric twice: each animal equal, and each rescuer equal."""
    return dict(animals=T.score(p, y), rescuers=T.score(p, y, T.weights(g) ** 2))


def boot(groups, fn, n=400, seed=0):
    """95% interval that resamples whole rescuers, because one rescuer's animals share a fate."""
    rng = np.random.default_rng(seed); idx = [np.where(groups == g)[0] for g in np.unique(groups)]
    v = [fn(np.concatenate([idx[j] for j in rng.integers(len(idx), size=len(idx))])) for _ in range(n)]
    return [float(np.quantile(v, .025)), float(np.quantile(v, .975))]


def squad_test(probs, y30, rescuer, pool, rng, k=8, reps=400):
    """Each repetition deals one animal per rescuer into squads that share no animals."""
    r = {m: dict(hit=[], nominal=[], width=[], err=[], exp=[]) for m in probs}; act = []
    for _ in range(reps):
        s = rng.permutation(pool); s = s[np.unique(rescuer[s], return_index=True)[1]]; s = rng.permutation(s)
        for q in s[:len(s) // k * k].reshape(-1, k)[:12]:
            a = y30[q].sum(); act.append(a)
            for m, p in probs.items():
                pmf = T.poisson_binomial(p[q]); c = pmf.cumsum(); lo, hi = np.searchsorted(c, .05), np.searchsorted(c, .95)
                d = r[m]; d["hit"].append(lo <= a <= hi); d["nominal"].append(pmf[lo:hi + 1].sum()); d["width"].append(hi - lo)
                d["err"].append(abs(a - p[q].sum())); d["exp"].append(p[q].sum())
    return dict(actual=np.mean(act), models={m: dict(expected=np.mean(d["exp"]), coverage=np.mean(d["hit"]),
                coverage_if_model_true=np.mean(d["nominal"]), width=np.mean(d["width"]), mae=np.mean(d["err"])) for m, d in r.items()})


def league_test(p, y30, rescuer, rng, size=48, reps=400):
    """Sponsor budget: adoptions across a whole 48-animal league, one animal per rescuer."""
    hit, exp, act, width = [], [], [], []
    for _ in range(reps):
        s = rng.permutation(len(p)); s = s[np.unique(rescuer[s], return_index=True)[1]]; s = rng.permutation(s)[:size]
        c = T.poisson_binomial(p[s]).cumsum(); lo, hi = np.searchsorted(c, .05), np.searchsorted(c, .95); a = y30[s].sum()
        hit.append(lo <= a <= hi); exp.append(p[s].sum()); act.append(a); width.append(hi - lo)
    e, a = np.array(exp), np.array(act)
    return dict(size=size, expected=e.mean(), actual=a.mean(), coverage=np.mean(hit), width=np.mean(width), mae=abs(e - a).mean())


def fraud_test(prob_sets, y30, rescuer, reps=200, min_n=8):
    groups = [np.where(rescuer == r)[0] for r, c in pd.Series(rescuer).value_counts().items() if c >= min_n]; out = {}
    for name, p in prob_sets.items():
        rng = np.random.default_rng(3); z = lambda i, y: (y.sum() - p[i].sum()) / np.sqrt((p[i] * (1 - p[i])).sum())
        honest = np.array([z(i, y30[i]) for i in groups]); acc = {s: [] for s in ["false_alarm", .25, .5, 1.]}
        for _ in range(reps):
            o = rng.permutation(len(groups)); cal, ev = o[:len(o) // 2], o[len(o) // 2:]; thr = np.quantile(honest[cal], .95)
            acc["false_alarm"].append((honest[ev] > thr).mean())
            for s in [.25, .5, 1.]:
                acc[s].append(np.mean([z(groups[j], np.maximum(y30[groups[j]], rng.random(len(groups[j])) < s)) > thr for j in ev]))
        fa = np.mean(acc["false_alarm"]); d = {f"recall_{int(s*100)}": np.mean(acc[s]) for s in [.25, .5, 1.]}
        out[name] = dict(rescuers=len(groups), threshold=np.quantile(honest, .95), false_alarm=fa, **d, precision_if_5pct_fake_half=.05 * d["recall_50"] / (.05 * d["recall_50"] + .95 * fa),
                         precision_if_5pct_fake_all=.05 * d["recall_100"] / (.05 * d["recall_100"] + .95 * fa))
    return out


def run(csv):
    d = pd.read_csv(csv); X, y, g, dev, test = T.split(d)
    Xd, yd, gd, Xt, yt, gt = X.iloc[dev], y[dev], g[dev], X.iloc[test], y[test], g[test]; wd = T.weights(gd)
    SHIP = next(iter(GRID)); keep = [c for c in T.FEATURES if c not in EDITABLE]
    grp = list(StratifiedGroupKFold(5, shuffle=True, random_state=0).split(Xd, yd, gd)); rnd = list(StratifiedKFold(5, shuffle=True, random_state=0).split(Xd, yd))
    prior = lambda ytr, w, n: np.tile(np.bincount(ytr, w, 5) / w.sum(), (n, 1))
    lin = lambda A, ya, w, B: T.logit().fit(T.loglin(A), ya, logisticregression__sample_weight=w).predict_proba(T.loglin(B)); jobs = []
    for a, b in grp:
        A, ya, B, w = Xd.iloc[a], yd[a], Xd.iloc[b], T.weights(gd[a])
        jobs += [("base", b, lambda ya=ya, w=w, n=len(b): prior(ya, w, n)), ("rule", b, lambda A=A, ya=ya, B=B, w=w: rule_table(A, ya, B, w)),
                 ("logit", b, lambda A=A, ya=ya, B=B, w=w: lin(A, ya, w, B)), ("no_editable", b, lambda A=A, ya=ya, B=B, w=w: gbm(A[keep], ya, B[keep], w)),
                 ("unweighted", b, lambda A=A, ya=ya, B=B: gbm(A, ya, B, None))]
        jobs += [("grid:" + n, b, lambda A=A, ya=ya, B=B, w=w, o=o: gbm(A, ya, B, w, **o)) for n, o in GRID.items()]
    jobs += [("random_split", b, lambda a=a, b=b: gbm(Xd.iloc[a], yd[a], Xd.iloc[b], T.weights(gd[a]))) for a, b in rnd]
    jobs += [(f"seed{s}", None, lambda s=s: gbm(Xd, yd, Xt, wd, random_state=s)) for s in range(5)]
    jobs += [("logit", None, lambda: lin(Xd, yd, wd, Xt)), ("model", None, lambda: gbm(Xd, yd, Xt, wd))]
    res = Parallel(8, prefer="threads")(delayed(lambda n, b, f: (n, b, f()))(*j) for j in jobs)
    oof, single = {}, {}
    for n, b, p in res:
        if b is None: single[n] = p
        else: oof.setdefault(n, np.zeros((len(yd), 5)))[b] = p
    oof["model"] = oof["grid:" + SHIP]
    tests = dict(base=prior(yd, wd, len(yt)), rule=rule_table(Xd, yd, Xt, wd), logit=single["logit"], model=single["model"])
    p30, y30 = {k: v[:, :3].sum(1) for k, v in tests.items()}, (yt <= 2).astype(int); pm = p30["model"]; wr = T.weights(gt) ** 2
    out = dict(rows=dict(all=len(d), dev=len(dev), test=len(test), rescuers_dev=len(set(gd)), rescuers_test=len(set(gt)), rescuer_overlap=len(set(gd) & set(gt)), rate30_test=y30.mean()))
    out["cv"] = {k: both(v, yd, gd) for k, v in oof.items() if not k.startswith("grid:")}
    fold_auc = lambda k: [T.score(oof[k][b], yd[b])["auc30"] for _, b in grp]
    out["cv_fold_auc_sd"] = {k: np.std(fold_auc(k)) for k in ["rule", "logit", "model"]}
    out["grid"] = {k[5:]: dict(rps=T.score(v, yd, T.weights(gd) ** 2)["rps"], auc30=T.score(v, yd)["auc30"]) for k, v in oof.items() if k.startswith("grid:")}
    out["test"] = {k: both(v, yt, gt) for k, v in tests.items()}
    gain = lambda k: boot(gt, lambda i: ((p30[k] - y30) ** 2 - (pm - y30) ** 2)[i].mean())
    out["test_ci"] = dict(auc=boot(gt, lambda i: roc_auc_score(y30[i], pm[i])), gap_rescuers=boot(gt, lambda i: np.average((pm - y30)[i], weights=wr[i])), **{"brier_gain_vs_" + k: gain(k) for k in ["base", "rule", "logit"]})
    out["seed_auc"] = [T.score(single[f"seed{s}"], yt)["auc30"] for s in range(5)]
    t = pm >= .5; out["at_half"] = dict(tp=int((t & (y30 == 1)).sum()), fp=int((t & (y30 == 0)).sum()), fn=int((~t & (y30 == 1)).sum()), tn=int((~t & (y30 == 0)).sum()))
    out["reliability"] = [dict(predicted=r.p, actual=r.t) for r in T.ece(pm, y30)[1].itertuples()]
    norm = d.Description.fillna("").str.lower().str.replace(r"\W+", " ", regex=True).str.strip(); long = norm.str.len() >= 40
    seen = set(norm.iloc[dev][long.iloc[dev]]); dup = (norm.iloc[test].isin(seen) & long.iloc[test]).values
    out["duplicates"] = dict(test_rows_with_text_in_dev=int(dup.sum()), auc_without_them=roc_auc_score(y30[~dup], pm[~dup]))
    freq, size = Xd.Breed1.value_counts(), pd.Series(gt).map(pd.Series(gt).value_counts()).values
    seg = {"dogs": Xt.Type == 1, "cats": Xt.Type == 2, "up to 2 months": Xt.Age <= 2, "3-12 months": Xt.Age.between(3, 12), "over 1 year": Xt.Age > 12, "injured": Xt.Health >= 2,
           "rare breed (<20 in training)": Xt.Breed1.map(freq).fillna(0) < 20, "outside Klang Valley": ~Xt.State.isin([41326, 41401]), "rescuer with 1 listing": size == 1, "rescuer with 20+ listings": size >= 20}
    out["segments"] = {}
    for k, m in seg.items():
        m = np.asarray(m); gap = lambda i, m=m: (pm - y30)[i][m[i]].mean() if m[i].any() else 0
        out["segments"][k] = dict(n=int(m.sum()), predicted=pm[m].mean(), actual=y30[m].mean(), auc=roc_auc_score(y30[m], pm[m]), gap_ci=boot(gt, gap, 200))
    rng = np.random.default_rng(5); order = np.argsort(pm); q = len(order) // 3; age = Xt.Age.values
    pools = {"any": np.arange(len(yt)), "older": np.where(age > 12)[0], "young": np.where(age <= 2)[0], "long_shots": order[:q], "favourites": order[-q:]}
    out["squads"] = {k: squad_test({m: p30[m] for m in ["base", "rule", "model"]}, y30, gt, v, rng) for k, v in pools.items()}
    out["league"] = league_test(pm, y30, gt, rng)
    odds = lambda p: 10 / np.clip(p, .05, 1); pools |= {"dogs": np.where(Xt.Type == 1)[0], "cats": np.where(Xt.Type == 2)[0]}
    out["points"] = {k: {"flat": np.average(10 * y30[v], weights=wr[v]), **{m: np.average((odds(p30[m]) * y30)[v], weights=wr[v]) for m in ["rule", "model"]}} for k, v in pools.items()}
    po, yo = oof["model"][:, :3].sum(1), (yd <= 2).astype(int)
    out["fraud"] = fraud_test({"model": po, "no_model": np.full(len(yo), np.average(yo, weights=wd))}, yo, gd)
    return out


if __name__ == "__main__":
    t0 = time.time(); r = T.clean(run(sys.argv[1])); here = pathlib.Path(__file__).parent
    (here / "audit.json").write_text(json.dumps(r, indent=1))
    ui = dict(n_test=r["rows"]["test"], rescuers_test=r["rows"]["rescuers_test"], auc=r["test"]["model"]["animals"]["auc30"],
              squad={**r["squads"]["any"]["models"]["model"], "actual": r["squads"]["any"]["actual"]}, points=r["points"], league=r["league"], fraud=r["fraud"]["model"])
    (here.parent / "web/metrics.json").write_text(json.dumps(ui))
    for k in ["cv", "test"]: print(k, *[(m, {n: (v["animals"][n], v["rescuers"][n]) for n in ["rps", "brier30", "ece30", "auc30", "gap30"]}) for m, v in r[k].items()], sep="\n  ")
    print(json.dumps({k: v for k, v in r.items() if k not in ("cv", "test", "reliability")})); print("seconds", round(time.time() - t0))
