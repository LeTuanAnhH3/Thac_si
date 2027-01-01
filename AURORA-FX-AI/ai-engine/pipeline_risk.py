import argparse, json, os, uuid
from pathlib import Path
import numpy as np
import pandas as pd
import requests

def run(input_path, output_path):
    df = pd.read_csv(input_path)
    df.columns = [c.strip().lower() for c in df.columns]
    close = pd.to_numeric(df["close"], errors="coerce").dropna()
    returns = close.pct_change().dropna()
    wealth = (1 + returns).cumprod()
    peak = wealth.cummax()
    drawdown = wealth / peak - 1
    rolling_vol = returns.rolling(20).std() * np.sqrt(252)
    var95 = float(np.quantile(returns, 0.05))
    var99 = float(np.quantile(returns, 0.01))
    es95 = float(returns[returns <= var95].mean()) if (returns <= var95).any() else var95
    es99 = float(returns[returns <= var99].mean()) if (returns <= var99).any() else var99
    report = {
        "dataset": Path(input_path).name,
        "rows_used": int(len(close)),
        "returns": {"count": int(len(returns)), "mean": round(float(returns.mean()), 8), "std": round(float(returns.std()), 8), "min": round(float(returns.min()), 8), "max": round(float(returns.max()), 8)},
        "drawdown": {"max_drawdown": round(float(drawdown.min()), 8), "latest_drawdown": round(float(drawdown.iloc[-1]), 8)},
        "volatility": {"rolling_20_latest": round(float(rolling_vol.iloc[-1]), 8) if rolling_vol.notna().any() else None},
        "var": {"var_95": round(var95, 8), "var_99": round(var99, 8)},
        "expected_shortfall": {"es_95": round(es95, 8), "es_99": round(es99, 8)},
        "drawdown_series": [round(float(v), 8) for v in drawdown.tail(500)],
        "rolling_vol_series": [round(float(v), 8) for v in rolling_vol.tail(500) if not np.isnan(v)],
        "disclaimer": "Historical research only; not investment advice.",
    }
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report

def publish(api_base, artifact_key, report):
    requests.put(f"{api_base.rstrip('/')}/api/artifacts/{artifact_key.lstrip('/')}", json=report, timeout=30).raise_for_status()
    run = {"run_id": str(uuid.uuid4()), "name": f"Risk {report['dataset']}", "code_commit": os.environ.get("AURORA_CODE_COMMIT"), "code_version": os.environ.get("AURORA_CODE_VERSION", "offline-1"), "config_json": {"pipeline": "risk", "window": 20}, "seed": 42, "split_json": {"method": "full_history"}, "status": "completed", "artifact_key": artifact_key, "metrics_json": {"drawdown": report["drawdown"], "var": report["var"], "expected_shortfall": report["expected_shortfall"]}}
    requests.post(f"{api_base.rstrip('/')}/api/research-runs", json=run, timeout=15).raise_for_status()

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--api-base", default="")
    parser.add_argument("--artifact-key", default="risk/historical_risk.json")
    args = parser.parse_args()
    report = run(args.input, args.output)
    if args.api_base:
        publish(args.api_base, args.artifact_key, report)
