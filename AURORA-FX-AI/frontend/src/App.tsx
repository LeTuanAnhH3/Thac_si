import { useEffect, useState } from "react";

interface Summary {
  asset: string;
  mode: string;
  modules: string[];
  counts: { datasets: number; experiments: number; research_notes: number };
  disclaimer: string;
}
interface Dataset {
  id: number; name: string; asset: string; timeframe: string;
  source_name: string | null; license_note: string | null; rows_count: number; created_at: string;
}
interface Experiment {
  id: number; name: string; objective: string; model_name: string | null;
  dataset_id: number | null; parameters_json: string | null; metrics_json: string | null;
  status: string; created_at: string;
}
interface ResearchNote {
  id: number; title: string; body: string; created_at: string;
}
interface ArtifactObj {
  key: string; size: number; uploaded: string;
}

const MODULE_LABELS: Record<string, string> = {
  research_dashboard: "Research Dashboard",
  market_data: "Market Data (XAUUSD)",
  ai_laboratory: "AI Laboratory",
  explainable_ai: "Explainable AI",
  risk_analytics: "Risk Analytics",
  anomaly_detection: "Anomaly Detection",
  model_evaluation: "Model Evaluation",
  research_center: "Research Center",
};

export function App() {
  const [activeTab, setActiveTab] = useState("research_dashboard");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [notes, setNotes] = useState<ResearchNote[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactObj[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [artifactPreview, setArtifactPreview] = useState<string>("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function loadAll() {
    setError("");
    try {
      const [sRes, dRes, eRes, nRes, aRes] = await Promise.all([
        fetch("/api/research/summary"),
        fetch("/api/datasets"),
        fetch("/api/experiments"),
        fetch("/api/research-notes"),
        fetch("/api/artifacts"),
      ]);
      if (!sRes.ok || !dRes.ok || !eRes.ok || !nRes.ok || !aRes.ok) {
        throw new Error("Failed to load one or more API endpoints");
      }
      const [s, d, e, n, a] = await Promise.all([
        sRes.json(), dRes.json(), eRes.json(), nRes.json(), aRes.json(),
      ]);
      setSummary(s);
      setDatasets(d.datasets ?? []);
      setExperiments(e.experiments ?? []);
      setNotes(n.research_notes ?? []);
      setArtifacts(a.objects ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    }
  }

  async function viewArtifact(key: string) {
    setSelectedKey(key);
    setArtifactPreview("Loading...");
    try {
      const res = await fetch("/api/artifacts/" + key.split("/").map(encodeURIComponent).join("/"));
      const text = await res.text();
      try {
        setArtifactPreview(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setArtifactPreview(text);
      }
    } catch {
      setArtifactPreview("Failed to fetch artifact.");
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/research-notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: title.trim(), body: body.trim() }),
      });
      if (!res.ok) throw new Error("Failed to save note");
      setTitle("");
      setBody("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const modules = summary?.modules ?? Object.keys(MODULE_LABELS);

  return (
    <div className="lab-shell">
      <header className="lab-header">
        <div>
          <h1>AURORA-FX AI | Research Lab</h1>
          <p className="muted">{summary?.disclaimer ?? "Research output only; not investment advice or a live trading signal."}</p>
        </div>
        <button className="btn" onClick={loadAll}>Refresh D1 &amp; R2</button>
      </header>

      {error && <div className="alert">{error}</div>}

      <section className="kpi-grid">
        <div className="card"><span>Asset / Mode</span><strong>{summary?.asset ?? "XAUUSD"} · {summary?.mode ?? "historical_research"}</strong></div>
        <div className="card"><span>Datasets (D1)</span><strong>{summary?.counts.datasets ?? datasets.length}</strong></div>
        <div className="card"><span>Experiments (D1)</span><strong>{summary?.counts.experiments ?? experiments.length}</strong></div>
        <div className="card"><span>Notes / R2 Objects</span><strong>{(summary?.counts.research_notes ?? notes.length)} / {artifacts.length}</strong></div>
      </section>

      <nav id="modules" className="tabs">
        {modules.map((m) => (
          <button key={m} className={activeTab === m ? "tab active" : "tab"} onClick={() => setActiveTab(m)}>
            {MODULE_LABELS[m] ?? m}
          </button>
        ))}
      </nav>

      <main className="grid-2">
        <section className="panel">
          <h2>Datasets (D1)</h2>
          <table>
            <thead><tr><th>Name</th><th>TF</th><th>Rows</th><th>Source</th></tr></thead>
            <tbody>
              {datasets.map((d) => (
                <tr key={d.id}><td>{d.name}</td><td>{d.timeframe}</td><td>{d.rows_count.toLocaleString()}</td><td>{d.source_name ?? "-"}</td></tr>
              ))}
            </tbody>
          </table>

          <h2 className="mt">Experiments (D1)</h2>
          <table>
            <thead><tr><th>Name</th><th>Model</th><th>Metrics</th><th>Status</th></tr></thead>
            <tbody>
              {experiments.map((ex) => (
                <tr key={ex.id}><td>{ex.name}</td><td>{ex.model_name ?? "-"}</td><td className="mono">{ex.metrics_json ?? "-"}</td><td>{ex.status}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>R2 Artifacts</h2>
          <ul className="list">
            {artifacts.map((obj) => (
              <li key={obj.key}>
                <button className="link-btn" onClick={() => viewArtifact(obj.key)}>{obj.key}</button>
                <span className="muted">{obj.size} B</span>
              </li>
            ))}
          </ul>
          {selectedKey && (
            <div className="preview">
              <div className="mono small">{selectedKey}</div>
              <pre>{artifactPreview}</pre>
            </div>
          )}

          <h2 className="mt">Research Notes (D1)</h2>
          <form onSubmit={handleAddNote} className="note-form">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Note title" required />
            <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Observation or checklist..." rows={3} required />
            <button className="btn" type="submit" disabled={saving}>{saving ? "Saving..." : "Save Note"}</button>
          </form>
          <ul className="notes">
            {notes.map((n) => (
              <li key={n.id}><strong>{n.title}</strong><p>{n.body}</p></li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
export default App;
