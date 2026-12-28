"""
Write the trained forest to JSON, so the website runs it without Python.

    python ml-service/export_forest.py

Run it after every `npm run ml:train`. It writes two files:

    models/data/riskForest.json        the scaler and the 400 trees
    models/data/riskForest.check.json  readings with scikit-learn's own answers,
                                       which `npm run ml:check` replays in Node
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import load

HERE = Path(__file__).parent
OUT = HERE.parent / "models" / "data"
FEATURES = ["Age", "SystolicBP", "DiastolicBP", "BS", "BodyTemp", "HeartRate"]

model = load(HERE / "model.joblib")
scale, forest = model.named_steps["scale"], model.named_steps["clf"]

trees = []
for est in forest.estimators_:
    t = est.tree_
    leaf = t.children_left < 0
    share = t.value[:, 0, :] / t.value[:, 0, :].sum(axis=1, keepdims=True)
    trees.append({
        "f": t.feature.tolist(),
        "t": [0 if leaf[i] else x for i, x in enumerate(t.threshold.tolist())],
        "l": t.children_left.tolist(),
        "r": t.children_right.tolist(),
        "v": [s.tolist() if leaf[i] else 0 for i, s in enumerate(share)],
    })

(OUT / "riskForest.json").write_text(json.dumps({
    "features": FEATURES,
    "classes": list(forest.classes_),
    "mean": scale.mean_.tolist(),
    "scale": scale.scale_.tolist(),
    "metrics": json.loads((HERE / "metrics.json").read_text(encoding="utf-8")),
    "trees": trees,
}, separators=(",", ":")), encoding="utf-8")

rows = pd.read_csv(HERE / "data" / "maternal-health-risk.csv", encoding="utf-8-sig")[FEATURES].astype(float)
rng = np.random.default_rng(0)
some = rows.drop_duplicates().sample(150, random_state=0).to_numpy()
spread = rng.uniform(rows.min().to_numpy(), rows.max().to_numpy(), (150, 6)).round(2)
cases = pd.DataFrame(np.vstack([some, spread]), columns=FEATURES)
(OUT / "riskForest.check.json").write_text(json.dumps({
    "x": cases.to_numpy().tolist(),
    "p": model.predict_proba(cases).tolist(),
}, separators=(",", ":")), encoding="utf-8")

print(f"{len(trees)} trees, {sum(len(t['f']) for t in trees)} nodes, {len(cases)} check cases")
