interface Env { ASSETS: Fetcher; DB: D1Database; ARTIFACTS: R2Bucket; ENVIRONMENT?: string; }
type Timeframe = "1m"|"1h"|"1d"|"1mo"|"1y";
interface Candle { timestamp:number; open:number; high:number; low:number; close:number }
interface YahooChartData { chart?:{result?:Array<{timestamp?:number[];indicators?:{quote?:Array<{open?:Array<number|null>;high?:Array<number|null>;low?:Array<number|null>;close?:Array<number|null>}>};meta?:{regularMarketPrice?:number}}>};}
interface FrameData { timeframe:Timeframe; current_price:number|null; updated_at:string|null; current_source:string; chart_source:string; candles:Candle[]; sessionUtc:string; summarizeSeries:{direction:"up"|"down"|"flat";changePct:number;rangeAbs:number;rangePct:number;atrLike:number;pace:string;trend:string;count:number}; cache_fallback:boolean; }
interface LedgerSignal { id:string; created_at:string; status:"OPEN"|"EVALUATED"; signal:"BUY"|"SELL"|"HOLD"; confidence:number; entry_ref:number; exit_ref:number|null; pnl_pct:number|null; outcome:"WIN"|"LOSS"|"FLAT"|null; horizon_sec:number; session_utc:string; source_quality:"REAL_CANDLES"|"LOCAL_POINTS"|"LOW_CONFIDENCE"; data_quality:{has_real_candles:boolean;staleness_sec:number}; }
const H={"content-type":"application/json; charset=utf-8","access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"};
const j=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const TIMEFRAMES:Record<string,Timeframe>={"1m":"1m",minute:"1m","1h":"1h",hour:"1h","1d":"1d",day:"1d","1mo":"1mo",month:"1mo","1y":"1y",year:"1y"};
const CHART:Record<Timeframe,{interval:string;range:string}>={"1m":{interval:"1m",range:"1d"},"1h":{interval:"5m",range:"5d"},"1d":{interval:"15m",range:"5d"},"1mo":{interval:"1d",range:"1mo"},"1y":{interval:"1wk",range:"1y"}};
const CHART_FALLBACK:Record<Timeframe,{interval:string;range:string}>={"1m":{interval:"5m",range:"1d"},"1h":{interval:"15m",range:"5d"},"1d":{interval:"1h",range:"1mo"},"1mo":{interval:"1d",range:"1mo"},"1y":{interval:"1wk",range:"1y"}};
const LEDGER="signals/xauusd-ledger.json", COOLDOWN="signals/xauusd-cooldown.json";
function session(hour:number){if(hour>=12&&hour<16)return{detectSessionUtc:"giao_thoa_eu_my",sessionUtc:"Giao thoa Âu-Mỹ"};if(hour>=12&&hour<21)return{detectSessionUtc:"my",sessionUtc:"Mỹ"};if(hour>=7&&hour<16)return{detectSessionUtc:"eu",sessionUtc:"Âu"};if(hour>=0&&hour<8)return{detectSessionUtc:"asia",sessionUtc:"Á"};return{detectSessionUtc:"ngoai_gio",sessionUtc:"Ngoài phiên"};}
function summary(candles:Candle[]){
 const closes=candles.map(c=>c.close).filter(Number.isFinite),first=closes[0]??null,last=closes.at(-1)??null,changePct=first&&last?((last-first)/first)*100:0;
 const rangeAbs=closes.length?Math.max(...closes)-Math.min(...closes):0,rangePct=closes.length&&Math.min(...closes)?rangeAbs/Math.min(...closes)*100:0;
 const atrLike=candles.length?candles.reduce((s,c)=>s+Math.max(0,c.high-c.low),0)/candles.length:0,pacePerBar=candles.length>1?Math.abs(changePct)/candles.length:Math.abs(changePct);
 const pace=pacePerBar>=.35?"Đột biến":pacePerBar>=.12?"Nhanh":pacePerBar>=.04?"Trung bình":"Chậm",direction:"up"|"down"|"flat"=changePct>.05?"up":changePct<-.05?"down":"flat";
 return{direction,changePct,rangeAbs,rangePct,atrLike,pace,trend:direction==="up"?"Tăng mô tả":direction==="down"?"Giảm mô tả":"Đi ngang",count:candles.length};
}
async function fetchFrame(env:Env,timeframe:Timeframe):Promise<FrameData>{
 const config=CHART[timeframe],cacheKey=`realtime/xauusd/${timeframe}.json`;let currentPrice:null|number=null,updatedAt:null|string=null,currentSource="unavailable";
 try{const r=await fetch("https://api.gold-api.com/price/XAU",{signal:AbortSignal.timeout(8000)});if(r.ok){const d=await r.json() as{price?:number;updatedAt?:string};if(typeof d.price==="number"){currentPrice=d.price;updatedAt=d.updatedAt??null;currentSource="GoldAPI XAU";}}}catch{}
 let candles:Candle[]=[],chartSource="unavailable";
 chartLoop: for(const chartConfig of [config,CHART_FALLBACK[timeframe]]) for(const host of ["query2.finance.yahoo.com","query1.finance.yahoo.com"]){
  try{const u=new URL(`https://${host}/v8/finance/chart/GC=F`);u.searchParams.set("interval",chartConfig.interval);u.searchParams.set("range",chartConfig.range);const r=await fetch(u,{signal:AbortSignal.timeout(8000),headers:{ "user-agent":"Mozilla/5.0"}});if(r.ok){const d=await r.json() as YahooChartData,result=d.chart?.result?.[0],quote=result?.indicators?.quote?.[0],ts=result?.timestamp??[];const next=ts.map((timestamp,i)=>({timestamp,open:Number(quote?.open?.[i]),high:Number(quote?.high?.[i]),low:Number(quote?.low?.[i]),close:Number(quote?.close?.[i])})).filter(c=>[c.open,c.high,c.low,c.close].every(Number.isFinite));if(next.length){candles=next;chartSource="Yahoo GC=F";if(currentPrice===null&&typeof result?.meta?.regularMarketPrice==="number"){currentPrice=result.meta.regularMarketPrice;currentSource="Yahoo GC=F";}break chartLoop;}}}catch{}
 }
 const payload:FrameData={timeframe,current_price:currentPrice,updated_at:updatedAt,current_source:currentSource,chart_source:chartSource,candles,...session(new Date().getUTCHours()),summarizeSeries:summary(candles),cache_fallback:false};
 const cached=await env.ARTIFACTS.get(cacheKey);
 if(cached&&!candles.length){try{const snapshot=await cached.json() as FrameData;if(snapshot.candles?.length){payload.candles=snapshot.candles;payload.summarizeSeries=summary(snapshot.candles);payload.cache_fallback=true;}}catch{}}
 if(currentPrice!==null||candles.length){await env.ARTIFACTS.put(cacheKey,JSON.stringify(payload),{httpMetadata:{contentType:"application/json"}}).catch(()=>undefined);return payload;}
 if(cached){try{return {...await cached.json() as FrameData,cache_fallback:true};}catch{}}return payload;
}
async function readLedger(env:Env):Promise<LedgerSignal[]>{
 const obj=await env.ARTIFACTS.get(LEDGER);if(!obj)return[];try{return await obj.json() as LedgerSignal[];}catch{return[];}
}
async function writeLedger(env:Env,ledger:LedgerSignal[]){await env.ARTIFACTS.put(LEDGER,JSON.stringify(ledger),{httpMetadata:{contentType:"application/json"}});}
async function writeD1(env:Env,row:LedgerSignal){
 try{await env.DB.prepare("INSERT INTO signal_ledger(id,created_at,status,signal,confidence,entry_ref,exit_ref,pnl_pct,outcome,horizon_sec,session_utc,source_quality,has_real_candles,staleness_sec) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14) ON CONFLICT(id) DO UPDATE SET status=excluded.status,exit_ref=excluded.exit_ref,pnl_pct=excluded.pnl_pct,outcome=excluded.outcome").bind(row.id,row.created_at,row.status,row.signal,row.confidence,row.entry_ref,row.exit_ref,row.pnl_pct,row.outcome,row.horizon_sec,row.session_utc,row.source_quality,row.data_quality.has_real_candles?1:0,row.data_quality.staleness_sec).run();}catch{}
}
async function evaluateOpen(env:Env,exitRef:number,deadband=.05){
 const ledger=await readLedger(env),now=Date.now();for(const x of ledger){if(x.status==="OPEN"&&now-Date.parse(x.created_at)>=x.horizon_sec*1000){x.exit_ref=exitRef;x.pnl_pct=x.signal==="BUY"?((exitRef-x.entry_ref)/x.entry_ref)*100:x.signal==="SELL"?((x.entry_ref-exitRef)/x.entry_ref)*100:0;x.outcome=Math.abs(x.pnl_pct)<deadband?"FLAT":x.pnl_pct>0?"WIN":"LOSS";x.status="EVALUATED";await writeD1(env,x);}}
 await writeLedger(env,ledger);return ledger;
}
function metrics(ledger:LedgerSignal[]){
 const evaluated=ledger.filter(x=>x.status==="EVALUATED"&&x.pnl_pct!==null),wins=evaluated.filter(x=>x.outcome==="WIN").length,losses=evaluated.filter(x=>x.outcome==="LOSS").length,flats=evaluated.filter(x=>x.outcome==="FLAT").length;
 const profits=evaluated.filter(x=>(x.pnl_pct??0)>0).reduce((s,x)=>s+(x.pnl_pct??0),0),lossAbs=evaluated.filter(x=>(x.pnl_pct??0)<0).reduce((s,x)=>s+Math.abs(x.pnl_pct??0),0);
 const winRate=evaluated.length?wins/evaluated.length*100:0,expectancy=evaluated.length?evaluated.reduce((s,x)=>s+(x.pnl_pct??0),0)/evaluated.length:0;
 const mae=evaluated.length?evaluated.reduce((s,x)=>s+Math.abs(x.pnl_pct??0),0)/evaluated.length:0;
 const calibration=[{bucket:"0–40",min:0,max:40},{bucket:"41–60",min:41,max:60},{bucket:"61–80",min:61,max:80},{bucket:"81–100",min:81,max:100}].map(b=>{const group=evaluated.filter(x=>x.confidence>=b.min&&x.confidence<=b.max),actual=group.length?group.filter(x=>x.outcome==="WIN").length/group.length*100:0,predicted=group.length?group.reduce((s,x)=>s+x.confidence,0)/group.length:0;return{bucket:b.bucket,count:group.length,predicted_confidence_pct:predicted,actual_win_pct:actual,calibration_gap_pct:actual-predicted};});
 return{evaluated:evaluated.length,open:ledger.filter(x=>x.status==="OPEN").length,wins,losses,flats,win_rate_pct:winRate,expectancy_pct:expectancy,profit_factor:lossAbs?profits/lossAbs:profits?99:0,mae_pct:mae,calibration};
}
export default{async fetch(request:Request,env:Env):Promise<Response>{
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:H});
 const url=new URL(request.url);
 if(url.pathname==="/api/health"){let d1="missing",r2="missing";try{await env.DB.prepare("SELECT 1").first();d1="connected";}catch{d1="error"}try{await env.ARTIFACTS.list({limit:1});r2="connected";}catch{r2="error"}return j({status:d1==="connected"&&r2==="connected"?"ok":"degraded",service:"AURORA-FX AI Signal Evaluation",database:d1,artifacts:r2});}
 if(url.pathname==="/api/realtime/xauusd"){const timeframe=TIMEFRAMES[url.searchParams.get("timeframe")??"1m"]??"1m",d=await fetchFrame(env,timeframe);return j({symbol:"XAU",currency:"USD",current_price:d.current_price,updated_at:d.updated_at,current_source:d.current_source,chart_source:d.chart_source,timeframe,candles:d.candles,sessionUtc:d.sessionUtc,detectSessionUtc:session(new Date().getUTCHours()).detectSessionUtc,summarizeSeries:d.summarizeSeries,cache_fallback:d.cache_fallback,disclaimer:"Academic real-time observation only; not investment advice or a live trading signal."});}
 if(url.pathname==="/api/signals/xauusd"){
  const frames=await Promise.all((["1m","1h","1d","1mo","1y"] as Timeframe[]).map(t=>fetchFrame(env,t))),directions=frames.map(f=>f.summarizeSeries.direction),up=directions.filter(d=>d==="up").length,down=directions.filter(d=>d==="down").length,flat=directions.filter(d=>d==="flat").length;
  const real=frames.filter(f=>f.candles.length>0).length,quality=real>=3?"REAL_CANDLES":real>0?"LOCAL_POINTS":"LOW_CONFIDENCE",entry=frames.find(f=>f.current_price!==null)?.current_price??null;
  const confidence=Math.round(Math.max(up,down,flat)/5*100),signal=real<3?"HOLD":up>down&&up>=3?"BUY":down>up&&down>=3?"SELL":"HOLD";
  const now=Date.now(),cooldownObj=await env.ARTIFACTS.get(COOLDOWN),cooldown=cooldownObj?await cooldownObj.json() as{until:number;signal:string}:null,cooldown_active=!!cooldown&&cooldown.until>now;
  const result={asset:"XAUUSD",signal:cooldown_active?"HOLD":signal,confidence:real<3?Math.min(confidence,25):confidence,entry_ref:entry,horizon_sec:300,session_utc:session(new Date().getUTCHours()).sessionUtc,cooldown_active,cooldown_until:cooldown?.until??null,quality:{has_real_candles:real>0,real_candle_frames:real,staleness_sec:Math.round((Date.now()-Math.min(...frames.map(f=>f.updated_at?Date.parse(f.updated_at):Date.now())))/1000),source_quality:quality},frames:frames.map(f=>({timeframe:f.timeframe,current_price:f.current_price,current_source:f.current_source,changePct:f.summarizeSeries.changePct,rangeAbs:f.summarizeSeries.rangeAbs,rangePct:f.summarizeSeries.rangePct,atrLike:f.summarizeSeries.atrLike,pace:f.summarizeSeries.pace,direction:f.summarizeSeries.direction,has_real_candles:f.candles.length>0,sessionUtc:f.sessionUtc,candles:f.candles})),alignment_score:Math.round(Math.max(up,down,flat)/5*100),disclaimer:"Paper/Research Evaluation only; no live trading."};
  if(!cooldown_active&&signal!=="HOLD"&&entry!==null){const ledger=await readLedger(env),id=crypto.randomUUID(),row:LedgerSignal={id,created_at:new Date().toISOString(),status:"OPEN",signal,confidence:result.confidence,entry_ref:entry,exit_ref:null,pnl_pct:null,outcome:null,horizon_sec:300,session_utc:result.session_utc,source_quality:quality,data_quality:{has_real_candles:real>0,staleness_sec:result.quality.staleness_sec}};ledger.unshift(row);await writeLedger(env,ledger.slice(0,500));await writeD1(env,row);await env.ARTIFACTS.put(COOLDOWN,JSON.stringify({until:now+300000,signal}),{httpMetadata:{contentType:"application/json"}});}
  return j(result);
 }
 if(url.pathname==="/api/signals/summary"){const ledger=await readLedger(env);return j({metrics:metrics(ledger),ledger:ledger.slice(0,100),disclaimer:"Paper/Research Evaluation only; no live trading."});}
 if(url.pathname==="/api/signals/evaluate"&&request.method==="POST"){
  const body=await request.json().catch(()=>null) as{exit_ref?:number;deadbandPct?:number}|null,exitRef=body?.exit_ref,deadband=body?.deadbandPct??.05;if(typeof exitRef!=="number")return j({error:"exit_ref required"},400);
  const ledger=await evaluateOpen(env,exitRef,deadband);return j({metrics:metrics(ledger),evaluated:ledger.filter(x=>x.status==="EVALUATED").length});
 }
 if(url.pathname.startsWith("/api/"))return j({error:"API route not found"},404);
 return env.ASSETS.fetch(request);
},async scheduled(_event:unknown,env:Env,ctx:ExecutionContext){ctx.waitUntil((async()=>{try{const r=await fetch("https://api.gold-api.com/price/XAU",{signal:AbortSignal.timeout(8000)});if(r.ok){const d=await r.json() as{price?:number};if(typeof d.price==="number")await evaluateOpen(env,d.price,.05);}}catch{}})());}};
