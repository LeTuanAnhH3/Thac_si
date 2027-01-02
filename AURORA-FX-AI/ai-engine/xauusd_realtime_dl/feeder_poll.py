"""CSV feeder: read OHLC rows and POST to Worker ingest periodically."""
from __future__ import annotations
import argparse,csv,json,time,urllib.request,os
from datetime import datetime,timezone
def parse_timestamp(v:str)->int:
 try:return int(float(v))
 except ValueError:return int(datetime.fromisoformat(v.replace("Z","+00:00")).timestamp())
def market_closed_now()->bool:
 now=datetime.now(timezone.utc);return now.weekday()==5 or (now.weekday()==6 and now.hour<22)
def main():
 p=argparse.ArgumentParser();p.add_argument("--csv",required=True);p.add_argument("--url",default="https://aurora-fx-api.anhle08012004.workers.dev/api/ingest/tradingview");p.add_argument("--timeframe",default="1m");p.add_argument("--secret-env",default="TRADINGVIEW_SECRET");p.add_argument("--interval",type=float,default=30);p.add_argument("--state-file",default=".xauusd_feeder_state.json");p.add_argument("--skip-weekend",action=argparse.BooleanOptionalAction,default=True);a=p.parse_args()
 secret=os.environ.get(a.secret_env,"")
 if not secret:raise SystemExit(f"Missing env {a.secret_env}")
 while True:
  if a.skip_weekend and market_closed_now():print("MARKET_CLOSED: skip POST");time.sleep(a.interval);continue
  with open(a.csv,newline="",encoding="utf-8") as f:rows=list(csv.DictReader(f))
  candles=[{"timestamp":parse_timestamp(r["timestamp"]),"open":float(r["open"]),"high":float(r["high"]),"low":float(r["low"]),"close":float(r["close"]),"volume":float(r.get("volume") or 0)} for r in rows]
  last=0
  try:last=int(json.load(open(a.state_file)).get("last_timestamp",0))
  except Exception:pass
  new=[c for c in candles if c["timestamp"]>last]
  if not new:print("NO_NEW_CANDLE: skip POST");time.sleep(a.interval);continue
  body=json.dumps({"timeframe":a.timeframe,"candles":new[-5000:]}).encode()
  req=urllib.request.Request(a.url,data=body,headers={"content-type":"application/json","x-tradingview-secret":secret},method="POST")
  with urllib.request.urlopen(req,timeout=20) as r:print(r.status,r.read().decode())
  json.dump({"last_timestamp":max(c["timestamp"] for c in new)},open(a.state_file,"w"))
  time.sleep(a.interval)
if __name__=="__main__":main()
