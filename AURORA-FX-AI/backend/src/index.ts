interface Env { ASSETS: Fetcher; DB: D1Database; ARTIFACTS: R2Bucket; ENVIRONMENT?: string; TRADINGVIEW_SECRET?: string; }
type Timeframe="1m"| "3m"| "5m"| "15m"| "30m"| "1h"| "2h"| "4h"| "1d"| "1w"| "1mo"| "1y";
interface Candle { timestamp:number; open:number; high:number; low:number; close:number; volume?:number }
interface YahooChartData { chart?:{result?:Array<{timestamp?:number[];indicators?:{quote?:Array<{open?:Array<number|null>;high?:Array<number|null>;low?:Array<number|null>;close?:Array<number|null>;volume?:Array<number|null>}>};meta?:{regularMarketPrice?:number}}>};}
interface FrameData { timeframe:Timeframe; current_price:number|null; updated_at:string|null; current_source:string; chart_source:string; data_state:"REAL_CANDLE"|"RESAMPLED"|"LOCAL_POINTS"; feed_state:"LIVE_FEED"|"DELAYED"|"DEGRADED"; market_status:"LIVE"|"MARKET_CLOSED"|"STALE"|"DELAYED"; candles:Candle[]; sessionUtc:string; summarizeSeries:{direction:"up"|"down"|"flat";changePct:number;rangeAbs:number;rangePct:number;atrLike:number;pace:string;trend:string;count:number}; cache_fallback:boolean; }
interface LedgerSignal { id:string; created_at:string; status:"OPEN"| "EVALUATED"; signal:"BUY"| "SELL"| "HOLD"; confidence:number; entry_ref:number; exit_ref:number|null; pnl_pct:number|null; outcome:"WIN"| "LOSS"| "FLAT"|null; horizon_sec:number; session_utc:string; source_quality:"REAL_CANDLES"| "LOCAL_POINTS"| "LOW_CONFIDENCE"; data_quality:{has_real_candles:boolean;staleness_sec:number}; drivers?:Array<{feature_name:string;contribution:number;direction:string;explanation_vi:string}> }
const H={"content-type":"application/json; charset=utf-8","access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type,x-tradingview-secret"};
const j=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const TIMEFRAMES:Timeframe[]=["1m","3m","5m","15m","30m","1h","2h","4h","1d","1w","1mo","1y"];
const ALIAS:Record<string,Timeframe>={"1m":"1m",minute:"1m","3m":"3m","5m":"5m","15m":"15m","30m":"30m","1h":"1h",hour:"1h","2h":"2h","4h":"4h","1d":"1d",day:"1d","1w":"1w",week:"1w","1mo":"1mo",month:"1mo","1y":"1y",year:"1y"};
const CHART:Record<Timeframe,{interval:string;range:string}>={
 "1m":{interval:"1m",range:"1d"},"3m":{interval:"3m",range:"5d"},"5m":{interval:"5m",range:"5d"},"15m":{interval:"15m",range:"5d"},"30m":{interval:"30m",range:"5d"},
 "1h":{interval:"1h",range:"1mo"},"2h":{interval:"2h",range:"2y"},"4h":{interval:"4h",range:"2y"},"1d":{interval:"1d",range:"5y"},"1w":{interval:"1wk",range:"10y"},"1mo":{interval:"1mo",range:"10y"},"1y":{interval:"1wk",range:"10y"}
};
const LEDGER="signals/xauusd-ledger.json",COOLDOWN="signals/xauusd-cooldown.json",RISK="risk/xauusd-config.json";
const historyKey=(tf:Timeframe)=>`history/xauusd/${tf}.json`;
const valid=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
function marketStatus(now=new Date()){const day=now.getUTCDay(),hour=now.getUTCHours();if(day===6)return"MARKET_CLOSED" as const;if(day===0&&hour<22)return"MARKET_CLOSED" as const;return"LIVE" as const}
const cleanCandles=(cs:Candle[])=>cs.filter(c=>valid(c.open)&&valid(c.high)&&valid(c.low)&&valid(c.close)&&c.high>=c.low&&c.open>=c.low&&c.open<=c.high&&c.close>=c.low&&c.close<=c.high);
function session(hour:number){if(hour>=12&&hour<16)return{detectSessionUtc:"giao_thoa_eu_my",sessionUtc:"Giao thoa Âu-Mỹ"};if(hour>=12&&hour<21)return{detectSessionUtc:"my",sessionUtc:"Mỹ"};if(hour>=7&&hour<16)return{detectSessionUtc:"eu",sessionUtc:"Âu"};if(hour>=0&&hour<8)return{detectSessionUtc:"asia",sessionUtc:"Á"};return{detectSessionUtc:"ngoai_gio",sessionUtc:"Ngoài phiên"};}
function summary(candles:Candle[]){
 const closes=candles.map(c=>c.close).filter(valid),first=closes[0]??null,last=closes.at(-1)??null,changePct=first&&last?((last-first)/first)*100:0;
 const rangeAbs=closes.length?Math.max(...closes)-Math.min(...closes):0,rangePct=closes.length&&Math.min(...closes)?rangeAbs/Math.min(...closes)*100:0;
 const atrLike=candles.length?candles.reduce((s,c)=>s+Math.max(0,c.high-c.low),0)/candles.length:0,pacePerBar=candles.length>1?Math.abs(changePct)/candles.length:Math.abs(changePct);
 const pace=pacePerBar>=.35?"Đột biến":pacePerBar>=.12?"Nhanh":pacePerBar>=.04?"Trung bình":"Chậm",direction:"up"| "down"| "flat"=changePct>.05?"up":changePct<-.05?"down":"flat";
 return{direction,changePct,rangeAbs,rangePct,atrLike,pace,trend:direction==="up"?"Tăng mô tả":direction==="down"?"Giảm mô tả":"Đi ngang",count:candles.length};
}
function periodSeconds(tf:Timeframe){return{"1m":60,"3m":180,"5m":300,"15m":900,"30m":1800,"1h":3600,"2h":7200,"4h":14400,"1d":86400,"1w":604800,"1mo":2592000,"1y":31536000}[tf]}
function resample(source:Candle[],tf:Timeframe):Candle[]{
 const period=periodSeconds(tf),bucket=new Map<number,Candle>();
 source.forEach(c=>{const t=Math.floor(c.timestamp/period)*period,v=bucket.get(t);if(!v)bucket.set(t,{timestamp:t,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume??0});else{v.high=Math.max(v.high,c.high);v.low=Math.min(v.low,c.low);v.close=c.close;v.volume=(v.volume??0)+(c.volume??0)}});
 return [...bucket.values()].sort((a,b)=>a.timestamp-b.timestamp);
}
async function fetchYahoo(tf:Timeframe):Promise<Candle[]>{
 const config=CHART[tf];
 for(const host of ["query2.finance.yahoo.com","query1.finance.yahoo.com"]){
  try{const u=new URL(`https://${host}/v8/finance/chart/GC=F`);u.searchParams.set("interval",config.interval);u.searchParams.set("range",config.range);
   const r=await fetch(u,{signal:AbortSignal.timeout(8000),headers:{ "user-agent":"Mozilla/5.0"}});if(!r.ok)continue;
   const d=await r.json() as YahooChartData,result=d.chart?.result?.[0],q=result?.indicators?.quote?.[0],ts=result?.timestamp??[];
   const next=ts.map((timestamp,i)=>({timestamp,open:Number(q?.open?.[i]),high:Number(q?.high?.[i]),low:Number(q?.low?.[i]),close:Number(q?.close?.[i]),volume:Number(q?.volume?.[i])||0})).filter(c=>valid(c.open)&&valid(c.high)&&valid(c.low)&&valid(c.close));
   if(next.length)return cleanCandles(next);
  }catch{}
 }
 return [];
}
async function loadSource(env:Env,tf:Timeframe):Promise<Candle[]>{
 try{const h=await env.ARTIFACTS.get(historyKey(tf));if(h){const data=await h.json() as{candles?:Candle[]};const cs=cleanCandles(Array.isArray(data.candles)?data.candles:[]);if(cs.length)return cs}}catch{}
 try{const tv=await env.ARTIFACTS.get(`ingest/tradingview/${tf}.json`);if(tv){const data=await tv.json() as{candles?:Candle[];candle?:Candle};const incoming=Array.isArray(data.candles)?data.candles:data.candle?[data.candle]:[];const cs=cleanCandles(incoming);if(cs.length)return cs}}catch{}
 return fetchYahoo(tf);
}
async function fetchFrame(env:Env,tf:Timeframe):Promise<FrameData>{
 const cacheKey=`realtime/xauusd/${tf}.json`;let currentPrice:null|number=null,updatedAt:null|string=null,currentSource="unavailable";
 try{const r=await fetch("https://api.gold-api.com/price/XAU",{signal:AbortSignal.timeout(8000)});if(r.ok){const d=await r.json() as{price?:number;updatedAt?:string};if(valid(d.price)){currentPrice=d.price;updatedAt=d.updatedAt??null;currentSource="GoldAPI XAU"}}}catch{}
 const cached=await env.ARTIFACTS.get(cacheKey);
 if(!currentPrice&&cached){try{const snap=await cached.json() as FrameData;if(valid(snap.current_price)){currentPrice=snap.current_price;updatedAt=snap.updated_at;currentSource=snap.current_source}}catch{}}
 let candles=await fetchYahoo(tf),state:"REAL_CANDLE"| "RESAMPLED"| "LOCAL_POINTS"=candles.length?"REAL_CANDLE":"LOCAL_POINTS",chartSource=candles.length?"Yahoo GC=F":"unavailable";
 try{const hist=await env.ARTIFACTS.get(historyKey(tf));if(hist){const h=await hist.json() as{candles?:Candle[]};const hc=cleanCandles(Array.isArray(h.candles)?h.candles:[]);if(hc.length){const map=new Map(candles.map(c=>[c.timestamp,c]));hc.forEach(c=>map.set(c.timestamp,c));candles=[...map.values()].sort((a,b)=>a.timestamp-b.timestamp);state="REAL_CANDLE";chartSource="Stored history"}}}catch{}
 try{const tv=await env.ARTIFACTS.get(`ingest/tradingview/${tf}.json`);if(tv){const ingest=await tv.json() as{candles?:Candle[];candle?:Candle};const incoming=Array.isArray(ingest.candles)?ingest.candles:ingest.candle?[ingest.candle]:[];const validIncoming=cleanCandles(incoming);if(validIncoming.length){const map=new Map(candles.map(c=>[c.timestamp,c]));validIncoming.forEach(c=>map.set(c.timestamp,c));candles=[...map.values()].sort((a,b)=>a.timestamp-b.timestamp);state="REAL_CANDLE";chartSource="TradingView webhook + Yahoo"}}}catch{}
 if(!candles.length&&tf!== "1m"){let source:Candle[]=[];const sourceFrames:Timeframe[]=tf==="1w"?["1d","1h","1m"]:tf==="2h"||tf==="4h"?["1h","1m"]:["1m"];for(const sourceTf of sourceFrames){source=await loadSource(env,sourceTf);if(source.length)break}candles=resample(source,tf);if(candles.length){state="RESAMPLED";chartSource="Resampled history"}}
 if(!candles.length&&tf=== "1y"){let source:Candle[]=[];for(const sourceTf of (["1w","1d","1m"] as Timeframe[])){source=await loadSource(env,sourceTf);if(source.length)break}candles=resample(source,"1y");if(candles.length){state="RESAMPLED";chartSource="Resampled history"}}
 if(!candles.length&&cached){try{const snap=await cached.json() as FrameData;const cs=cleanCandles(snap.candles??[]);if(cs.length){candles=cs;state=snap.data_state==="REAL_CANDLE"?"REAL_CANDLE":"RESAMPLED";chartSource=snap.chart_source;}}catch{}}
 const age=updatedAt?Math.round((Date.now()-Date.parse(updatedAt))/1000):9999;
 const status=marketStatus();
 const feed_state:FrameData["feed_state"]=status==="MARKET_CLOSED"?"DELAYED":state==="REAL_CANDLE"&&age<120?"LIVE_FEED":state==="LOCAL_POINTS"?"DEGRADED":"DELAYED";
 const market_status:FrameData["market_status"]=status==="MARKET_CLOSED"?"MARKET_CLOSED":age>120?"STALE":state==="RESAMPLED"?"DELAYED":"LIVE";
 const payload:FrameData={timeframe:tf,current_price:currentPrice,updated_at:updatedAt,current_source:currentSource,chart_source:chartSource,data_state:state,feed_state,market_status,candles,...session(new Date().getUTCHours()),summarizeSeries:summary(candles),cache_fallback:false};
 if(currentPrice!==null||candles.length)await env.ARTIFACTS.put(cacheKey,JSON.stringify(payload),{httpMetadata:{contentType:"application/json"}}).catch(()=>undefined);
 return payload;
}
async function readLedger(env:Env):Promise<LedgerSignal[]> {const obj=await env.ARTIFACTS.get(LEDGER);if(!obj)return[];try{return await obj.json() as LedgerSignal[];}catch{return[]}}
async function writeLedger(env:Env,l:LedgerSignal[]){await env.ARTIFACTS.put(LEDGER,JSON.stringify(l),{httpMetadata:{contentType:"application/json"}})}
async function writeD1(env:Env,row:LedgerSignal){try{await env.DB.prepare("INSERT INTO signal_ledger(id,created_at,status,signal,confidence,entry_ref,exit_ref,pnl_pct,outcome,horizon_sec,session_utc,source_quality,has_real_candles,staleness_sec) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14) ON CONFLICT(id) DO UPDATE SET status=excluded.status,exit_ref=excluded.exit_ref,pnl_pct=excluded.pnl_pct,outcome=excluded.outcome").bind(row.id,row.created_at,row.status,row.signal,row.confidence,row.entry_ref,row.exit_ref,row.pnl_pct,row.outcome,row.horizon_sec,row.session_utc,row.source_quality,row.data_quality.has_real_candles?1:0,row.data_quality.staleness_sec).run()}catch{}}
async function evaluateOpen(env:Env,exitRef:number,deadband=.05){const l=await readLedger(env),now=Date.now();for(const x of l){if(x.status==="OPEN"&&now-Date.parse(x.created_at)>=x.horizon_sec*1000){x.exit_ref=exitRef;x.pnl_pct=x.signal==="BUY"?((exitRef-x.entry_ref)/x.entry_ref)*100:x.signal==="SELL"?((x.entry_ref-exitRef)/x.entry_ref)*100:0;x.outcome=Math.abs(x.pnl_pct)<deadband?"FLAT":x.pnl_pct>0?"WIN":"LOSS";x.status="EVALUATED";await writeD1(env,x)}}await writeLedger(env,l);return l}
function metrics(l:LedgerSignal[]){const e=l.filter(x=>x.status==="EVALUATED"&&x.pnl_pct!==null),w=e.filter(x=>x.outcome==="WIN").length,loss=e.filter(x=>x.outcome==="LOSS").length,flat=e.filter(x=>x.outcome==="FLAT").length,profits=e.filter(x=>((x.pnl_pct??0)>0)).reduce((s,x)=>s+(x.pnl_pct??0),0),lossAbs=e.filter(x=>((x.pnl_pct??0)<0)).reduce((s,x)=>s+Math.abs(x.pnl_pct??0),0);const calibration=[{bucket:"0–40",min:0,max:40},{bucket:"41–60",min:41,max:60},{bucket:"61–80",min:61,max:80},{bucket:"81–100",min:81,max:100}].map(b=>{const g=e.filter(x=>x.confidence>=b.min&&x.confidence<=b.max),actual=g.length?g.filter(x=>x.outcome==="WIN").length/g.length*100:0,predicted=g.length?g.reduce((s,x)=>s+x.confidence,0)/g.length:0;return{bucket:b.bucket,count:g.length,predicted_confidence_pct:predicted,actual_win_pct:actual,calibration_gap_pct:actual-predicted}});return{evaluated:e.length,open:l.filter(x=>x.status==="OPEN").length,wins:w,losses:loss,flats:flat,win_rate_pct:e.length?w/e.length*100:0,expectancy_pct:e.length?e.reduce((s,x)=>s+(x.pnl_pct??0),0)/e.length:0,profit_factor:lossAbs?profits/lossAbs:profits?99:0,mae_pct:e.length?e.reduce((s,x)=>s+Math.abs(x.pnl_pct??0),0)/e.length:0,calibration}}
function alignment(frames:FrameData[]){
 const dirs=frames.map(f=>f.summarizeSeries.direction),up=dirs.filter(d=>d==="up").length,down=dirs.filter(d=>d==="down").length,flat=dirs.filter(d=>d==="flat").length,value=(d:string)=>d==="up"?1:d==="down"?-1:0;
 const short=frames.filter(f=>["1m","3m","5m","15m","30m"].includes(f.timeframe)).map(f=>value(f.summarizeSeries.direction)).reduce<number>((a,b)=>a+b,0);
 const medium=frames.filter(f=>["1h","2h","4h"].includes(f.timeframe)).map(f=>value(f.summarizeSeries.direction)).reduce<number>((a,b)=>a+b,0);
 const long=frames.filter(f=>["1d","1w","1mo","1y"].includes(f.timeframe)).map(f=>value(f.summarizeSeries.direction)).reduce<number>((a,b)=>a+b,0);
 return{short:{score:Math.round(Math.abs(short)/5*100)},medium:{score:Math.round(Math.abs(medium)/3*100)},long:{score:Math.round(Math.abs(long)/4*100)},overall:Math.round(Math.max(up,down,flat)/12*100),directions:dirs}
}
function ema(values:number[],period:number){let v=values[0]??0,k=2/(period+1);for(const x of values.slice(1))v=x*k+v*(1-k);return v}
function adx(candles:Candle[],period=14){
 if(candles.length<period+1)return 0;
 let tr=0,plus=0,minus=0;
 for(let i=1;i<candles.length;i++){const p=candles[i-1],c=candles[i],up=c.high-p.high,down=p.low-c.low;tr+=Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close));plus+=up>down&&up>0?up:0;minus+=down>up&&down>0?down:0}
 const pdi=tr?plus/tr*100:0,mdi=tr?minus/tr*100:0,dx=pdi+mdi?Math.abs(pdi-mdi)/(pdi+mdi)*100:0;
 return Number.isFinite(dx)?dx:0;
}
interface RiskConfig { equity:number; account_type:"Standard"|"Cent"|"STP"; contract_size:number; risk_pct:number; daily_loss_limit_pct:number; max_open_risk_pct:number; max_spread_usd:number; min_rr:number }
const defaultRisk:RiskConfig={equity:10000,account_type:"Standard",contract_size:100,risk_pct:1,daily_loss_limit_pct:3,max_open_risk_pct:5,max_spread_usd:.35,min_rr:1.5};
async function readRisk(env:Env){
 try{const row=await env.DB.prepare("SELECT equity,account_type,contract_size,risk_pct,daily_loss_limit_pct,max_open_risk_pct,max_spread_usd,min_rr FROM risk_config WHERE account='XAUUSD'").first() as any;if(row)return{equity:Number(row.equity),account_type:row.account_type,contract_size:Number(row.contract_size),risk_pct:Number(row.risk_pct),daily_loss_limit_pct:Number(row.daily_loss_limit_pct),max_open_risk_pct:Number(row.max_open_risk_pct),max_spread_usd:Number(row.max_spread_usd),min_rr:Number(row.min_rr)} as RiskConfig}catch{}
 const obj=await env.ARTIFACTS.get(RISK);if(obj){try{return {...defaultRisk,...await obj.json() as Partial<RiskConfig>} as RiskConfig}catch{}}return defaultRisk
}
async function ensureRiskTable(env:Env){await env.DB.prepare("CREATE TABLE IF NOT EXISTS risk_config(account TEXT PRIMARY KEY,equity REAL,account_type TEXT,contract_size REAL,risk_pct REAL,daily_loss_limit_pct REAL,max_open_risk_pct REAL,max_spread_usd REAL,min_rr REAL,updated_at TEXT)").run().catch(()=>undefined)}
async function saveRisk(env:Env,r:RiskConfig){await ensureRiskTable(env);await env.DB.prepare("INSERT INTO risk_config(account,equity,account_type,contract_size,risk_pct,daily_loss_limit_pct,max_open_risk_pct,max_spread_usd,min_rr,updated_at) VALUES('XAUUSD',?1,?2,?3,?4,?5,?6,?7,?8,?9) ON CONFLICT(account) DO UPDATE SET equity=excluded.equity,account_type=excluded.account_type,contract_size=excluded.contract_size,risk_pct=excluded.risk_pct,daily_loss_limit_pct=excluded.daily_loss_limit_pct,max_open_risk_pct=excluded.max_open_risk_pct,max_spread_usd=excluded.max_spread_usd,min_rr=excluded.min_rr,updated_at=excluded.updated_at").bind(r.equity,r.account_type,r.contract_size,r.risk_pct,r.daily_loss_limit_pct,r.max_open_risk_pct,r.max_spread_usd,r.min_rr,new Date().toISOString()).run().catch(()=>undefined);await env.ARTIFACTS.put(RISK,JSON.stringify(r),{httpMetadata:{contentType:"application/json"}})}
function signalEngine(frames:FrameData[],entry:number|null,stale:number,real:number,resampled:number,risk:RiskConfig,edge:any={}){
 const dirs=frames.map(f=>f.summarizeSeries.direction),up=dirs.filter(d=>d==="up").length,down=dirs.filter(d=>d==="down").length;
 const f1m=frames.find(f=>f.timeframe==="1m"),f1h=frames.find(f=>f.timeframe==="1h"),f1d=frames.find(f=>f.timeframe==="1d");
 const atr=Math.max(.01,f1h?.summarizeSeries.atrLike??f1m?.summarizeSeries.atrLike??1);
 const swingHigh=Math.max(...frames.flatMap(f=>f.candles.slice(-20)).map(c=>c.high),entry??0),swingLow=Math.min(...frames.flatMap(f=>f.candles.slice(-20)).map(c=>c.low),entry??swingHigh);
 const block:string[]=[];if(real<3)block.push("Thiếu nến thật tối thiểu");if(stale>120)block.push("Độ trễ dữ liệu >120s");if(!entry)block.push("Không có giá spot");
 const trendScores=frames.map(f=>{const closes=f.candles.map(c=>c.close).filter(valid);if(closes.length<2)return{tf:f.timeframe,ema:0,adx:0,direction:f.summarizeSeries.direction};const fast=ema(closes,8),slow=ema(closes,21);return{tf:f.timeframe,ema:fast>slow?1:fast<slow?-1:0,adx:adx(f.candles),direction:f.summarizeSeries.direction}});
 const emaUp=trendScores.filter(x=>x.ema>0).length,emaDown=trendScores.filter(x=>x.ema<0).length,adxStrong=trendScores.filter(x=>x.adx>=20).length;
 const buy=up>=7&&emaUp>=7&&adxStrong>=4&&f1h?.summarizeSeries.direction==="up"&&f1d?.summarizeSeries.direction!=="down";
 const sell=down>=7&&emaDown>=7&&adxStrong>=4&&f1h?.summarizeSeries.direction==="down"&&f1d?.summarizeSeries.direction!=="up";
 let action:"BUY"|"SELL"|"WAIT"=block.length?"WAIT":buy?"BUY":sell?"SELL":"WAIT";
 if(action==="WAIT"&&!block.length)block.push("Chưa đủ đồng thuận kỹ thuật");
 const sl=action==="BUY"?(entry??0)-atr*1.5:action==="SELL"?(entry??0)+atr*1.5:entry??0;
 const tp1=action==="BUY"?(entry??0)+atr*1.5:action==="SELL"?(entry??0)-atr*1.5:entry??0;
 const tp2=action==="BUY"?(entry??0)+atr*3:action==="SELL"?(entry??0)-atr*3:entry??0;
 const slDistance=entry?Math.abs(entry-sl):0,rr=slDistance?Math.abs(tp1-(entry??0))/slDistance:0;
 const contract=risk.account_type==="Standard"?risk.contract_size:risk.contract_size/100;
 const dollarRisk=risk.equity*risk.risk_pct/100,recommendedLots=slDistance?Math.min(10,dollarRisk/(slDistance*contract)):0;
 if(rr<risk.min_rr)block.push("R:R dưới mức tối thiểu");
 if(risk.risk_pct>2)block.push("Risk >2%/lệnh cần cân nhắc");
 const circuit=block.length>0||risk.risk_pct>2;
 const rawConfidence=Math.min(95,Math.max(25,Math.round((Math.max(up,down)/12*.45+Math.max(emaUp,emaDown)/12*.35+adxStrong/12*.20)*100)));
 const confidence=Number.isFinite(edge?.confidence_scale)?rawConfidence*Number(edge.confidence_scale):rawConfidence;
 const threshold=action==="BUY"?Number(edge?.buy_confidence_threshold):action==="SELL"?Number(edge?.sell_confidence_threshold):0;
 if(threshold>0&&confidence<threshold){action="WAIT";block.push("Artifact confidence threshold")}
 const setupGrade=action==="WAIT"?"C":rr>=2&&adxStrong>=8?"A":rr>=1.5&&adxStrong>=4?"B":"C";
 return{action,circuit_breaker:circuit||block.length>0,entry_ref:entry,stop_loss:sl,take_profits:{TP1:tp1,TP2:tp2},rr_ratio:rr,confidence:Math.round(confidence),setup_grade:setupGrade,top_3_drivers:[{feature_name:"ema_multi_timeframe",contribution:Math.max(emaUp,emaDown)/12,direction:buy?"positive":"negative",explanation_vi:"EMA 8/21 đồng thuận theo 12 khung."},{feature_name:"adx_strength",contribution:adxStrong/12,direction:"positive",explanation_vi:`ADX(14) >=20 trên ${adxStrong}/12 khung.`},{feature_name:"sr_atr_structure",contribution:atr/100,direction:"positive",explanation_vi:`S/R gần nhất + ATR ${atr.toFixed(2)}.`}],block_reasons:block,recommended_lots:Number(recommendedLots.toFixed(3)),dollar_risk:Number(dollarRisk.toFixed(2)),sl_distance_usd:Number(slDistance.toFixed(2)),swing_high:swingHigh,swing_low:swingLow,resampled_frames:resampled,ema_scores:{ema_up:emaUp,ema_down:emaDown,adx_strong:adxStrong},artifact_edge:threshold>0?{threshold,source:"offline-trained"}:null}
}
async function liveSnapshot(env:Env){const frames=await Promise.all(TIMEFRAMES.map(t=>fetchFrame(env,t))),entry=frames.find(f=>f.current_price!==null)?.current_price??null,align=alignment(frames),real=frames.filter(f=>f.data_state==="REAL_CANDLE").length,resampled=frames.filter(f=>f.data_state==="RESAMPLED").length,stale=Math.round((Date.now()-Math.min(...frames.map(f=>f.updated_at?Date.parse(f.updated_at):Date.now())))/1000);let artifact:any={};try{const obj=await env.ARTIFACTS.get("ai/xauusd_realtime_dl/artifact.json");if(obj)artifact=await obj.json()}catch{}const policy=artifact.inference_policy??{};const risk=await readRisk(env),engine=signalEngine(frames,entry,stale,real,resampled,risk,artifact.edge_surrogate??{});const signal=engine.action;const confidence=engine.confidence;const drivers=engine.top_3_drivers;let ledger=await readLedger(env);
const cooldownObj=await env.ARTIFACTS.get(COOLDOWN),cooldown=cooldownObj?await cooldownObj.json() as{until:number}:null,cooldown_active=!!cooldown&&cooldown.until>Date.now();
if(signal==="BUY"||signal==="SELL"){if(!cooldown_active&&entry!==null){const row:LedgerSignal={id:crypto.randomUUID(),created_at:new Date().toISOString(),status:"OPEN",signal,confidence,entry_ref:entry,exit_ref:null,pnl_pct:null,outcome:null,horizon_sec:300,session_utc:session(new Date().getUTCHours()).sessionUtc,source_quality:real>=3?"REAL_CANDLES":real>0?"LOCAL_POINTS":"LOW_CONFIDENCE",data_quality:{has_real_candles:real>0,staleness_sec:stale},drivers};ledger.unshift(row);await writeLedger(env,ledger.slice(0,500));await writeD1(env,row);await env.ARTIFACTS.put(COOLDOWN,JSON.stringify({until:Date.now()+300000,signal}),{httpMetadata:{contentType:"application/json"}})}}
return{timestamp:new Date().toISOString(),spot:{price:entry,source:frames.find(f=>f.current_price!==null)?.current_source??"unavailable",staleness_sec:stale},frames:frames.map(f=>({...f,source_state:f.data_state})),session:session(new Date().getUTCHours()),alignment:{...align,short_score:align.short.score,medium_score:align.medium.score,long_score:align.long.score},signal:{...engine,signal,confidence,entry_ref:entry,horizon_sec:300,drivers,quality_gate:{has_real_candles:real>0,real_candle_frames:real,resampled_frames:resampled,staleness_sec:stale,source_quality:real>=3?"REAL_CANDLES":real>0?"LOCAL_POINTS":"LOW_CONFIDENCE"}},risk:{config:risk,recommended_lots:engine.recommended_lots,dollar_risk:engine.dollar_risk,sl_distance_usd:engine.sl_distance_usd,circuit_breaker:engine.circuit_breaker},ledger:{metrics:metrics(ledger),latest:ledger.slice(0,20)},artifact:{schema_version:artifact.artifact_schema_version??null,brier_score:artifact.brier_score??null,policy},disclaimer:"Cảnh báo rủi ro tài chính: giao dịch có thể mất vốn. Không bảo đảm lợi nhuận."}}
function analystChat(snapshot:any,message:string,timeframe:string){
 const frames=Array.isArray(snapshot?.frames)?snapshot.frames:[];
 const tf=ALIAS[timeframe]??timeframe??"1m";
 const frame=frames.find((f:any)=>f?.timeframe===tf)||frames.find((f:any)=>f?.timeframe==="1m")||{};
 const candles=Array.isArray(frame?.candles)?frame.candles.filter((c:any)=>valid(c?.open)&&valid(c?.high)&&valid(c?.low)&&valid(c?.close)):[];
 const closes=candles.map((c:any)=>c.close).filter(valid);
 const fast=ema(closes,8),slow=ema(closes,21),adx14=adx(candles,14);
 const swingHigh=Math.max(...candles.slice(-20).map((c:any)=>c.high),frame?.current_price??0),swingLow=Math.min(...candles.slice(-20).map((c:any)=>c.low),frame?.current_price??swingHigh);
 const asia=candles.filter((c:any)=>{const h=new Date(c.timestamp*1000).getUTCHours();return h>=0&&h<8});
 const asiaHigh=asia.length?Math.max(...asia.map((c:any)=>c.high)):swingHigh,asiaLow=asia.length?Math.min(...asia.map((c:any)=>c.low)):swingLow;
 const signal=snapshot?.signal??{},risk=snapshot?.risk??{},quality=signal?.quality_gate??{};
 const action=signal?.action??signal?.signal??"WAIT",entry=valid(signal?.entry_ref)?signal.entry_ref:null;
 const source=frame?.data_state??"LOCAL_POINTS",feed=frame?.feed_state??"DEGRADED";
 const warnings:string[]=[];
 if(source==="LOCAL_POINTS")warnings.push("Thiếu nến thật: phân tích chỉ mang tính tham khảo.");
 if(quality?.staleness_sec>120)warnings.push("Độ trễ dữ liệu vượt 120s.");
 if(risk?.circuit_breaker)warnings.push("Circuit breaker đang bật: không mở lệnh mới.");
 if(!candles.length)warnings.push("Khung chọn chưa có candle hợp lệ.");
 const intent=message.toLowerCase();
 let summary="";
 if(intent.includes("vì sao")||intent.includes("chặn")||intent.includes("wait"))summary=`Action hiện tại: ${action}. Block reasons: ${Array.isArray(signal?.block_reasons)&&signal.block_reasons.length?signal.block_reasons.join("; "):"không có block reason rõ."}`;
 else if(intent.includes("rủi ro")||intent.includes("lot"))summary=`Lot đề xuất ${signal?.recommended_lots??0}, dollar risk ${signal?.dollar_risk??0}, SL distance ${signal?.sl_distance_usd??0} USD. Circuit breaker: ${risk?.circuit_breaker?"BẬT":"TẮT"}.`;
 else if(intent.includes("quét")||intent.includes("á")||intent.includes("âu"))summary=`Asia High ${asiaHigh.toFixed(2)}, Asia Low ${asiaLow.toFixed(2)}. Theo dõi sweep trên hai mức này và xác nhận đóng lại trong vùng.`;
 else summary=`Khung ${tf}: giá ${entry?.toFixed(2)??"—"} USD, action ${action}, confidence ${signal?.confidence??0}%. EMA8 ${fast.toFixed(2)}, EMA21 ${slow.toFixed(2)}, ADX14 ${adx14.toFixed(1)}.`;
 const technical=`EMA8 ${fast.toFixed(2)} ${fast>slow?"trên":"dưới"} EMA21 ${slow.toFixed(2)}. ADX14 ${adx14.toFixed(1)} ${adx14>=20?"đủ sức mạnh":"yếu/sideway"}. Swing high ${swingHigh.toFixed(2)}, swing low ${swingLow.toFixed(2)}, Asia High ${asiaHigh.toFixed(2)}, Asia Low ${asiaLow.toFixed(2)}.`;
 const scenarios=[
  {name:"continuation",title:"Tiếp diễn xu hướng",condition:`${fast>slow?"EMA8 trên EMA21":"EMA8 dưới EMA21"} và candle đóng cửa giữ phía trên/dưới S/R gần nhất.`,invalidation:`Đóng cửa phá ngược swing low/high hoặc ADX14 giảm <20.`},
  {name:"sweep_reversal",title:"Quét thanh khoản rồi đảo chiều",condition:`Giá vượt Asia High/Low hoặc swing high/low rồi đóng lại trong vùng.`,invalidation:`Giá đóng cửa ngoài vùng quét và giữ cấu trúc breakout.`},
  {name:"range_chop",title:"Đi ngang / range chop",condition:`ADX14 <20, EMA8/21 giao nhau, giá dao động giữa Asia High/Low.`,invalidation:`Candle đóng cửa breakout kèm ADX14 >=20 và EMA8/21 tách nhau.`}
 ];
 return{reply:{summary,technical,scenarios,warnings,source:{timeframe:tf,data_state:source,feed_state:feed,spot_source:frame?.current_source??"unavailable"}},scenarios,warnings,source:{timeframe:tf,data_state:source,feed_state:feed},disclaimer:"Hỗ trợ đánh giá kỹ thuật, không bảo đảm lợi nhuận; tự xác nhận rủi ro trước khi đặt lệnh."}
}
export default{async fetch(request:Request,env:Env):Promise<Response>{
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:H});
 const url=new URL(request.url);
 if(url.pathname==="/api/health"){let d1="missing",r2="missing";try{await env.DB.prepare("SELECT 1").first();d1="connected"}catch{d1="error"}try{await env.ARTIFACTS.list({limit:1});r2="connected"}catch{r2="error"}return j({status:d1==="connected"&&r2==="connected"?"ok":"degraded",database:d1,artifacts:r2})}
 if(url.pathname==="/api/realtime/xauusd"){const tf=ALIAS[url.searchParams.get("timeframe")??"1m"]??"1m",d=await fetchFrame(env,tf);return j({symbol:"XAU",currency:"USD",current_price:d.current_price,updated_at:d.updated_at,current_source:d.current_source,chart_source:d.chart_source,data_state:d.data_state,feed_state:d.feed_state,market_status:d.market_status,timeframe:tf,candles:d.candles,sessionUtc:d.sessionUtc,detectSessionUtc:session(new Date().getUTCHours()).detectSessionUtc,summarizeSeries:d.summarizeSeries,cache_fallback:d.cache_fallback,disclaimer:"Cảnh báo rủi ro tài chính: giao dịch có thể mất vốn."})}
 if(url.pathname==="/api/live/snapshot"){return j(await liveSnapshot(env))}
 if(url.pathname==="/api/signals/xauusd"){const s=await liveSnapshot(env);return j({...s.signal,frames:s.frames,quality:s.signal.quality_gate,alignment_score:s.alignment.overall,session_utc:s.session.sessionUtc,disclaimer:s.disclaimer})}
 if(url.pathname==="/api/signals/summary"){const l=await readLedger(env);return j({metrics:metrics(l),ledger:l.slice(0,100),disclaimer:"Paper/Research Evaluation only; no live trading."})}
 if(url.pathname==="/api/signals/evaluate"&&request.method==="POST"){const b=await request.json().catch(()=>null) as{exit_ref?:number;deadbandPct?:number}|null,x=b?.exit_ref;if(typeof x!=="number")return j({error:"exit_ref required"},400);const l=await evaluateOpen(env,x,b?.deadbandPct??.05);return j({metrics:metrics(l),evaluated:l.filter(x=>x.status==="EVALUATED").length})}
 if(url.pathname==="/api/risk/config"&&request.method==="GET"){return j(await readRisk(env))}
 if(url.pathname==="/api/risk/config"&&request.method==="POST"){const b=await request.json().catch(()=>null) as Partial<RiskConfig>|null;if(!b)return j({error:"invalid risk config"},400);const r={...defaultRisk,...b};if(!valid(r.equity)||!valid(r.contract_size)||r.risk_pct<=0||r.risk_pct>100)return j({error:"invalid risk values"},400);await saveRisk(env,r);return j(r)}
 if(url.pathname==="/api/analyst/chat"&&request.method==="POST"){const b=await request.json().catch(()=>null) as{message?:string;timeframe?:string}|null;const message=typeof b?.message==="string"&&b.message.trim()?b.message.trim(): "Đọc nến hiện tại";const timeframe=typeof b?.timeframe==="string"?b.timeframe:"1m";const snapshot=await liveSnapshot(env);return j(analystChat(snapshot,message,timeframe))}
 if(url.pathname=="/api/ingest/tradingview"&&request.method==="POST"){const secret=env.TRADINGVIEW_SECRET;if(!secret)return j({error:"TRADINGVIEW_SECRET not configured"},503);if(request.headers.get("x-tradingview-secret")!==secret)return j({error:"invalid secret"},401);const b=await request.json().catch(()=>null) as{timestamp?:number;open?:number;high?:number;low?:number;close?:number;volume?:number;timeframe?:string;candles?:Candle[];frames?:Array<{timeframe:string;candles:Candle[]}>}|null;const frames=Array.isArray(b?.frames)?b.frames:b?.timeframe?[{timeframe:b.timeframe,candles:Array.isArray(b.candles)?b.candles:b&&typeof b.timestamp==="number"?[{timestamp:b.timestamp,open:b.open!,high:b.high!,low:b.low!,close:b.close!,volume:b.volume??0}]:[]}]:[];const accepted:string[]=[];for(const f of frames){const tf=ALIAS[f.timeframe];if(!tf)continue;const clean=cleanCandles(Array.isArray(f.candles)?f.candles:[]);if(!clean.length)continue;let history=clean;try{const old=await env.ARTIFACTS.get(historyKey(tf));if(old){const data=await old.json() as{candles?:Candle[]};history=[...cleanCandles(Array.isArray(data.candles)?data.candles:[]),...clean]}}catch{}const map=new Map(history.map(c=>[c.timestamp,c]));history=[...map.values()].sort((a,b)=>a.timestamp-b.timestamp).slice(-5000);await env.ARTIFACTS.put(historyKey(tf),JSON.stringify({candles:history,timeframe:tf,updated_at:new Date().toISOString()}),{httpMetadata:{contentType:"application/json"}});await env.ARTIFACTS.put(`ingest/tradingview/${tf}.json`,JSON.stringify({candles:clean,timeframe:tf,received_at:new Date().toISOString()}),{httpMetadata:{contentType:"application/json"}});accepted.push(tf)}if(!accepted.length)return j({error:"invalid TradingView candle schema"},400);return j({status:"accepted",timeframes:accepted,count:accepted.length})}
 if(url.pathname.startsWith("/api/"))return j({error:"API route not found"},404);
 return env.ASSETS.fetch(request);
},async scheduled(_event:unknown,env:Env,ctx:ExecutionContext){ctx.waitUntil((async()=>{try{const r=await fetch("https://api.gold-api.com/price/XAU",{signal:AbortSignal.timeout(8000)});if(r.ok){const d=await r.json() as{price?:number};if(valid(d.price))await evaluateOpen(env,d.price,.05)}}catch{}})())}};
