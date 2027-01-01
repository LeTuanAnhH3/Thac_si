import argparse, json, os, uuid, urllib.error, urllib.request
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.preprocessing import StandardScaler

def run(inp, out):
    df = pd.read_csv(inp)
    df.columns = [c.strip().lower() for c in df.columns]
    for col in ("open", "high", "low", "close"):
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.dropna(subset=["open", "high", "low", "close"]).reset_index(drop=True)
    df = df[df["high"] >= df["low"]].reset_index(drop=True)
    df["return_1"] = df["close"].pct_change()
    df["range_pct"] = (df["high"] - df["low"]) / df["close"]
    df["body_pct"] = (df["close"] - df["open"]) / df["close"]
    df["rolling_vol_5"] = df["return_1"].rolling(5).std()
    df["rolling_ma_5_gap"] = df["close"] / df["close"].rolling(5).mean() - 1.0
    df["target"] = (df["close"].shift(-1) > df["close"]).astype(int)
    df = df.dropna().reset_index(drop=True)
    feats = ["return_1", "range_pct", "body_pct", "rolling_vol_5", "rolling_ma_5_gap"]
    sp = max(int(len(df) * 0.7), 1)
    tr, te = df.iloc[:sp], df.iloc[sp:]
    sc = StandardScaler()
    Xtr, Xte = sc.fit_transform(tr[feats]), sc.transform(te[feats])
    ytr, yte = tr["target"].values, te["target"].values
    lr = LogisticRegression(random_state=42).fit(Xtr, ytr)
    pr_lr = lr.predict(Xte)
    rf = RandomForestClassifier(n_estimators=100, random_state=42).fit(Xtr, ytr)
    pr_rf = rf.predict(Xte)
    iso = IsolationForest(contamination=0.1, random_state=42).fit(Xtr)
    anom = float(np.mean(iso.predict(Xte) == -1))
    imp = {k: round(float(v), 4) for k, v in zip(feats, rf.feature_importances_)}
    rep = {
        "dataset": Path(inp).name,
        "rows_used": int(len(df)),
        "train_rows": int(len(tr)),
        "test_rows": int(len(te)),
        "features": feats,
        "models": {
            "LogisticRegression": {
                "accuracy": round(float(accuracy_score(yte, pr_lr)), 4),
                "macro_f1": round(float(f1_score(yte, pr_lr, average="macro", zero_division=0)), 4),
            },
            "RandomForest": {
                "accuracy": round(float(accuracy_score(yte, pr_rf)), 4),
                "macro_f1": round(float(f1_score(yte, pr_rf, average="macro", zero_division=0)), 4),
            },
        },
        "anomaly_rate_test": round(anom, 4),
        "rf_feature_importance": imp,
        "disclaimer": "Offline historical research only; not investment advice.",
    }
    o = Path(out)
    o.parent.mkdir(parents=True, exist_ok=True)
    o.write_text(json.dumps(rep, indent=2), encoding="utf-8")
    print(json.dumps(rep, indent=2))
    return rep

def log_experiment_d1(api_base, rep, artifact_key):
    import requests
    payload = {
        "name": f"Compare {rep['dataset']} ({rep['rows_used']} rows)",
        "objective": "multi_model_benchmark",
        "model_name": "LogisticRegression+RandomForest+IsoForest",
        "parameters_json": json.dumps({"split_ratio": 0.7, "features": rep["features"]}),
        "metrics_json": json.dumps({
            "lr_acc": rep["models"]["LogisticRegression"]["accuracy"],
            "rf_acc": rep["models"]["RandomForest"]["accuracy"],
            "rf_f1": rep["models"]["RandomForest"]["macro_f1"],
            "anom_rate": rep["anomaly_rate_test"],
            "artifact_key": artifact_key,
        }),
        "status": "completed",
    }
    try:
        r = requests.post(
            f"{api_base.rstrip('/')}/api/experiments",
            json=payload,
            headers={"content-type": "application/json", "user-agent": "Mozilla/5.0"},
            timeout=15,
        )
        print(f"D1_LOG -> {r.status_code}" if r.ok else f"D1_LOG_ERR -> {r.status_code} {r.text[:200]}")
    except requests.RequestException as e:
        print(f"D1_LOG_ERR -> {e}")
def log_research_run_d1(api_base, rep, artifact_key):
    import requests
    payload = {
        "run_id": str(uuid.uuid4()),
        "name": f"Compare {rep['dataset']} ({rep['rows_used']} rows)",
        "code_commit": os.environ.get("AURORA_CODE_COMMIT"),
        "code_version": os.environ.get("AURORA_CODE_VERSION", "offline-1"),
        "config_json": {"features": rep["features"], "split_ratio": 0.7, "pipeline": "compare"},
        "seed": 42,
        "split_json": {"method": "chronological", "train_rows": rep["train_rows"], "test_rows": rep["test_rows"]},
        "status": "completed",
        "artifact_key": artifact_key,
        "metrics_json": {"models": rep["models"], "anomaly_rate_test": rep["anomaly_rate_test"]},
    }
    try:
        r = requests.post(f"{api_base.rstrip('/')}/api/research-runs", json=payload, timeout=15)
        print(f"RUN_LOG -> {r.status_code}" if r.ok else f"RUN_LOG_ERR -> {r.status_code} {r.text[:200]}")
    except requests.RequestException as e:
        print(f"RUN_LOG_ERR -> {e}")

if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--input", required=True)
    a.add_argument("--output", required=True)
    a.add_argument("--api-base", default="")
    a.add_argument("--artifact-key", default="experiments/model_comparison.json")
    args = a.parse_args()
    rep = run(args.input, args.output)
    if args.api_base:
        log_research_run_d1(args.api_base, rep, args.artifact_key)
        log_experiment_d1(args.api_base, rep, args.artifact_key)
