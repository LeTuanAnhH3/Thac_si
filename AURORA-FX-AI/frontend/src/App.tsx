import { VI_LABELS } from "./i18n";
import { useEffect, useMemo, useState } from "react";

interface Summary {
  asset: string;
  mode: string;
  modules: string[];
  counts: { datasets: number; experiments: number; research_notes: number };
  disclaimer: string;
}

interface DatasetRow {
  id: number;
  name: string;
  asset: string;
  timeframe: string;
  source_name: string | null;
  license_note: string | null;
  rows_count: number;
  created_at: string;
}

interface ExperimentRow {
  id: number;
  name: string;
  objective: string;
  model_name: string | null;
  dataset_id: number | null;
  parameters_json: string | null;
  metrics_json: string | null;
  status: string;
  created_at: string;
}

interface ResearchNote {
  id: number;
  title: string;
  body: string;
  created_at: string;
}

interface ArtifactObject {
  key: string;
  size: number;
  uploaded: string;
}

const TABS = [
  { id: "research_dashboard", label: VI_LABELS.tabs.dashboard },
  { id: "market_data", label: VI_LABELS.tabs.marketData },
  { id: "ai_laboratory", label: VI_LABELS.tabs.aiLab },
  { id: "explainable_ai", label: VI_LABELS.tabs.xai },
  { id: "risk_analytics", label: VI_LABELS.tabs.risk },
  { id: "anomaly_detection", label: VI_LABELS.tabs.anomaly },
  { id: "model_evaluation", label: VI_LABELS.tabs.evaluation },
  { id: "research_center", label: VI_LABELS.tabs.center },
] as const;

type TabId = (typeof TABS)[number]["id"];

function parseMetrics(raw: string | null): [string, string][] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed).map(([k, v]) => [k, String(v)]);
  } catch {
    return [["raw", raw]];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("research_dashboard");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [datasets, setDatasets] = useState<DatasetRow[]>([]);
  const [experiments, setExperiments] = useState<ExperimentRow[]>([]);
  const [notes, setNotes] = useState<ResearchNote[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactObject[]>([]);
  const [selectedArtifact, setSelectedArtifact] = useState<string | null>(null);
  const [artifactContent, setArtifactContent] = useState<string>("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setStatusMsg(null);
    try {
      const [sumRes, dsRes, expRes, noteRes, artRes] = await Promise.all([
        fetch("/api/research/summary"),
        fetch("/api/datasets"),
        fetch("/api/experiments"),
        fetch("/api/research-notes"),
        fetch("/api/artifacts"),
      ]);
      const [sumData, dsData, expData, noteData, artData] = await Promise.all([
        sumRes.json(),
        dsRes.json(),
        expRes.json(),
        noteRes.json(),
        artRes.json(),
      ]);
      setSummary(sumData);
      setDatasets(dsData.datasets ?? []);
      setExperiments(expData.experiments ?? []);
      setNotes(noteData.research_notes ?? []);
      setArtifacts(artData.objects ?? []);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to load research data");
    } finally {
      setLoading(false);
    }
  }

  async function viewArtifact(key: string) {
    setSelectedArtifact(key);
    setArtifactContent("Loading...");
    try {
      const res = await fetch(`/api/artifacts/${encodeURIComponent(key)}`);
      const text = await res.text();
      try {
        setArtifactContent(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setArtifactContent(text);
      }
    } catch {
      setArtifactContent("Failed to read artifact");
    }
  }

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteTitle.trim() || !noteBody.trim()) return;
    const res = await fetch("/api/research-notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: noteTitle.trim(), body: noteBody.trim() }),
    });
    if (res.ok) {
      setNoteTitle("");
      setNoteBody("");
      await loadAll();
    } else {
      setStatusMsg("Failed to save note");
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredExperiments = useMemo(() => {
    if (activeTab === "anomaly_detection") {
      return experiments.filter((e) => e.objective.includes("anomaly"));
    }
    if (activeTab === "explainable_ai") {
      return experiments.filter((e) => (e.model_name ?? "").toLowerCase().includes("shap"));
    }
    if (activeTab === "ai_laboratory" || activeTab === "model_evaluation") {
      return experiments.filter((e) => e.objective.includes("regime") || e.objective.includes("classification"));
    }
    return experiments;
  }, [activeTab, experiments]);

  const showDatasets =
    activeTab === "research_dashboard" || activeTab === "market_data" || activeTab === "risk_analytics";
  const showExperiments = activeTab !== "market_data" && activeTab !== "research_center";
  const showArtifacts =
    activeTab === "research_dashboard" || activeTab === "model_evaluation" || activeTab === "research_center";
  const showNotes =
    activeTab === "research_dashboard" || activeTab === "research_center" || activeTab === "explainable_ai";

  return (
    <div className="lab-shell">
      <header className="lab-header">
        <div>
          <h1>{VI_LABELS.brandTitle}</h1>
          <p className="muted">
            {VI_LABELS.disclaimer}
          </p>
        </div>
        <button type="button" onClick={() => void loadAll()} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh D1 & R2"}
        </button>
      </header>

      {statusMsg && <div className="card small">{statusMsg}</div>}

      <section className="kpi-grid">
        <div className="card">
          <div className="muted small">{VI_LABELS.assetMode}</div>
          <div className="mono">
            {summary?.asset ?? "XAUUSD"} · {summary?.mode === "historical_research" ? VI_LABELS.modeValue : (summary?.mode ?? VI_LABELS.modeValue)}
          </div>
        </div>
        <div className="card">
          <div className="muted small">{VI_LABELS.datasetsD1}</div>
          <strong>{summary?.counts.datasets ?? datasets.length}</strong>
        </div>
        <div className="card">
          <div className="muted small">{VI_LABELS.experimentsD1}</div>
          <strong>{summary?.counts.experiments ?? experiments.length}</strong>
        </div>
        <div className="card">
          <div className="muted small">{VI_LABELS.notesR2}</div>
          <strong>
            {summary?.counts.research_notes ?? notes.length} / {artifacts.length}
          </strong>
        </div>
      </section>

      <nav className="tab-bar" aria-label="Research modules">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={activeTab === t.id ? "tab active" : "tab"}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main className="grid-2">
        <div className="stack">
          {showDatasets && (
            <section className="panel">
              <h2>{VI_LABELS.datasetsD1}</h2>
              <div className="table-wrap">
                <table>
                  <colgroup>
                    <col style={{ width: "36%" }} />
                    <col style={{ width: "12%" }} />
                    <col style={{ width: "16%" }} />
                    <col style={{ width: "36%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>{VI_LABELS.columns.name}</th>
                      <th>TF</th>
                      <th>{VI_LABELS.columns.rows}</th>
                      <th>{VI_LABELS.columns.source}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datasets.map((d) => (
                      <tr key={d.id}>
                        <td className="mono nowrap-cell">{d.name}</td>
                        <td>{d.timeframe}</td>
                        <td>{d.rows_count.toLocaleString()}</td>
                        <td>{d.source_name ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {showExperiments && (
            <section className="panel">
              <h2>{VI_LABELS.experimentsD1}</h2>
              <div className="table-wrap">
                <table>
                  <colgroup>
                    <col style={{ width: "26%" }} />
                    <col style={{ width: "20%" }} />
                    <col style={{ width: "38%" }} />
                    <col style={{ width: "16%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>{VI_LABELS.columns.name}</th>
                      <th>Model</th>
                      <th>Metrics</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExperiments.map((e) => (
                      <tr key={e.id}>
                        <td>{e.name}</td>
                        <td className="mono">{e.model_name ?? "—"}</td>
                        <td>
                          <div className="metric-badges">
                            {parseMetrics(e.metrics_json).map(([k, v]) => (
                              <span key={k} className="metric-badge">
                                {k}: {v}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>{e.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <div className="stack">
          {showArtifacts && (
            <section className="panel">
              <h2>{VI_LABELS.artifactsTitle}</h2>
              <ul className="artifact-list">
                {artifacts.map((a) => (
                  <li key={a.key}>
                    <button
                      type="button"
                      className={selectedArtifact === a.key ? "link-btn active" : "link-btn"}
                      onClick={() => void viewArtifact(a.key)}
                    >
                      {a.key}
                    </button>
                    <span className="muted small mono">{a.size} B</span>
                  </li>
                ))}
              </ul>
              {selectedArtifact && (
                <div className="artifact-preview">
                  <div className="muted small mono">{selectedArtifact}</div>
                  <pre>{artifactContent}</pre>
                </div>
              )}
            </section>
          )}

          {showNotes && (
            <section className="panel">
              <h2>{VI_LABELS.notes.heading}</h2>
              <form onSubmit={(e) => void handleSaveNote(e)} className="note-form">
                <input
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder={VI_LABELS.notes.titlePlaceholder}
                />
                <textarea
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder={VI_LABELS.notes.bodyPlaceholder}
                  rows={3}
                />
                <button type="submit">Save Note</button>
              </form>
              <ul className="note-list">
                {notes.map((n) => (
                  <li key={n.id}>
                    <strong>{n.title}</strong>
                    <p className="muted small">{n.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
