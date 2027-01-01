import { RealtimeMatrixTab } from "./components/RealtimeMatrixTab";

export default function App() {
 const refresh=()=>window.dispatchEvent(new Event("aurora-refresh"));
  return (
    <div className="lab-shell">
      <nav className="topbar">
        <div className="project-name">AURORA-FX AI <span>PAPER / RESEARCH ONLY</span></div>
        <div className="topnav"><a href="#matrix">Matrix</a><a href="#signals">Signals</a><a href="#ledger">Ledger</a><a href="#docs">Audit / Docs</a></div>
        <div className="top-actions"><span>30s polling</span><button onClick={refresh}>LÀM MỚI</button></div>
      </nav>
      <header className="lab-header">
        <div>
          <h1>AURORA-FX AI | Ma trận XAUUSD real-time</h1>
          <p className="muted">Quan sát học thuật dữ liệu vàng thế giới đa khung; không phải khuyến nghị đầu tư hay tín hiệu giao dịch.</p>
        </div>
      </header>
      <main>
        <RealtimeMatrixTab />
      </main>
      <footer className="academic-footer">
        Chỉ phục vụ nghiên cứu học thuật trên dữ liệu lịch sử và quan sát real-time. Không phải khuyến nghị đầu tư, tín hiệu mua/bán, entry, exit hoặc target.
      </footer>
    </div>
  );
}
