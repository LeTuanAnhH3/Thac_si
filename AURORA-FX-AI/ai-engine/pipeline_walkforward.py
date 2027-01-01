import argparse, json, os, uuid
from pathlib import Path
import numpy as np
import pandas as pd
import requests
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score

FEATURES = ["return_1", "range_pct", "body_pct", "rolling_vol_5", "rolling_ma_5_gap"]

def build_features(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["close"] = pd.to_numeric(out["close"], errors="coerce")
    out["high"] = pd.to_numeric(out["high"], errors="coerce")
    out["low"] = pd.to_numeric(out["low"], errors="coerce")
    out["open"] = pd.to_numeric(out["open"], errors="coerce")
    out = out.dropna(subset=["open", "high", "low", "close"]).reset_index(drop=True)
    out["return_1"] = out["close"].pct_change()
    out["range_pct"] = (out["high"] - out["low"]) / out["close"].replace(0, np.nan)
    out["body_pct"] = (out["close"] - out["open"]).abs() / out["close"].replace(0, np.nan)
    out["rolling_vol_5"] = out["return_1"].rolling(5).std()
    ma5 = out["close"].rolling(5).mean()
    out["rolling_ma_5_gap"] = (out["close"] - ma5) / ma5.replace(0, np.nan)
    out["target"] = (out["close"].shift(-1) > out["close"]).astype(int)
    return out.dropna().reset_index(drop=True)

def run_walkforward(input_path: str, output_path: str, min_train: int = 20, step: int = 5):
    src = Path(input_path)
    df = build_features(pd.read_csv(src))
    folds = []
    lr_preds, rf_preds, y_true, anom_flags = [], [], [], []

    for start in range(min_train, len(df), step):
        end = min(start + step, len(df))
        tr, te = df.iloc[:start], df.iloc[start:end]
        if te.empty:
            break
        X_tr, y_tr = tr[FEATURES], tr["target"]
        X_te, y_te = te[FEATURES], te["target"]

        lr = LogisticRegression(max_iter=500).fit(X_tr, y_tr)
        rf = RandomForestClassifier(n_estimators=200, random_state=42).fit(X_tr, y_tr)
        iso = IsolationForest(contamination=0.1, random_state=42).fit(X_tr)

        p_lr = lr.predict(X_te)
        p_rf = rf.predict(X_te)
        a_te = (iso.predict(X_te) == -1).astype(int)

        lr_preds.extend(p_lr.tolist())
        rf_preds.extend(p_rf.tolist())
        y_true.extend(y_te.tolist())
        anom_flags.extend(a_te.tolist())

        folds.append({
            "train_rows": len(tr),
            "test_rows": len(te),
            "lr_acc": round(float(accuracy_score(y_te, p_lr)), 4),
            "rf_acc": round(float(accuracy_score(y_te, p_rf)), 4),
            "anom_rate": round(float(np.mean(a_te)), 4),
        })

    report = {
        "dataset": src.name,
        "rows_after_features": len(df),
        "folds_count": len(folds),
        "overall": {
            "LogisticRegression": {
                "accuracy": round(float(accuracy_score(y_true, lr_preds)), 4),
                "macro_f1": round(float(f1_score(y_true, lr_preds, average="macro")), 4),
            },
            "RandomForest": {
                "accuracy": round(float(accuracy_score(y_true, rf_preds)), 4),
                "macro_f1": round(float(f1_score(y_true, rf_preds, average="macro")), 4),
            },
            "anomaly_rate_oos": round(float(np.mean(anom_flags)), 4) if anom_flags else 0.0,
        },
        "folds": folds,
        "disclaimer": "Offline historical research only; not investment advice.",
    }
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return report

def log_research_run_d1(api_base, rep, artifact_key):
    payload = {
        "run_id": str(uuid.uuid4()),
        "name": f"WalkForward {rep['dataset']} ({rep['folds_count']} folds)",
        "code_commit": os.environ.get("AURORA_CODE_COMMIT"),
        "code_version": os.environ.get("AURORA_CODE_VERSION", "offline-1"),
        "config_json": {"features": FEATURES, "folds": rep["folds_count"], "pipeline": "walkforward"},
        "seed": 42,
        "split_json": {"method": "chronological_walkforward", "folds": rep["folds_count"]},
        "status": "completed",
        "artifact_key": artifact_key,
        "metrics_json": rep["overall"],
    }
    r = requests.post(f"{api_base.rstrip('/')}/api/research-runs", json=payload, timeout=15)
    print(f"RUN_LOG -> {r.status_code}" if r.ok else f"RUN_LOG_ERR -> {r.status_code} {r.text[:200]}")

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--output", required=True)
    ap.add_argument("--api-base", default="")
    ap.add_argument("--artifact-key", default="experiments/walkforward_comparison.json")
    args = ap.parse_args()
    rep = run_walkforward(args.input, args.output)
    if args.api_base:
        log_research_run_d1(args.api_base, rep, args.artifact_key)
        payload = {
            "name": f"WalkForward {rep['dataset']} ({rep['folds_count']} folds)",
            "objective": "walkforward_benchmark",
            "model_name": "LR+RF+IsoForest",
            "parameters_json": json.dumps({"features": FEATURES, "folds": rep["folds_count"]}),
            "metrics_json": json.dumps({**rep["overall"], "artifact_key": args.artifact_key}),
            "status": "completed",
        }
        r = requests.post(
            f"{args.api_base.rstrip('/')}/api/experiments",
            json=payload,
            headers={"content-type": "application/json", "user-agent": "Mozilla/5.0"},
            timeout=15,
        )
        print(f"D1_LOG -> {r.status_code}")
