import argparse
from pathlib import Path
import json
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import silhouette_score

def main():
    parser = argparse.ArgumentParser(description="Offline XAUUSD exploratory research pipeline")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", default="outputs")
    args = parser.parse_args()

    data = pd.read_csv(args.input)
    required = {"timestamp", "open", "high", "low", "close"}
    missing = required - set(data.columns)
    if missing:
        raise ValueError(f"Missing required columns: {sorted(missing)}")

    data["timestamp"] = pd.to_datetime(data["timestamp"], errors="coerce", utc=True)
    data = data.dropna(subset=["timestamp", "open", "high", "low", "close"]).sort_values("timestamp")
    data = data.drop_duplicates(subset=["timestamp"]).copy()
    data["return"] = data["close"].pct_change()
    data["range_pct"] = (data["high"] - data["low"]) / data["close"].replace(0, np.nan)
    data["rolling_vol_20"] = data["return"].rolling(20).std()
    features = data[["return", "range_pct", "rolling_vol_20"]].replace([np.inf, -np.inf], np.nan).dropna()

    if len(features) < 20:
        raise ValueError("Need at least 20 valid observations for this baseline experiment.")

    scaler = StandardScaler()
    x = scaler.fit_transform(features)
    model = KMeans(n_clusters=3, random_state=42, n_init=10)
    labels = model.fit_predict(x)
    score = float(silhouette_score(x, labels)) if len(set(labels)) > 1 else None

    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    result = data.loc[features.index, ["timestamp", "close"]].copy()
    result["regime_cluster"] = labels
    result.to_csv(out / "regime_labels.csv", index=False)

    report = {
        "observations_used": int(len(features)),
        "clusters": 3,
        "silhouette_score": score,
        "features": ["return", "range_pct", "rolling_vol_20"],
        "method": "KMeans exploratory baseline",
        "limitations": [
            "Clusters are statistical groupings, not guaranteed economic regimes.",
            "Use chronological out-of-sample validation before drawing conclusions.",
            "This output is for historical research, not trading decisions."
        ]
    }
    (out / "experiment_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))

if __name__ == "__main__":
    main()
