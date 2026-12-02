"""Independent reference values for src/multiple-regression-engine.js.

OLS statistics come from statsmodels. The stepwise path re-implements R's step() rules
(both directions, AIC = n*log(RSS/n) + 2*params, '<none>' wins ties) in Python using
statsmodels' residual sums of squares, so the numerics are independent of the JavaScript QR.
Run:  python3 scripts/generate-regression-reference.py
"""
import json, pathlib
import numpy as np
import statsmodels.api as sm

TOL = 1e-9

def ols_stats(y, X, names):
    fit = sm.OLS(y, sm.add_constant(X)).fit()
    sdy = np.std(y, ddof=1)
    coefs = []
    for i, name in enumerate(["(Intersep)"] + names):
        entry = {"name": name, "b": float(fit.params[i]), "se": float(fit.bse[i]), "t": float(fit.tvalues[i]), "p": float(fit.pvalues[i])}
        if i > 0:
            entry["standardized"] = float(fit.params[i] * np.std(X[:, i - 1], ddof=1) / sdy)
            if X.shape[1] >= 2:
                others = np.delete(X, i - 1, axis=1)
                r2 = sm.OLS(X[:, i - 1], sm.add_constant(others)).fit().rsquared
                entry["vif"] = float(1 / (1 - r2))
        coefs.append(entry)
    return {"r2": float(fit.rsquared), "adjustedR2": float(fit.rsquared_adj), "F": float(fit.fvalue), "pF": float(fit.f_pvalue),
            "rss": float(fit.ssr), "df": int(fit.df_resid), "sigma": float(np.sqrt(fit.scale)), "coefficients": coefs}

def aic_of(y, X, S):
    n = len(y)
    if S:
        rss = sm.OLS(y, sm.add_constant(X[:, sorted(S)])).fit().ssr
    else:
        rss = float(((y - y.mean()) ** 2).sum())
    return n * np.log(rss / n) + 2 * (len(S) + 1), float(rss), n - len(S) - 1

def step(y, X, names, start):
    k = X.shape[1]
    cur = set(range(k)) if start == "full" else set()
    aic, rss, df = aic_of(y, X, cur)
    steps = [{"label": "Awal", "aic": float(aic), "residDev": rss, "residDf": df, "terms": [names[i] for i in sorted(cur)]}]
    while True:
        cands = [("-", i, cur - {i}) for i in sorted(cur)] + [("+", i, cur | {i}) for i in range(k) if i not in cur]
        best = None
        for kind, i, S in cands:
            a, r, d = aic_of(y, X, S)
            if a < (best[3] if best else aic - TOL * max(1, abs(aic))):
                best = (kind, i, S, a, r, d)
        if best is None:
            break
        kind, i, S, a, r, d = best
        steps.append({"label": f"{kind} {names[i]}", "df": d - df, "deviance": abs(r - rss), "aic": float(a), "residDev": r, "residDf": d,
                      "terms": [names[j] for j in sorted(S)]})
        cur, aic, rss, df = S, a, r, d
    final = [names[i] for i in sorted(cur)]
    out = {"steps": steps, "finalTerms": final}
    if cur:
        out["final"] = ols_stats(y, X[:, sorted(cur)], final)
    return out

rng = np.random.default_rng(20261130)

# Dataset A: n=40, 5 correlated predictors, y driven by x1 and x3
n = 40
base = rng.normal(size=(n, 5))
X = base.copy()
X[:, 1] = 0.6 * base[:, 0] + 0.8 * base[:, 1]
X[:, 4] = 0.5 * base[:, 2] + 0.85 * base[:, 4]
X = np.round(X * np.array([4, 2, 3, 1.5, 5]) + np.array([60, 20, 35, 8, 100]), 3)
y = np.round(3.0 + 0.5 * X[:, 0] + 1.2 * X[:, 2] + rng.normal(0, 4, n), 3)
names = ["x1", "x2", "x3", "x4", "x5"]
A = {"y": y.tolist(), "predictors": [{"name": nm, "values": X[:, j].tolist()} for j, nm in enumerate(names)],
     "full": ols_stats(y, X, names), "stepFull": step(y, X, names, "full"), "stepNull": step(y, X, names, "null")}

# Dataset B: n=30, 6 predictors with a suppressor-like structure (x6 = noisy x1 - x2)
n = 30
Z = rng.normal(size=(n, 6))
Z[:, 5] = Z[:, 0] - Z[:, 1] + 0.3 * rng.normal(size=n)
Z = np.round(Z * np.array([2, 2, 3, 1, 4, 2]) + np.array([10, 12, 30, 5, 50, 0]), 3)
yb = np.round(5 + 1.0 * Z[:, 0] - 0.7 * Z[:, 1] + 0.4 * Z[:, 3] + rng.normal(0, 3, n), 3)
nb = ["a", "b", "c", "d", "e", "f"]
B = {"y": yb.tolist(), "predictors": [{"name": nm, "values": Z[:, j].tolist()} for j, nm in enumerate(nb)],
     "stepFull": step(yb, Z, nb, "full"), "stepNull": step(yb, Z, nb, "null")}

path = pathlib.Path(__file__).with_name("regression-reference.json")
path.write_text(json.dumps({"A": A, "B": B}, indent=1))
print("written", path)
for key, d in (("A", A), ("B", B)):
    for s in ("stepFull", "stepNull"):
        print(key, s, [st["label"] for st in d[s]["steps"]], "->", d[s]["finalTerms"])
