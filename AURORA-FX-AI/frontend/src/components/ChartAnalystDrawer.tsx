import { useEffect, useMemo, useState } from "react";

type Message={role:"user"|"analyst";text:string};
const chips=["Đọc nến hiện tại","Vì sao WAIT/chặn?","Kịch bản quét Á/Âu","Tối ưu rủi ro & lot"];
const arr=(v:unknown):any[]=>Array.isArray(v)?v:[];
const finite=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
export function ChartAnalystDrawer({live,onClose}:{live:any;onClose:()=>void}){
 const [messages,setMessages]=useState<Message[]>([{role:"analyst",text:"Chart Analyst sẵn sàng. Hỏi về nến, EMA/ADX, S/R, WAIT/chặn hoặc rủi ro."}]);
 const [input,setInput]=useState("");
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const frame=useMemo(()=>arr(live?.frames).find((f:any)=>f?.timeframe==="1m")??arr(live?.frames)[0]??{},[live]);
 const source=typeof frame?.data_state==="string"?frame.data_state:"LOCAL_POINTS";
 const feed=typeof frame?.feed_state==="string"?frame.feed_state:"DEGRADED";
 const send=async(text:string)=>{const clean=text.trim();if(!clean||loading)return;setMessages(p=>[...p,{role:"user",text:clean}]);setLoading(true);setError("");try{const r=await fetch("/api/analyst/chat",{method:"POST",headers:{ "content-type":"application/json"},body:JSON.stringify({message:clean,timeframe:frame?.timeframe??"1m"})});if(!r.ok)throw new Error();const d=await r.json();const reply=d?.reply??{};const textOut=[reply.summary,reply.technical,arr(reply.scenarios).map((x:any)=>`${x?.title??x?.name}: ${x?.condition??""} | Invalidation: ${x?.invalidation??""}`).join("\n"),arr(reply.warnings).join("\n")].filter(Boolean).join("\n\n");setMessages(p=>[...p,{role:"analyst",text:textOut||"Không có dữ liệu phân tích."}]);}catch{setError("Không thể gọi Analyst Chat.");setMessages(p=>[...p,{role:"analyst",text:"Không thể tải phân tích. Snapshot live vẫn tiếp tục cập nhật."}]);}finally{setLoading(false)}};
 useEffect(()=>{if(!live)setError("")},[live]);
 return <aside className="analyst-drawer" aria-label="Chart Analyst Chat"><header><div><strong>CHART ANALYST</strong><small>{source} · {feed}</small></div><button onClick={onClose}>×</button></header><div className="analyst-source"><span>Source: {source}</span><span>Feed: {feed}</span><span>Hỗ trợ đánh giá · không bảo đảm lợi nhuận</span></div><div className="analyst-chips">{chips.map(c=><button key={c} onClick={()=>void send(c)} disabled={loading}>{c}</button>)}</div><div className="analyst-messages">{messages.map((m,i)=><div key={i} className={`analyst-message ${m.role}`}><small>{m.role==="user"?"BẠN":"ANALYST"}</small><p>{m.text}</p></div>)}{loading&&<div className="analyst-message analyst"><p>Đang phân tích snapshot...</p></div>}</div>{error&&<div className="analyst-error">{error}</div>}<form onSubmit={e=>{e.preventDefault();void send(input);setInput("")}}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Hỏi Chart Analyst..." /><button disabled={loading}>GỬI</button></form></aside>;
}
