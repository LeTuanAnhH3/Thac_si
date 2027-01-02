import { useEffect, useMemo, useState } from "react";

type Frame = "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "1d" | "1w" | "1mo" | "1y";
type View = "matrix" | "signals" | "ledger" | "audit";
interface FrameResult {
  timeframe: Frame;
  current_price: number | null;
  current_source: string;
  changePct: number;
  rangeAbs: number;
  rangePct: number;
  atrLike: number;
  pace: string;
  direction: "up" | "down" | "flat";
  has_real_candles: boolean;
  sessionUtc: string;
  candles: Array<{ close: number }>;
  data_state?: "REAL_CANDLE"|"RESAMPLED"|"LOCAL_POINTS";
  feed_state?: "LIVE_FEED"|"DELAYED"|"DEGRADED";
}
interface SignalResponse {
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  entry_ref: number | null;
  session_utc: string;
  cooldown_active: boolean;
  quality: { has_real_candles: boolean; real_candle_frames: number; staleness_sec: number; source_quality: string };
  frames: FrameResult[];
  alignment_score: number;
  disclaimer: string;
}
interface LedgerRow {
  id: string;
  created_at: string;
  status: "OPEN" | "EVALUATED";
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  entry_ref: number;
  exit_ref: number | null;
  pnl_pct: number | null;
  outcome: "WIN" | "LOSS" | "FLAT" | null;
  horizon_sec: number;
  session_utc: string;
  source_quality: string;
}
interface Summary {
  metrics: {
    evaluated: number;
    open: number;
    wins: number;
    losses: number;
    flats: number;
    win_rate_pct: number;
    expectancy_pct: number;
    profit_factor: number;
    mae_pct: number;
    calibration: Array<{ bucket: string; count: number; predicted_confidence_pct: number; actual_win_pct: number; calibration_gap_pct: number }>;
  };
  ledger: LedgerRow[];
}
const FRAMES: Array<{ id: Frame; label: string }> = [
  { id: "1m", label: "1m" }, { id: "3m", label: "3m" }, { id: "5m", label: "5m" }, { id: "15m", label: "15m" }, { id: "30m", label: "30m" },
  { id: "1h", label: "1h" }, { id: "2h", label: "2h" }, { id: "4h", label: "4h" },
  { id: "1d", label: "1d" }, { id: "1w", label: "1w" }, { id: "1mo", label: "1mo" }, { id: "1y", label: "1y" },
];
const TF_GROUPS=[["1m","3m","5m","15m","30m"],["1h","2h","4h"],["1d","1w","1mo","1y"]] as const;
const validPrice = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const fmt = (value: unknown,digits=2,fallback="—") => finite(value) ? value.toFixed(digits) : fallback;
const arr = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
function normalizeLiveFrame(raw: any): FrameResult {
  const summary=raw?.summarizeSeries && typeof raw.summarizeSeries==="object"?raw.summarizeSeries:{};
  const candles=arr<any>(raw?.candles);
  return {
    timeframe: raw?.timeframe,
    current_price: validPrice(raw?.current_price)?raw.current_price:null,
    current_source: typeof raw?.current_source==="string"?raw.current_source:"unavailable",
    changePct: finite(summary.changePct)?summary.changePct:0,
    rangeAbs: finite(summary.rangeAbs)?summary.rangeAbs:0,
    rangePct: finite(summary.rangePct)?summary.rangePct:0,
    atrLike: finite(summary.atrLike)?summary.atrLike:0,
    pace: typeof summary.pace==="string"?summary.pace:"Chậm",
    direction: summary.direction==="up"||summary.direction==="down"||summary.direction==="flat"?summary.direction:"flat",
    has_real_candles:candles.length>0,
    sessionUtc: typeof raw?.sessionUtc==="string"?raw.sessionUtc:"—",
    candles:candles.map((c:any)=>({close:validPrice(c?.close)?c.close:0})),
    data_state:raw?.data_state==="REAL_CANDLE"||raw?.data_state==="RESAMPLED"||raw?.data_state==="LOCAL_POINTS"?raw.data_state:"LOCAL_POINTS",
    feed_state:raw?.feed_state==="LIVE_FEED"||raw?.feed_state==="DELAYED"||raw?.feed_state==="DEGRADED"?raw.feed_state:"DEGRADED",
  };
}
function clean(values: number[]) {
  return values.filter(validPrice);
}
function spark(values: number[], width = 180, height = 48) {
  const data = clean(values);
  if (!data.length) return "";
  const min = Math.min(...data), max = Math.max(...data), range = max - min || 1;
  return data.map((v, i) => `${i / Math.max(1, data.length - 1) * width},${height - (v - min) / range * (height - 8) - 4}`).join(" ");
}
function volatility(values: number[]) {
  const data = clean(values);
  if (data.length < 2) return 0;
  const mean = data.reduce((a, b) => a + b, 0) / data.length;
  return Math.sqrt(data.reduce((s, v) => s + (v - mean) ** 2, 0) / data.length);
}
function badge(s: string) {
  return s === "BUY" ? "buy" : s === "SELL" ? "sell" : "hold";
}
function viewFromHash(): View {
  const hash = window.location.hash.replace("#/", "");
  return ["matrix", "signals", "ledger", "audit"].includes(hash) ? hash as View : "matrix";
}

export function RealtimeMatrixTab({ live, liveError, riskConfig, onRiskSaved }: { live?: any; liveError?: boolean; riskConfig?: any; onRiskSaved?: (r:any)=>void }) {
  const [view, setView] = useState<View>(viewFromHash);
  const [signalState, setSignal] = useState<SignalResponse | null>(null);
  const [summaryState, setSummary] = useState<Summary | null>(null);
  const liveFrames=arr<any>(live?.frames).map(normalizeLiveFrame);
  const signal = live?.signal && typeof live.signal==="object" ? { ...(signalState??{}), ...live.signal, frames: liveFrames, quality: live.signal.quality_gate??{}, alignment_score: finite(live?.alignment?.overall)?live.alignment.overall:0, session_utc: typeof live?.session?.sessionUtc==="string"?live.session.sessionUtc:"—", drivers: arr(live.signal.drivers) } as SignalResponse : signalState;
  const summary = live?.ledger && typeof live.ledger==="object" ? { metrics: live.ledger.metrics??{}, ledger: arr<LedgerRow>(live.ledger.latest) } as Summary : summaryState;
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState(false);
  const [localPoints, setLocalPoints] = useState<Partial<Record<Frame, number[]>>>({});
  const [selected, setSelected] = useState<Frame>("1m");
  const [risk, setRisk] = useState<any>(riskConfig??{equity:10000,account_type:"Standard",contract_size:100,risk_pct:1,daily_loss_limit_pct:3,max_open_risk_pct:5,max_spread_usd:.35,min_rr:1.5});
  const [riskMessage,setRiskMessage]=useState("");
  useEffect(()=>{if(riskConfig&&typeof riskConfig==="object")setRisk(riskConfig)},[riskConfig]);
  const saveRisk=async()=>{try{const r=await fetch("/api/risk/config",{method:"POST",headers:{ "content-type":"application/json"},body:JSON.stringify(risk)});if(!r.ok)throw new Error();const saved=await r.json();setRisk(saved);onRiskSaved?.(saved);setRiskMessage("Đã lưu Risk Config.")}catch{setRiskMessage("Không lưu được Risk Config.")}}
  const load = async () => {
    try {
      const [sr, sm] = await Promise.all([fetch("/api/signals/xauusd"), fetch("/api/signals/summary")]);
      if (!sr.ok || !sm.ok) throw new Error();
      const s = await sr.json() as SignalResponse, ss = await sm.json() as Summary;
      setSignal(s); setSummary(ss); setError(false);
      setLocalPoints(p => {
        const n = { ...p };
        arr<FrameResult>(s?.frames).forEach(f => {
          if (validPrice(f.current_price)) n[f.timeframe] = [...(n[f.timeframe] ?? []).slice(-400), f.current_price];
        });
        return n;
      });
      const current = arr<FrameResult>(s?.frames).find(f => validPrice(f.current_price))?.current_price;
      if (validPrice(current)) {
        await fetch("/api/signals/evaluate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ exit_ref: current, deadbandPct: .05 }) });
        const next = await fetch("/api/signals/summary");
        if (next.ok) setSummary(await next.json() as Summary);
      }
    } catch {
      setError(true);
    }
  };
  useEffect(() => {
    const hashChange = () => setView(viewFromHash());
    const refresh = () => void load();
    if (!window.location.hash) window.location.hash = "#/matrix";
    void load();
    window.addEventListener("hashchange", hashChange);
    window.addEventListener("aurora-refresh", refresh);
    const t = window.setInterval(() => void load(), 30000);
    return () => {
      window.removeEventListener("hashchange", hashChange);
      window.removeEventListener("aurora-refresh", refresh);
      window.clearInterval(t);
    };
  }, []);
  const rows = useMemo(() => arr<LedgerRow>(summary?.ledger).filter(x => filter === "ALL" || x.status === filter || x.outcome === filter || x.signal === filter), [summary, filter]);
  const compare = useMemo(() => {
    const map = new Map<string, { session: string; confidence: string; count: number; wins: number }>();
    arr<LedgerRow>(summary?.ledger).filter(x => x.status === "EVALUATED").forEach(x => {
      const bucket = x.confidence <= 40 ? "0–40" : x.confidence <= 60 ? "41–60" : x.confidence <= 80 ? "61–80" : "81–100";
      const key = `${x.session_utc}|${bucket}`, v = map.get(key) ?? { session: x.session_utc, confidence: bucket, count: 0, wins: 0 };
      v.count++; if (x.outcome === "WIN") v.wins++; map.set(key, v);
    });
    return [...map.values()].map(v => ({ ...v, win_rate_pct: v.count ? v.wins / v.count * 100 : 0 }));
  }, [summary]);
  const selectedFrame = arr<FrameResult>(signal?.frames).find(f => f.timeframe === selected);
  const selectedValues = selectedFrame?.has_real_candles
    ? clean(arr<any>(selectedFrame?.candles).map(c => c?.close))
    : clean(localPoints[selected] ?? []);
  const current = arr<FrameResult>(signal?.frames).find(f => validPrice(f.current_price))?.current_price;
  const m = summary?.metrics, coverage = signal?.quality.real_candle_frames ?? 0;
  const refresh = () => void load();

  return (
    <section className={`view-shell view-${view}`}>
      {(error || liveError) && <div className="error-line">Không thể tải dữ liệu; polling sẽ thử lại.</div>}
      {view === "matrix" && <div className="matrix-view view-scroll">
        <div className="kpi-grid">
          <article><span className="kpi-label">SPOT XAU / USD</span><strong className="kpi-price">{fmt(current)} <small>USD</small></strong><span className="kpi-sub">Spot Source: {arr<FrameResult>(signal?.frames).find(f => validPrice(f.current_price))?.current_source ?? "—"} · độ trễ {signal?.quality?.staleness_sec ?? "—"}s</span></article>
          <article><span className="kpi-label">CANDLE COVERAGE</span><strong className="kpi-price">{coverage}<small>/12 frames</small></strong><span className="kpi-sub">Candle thật / 12 khung · {signal?.quality.source_quality ?? "—"}</span></article>
          <article><span className="kpi-label">PHIÊN UTC</span><strong>{signal?.session_utc ?? "—"}</strong><span className="kpi-sub">Á 00–08 · Âu 07–16 · Mỹ 12–21 · Giao thoa 12–16</span></article>
          <article><span className="kpi-label">ALIGNMENT 12 KHUNG</span><strong className="kpi-price">{signal?.alignment_score ?? 0}<small>%</small></strong><span className="kpi-sub">Ngắn / Trung / Dài, không phải tín hiệu giao dịch.</span></article>
        </div>
        <div className="matrix-grid">
          <div className="main-column">
            <div className="section-heading"><h2>BIỂU ĐỒ CHÍNH</h2><span>CHỌN KHUNG · 30S POLLING</span></div>
            <div className="tf-controls">{TF_GROUPS.map((group,i)=><div className="tf-group" key={i}>{group.map(id=><button key={id} className={selected===id?"active":""} onClick={()=>setSelected(id)}>{id}</button>)}</div>)}</div>
            <div className="main-chart"><div className="chart-top"><strong>{selected} · {selectedFrame?.sessionUtc ?? "—"}</strong><span>{fmt(selectedFrame?.current_price)} USD</span></div>{selectedValues.length ? <svg viewBox="0 0 560 140"><polyline fill="none" stroke="#55dcff" strokeWidth="2" points={spark(selectedValues, 560, 140)} /></svg> : <div className="chart-empty">CHƯA ĐỦ HORIZON 300s<br />CANDLE / LOCALPOINTS CHƯA TÍCH LŨY</div>}<div className="chart-foot"><span>{selectedFrame?.has_real_candles ? "CANDLE THẬT" : "LOCAL / NO CANDLE"}</span><span>STD {fmt(volatility(selectedValues))} · RANGE {fmt(selectedFrame?.rangeAbs)}</span></div></div>
            <div className="section-heading"><h2>MA TRẬN 12 KHUNG</h2><span>GIÁ · % · RANGE · ATR · PACE</span></div>
            <div className="frame-grid">{FRAMES.map(({ id, label }) => {
              const f = arr<FrameResult>(signal?.frames).find(x => x.timeframe === id), values = f?.has_real_candles ? clean(arr<any>(f?.candles).map(c => c?.close)) : clean(localPoints[id] ?? []);
              return <button key={id} className={selected === id ? "frame-card active" : "frame-card"} onClick={() => setSelected(id)}><div className="frame-head"><strong>{label}</strong><span className={f?.has_real_candles ? "data-real" : "data-local"}>{f?.data_state ?? (f?.has_real_candles?"REAL_CANDLE":"LOCAL_POINTS")}</span></div><div className="frame-price">{fmt(f?.current_price)} <small>USD</small></div><div className={f?.direction === "up" ? "positive" : f?.direction === "down" ? "negative" : "muted"}>{f ? `${finite(f.changePct)&&f.changePct>=0?"+":""}${fmt(f.changePct,3)}%` : "—"} · {f?.direction === "up" ? "TĂNG" : f?.direction === "down" ? "GIẢM" : "ĐI NGANG"}</div>{values.length ? <svg viewBox="0 0 180 48"><polyline fill="none" stroke="#55dcff" strokeWidth="2" points={spark(values)} /></svg> : <div className="spark-empty">CHƯA ĐỦ 300s</div>}<div className="frame-metrics"><span>{f?.feed_state ?? "DEGRADED"} · {f?.data_state ?? "LOCAL_POINTS"}</span><span>RANGE {fmt(f?.rangeAbs)} / {fmt(f?.rangePct,3)}%</span><span>ATR {fmt(f?.atrLike)} · {f?.pace ?? "—"}</span></div></button>;
            })}</div>
          </div>
          <aside className="signal-rail">
            <div className="rail-label">SIGNAL / SESSION RAIL</div>
            <div className="rail-signal"><span>TÍN HIỆU HIỆN TẠI</span><div><span className={`signal-badge ${badge(signal?.signal ?? "HOLD")}`}>{signal?.signal ?? "HOLD"}</span><strong>{signal?.confidence ?? 0}%</strong></div><div className="confidence-bar"><i style={{ width: `${signal?.confidence ?? 0}%` }} /></div><small>{signal?.cooldown_active ? "Cooldown chống spam" : "Trading Desk / Risk managed"}</small></div>
            <div className="rail-block"><span>SESSION UTC</span><strong>{signal?.session_utc ?? "—"}</strong><small>Á 00–08 · Âu 07–16 · Mỹ 12–21 · Giao thoa 12–16</small></div>
            <div className="rail-block"><span>ALIGNMENT</span><strong>{signal?.alignment_score ?? 0}%</strong><small>Đồng thuận hướng mô tả 5 khung.</small></div>
            <div className="rail-block"><span>DATA QUALITY</span><strong>{signal?.quality.source_quality ?? "—"}</strong><small>{coverage}/12 frame có candle thật · độ trễ {signal?.quality.staleness_sec ?? "—"}s</small></div>
            <div className="rail-block"><span>TOP 3 DRIVERS</span><small>{arr<any>((signal as any)?.drivers).slice(0,3).map((d:any)=>`${typeof d?.feature_name==="string"?d.feature_name:"driver"}: ${fmt(d?.contribution)}`).join(" · ") || "Chưa có lý do."}</small></div>
            <div className="rail-block"><span>LỆNH ĐỀ XUẤT</span><strong>{(signal as any)?.action ?? signal?.signal ?? "WAIT"}</strong><small>Entry {fmt((signal as any)?.entry_ref)} · SL {fmt((signal as any)?.stop_loss)} · TP1 {fmt((signal as any)?.take_profits?.TP1)} · TP2 {fmt((signal as any)?.take_profits?.TP2)} · R:R {fmt((signal as any)?.rr_ratio)} · Lot {fmt((signal as any)?.recommended_lots,3)}</small></div>
            <div className="rail-block"><span>CHẶN LỆNH</span><small>{arr<any>((signal as any)?.block_reasons).join(" · ") || "Không có block reason."}</small></div>
            <div className="risk-form"><span>RISK CONFIG</span>{(["equity","contract_size","risk_pct","daily_loss_limit_pct","max_open_risk_pct","max_spread_usd","min_rr"] as const).map(k=><label key={k}>{k}<input type="number" value={finite(risk?.[k])?risk[k]:0} onChange={e=>setRisk((p:any)=>({...p,[k]:Number(e.target.value)}))}/></label>)}<label>account_type<select value={risk?.account_type??"Standard"} onChange={e=>setRisk((p:any)=>({...p,account_type:e.target.value}))}><option>Standard</option><option>Cent</option><option>STP</option></select></label><button onClick={()=>void saveRisk()}>LƯU RISK</button>{risk?.risk_pct>2&&<small className="risk-warning">Cảnh báo: risk_pct &gt;2%/lệnh.</small>}<small>{riskMessage}</small></div>
          </aside>
        </div>
      </div>}
      {view === "signals" && <div className="signals-view view-scroll">
        <div className="section-heading"><h2>HIỆU QUẢ TÍN HIỆU REAL-TIME</h2><span>PAPER LEDGER · R2 + D1</span></div>
        <div className="perf-grid"><article><span>WIN RATE</span><strong>{fmt(m?.win_rate_pct,1,"0.0")}%</strong></article><article><span>EXPECTANCY</span><strong>{fmt(m?.expectancy_pct,3,"0.000")}%</strong></article><article><span>PROFIT FACTOR</span><strong>{fmt(m?.profit_factor,2,"0.00")}</strong></article><article><span>MAE</span><strong>{fmt(m?.mae_pct,3,"0.000")}%</strong></article><article><span>EVALUATED / OPEN</span><strong>{m?.evaluated ?? 0} / {m?.open ?? 0}</strong></article></div>
        <div className="compare-grid"><div><h3>CALIBRATION THEO CONFIDENCE</h3><table><thead><tr><th>BUCKET</th><th>COUNT</th><th>PREDICTED</th><th>ACTUAL WIN</th><th>GAP</th></tr></thead><tbody>{arr<any>(m?.calibration).map(c => <tr key={String(c?.bucket??"")}><td>{c?.bucket??"—"}</td><td>{c?.count??0}</td><td>{fmt(c?.predicted_confidence_pct,1)}%</td><td>{fmt(c?.actual_win_pct,1)}%</td><td>{fmt(c?.calibration_gap_pct,1)}%</td></tr>)}</tbody></table></div><div><h3>ĐỐI CHIẾU PHIÊN × CONFIDENCE</h3><table><thead><tr><th>SESSION</th><th>CONFIDENCE</th><th>COUNT</th><th>WIN RATE</th></tr></thead><tbody>{compare.length ? compare.map((c, i) => <tr key={i}><td>{c.session}</td><td>{c.confidence}</td><td>{c.count}</td><td>{fmt(c.win_rate_pct,1)}%</td></tr>) : <tr><td colSpan={4}>0 evaluated — chưa đủ horizon 300s hoặc chưa có tín hiệu đủ điều kiện.</td></tr>}</tbody></table></div></div>
      </div>}
      {view === "ledger" && <div className="ledger-view">
        <div className="ledger-toolbar"><button className="ledger-refresh" onClick={refresh}>LÀM MỚI</button><select value={filter} onChange={e => setFilter(e.target.value)}><option>ALL</option><option>OPEN</option><option>EVALUATED</option><option>BUY</option><option>SELL</option><option>HOLD</option><option>WIN</option><option>LOSS</option><option>FLAT</option></select><h3>SIGNAL LEDGER</h3></div>
        <div className="table-wrap"><table><thead><tr><th>TIME</th><th>SIGNAL</th><th>STATUS</th><th>ENTRY</th><th>EXIT</th><th>P&L</th><th>OUTCOME</th><th>HORIZON / REMAINING</th><th>SESSION</th><th>QUALITY</th></tr></thead><tbody>{rows.length ? rows.map(r => {
          const remaining = r.status === "OPEN" ? Math.max(0, r.horizon_sec - (Date.now() - Date.parse(r.created_at)) / 1000) : 0;
          return <tr key={r.id}><td>{new Date(r.created_at).toLocaleString("vi-VN")}</td><td><span className={`signal-badge ${badge(r.signal)}`}>{r.signal}</span></td><td>{r.status}</td><td>{fmt(r.entry_ref)}</td><td>{fmt(r.exit_ref)}</td><td>{fmt(r.pnl_pct,3)}%</td><td>{r.outcome ?? "—"}</td><td>{r.horizon_sec}s / {r.status === "OPEN" ? `${Math.ceil(remaining)}s` : "0s"}</td><td>{r.session_utc}</td><td>{r.source_quality}</td></tr>;
        }) : <tr><td colSpan={10}>0 ledger rows — chưa có tín hiệu BUY/SELL đủ điều kiện hoặc chưa đủ horizon 300s.</td></tr>}</tbody></table></div>
      </div>}
      {view === "audit" && <div className="audit-view view-scroll"><div className="audit-grid">
        <article><h2>NGUỒN SPOT & CANDLE</h2><p><strong>GoldAPI XAU:</strong> nguồn spot hiện tại XAU/USD khi API trả giá hợp lệ.</p><p><strong>Yahoo GC=F proxy:</strong> nến proxy vàng tương lai, không phải spot trực tiếp.</p><p><strong>Feed state:</strong> LIVE_FEED / DELAYED / DEGRADED. REAL_CANDLE / RESAMPLED / LOCAL_POINTS được tách rõ.</p></article>
        <article><h2>ĐỘ PHỦ NẾN</h2><p>12 khung: 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 1d, 1w, 1mo, 1y. Candle hợp lệ phải có giá &gt; 0 và mọi OHLC hữu hạn. Giá 0, null hoặc NaN bị loại trước sparkline/chart.</p><p>Khung thiếu được resample từ nguồn 1m/1h/1w và gắn trạng thái RESAMPLED; fallback cache chỉ dùng khi upstream không trả candle.</p></article>
        <article><h2>ALIGNMENT / ATR / POSITION SIZING</h2><p><strong>Alignment:</strong> đồng thuận 12 khung theo 3 nhóm ngắn/trung/dài.</p><p><strong>ATR:</strong> trung bình (high − low) của candle hợp lệ.</p><p><strong>Lot:</strong> risk dollar / (SL distance × contract size), quy đổi Cent/STP khi cấu hình.</p></article>
        <article><h2>HORIZON & EMPTY STATE</h2><p>Signal OPEN cần tối thiểu 300s trước khi evaluate. Khi chưa đủ horizon, ledger/compare hiển thị empty state rõ ràng thay vì suy ra kết quả.</p><p>Chart không đủ dữ liệu hợp lệ hiển thị “CHƯA ĐỦ HORIZON 300s”.</p></article>
        <article className="audit-disclaimer"><h2>CẢNH BÁO RỦI RO TÀI CHÍNH</h2><p>Giao dịch XAUUSD có thể mất vốn. Signal/lot chỉ là hỗ trợ đánh giá, không bảo đảm lợi nhuận; tự xác nhận rủi ro trước khi đặt lệnh.</p></article>
      </div></div>}
      <p className="disclaimer">{signal?.disclaimer ?? "Cảnh báo rủi ro tài chính: giao dịch có thể mất vốn."}</p>
    </section>
  );
}
