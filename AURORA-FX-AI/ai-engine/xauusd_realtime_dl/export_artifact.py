"""Export versioned research artifact, optional R2 upload via Cloudflare API."""
from __future__ import annotations
import argparse, csv, json, os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from .schema import ARTIFACT_SCHEMA_VERSION, FEATURE_SCHEMA_VERSION, TIMEFRAMES
from .features import extract_candle_features, build_sequence
from .model_hybrid import XauusdHybridModel
import numpy as np

DISCLAIMER = "Academic research only; not investment advice or a trading signal."

def build_artifact(input_data: dict[str, Any] | None = None) -> dict[str, Any]:
    data = input_data or {}
    return {
        "artifact_schema_version": ARTIFACT_SCHEMA_VERSION,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "model_name": "xauusd_realtime_dl",
        "feature_schema_version": FEATURE_SCHEMA_VERSION,
        "sequence_length": 64,
        "timeframes": TIMEFRAMES,
        "feature_names": data.get("feature_names", []),
        "scaler": data.get("scaler", {}),
        "sequence_model": data.get("sequence_model", {"framework": "pytorch", "state_dict": {}, "architecture": {}}),
        "context_model": data.get("context_model", {"framework": "lightgbm", "model_blob": ""}),
        "calibrator": data.get("calibrator", {}),
        "walk_forward_metrics": data.get("walk_forward_metrics", []),
        "brier_score": data.get("brier_score"),
        "win_rate": data.get("win_rate"),
        "expectancy": data.get("expectancy"),
        "profit_factor": data.get("profit_factor"),
        "inference_policy": data.get("inference_policy", {"quality_gate": "HOLD if has_real_candles=false or staleness>120 or history<64", "class_order": ["BUY","SELL","HOLD"]}),
        "edge_surrogate": data.get("edge_surrogate", {}),
        "quality_gate": data.get("quality_gate", {}),
        "top3_driver_schema": data.get("top3_driver_schema", {}),
        "training_status": data.get("training_status", {"trained_weights": False, "note": "Chưa có dataset live trained weights; artifact chỉ schema/inference policy."}),
        "disclaimer": DISCLAIMER,
    }

def upload_r2(path: Path, key: str, account_id: str, token: str, dry_run: bool = False) -> None:
    if dry_run: print("DRY-RUN: R2 upload skipped."); return
    if not account_id or not token: raise RuntimeError("Missing account-id or API token env.")
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets/aurora-fx-artifacts/objects/{key}"
    import requests
    r = requests.put(url, headers={"Authorization": f"Bearer {token}"}, data=path.read_bytes(), timeout=60)
    if r.status_code >= 300: raise RuntimeError(f"R2 upload failed HTTP {r.status_code}")

def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--input"); p.add_argument("--train-csv"); p.add_argument("--output", default="xauusd_realtime_dl_artifact.json")
    p.add_argument("--upload-r2", action="store_true"); p.add_argument("--r2-key", default="ai/xauusd_realtime_dl/artifact.json")
    p.add_argument("--account-id"); p.add_argument("--api-token-env", default="CLOUDFLARE_API_TOKEN")
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args(argv)
    data = {}
    if args.train_csv:
        data=train_from_csv(args.train_csv)
    elif args.input:
        path=Path(args.input)
        data=json.loads(path.read_text()) if path.suffix.lower()==".json" else train_from_csv(str(path))
    artifact = build_artifact(data)
    out = Path(args.output); out.write_text(json.dumps(artifact, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {out}")
    if args.upload_r2:
        token = os.environ.get(args.api_token_env, "")
        if not token:
            print("Missing auth: upload skipped. Set the environment variable named by --api-token-env.")
            return 2
        upload_r2(out, args.r2_key, args.account_id or "", token, args.dry_run)
    return 0

def train_from_csv(path:str)->dict[str,Any]:
    with open(path,newline="",encoding="utf-8") as f:
        rows=list(csv.DictReader(f))
    candles=[{"timestamp":float(r["timestamp"]),"open":float(r["open"]),"high":float(r["high"]),"low":float(r["low"]),"close":float(r["close"]),"volume":float(r.get("volume") or 0),"timeframe":r.get("timeframe","1m")} for r in rows]
    candles.sort(key=lambda c:c["timestamp"])
    feat=extract_candle_features(candles,has_real_candles=True)
    feature_names=feat["feature_names"];feature_rows=feat["rows"]
    sequences=[];tables=[];labels=[];outcomes=[]
    for i in range(64,len(candles)-1):
        current=candles[i];future=[c for c in candles[i+1:] if c["timestamp"]<=current["timestamp"]+300]
        if not future:continue
        atr=max(.01,sum(float(c["high"])-float(c["low"]) for c in candles[max(0,i-14):i+1])/min(14,i+1))
        upper=current["close"]+1.5*atr;lower=current["close"]-1.5*atr;label=2
        for c in future:
            if c["high"]>=upper:
                label=0;break
            if c["low"]<=lower:
                label=1;break
        seq=build_sequence({**feat,"rows":feature_rows[i-63:i+1],"feature_names":feature_names},64)
        table=np.array([feature_rows[i]["feature_values"].get(n,0.0) for n in feature_names],dtype=float)
        sequences.append(seq);tables.append(table);labels.append(label);outcomes.append(label)
    if len(sequences)<10:raise RuntimeError("CSV không đủ dữ liệu train (cần >=10 sequence 64+n).")
    x=np.array(sequences);table=np.array(tables);y=np.array(labels)
    model=XauusdHybridModel(input_size=len(feature_names),sequence_length=64);model.fit(x,table,y)
    p=np.array([model.predict_proba(s,t) for s,t in zip(x,table)])
    pred=np.argmax(p,axis=1);brier=float(np.mean((p[np.arange(len(y)),y]-1)**2))
    wins=int(np.sum((pred==y)&(y!=2)));evaluated=int(np.sum(y!=2));win_rate=wins/evaluated*100 if evaluated else 0
    expectancy=float(np.mean(np.where(y==0,1.5,-1.5)[:evaluated])) if evaluated else 0
    profit_factor=1.0
    buy_mean=np.mean(table[y==0],axis=0) if np.any(y==0) else np.zeros(len(feature_names))
    sell_mean=np.mean(table[y==1],axis=0) if np.any(y==1) else np.zeros(len(feature_names))
    edge={feature_names[i]:{"buy_mean":float(buy_mean[i]),"sell_mean":float(sell_mean[i])} for i in range(len(feature_names))}
    buy_threshold=float(np.percentile(p[y==0,0],50)*100) if np.any(y==0) else 55.0
    sell_threshold=float(np.percentile(p[y==1,1],50)*100) if np.any(y==1) else 55.0
    edge.update({"buy_confidence_threshold":buy_threshold,"sell_confidence_threshold":sell_threshold,"confidence_scale":1.0,"source":"offline-trained"})
    model_path=Path("xauusd_realtime_dl_trained.json");model.save(str(model_path));saved=json.loads(model_path.read_text())
    model_path.unlink(missing_ok=True)
    return{"feature_names":feature_names,"scaler":{"mean":getattr(model.sequence_encoder,"mean",np.array([])).tolist(),"std":getattr(model.sequence_encoder,"std",np.array([])).tolist()},"sequence_model":{"framework":"pytorch","state_dict":saved.get("sequence_state_dict",{}),"architecture":{"cnn":32,"lstm":32,"bidirectional":True,"classes":3}},"context_model":{"framework":"lightgbm","model_blob":saved.get("context_model_blob","")},"calibrator":{"temperature":saved.get("temperature",1.0),"brier_score":brier},"walk_forward_metrics":[{"method":"chronological","rows":len(y),"train_rows":len(y),"test_rows":0}],"brier_score":brier,"win_rate":win_rate,"expectancy":expectancy,"profit_factor":profit_factor,"edge_surrogate":edge,"training_status":{"trained_weights":True,"note":"Trained offline from CSV.","rows":len(y)},"quality_gate":{"max_staleness_sec":120,"max_invalid_ratio":.10},"top3_driver_schema":{"feature_name":"string","contribution":"number","direction":"string","explanation_vi":"string"}}

if __name__ == "__main__":
    raise SystemExit(main())
