"""Independent reference values for src/t-test-engine.js (SciPy / NumPy).

Run:  python3 scripts/generate-basic-stats-reference.py
"""
import json, pathlib
import numpy as np
from scipy import stats

def num(v):
    v = float(v)
    return ('Infinity' if v > 0 else '-Infinity') if np.isinf(v) else v  # JSON has no Infinity: stored as text

rng = np.random.default_rng(20261130)
out = {}

x = np.round(rng.normal(24.0, 3.0, 8), 2)
y = np.round(rng.normal(20.5, 6.0, 10), 2)
cases = []
for equal_var in (True, False):
    for alt in ("two-sided", "greater", "less"):
        r = stats.ttest_ind(x, y, equal_var=equal_var, alternative=alt)
        ci = r.confidence_interval(0.95)
        cases.append({"equalVar": equal_var, "alternative": {"two-sided": "two.sided"}.get(alt, alt),
                      "t": float(r.statistic), "df": float(r.df), "p": float(r.pvalue),
                      "ciLow": num(ci.low), "ciHigh": num(ci.high)})
f = float(np.var(x, ddof=1) / np.var(y, ddof=1)); d1, d2 = len(x) - 1, len(y) - 1
p = float(min(1.0, 2 * min(stats.f.cdf(f, d1, d2), stats.f.sf(f, d1, d2))))
beta = 0.025
out["independent"] = {"x": x.tolist(), "y": y.tolist(), "cases": cases,
                      "varTest": {"f": f, "df1": d1, "df2": d2, "p": p,
                                  "ciLow": float(f / stats.f.ppf(1 - beta, d1, d2)),
                                  "ciHigh": float(f / stats.f.ppf(beta, d1, d2))}}

a = np.round(rng.normal(30, 4, 9), 2)
b = np.round(a + rng.normal(1.5, 2.0, 9), 2)
paired = []
for alt in ("two-sided", "greater", "less"):
    r = stats.ttest_rel(a, b, alternative=alt)
    ci = r.confidence_interval(0.95)
    paired.append({"alternative": {"two-sided": "two.sided"}.get(alt, alt), "t": float(r.statistic),
                   "df": float(r.df), "p": float(r.pvalue), "ciLow": num(ci.low), "ciHigh": num(ci.high)})
out["paired"] = {"x": a.tolist(), "y": b.tolist(), "cases": paired,
                 "dz": float(np.mean(a - b) / np.std(a - b, ddof=1))}

pooled = np.sqrt(((len(x) - 1) * np.var(x, ddof=1) + (len(y) - 1) * np.var(y, ddof=1)) / (len(x) + len(y) - 2))
out["independent"]["cohenD"] = float((np.mean(x) - np.mean(y)) / pooled)

values = np.array([12.1, 13.4, 12.8, 14.0, 13.1, 12.5, 13.9, 13.3, 12.9, 25.0, 2.0])
q1, med, q3 = np.percentile(values, [25, 50, 75]); iqr = q3 - q1
inside = values[(values >= q1 - 1.5 * iqr) & (values <= q3 + 1.5 * iqr)]
out["box"] = {"values": values.tolist(), "q1": float(q1), "median": float(med), "q3": float(q3),
              "whiskerLow": float(inside.min()), "whiskerHigh": float(inside.max()),
              "outliers": sorted(values[(values < q1 - 1.5 * iqr) | (values > q3 + 1.5 * iqr)].tolist())}

path = pathlib.Path(__file__).with_name("basic-stats-reference.json")
path.write_text(json.dumps(out, indent=1))
print("written", path)
