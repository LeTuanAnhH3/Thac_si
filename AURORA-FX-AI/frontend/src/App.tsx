import { useEffect, useState } from 'react';
import { Activity, BarChart3, BrainCircuit, Database, Gauge, ShieldCheck } from 'lucide-react';

type Health = { status: string; service: string; version: string };
const API = import.meta.env.VITE_API_BASE ?? '';

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch(`${API}/api/health`).then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }).then(setHealth).catch(() => setError('Chưa kết nối được API. Hãy chạy Cloudflare Worker hoặc kiểm tra cấu hình.'));
  }, []);

  const modules = [
    { icon: BarChart3, title: 'Market Data', desc: 'Quản lý dữ liệu lịch sử OHLC và kiểm tra chất lượng dữ liệu.' },
    { icon: Activity, title: 'Regime Analysis', desc: 'Nghiên cứu các trạng thái xu hướng, đi ngang và biến động.' },
    { icon: BrainCircuit, title: 'AI Laboratory', desc: 'Huấn luyện, so sánh và đánh giá các mô hình học máy.' },
    { icon: Gauge, title: 'Volatility Analytics', desc: 'Phân tích phân phối lợi suất và mức độ biến động lịch sử.' },
    { icon: ShieldCheck, title: 'Anomaly Detection', desc: 'Phát hiện quan sát bất thường trong dữ liệu lịch sử.' },
    { icon: Database, title: 'Research Repository', desc: 'Lưu phiên bản dữ liệu, thí nghiệm và kết quả nghiên cứu.' },
  ];
  return <main className="shell">
    <header className="topbar"><div className="brand"><div className="brandmark">A</div><div><b>AURORA-FX AI</b><small>FINANCIAL DATA SCIENCE · RESEARCH LAB</small></div></div><span className="status"><i /> OFFLINE RESEARCH</span></header>
    <section className="hero"><div className="eyebrow">MASTER'S RESEARCH PROJECT · 2027</div><h1>Understand the market<br/><em>through data and AI.</em></h1><p>Hybrid Explainable AI Framework for Gold Market Regime Classification, Volatility Analysis and Anomaly Detection.</p><div className="hero-actions"><a href="#modules">Explore research modules</a><span>Historical XAUUSD data · No live execution</span></div></section>
    <section className="overview"><div><small>PLATFORM STATUS</small><strong>{health?.status === 'ok' ? 'API CONNECTED' : 'API NOT CONNECTED'}</strong><p>{health ? `${health.service} · v${health.version}` : error || 'Checking API…'}</p></div><div><small>RESEARCH ASSET</small><strong>XAUUSD</strong><p>Historical gold-market observations</p></div><div><small>RESEARCH MODE</small><strong>EXPLORATORY</strong><p>Offline analysis and model evaluation</p></div></section>
    <section id="modules" className="section"><div className="section-head"><div><div className="eyebrow">WORKSPACE</div><h2>Research modules</h2></div><span>01 — 06</span></div><div className="grid">{modules.map(({icon: Icon,title,desc},i)=><article className="module" key={title}><div className="module-top"><Icon size={21}/><span>0{i+1}</span></div><h3>{title}</h3><p>{desc}</p><div className="line"/></article>)}</div></section>
    <footer><span>AURORA-FX AI</span><span>Academic prototype · Historical-data research only</span></footer>
  </main>;
}
