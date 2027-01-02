import { RealtimeMatrixTab } from "./components/RealtimeMatrixTab";
import { ChartAnalystDrawer } from "./components/ChartAnalystDrawer";
import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";

const refresh = () => window.dispatchEvent(new Event("aurora-refresh"));
const tabs = [
  ["matrix", "Matrix"],
  ["signals", "Signals"],
  ["ledger", "Ledger"],
  ["audit", "Audit / Docs"],
] as const;

class ErrorBoundary extends Component<{children: ReactNode},{error:string|null}> {
  state={error:null as string|null};
  static getDerivedStateFromError(error:Error){return{error:error?.message||"Unknown runtime error"}}
  componentDidCatch(error:Error,info:ErrorInfo){console.error("AURORA runtime crash",error,info)}
  render(){if(this.state.error)return <div className="runtime-fallback"><h1>AURORA-FX AI gặp lỗi runtime</h1><p>{this.state.error}</p><button onClick={()=>window.location.reload()}>TẢI LẠI TRANG</button><pre>{this.state.error}</pre></div>;return this.props.children}
}

function App() {
  const [live, setLive] = useState<any>(null);
  const [liveError, setLiveError] = useState(false);
  const [riskConfig, setRiskConfig] = useState<any>(null);
  const [analystOpen,setAnalystOpen]=useState(false);
  const lastLive=useRef<any>(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const controller=new AbortController();
      const timeout=window.setTimeout(()=>controller.abort(),20000);
      try {
        const r = await fetch("/api/live/snapshot",{signal:controller.signal});
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (active && data && typeof data==="object") { lastLive.current=data; setLive(data); setLiveError(false); }
      } catch {
        if (active) setLiveError(!lastLive.current);
      } finally {
        window.clearTimeout(timeout);
      }

    };
    const loadRisk=async()=>{try{const r=await fetch("/api/risk/config",{signal:AbortSignal.timeout(10000)});if(r.ok)setRiskConfig(await r.json())}catch{}};
    void load();void loadRisk();
    const timer = window.setInterval(() => void load(), 5000);
    const refresh = () => void load();
    window.addEventListener("aurora-refresh", refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("aurora-refresh", refresh); };
  }, []);
  return (
    <div className="lab-shell">
      <nav className="topbar">
        <div className="project-name">AURORA-FX AI <span>TRADING DESK</span></div>
        <div className="topnav">{tabs.map(([hash, label]) => <a key={hash} href={`#/${hash}`}>{label}</a>)}</div>
        <div className="top-actions"><span>30s polling</span><button onClick={()=>setAnalystOpen(v=>!v)}>CHART ANALYST</button><button onClick={refresh}>LÀM MỚI</button></div>
      </nav>
      <main className="main-shell"><RealtimeMatrixTab live={live} liveError={liveError} riskConfig={riskConfig} onRiskSaved={(r:any)=>setRiskConfig(r)} /></main>
      {analystOpen&&<ChartAnalystDrawer live={live} onClose={()=>setAnalystOpen(false)}/>}
    </div>
  );
}

export default function AuroraApp(){return <ErrorBoundary><App/></ErrorBoundary>}
