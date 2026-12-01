"""Independent reference values for src/cluster-engine.js (SciPy / NumPy).

Pipeline mirrors agh_rata_rata -> scale -> dist -> hclust: genotype means (blank cells ignored), z-scores per column,
Euclidean distances, linkage heights, cuts (partitions relabelled by first appearance, as cutree) and cophenetic correlation.
Run:  python3 scripts/generate-cluster-reference.py
"""
import json, pathlib
import numpy as np
from scipy.cluster.hierarchy import linkage, fcluster, cophenet
from scipy.spatial.distance import pdist

rng = np.random.default_rng(20261201)
genotypes = [f"G{i}" for i in range(1, 13)]
variables = ["Tinggi", "Bobot", "Panjang", "Diameter", "Umur"]
centers = rng.normal(0, 1, (12, 5)) * np.array([6, 3, 4, 2, 5]) + np.array([100, 40, 20, 8, 70])
raw_ids, raw_rows = [], []
for g, c in zip(genotypes, centers):
    for _ in range(3):
        raw_ids.append(g)
        raw_rows.append(np.round(c + rng.normal(0, 0.8, 5), 3))
raw = np.array(raw_rows)
mask = np.zeros(raw.shape, bool)
for i, j in [(2, 1), (7, 3), (13, 0), (20, 4), (31, 2)]:
    mask[i, j] = True
raw_with_blank = np.where(mask, np.nan, raw)

order = sorted(set(raw_ids))  # same as R's sort for these labels
means = np.array([np.nanmean(raw_with_blank[[i for i, g in enumerate(raw_ids) if g == lab]], axis=0) for lab in order])
counts = [raw_ids.count(lab) for lab in order]
z = (means - means.mean(axis=0)) / means.std(axis=0, ddof=1)

def relabel(labels):
    seen = {}
    return [seen.setdefault(int(v), len(seen) + 1) for v in labels]

out = {"variables": variables,
       "raw": {"ids": raw_ids, "rows": [[None if np.isnan(v) else float(v) for v in r] for r in raw_with_blank]},
       "aggregate": {"labels": order, "means": means.tolist(), "counts": counts}, "z": z.tolist(), "methods": {}}
d = pdist(z)
for method, scipy_method in (("ward.D2", "ward"), ("complete", "complete"), ("average", "average"), ("single", "single")):
    Z = linkage(z, method=scipy_method)
    out["methods"][method] = {
        "heights": Z[:, 2].tolist(),
        "cophenetic": float(cophenet(Z, d)[0]),
        "cuts": {str(k): relabel(fcluster(Z, k, criterion="maxclust")) for k in (2, 3, 4, 6)},
    }
# Column clustering used by the heatmap (distance between standardized variables)
Zc = linkage(z.T, method="complete")
out["columnComplete"] = {"heights": Zc[:, 2].tolist()}
path = pathlib.Path(__file__).with_name("cluster-reference.json")
path.write_text(json.dumps(out, indent=1))
print("written", path)
for m, v in out["methods"].items():
    print(m, "coph", round(v["cophenetic"], 4), "k=3", v["cuts"]["3"])
