"""Independent reference values for src/advanced-design-engine.js.

Sequential sums of squares come from ordinary least squares on dummy-coded
design matrices (numpy), not from the closed-form balanced formulas used by the
engine. Run:  python3 scripts/generate-advanced-design-reference.py
"""
import itertools, json, pathlib
import numpy as np

rng = np.random.default_rng(20261129)

def dummies(levels_index, n_levels):
    cols = np.zeros((len(levels_index), n_levels - 1))
    for row, level in enumerate(levels_index):
        if level > 0:
            cols[row, level - 1] = 1.0
    return cols

def term_columns(rows, term, sizes):
    cols = np.ones((len(rows), 1))
    for factor in term:
        d = dummies([r[factor] for r in rows], sizes[factor])
        cols = np.hstack([cols[:, [i]] * d[:, [j]] for i in range(cols.shape[1]) for j in range(d.shape[1])]) if cols.shape[1] else d
    return cols

def rss(y, blocks):
    X = np.hstack([np.ones((len(y), 1))] + blocks) if blocks else np.ones((len(y), 1))
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    r = y - X @ beta
    return float(r @ r), np.linalg.matrix_rank(X)

def sequential(rows, y, sizes, order):
    out, blocks = [], []
    prev_rss, prev_rank = rss(y, blocks)
    for term in order:
        blocks.append(term_columns(rows, term, sizes))
        cur_rss, cur_rank = rss(y, blocks)
        out.append({"term": list(term), "ss": prev_rss - cur_rss, "df": int(cur_rank - prev_rank)})
        prev_rss, prev_rank = cur_rss, cur_rank
    out.append({"term": "residual", "ss": prev_rss, "df": int(len(y) - prev_rank)})
    return out

def total_ss(y):
    return float(((y - y.mean()) ** 2).sum())

cases = {}

# Latin square k=5 (cyclic square, rows/columns shuffled by effects in the data)
k = 5
rows, labels = [], []
for r in range(k):
    for c in range(k):
        rows.append((r, c, (r + c) % k)); labels.append([f"R{r+1}", f"K{c+1}", f"T{(r+c)%k+1}"])
y = np.round(rng.normal(50, 6, len(rows)) + np.array([2 * t for _, _, t in rows]), 3)
cases["latin"] = {"rows": [l + [float(v)] for l, v in zip(labels, y)],
                  "expected": sequential(rows, y, [k, k, k], [(0,), (1,), (2,)]), "total": total_ss(y)}

def crossed(sizes):
    idx = list(itertools.product(*[range(s) for s in sizes]))
    return idx

# Three-factor, 2 x 3 x 2 with 3 replicates (CRD: replicate not in model, RCBD: block in model)
sizes = [2, 3, 2, 3]
idx = crossed(sizes)
labels = [[f"A{a+1}", f"B{b+1}", f"C{c+1}", f"U{r+1}"] for a, b, c, r in idx]
y = np.round(rng.normal(30, 4, len(idx)) + np.array([3 * a + 2 * b - c * 1.5 for a, b, c, _ in idx]), 3)
base = [(0,), (1,), (2,), (0, 1), (0, 2), (1, 2), (0, 1, 2)]
cases["three_crd"] = {"rows": [l + [float(v)] for l, v in zip(labels, y)], "expected": sequential(idx, y, sizes, base), "total": total_ss(y)}
cases["three_rcbd"] = {"rows": cases["three_crd"]["rows"], "expected": sequential(idx, y, sizes, [(3,)] + base), "total": total_ss(y)}

# Strip-plot: block x column(A) x row(B), r=4, a=3, b=4
sizes = [4, 3, 4]
idx = crossed(sizes)
labels = [[f"U{r+1}", f"A{a+1}", f"B{b+1}"] for r, a, b in idx]
y = np.round(rng.normal(20, 3, len(idx)) + np.array([1.5 * a + b + 0.5 * a * b for _, a, b in idx]), 3)
order = [(0,), (1,), (0, 1), (2,), (0, 2), (1, 2), (0, 1, 2)]
cases["strip"] = {"rows": [l + [float(v)] for l, v in zip(labels, y)], "expected": sequential(idx, y, sizes, order), "total": total_ss(y)}

# Split-split-plot: block x A x B x C, r=3, a=2, b=3, c=3
sizes = [3, 2, 3, 3]
idx = crossed(sizes)
labels = [[f"U{r+1}", f"A{a+1}", f"B{b+1}", f"C{c+1}"] for r, a, b, c in idx]
y = np.round(rng.normal(40, 5, len(idx)) + np.array([2 * a + b - c + a * c for _, a, b, c in idx]), 3)
order = [(0,), (1,), (0, 1), (2,), (1, 2), (0, 2), (0, 1, 2), (3,), (1, 3), (2, 3), (1, 2, 3), (0, 3), (0, 1, 3), (0, 2, 3), (0, 1, 2, 3)]
cases["split_split"] = {"rows": [l + [float(v)] for l, v in zip(labels, y)], "expected": sequential(idx, y, sizes, order), "total": total_ss(y)}

path = pathlib.Path(__file__).with_name("advanced-design-reference.json")
path.write_text(json.dumps(cases, indent=1))
print("written", path)
