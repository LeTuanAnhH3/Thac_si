import argparse, json, os, uuid
from pathlib import Path
import numpy as np
import pandas as pd
import requests
import shap
from sklearn.ensemble import RandomForestClassifier

FEATURES = ["return_1", "range_pct", "body_pct", "rolling_vol_5", "rolling_ma_5_gap"]

def build_features(df):
    out = df.copy()
    out["close"] = pd.to_numeric(out["close"], errors="coerce")
    out["high"] = pd.to_numeric(out["high"], errors="coerce")
    out["low"] = pd.to_numeric(out["low"], errors="coerce")
    out["open"] = pd.to_numeric(out["open"], errors="coerce")
    out["return_1"] = out["close"].pct_change()
    out["range_pct"] = (out["high"] - out["low"]) / out["close"].replace(0, np.nan)
    out["body_pct"] = (out["close"] - out["open"]) / out["close"].replace(0, np.nan)
    out["rolling_vol_5"] = out["return_1"].rolling(5).std()
    out["rolling_ma_5_gap"] = out["close"] / out["close"].rolling(5).mean() - 1
    out["target"] = (out["close"].shift(-1) > out["close"]).astype(int)
    return out.dropna(subset=FEATURES + ["target"]).reset_index(drop=True)

def run(input_path, output_path):
    df = build_features(pd.read_csv(input_path))
    X = df[FEATURES]
    y = df["target"]
    split = int(len(df) * 0.7)
    model = RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=-1).fit(X.iloc[:split], y.iloc[:split])
    X_test = X.iloc[split:]
    explainer = shap.TreeExplainer(model)
    values = explainer.shap_values(X_test)
    if isinstance(values, list):
        values = values[-1]
    elif getattr(values, "ndim", 0) == 3:
        values = values[:, :, -1]
    values = np.asarray(values)
    summary = {feature: round(float(v), 6) for feature, v in zip(FEATURES, np.abs(values).mean(axis=0))}
    dependence = {
        feature: [[round(float(x), 6), round(float(s), 6)] for x, s in zip(X_test[feature].iloc[:200], values[:200, i])]
        for i, feature in enumerate(FEATURES)
    }
    contributions = [
        {"row": int(i), "prediction": int(model.predict(X_test.iloc[[i]])[0]), "features": {f: {"value": round(float(X_test.iloc[i][f]), 6), "shap": round(float(values[i, j]), 6)} for j, f in enumerate(FEATURES)}}
        for i in range(min(50, len(X_test)))
    ]
    report = {"dataset": Path(input_path).name, "rows_used": int(len(df)), "test_rows": int(len(X_test)), "features": FEATURES, "summary": summary, "dependence": dependence, "contributions": contributions, "disclaimer": "Offline historical research only; not investment advice."}
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report

def publish(api_base, artifact_key, report):
    url = f"{api_base.rstrip('/')}/api/artifacts/{artifact_key.lstrip('/')}"
    r = requests.put(url, json=report, timeout=30)
    r.raise_for_status()
    run = {"run_id": str(uuid.uuid4()), "name": f"SHAP {report['dataset']}", "code_commit": os.environ.get("AURORA_CODE_COMMIT"), "code_version": os.environ.get("AURORA_CODE_VERSION", "offline-1"), "config_json": {"pipeline": "shap", "features": FEATURES}, "seed": 42, "split_json": {"method": "chronological", "test_rows": report["test_rows"]}, "status": "completed", "artifact_key": artifact_key, "metrics_json": {"summary": report["summary"]}}
    requests.post(f"{api_base.rstrip('/')}/api/research-runs", json=run, timeout=15).raise_for_status()

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--api-base", default="")
    parser.add_argument("--artifact-key", default="explainable/shap_summary.json")
    args = parser.parse_args()
    report = run(args.input, args.output)
    if args.api_base:
        publish(args.api_base, args.artifact_key, report)
