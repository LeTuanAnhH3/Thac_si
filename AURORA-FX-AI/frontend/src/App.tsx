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
  version: number;
  checksum_sha256: string | null;
  timezone: string;
  start_at: string | null;
  end_at: string | null;
  quality_status: string;
  quality_report_key: string | null;
  source_artifact_key: string | null;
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

interface ResearchRun {
  id: number;
  run_id: string;
  name: string;
  dataset_id: number | null;
  dataset_version: number | null;
  code_commit: string | null;
  code_version: string | null;
  config_json: string;
  seed: number | null;
  split_json: string;
  status: string;
  artifact_key: string | null;
  metrics_json: string | null;
  created_at: string;
  completed_at: string | null;
}

interface ModelRow {
  id: number;
  model_key: string;
  name: string;
  version: string;
  framework: string | null;
  status: string;
  config_json: string;
  artifact_key: string | null;
  created_at: string;
}

interface ModelEvaluation {
  id: number;
  model_id: number;
  run_id: string | null;
  metrics_json: string;
  baseline_model_id: number | null;
  alert_json: string;
  created_at: string;
}

interface AnomalyFeedback {
  id: number;
  dataset_id: number | null;
  run_id: string | null;
  timestamp: string;
  anomaly_score: number | null;
  label: string;
  notes: string | null;
  created_at: string;
}

interface AiJob {
  id: number;
  job_id: string;
  pipeline: string;
  input_key: string | null;
  output_key: string | null;
  config_json: string;
  status: string;
  attempts: number;
  error: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

const TABS = [
  { id: "research_dashboard", label: VI_LABELS.tabs.dashboard },
  { id: "realtime_market", label: VI_LABELS.tabs.realtime },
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
    const entries: [string, string][] = [];
    const visit = (value: unknown, path: string) => {
      if (value !== null && typeof value === "object" && !Array.isArray(value)) {
        Object.entries(value as Record<string, unknown>).forEach(([key, nested]) =>
          visit(nested, path ? `${path}.${key}` : key),
        );
      } else {
        entries.push([path, Array.isArray(value) ? JSON.stringify(value) : String(value)]);
      }
    };
    Object.entries(parsed).forEach(([key, value]) => visit(value, key));
    return entries;
  } catch {
    return [["raw", raw]];
  }
}

const ARTIFACT_KEYWORDS: Record<TabId, string[]> = {
  research_dashboard: [],
  realtime_market: ["realtime", "xau", "gold", "gc=f"],
  market_data: ["data", "market", "xau", "csv"],
  ai_laboratory: ["experiment", "comparison", "walkforward", "model", "benchmark"],
  explainable_ai: ["shap", "xai", "explain", "feature"],
  risk_analytics: ["risk", "volatility"],
  anomaly_detection: ["anomaly", "isoforest", "tail", "outlier"],
  model_evaluation: ["evaluation", "comparison", "walkforward", "model", "benchmark"],
  research_center: [],
};

function matchesArtifact(key: string, tab: TabId): boolean {
  const normalized = key.toLowerCase();
  return ARTIFACT_KEYWORDS[tab].some((keyword) => normalized.includes(keyword));
}

function JsonNode({ value, name }: { value: unknown; name?: string }) {
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return (
      <details open>
        <summary>{name ?? "root"} ({entries.length})</summary>
        <div style={{ paddingLeft: 16 }}>
          {entries.map(([key, nested]) => <JsonNode key={key} name={key} value={nested} />)}
        </div>
      </details>
    );
  }
  return <div className="mono">{name ? `${name}: ` : ""}{String(value)}</div>;
}

function parseCsvRows(text: string): string[][] {
  return text.trim().split(/\r?\n/).slice(0, 101).map((line) => line.split(",").map((v) => v.trim()));
}

function CsvChart({ rows }: { rows: string[][] }) {
  if (rows.length < 2) return null;
  const headers = rows[0];
  const numeric = headers.map((_, index) => rows.slice(1).every((row) => row[index] === "" || Number.isFinite(Number(row[index]))));
  const seriesIndex = numeric.findIndex((ok, index) => index > 0 && ok);
  if (seriesIndex < 0) return null;
  const values = rows.slice(1).map((row) => Number(row[seriesIndex])).filter(Number.isFinite);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 560},${120 - ((v - min) / range) * 100}`).join(" ");
  return <svg viewBox="0 0 560 140" className="artifact-chart" aria-label={`${headers[seriesIndex]} chart`}><polyline fill="none" stroke="#60a5fa" strokeWidth="2" points={points} /></svg>;
}

function RealtimeMarket() {
  const [timeframe, setTimeframe] = useState("minute");
  const [data, setData] = useState<{ current_price: number | null; current_source: string; chart_source: string; updated_at: string | null; candles: Array<{ timestamp: number; close: number }> }>({ current_price: null, current_source: "unavailable", chart_source: "unavailable", updated_at: null, candles: [] });
  const [localPoints, setLocalPoints] = useState<number[]>([]);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/realtime/xauusd?timeframe=${timeframe}`);
        const next = await response.json() as typeof data;
        if (!active) return;
        setData(next);
        if (typeof next.current_price === "number") {
          setLocalPoints((points) => [...points.slice(-400), next.current_price as number]);
        }
      } catch {
        if (active) setData((d) => ({ ...d, current_source: "unavailable", chart_source: "unavailable" }));
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [timeframe]);
  const closes = data.candles.length ? data.candles.map((c) => c.close) : localPoints;
  const first = closes[0] ?? data.current_price ?? 0;
  const last = closes[closes.length - 1] ?? data.current_price ?? 0;
  const change = first ? ((last - first) / first) * 100 : 0;
  const range = closes.length ? Math.max(...closes) - Math.min(...closes) : 0;
  const mean = closes.length ? closes.reduce((a, b) => a + b, 0) / closes.length : 0;
  const variance = closes.length ? closes.reduce((sum, v) => sum + (v - mean) ** 2, 0) / closes.length : 0;
  const trend = change > 0.05 ? VI_LABELS.trendUp : change < -0.05 ? VI_LABELS.trendDown : VI_LABELS.trendFlat;
  const hour = new Date().getUTCHours();
  const session = hour < 8 ? VI_LABELS.sessionAsia : hour < 13 ? VI_LABELS.sessionLondon : hour < 17 ? VI_LABELS.sessionOverlap : hour < 21 ? VI_LABELS.sessionNewYork : VI_LABELS.sessionAfterHours;
  const points = closes.map((v, i) => `${(i / Math.max(1, closes.length - 1)) * 560},${120 - ((v - Math.min(...closes)) / (Math.max(...closes) - Math.min(...closes) || 1)) * 100}`).join(" ");
  return (
    <section className="panel">
      <h2>{VI_LABELS.realtimeTitle}</h2>
      <p className="muted small">{VI_LABELS.realtimeDisclaimer}</p>
      <div className="tab-bar">
        {[["minute","1m"],["hour","1h"],["day","1d"],["month","1mo"],["year","1y"]].map(([id,label]) => <button key={id} type="button" className={timeframe === id ? "tab active" : "tab"} onClick={() => setTimeframe(id)}>{label}</button>)}
      </div>
      <div className="kpi-grid">
        <div className="card"><div className="muted small">{VI_LABELS.currentPrice}</div><strong>{data.current_price?.toFixed(2) ?? "—"} USD</strong><div className="muted small">{VI_LABELS.currentSource}: {data.current_source}</div></div>
        <div className="card"><div className="muted small">{VI_LABELS.session}</div><strong>{session}</strong><div className="muted small">UTC {hour}:00</div></div>
        <div className="card"><div className="muted small">{VI_LABELS.descriptiveTrend}</div><strong>{trend}</strong><div className="muted small">{change.toFixed(3)}%</div></div>
        <div className="card"><div className="muted small">{VI_LABELS.amplitude}</div><strong>{range.toFixed(2)}</strong><div className="muted small">{VI_LABELS.volatility}: {Math.sqrt(variance).toFixed(2)}</div></div>
      </div>
      <div className="muted small">{VI_LABELS.chartSource}: {data.chart_source}</div>
      {closes.length ? <svg viewBox="0 0 560 140" className="artifact-chart" aria-label="Realtime XAU chart"><polyline fill="none" stroke="#55dcff" strokeWidth="2" points={points} /></svg> : <div className="muted small">{VI_LABELS.noChart}</div>}
    </section>
  );
}

function WalkForwardDetail({ value }: { value: unknown }) {
  const report = value as { overall?: Record<string, unknown>; folds?: Array<Record<string, unknown>> };
  const folds = report.folds ?? [];
  const lr = folds.map((f) => Number(f.lr_acc)).filter(Number.isFinite);
  const rf = folds.map((f) => Number(f.rf_acc)).filter(Number.isFinite);
  const points = (values: number[]) => values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 560},${120 - v * 100}`).join(" ");
  return (
    <div>
      <h3>{VI_LABELS.walkForwardOverall}</h3>
      <pre>{JSON.stringify(report.overall ?? {}, null, 2)}</pre>
      <svg viewBox="0 0 560 140" className="artifact-chart" aria-label="Walk-forward accuracy chart">
        {lr.length > 0 && <polyline fill="none" stroke="#60a5fa" strokeWidth="2" points={points(lr)} />}
        {rf.length > 0 && <polyline fill="none" stroke="#f59e0b" strokeWidth="2" points={points(rf)} />}
      </svg>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Fold</th><th>Train</th><th>Test</th><th>LR accuracy</th><th>RF accuracy</th><th>Anomaly rate</th></tr></thead>
          <tbody>{folds.map((f, i) => <tr key={i}><td>{i + 1}</td><td>{String(f.train_rows ?? "—")}</td><td>{String(f.test_rows ?? "—")}</td><td>{String(f.lr_acc ?? "—")}</td><td>{String(f.rf_acc ?? "—")}</td><td>{String(f.anom_rate ?? "—")}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

function ShapDetail({ value }: { value: unknown }) {
  const report = value as { summary?: Record<string, number>; contributions?: Array<{ row: number; prediction: number; features: Record<string, { value: number; shap: number }> }> };
  const summary = report.summary ?? {};
  const contributions = report.contributions ?? [];
  return (
    <div>
      <h3>{VI_LABELS.shapSummary}</h3>
      <div className="table-wrap"><table><thead><tr><th>Feature</th><th>Mean |SHAP|</th></tr></thead><tbody>{Object.entries(summary).map(([feature, value]) => <tr key={feature}><td>{feature}</td><td>{value}</td></tr>)}</tbody></table></div>
      <h3>{VI_LABELS.shapContributions}</h3>
      <div className="table-wrap"><table><thead><tr><th>Row</th><th>Prediction</th><th>Contributions</th></tr></thead><tbody>{contributions.slice(0, 20).map((c) => <tr key={c.row}><td>{c.row}</td><td>{c.prediction}</td><td>{Object.entries(c.features).map(([f, v]) => `${f}:${v.shap}`).join(", ")}</td></tr>)}</tbody></table></div>
    </div>
  );
}

function RiskDetail({ value }: { value: unknown }) {
  const report = value as { drawdown?: { max_drawdown?: number; latest_drawdown?: number }; volatility?: { rolling_20_latest?: number }; var?: { var_95?: number; var_99?: number }; expected_shortfall?: { es_95?: number; es_99?: number }; drawdown_series?: number[]; rolling_vol_series?: number[] };
  const dd = report.drawdown_series ?? [];
  const vol = report.rolling_vol_series ?? [];
  const points = (values: number[]) => values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 560},${120 - ((v - Math.min(...values)) / (Math.max(...values) - Math.min(...values) || 1)) * 100}`).join(" ");
  return (
    <div>
      <h3>{VI_LABELS.riskHistorical}</h3>
      <div className="metric-badges">
        <span className="metric-badge">Max drawdown: {report.drawdown?.max_drawdown ?? "—"}</span>
        <span className="metric-badge">Latest drawdown: {report.drawdown?.latest_drawdown ?? "—"}</span>
        <span className="metric-badge">Volatility 20: {report.volatility?.rolling_20_latest ?? "—"}</span>
        <span className="metric-badge">VaR 95: {report.var?.var_95 ?? "—"}</span>
        <span className="metric-badge">VaR 99: {report.var?.var_99 ?? "—"}</span>
        <span className="metric-badge">ES 95: {report.expected_shortfall?.es_95 ?? "—"}</span>
        <span className="metric-badge">ES 99: {report.expected_shortfall?.es_99 ?? "—"}</span>
      </div>
      {dd.length > 0 && <svg viewBox="0 0 560 140" className="artifact-chart" aria-label="Drawdown chart"><polyline fill="none" stroke="#ef4444" strokeWidth="2" points={points(dd)} /></svg>}
      {vol.length > 0 && <svg viewBox="0 0 560 140" className="artifact-chart" aria-label="Rolling volatility chart"><polyline fill="none" stroke="#60a5fa" strokeWidth="2" points={points(vol)} /></svg>}
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("research_dashboard");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [datasets, setDatasets] = useState<DatasetRow[]>([]);
  const [experiments, setExperiments] = useState<ExperimentRow[]>([]);
  const [notes, setNotes] = useState<ResearchNote[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactObject[]>([]);
  const [researchRuns, setResearchRuns] = useState<ResearchRun[]>([]);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [modelEvaluations, setModelEvaluations] = useState<ModelEvaluation[]>([]);
  const [anomalyFeedback, setAnomalyFeedback] = useState<AnomalyFeedback[]>([]);
  const [anomalyTimestamp, setAnomalyTimestamp] = useState("");
  const [anomalyScore, setAnomalyScore] = useState("");
  const [anomalyLabel, setAnomalyLabel] = useState("review");
  const [anomalyNotes, setAnomalyNotes] = useState("");
  const [jobs, setJobs] = useState<AiJob[]>([]);
  const [jobPipeline, setJobPipeline] = useState("compare");
  const [jobInputKey, setJobInputKey] = useState("");
  const [jobOutputKey, setJobOutputKey] = useState("experiments/model_comparison.json");
  const [selectedArtifact, setSelectedArtifact] = useState<string | null>(null);
  const [artifactContent, setArtifactContent] = useState<string>("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [datasetName, setDatasetName] = useState("");
  const [datasetTimeframe, setDatasetTimeframe] = useState("H1");
  const [datasetSource, setDatasetSource] = useState("");
  const [datasetLicense, setDatasetLicense] = useState("");
  const [datasetTimezone, setDatasetTimezone] = useState("UTC");
  const [datasetFile, setDatasetFile] = useState<File | null>(null);
  const [importingDataset, setImportingDataset] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  async function loadAll() {
    setLoading(true);
    setStatusMsg(null);
    try {
      const [sumRes, dsRes, expRes, noteRes, artRes, runRes, modelRes, evalRes, feedbackRes, jobRes] = await Promise.all([
        fetch("/api/research/summary"),
        fetch("/api/datasets"),
        fetch("/api/experiments"),
        fetch("/api/research-notes"),
        fetch("/api/artifacts"),
        fetch("/api/research-runs"),
        fetch("/api/models"),
        fetch("/api/model-evaluations"),
        fetch("/api/anomaly-feedback"),
        fetch("/api/jobs"),
      ]);
      const [sumData, dsData, expData, noteData, artData, runData, modelData, evalData, feedbackData, jobData] = await Promise.all([
        sumRes.json(),
        dsRes.json(),
        expRes.json(),
        noteRes.json(),
        artRes.json(),
        runRes.json(),
        modelRes.json(),
        evalRes.json(),
        feedbackRes.json(),
        jobRes.json(),
      ]);
      setSummary(sumData);
      setDatasets(dsData.datasets ?? []);
      setExperiments(expData.experiments ?? []);
      setNotes(noteData.research_notes ?? []);
      setArtifacts(artData.objects ?? []);
      setResearchRuns(runData.research_runs ?? []);
      setModels(modelData.models ?? []);
      setModelEvaluations(evalData.evaluations ?? []);
      setAnomalyFeedback(feedbackData.feedback ?? []);
      setJobs(jobData.jobs ?? []);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : VI_LABELS.failedLoad);
    } finally {
      setLoading(false);
    }
  }

  async function viewArtifact(key: string) {
    setSelectedArtifact(key);
    setArtifactContent(VI_LABELS.loadingArtifact);
    try {
      const res = await fetch(`/api/artifacts/${encodeURIComponent(key)}`);
      const text = await res.text();
      try {
        setArtifactContent(JSON.stringify(JSON.parse(text), null, 2));
      } catch {
        setArtifactContent(text);
      }
      const next = new URL(window.location.href);
      next.searchParams.set("artifact", key);
      window.history.replaceState({}, "", next);
    } catch {
      setArtifactContent(VI_LABELS.failedReadArtifact);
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
      setStatusMsg(VI_LABELS.failedSaveNote);
    }

  }

  async function handleImportDataset(e: React.FormEvent) {
    e.preventDefault();
    if (!datasetName.trim() || !datasetTimeframe.trim() || !datasetFile) return;
    setImportingDataset(true);
    setStatusMsg(null);
    try {
      const tempKey = `imports/${crypto.randomUUID()}/${datasetFile.name}`;
      const upload = await fetch(`/api/artifacts/${encodeURIComponent(tempKey)}`, {
        method: "PUT",
        headers: { "content-type": datasetFile.type || "text/csv" },
        body: datasetFile,
      });
      if (!upload.ok) throw new Error(VI_LABELS.failedUploadDataset);
      const register = await fetch("/api/datasets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: datasetName.trim(),
          asset: "XAUUSD",
          timeframe: datasetTimeframe.trim(),
          source_name: datasetSource.trim() || null,
          license_note: datasetLicense.trim() || null,
          timezone: datasetTimezone.trim() || "UTC",
          source_key: tempKey,
        }),
      });
      const data = await register.json() as { error?: string };
      if (!register.ok) throw new Error(data.error ?? VI_LABELS.failedImportDataset);
      setDatasetName("");
      setDatasetSource("");
      setDatasetLicense("");
      setDatasetFile(null);
      await loadAll();
      setStatusMsg(VI_LABELS.datasetImported);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : VI_LABELS.failedImportDataset);
    } finally {
      setImportingDataset(false);
    }

  }

  async function handleAnomalyFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!anomalyTimestamp.trim()) return;
    const res = await fetch("/api/anomaly-feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ timestamp: anomalyTimestamp.trim(), anomaly_score: anomalyScore ? Number(anomalyScore) : null, label: anomalyLabel, notes: anomalyNotes.trim() || null }),
    });
    if (res.ok) {
      setAnomalyTimestamp("");
      setAnomalyScore("");
      setAnomalyNotes("");
      await loadAll();
    } else {
      setStatusMsg(VI_LABELS.failedSaveFeedback);
    }

  }

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pipeline: jobPipeline, input_key: jobInputKey.trim() || null, output_key: jobOutputKey.trim() || null, config_json: {} }),
    });
    if (res.ok) {
      setJobInputKey("");
      await loadAll();
    } else {
      setStatusMsg(VI_LABELS.failedCreateJob);
    }
  }

  useEffect(() => {
    void loadAll();
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab") as TabId | null;
    const artifact = params.get("artifact");
    if (tab && TABS.some((t) => t.id === tab)) setActiveTab(tab);
    if (artifact) void viewArtifact(artifact);
  }, []);

  useEffect(() => {
    const next = new URL(window.location.href);
    next.searchParams.set("tab", activeTab);
    window.history.replaceState({}, "", next);
  }, [activeTab]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    const results: Array<{ label: string; kind: string; tab: TabId; key?: string }> = [];
    datasets.forEach((d) => { if (`${d.name} ${d.source_name ?? ""}`.toLowerCase().includes(query)) results.push({ label: d.name, kind: "dataset", tab: "market_data" }); });
    experiments.forEach((e) => { if (`${e.name} ${e.model_name ?? ""}`.toLowerCase().includes(query)) results.push({ label: e.name, kind: "experiment", tab: "model_evaluation" }); });
    artifacts.forEach((a) => { if (a.key.toLowerCase().includes(query)) results.push({ label: a.key, kind: "artifact", tab: "research_dashboard", key: a.key }); });
    notes.forEach((n) => { if (`${n.title} ${n.body}`.toLowerCase().includes(query)) results.push({ label: n.title, kind: "note", tab: "research_center" }); });
    researchRuns.forEach((r) => { if (`${r.name} ${r.run_id}`.toLowerCase().includes(query)) results.push({ label: r.name, kind: "run", tab: "ai_laboratory" }); });
    models.forEach((m) => { if (`${m.name} ${m.model_key}`.toLowerCase().includes(query)) results.push({ label: m.name, kind: "model", tab: "model_evaluation" }); });
    return results.slice(0, 20);
  }, [searchQuery, datasets, experiments, artifacts, notes, researchRuns, models]);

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

  const visibleArtifacts = useMemo(() => {
    const matched = artifacts.filter((a) => matchesArtifact(a.key, activeTab));
    return matched.length > 0 ? matched : artifacts;
  }, [activeTab, artifacts]);

  const showDatasets =
    activeTab === "research_dashboard" || activeTab === "market_data" || activeTab === "risk_analytics";
  const showExperiments = activeTab !== "market_data" && activeTab !== "research_center";
  const showArtifacts =
    activeTab === "research_dashboard" ||
    activeTab === "market_data" ||
    activeTab === "ai_laboratory" ||
    activeTab === "explainable_ai" ||
    activeTab === "risk_analytics" ||
    activeTab === "anomaly_detection" ||
    activeTab === "model_evaluation" ||
    activeTab === "research_center";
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
        <div className="global-search">
          <input aria-label={VI_LABELS.globalSearch} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={VI_LABELS.globalSearch} />
          {searchResults.length > 0 && <div className="search-results">{searchResults.map((r, i) => <button key={`${r.kind}-${r.label}-${i}`} type="button" onClick={() => {
            setActiveTab(r.tab);
            if (r.key) void viewArtifact(r.key);
            setSearchQuery("");
          }}>{r.kind}: {r.label}</button>)}</div>}
        </div>
        <button type="button" aria-label={VI_LABELS.themeToggle} onClick={() => setTheme((t) => t === "dark" ? "light" : "dark")}>{theme === "dark" ? "☀️" : "🌙"}</button>
        <button type="button" onClick={() => void loadAll()} disabled={loading}>
          {loading ? VI_LABELS.refreshing : VI_LABELS.refresh}
        </button>
      </header>

      {statusMsg && <div className="card small">{statusMsg}</div>}
      {loading && <div className="card small">{VI_LABELS.loadingData}</div>}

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

      <nav className="tab-bar" aria-label={VI_LABELS.researchModules}>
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
          {activeTab === "realtime_market" && <RealtimeMarket />}
          {showDatasets && (
            <section className="panel">
              <h2>{VI_LABELS.datasetsD1}</h2>
              <div className="table-wrap">
                <table>
                  <colgroup>
                    <col style={{ width: "28%" }} />
                    <col style={{ width: "10%" }} />
                    <col style={{ width: "10%" }} />
                    <col style={{ width: "12%" }} />
                    <col style={{ width: "18%" }} />
                    <col style={{ width: "22%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>{VI_LABELS.columns.name}</th>
                      <th>TF</th>
                      <th>V</th>
                      <th>{VI_LABELS.columns.rows}</th>
                      <th>{VI_LABELS.quality}</th>
                      <th>{VI_LABELS.columns.source}</th>
                      <th>{VI_LABELS.checksum}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datasets.map((d) => (
                      <tr key={d.id}>
                        <td className="mono nowrap-cell">{d.name}</td>
                        <td>{d.timeframe}</td>
                        <td>{d.version ?? 1}</td>
                        <td>{d.rows_count.toLocaleString()}</td>
                        <td>{VI_LABELS.qualityMap[d.quality_status] ?? d.quality_status}</td>
                        <td>{d.source_name ?? "—"}</td>
                        <td className="mono">{d.checksum_sha256 ? d.checksum_sha256.slice(0, 12) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {datasets.length === 0 && <div className="muted small">{VI_LABELS.emptyDataset}</div>}
            </section>
          )}

          {activeTab === "market_data" && (
            <section className="panel">
              <h2>{VI_LABELS.importDataset}</h2>
              <form onSubmit={(e) => void handleImportDataset(e)} className="note-form">
                <input value={datasetName} onChange={(e) => setDatasetName(e.target.value)} placeholder={VI_LABELS.datasetName} />
                <input value={datasetTimeframe} onChange={(e) => setDatasetTimeframe(e.target.value)} placeholder="H1 / H4 / D1" />
                <input value={datasetSource} onChange={(e) => setDatasetSource(e.target.value)} placeholder={VI_LABELS.datasetSource} />
                <input value={datasetLicense} onChange={(e) => setDatasetLicense(e.target.value)} placeholder={VI_LABELS.datasetLicense} />
                <input value={datasetTimezone} onChange={(e) => setDatasetTimezone(e.target.value)} placeholder="UTC" />
                <input type="file" accept=".csv,text/csv" onChange={(e) => setDatasetFile(e.target.files?.[0] ?? null)} />
                <button type="submit" disabled={importingDataset || !datasetFile}>
                  {importingDataset ? VI_LABELS.importingDataset : VI_LABELS.importDataset}
                </button>
              </form>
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
                      <th>{VI_LABELS.columns.model}</th>
                      <th>{VI_LABELS.columns.metrics}</th>
                      <th>{VI_LABELS.columns.status}</th>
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
                          {filteredExperiments.length === 0 && <div className="muted small">{VI_LABELS.emptyExperiment}</div>}
                        </td>
                        <td>{VI_LABELS.statusMap[e.status] ?? e.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === "ai_laboratory" && (
            <section className="panel">
              <h2>{VI_LABELS.researchRuns}</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{VI_LABELS.columns.name}</th>
                      <th>Run ID</th>
                      <th>Dataset V</th>
                      <th>Seed</th>
                      <th>{VI_LABELS.columns.status}</th>
                      <th>Code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {researchRuns.map((run) => (
                      <tr key={run.id}>
                        <td>{run.name}</td>
                        <td className="mono">{run.run_id.slice(0, 12)}</td>
                        <td>{run.dataset_version ?? "—"}</td>
                        <td>{run.seed ?? "—"}</td>
                        <td>{VI_LABELS.statusMap[run.status] ?? run.status}</td>
                        <td className="mono">{run.code_commit?.slice(0, 8) ?? run.code_version ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3>{VI_LABELS.aiJobs}</h3>
              <form onSubmit={(e) => void handleCreateJob(e)} className="note-form">
                <select value={jobPipeline} onChange={(e) => setJobPipeline(e.target.value)}><option value="compare">Compare</option><option value="walkforward">WalkForward</option><option value="shap">SHAP</option><option value="risk">Risk</option></select>
                <input value={jobInputKey} onChange={(e) => setJobInputKey(e.target.value)} placeholder="R2 input key" />
                <input value={jobOutputKey} onChange={(e) => setJobOutputKey(e.target.value)} placeholder="R2 output key" />
                <button type="submit">{VI_LABELS.createJob}</button>
              </form>
              <div className="table-wrap"><table><thead><tr><th>Job ID</th><th>Pipeline</th><th>{VI_LABELS.columns.status}</th><th>Attempts</th><th>Error</th></tr></thead><tbody>{jobs.map((j) => <tr key={j.id}><td className="mono">{j.job_id.slice(0, 12)}</td><td>{j.pipeline}</td><td>{VI_LABELS.statusMap[j.status] ?? j.status}</td><td>{j.attempts}</td><td>{j.error ?? "—"}</td></tr>)}</tbody></table></div>
            </section>
          )}

          {activeTab === "model_evaluation" && (
            <section className="panel">
              <h2>{VI_LABELS.modelRegistry}</h2>
              <div className="table-wrap"><table><thead><tr><th>{VI_LABELS.columns.name}</th><th>Version</th><th>Framework</th><th>{VI_LABELS.columns.status}</th></tr></thead><tbody>{models.map((m) => <tr key={m.id}><td>{m.name}</td><td className="mono">{m.version}</td><td>{m.framework ?? "—"}</td><td>{VI_LABELS.statusMap[m.status] ?? m.status}</td></tr>)}</tbody></table></div>
              <h3>{VI_LABELS.modelEvaluations}</h3>
              <div className="table-wrap"><table><thead><tr><th>Model ID</th><th>Run</th><th>Metrics</th><th>Alert</th></tr></thead><tbody>{modelEvaluations.map((e) => {
                const alert = (() => { try { return JSON.parse(e.alert_json) as { status?: string; alerts?: string[] }; } catch { return {}; } })();
                return <tr key={e.id}><td>{e.model_id}</td><td className="mono">{e.run_id?.slice(0, 10) ?? "—"}</td><td><div className="metric-badges">{parseMetrics(e.metrics_json).map(([k,v]) => <span key={k} className="metric-badge">{k}: {v}</span>)}</div></td><td>{alert.status === "warning" ? `${VI_LABELS.warning}: ${(alert.alerts ?? []).join(", ")}` : VI_LABELS.ok}</td></tr>;
              })}</tbody></table></div>
            </section>
          )}

          {activeTab === "anomaly_detection" && (
            <section className="panel">
              <h2>{VI_LABELS.anomalyFeedback}</h2>
              <form onSubmit={(e) => void handleAnomalyFeedback(e)} className="note-form">
                <input value={anomalyTimestamp} onChange={(e) => setAnomalyTimestamp(e.target.value)} placeholder="ISO-8601 timestamp" />
                <input value={anomalyScore} onChange={(e) => setAnomalyScore(e.target.value)} placeholder="Anomaly score" />
                <select value={anomalyLabel} onChange={(e) => setAnomalyLabel(e.target.value)}>
                  <option value="valid">{VI_LABELS.anomalyLabels.valid}</option>
                  <option value="false_positive">{VI_LABELS.anomalyLabels.false_positive}</option>
                  <option value="false_negative">{VI_LABELS.anomalyLabels.false_negative}</option>
                  <option value="review">{VI_LABELS.anomalyLabels.review}</option>
                </select>
                <textarea value={anomalyNotes} onChange={(e) => setAnomalyNotes(e.target.value)} placeholder={VI_LABELS.notes.bodyPlaceholder} rows={2} />
                <button type="submit">{VI_LABELS.saveFeedback}</button>
              </form>
              <div className="table-wrap"><table><thead><tr><th>Timestamp</th><th>Score</th><th>Label</th><th>Ghi chú</th></tr></thead><tbody>{anomalyFeedback.map((f) => <tr key={f.id}><td className="mono">{f.timestamp}</td><td>{f.anomaly_score ?? "—"}</td><td>{VI_LABELS.anomalyLabels[f.label] ?? f.label}</td><td>{f.notes ?? "—"}</td></tr>)}</tbody></table></div>
            </section>
          )}
        </div>

        <div className="stack">
          {showArtifacts && (
            <section className="panel">
              <h2>{VI_LABELS.artifactsTitle}</h2>
              <ul className="artifact-list">
                {visibleArtifacts.map((a) => (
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
                  <button type="button" onClick={() => {
                    const blob = new Blob([artifactContent], { type: "application/octet-stream" });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = selectedArtifact.split("/").pop() ?? "artifact";
                    link.click();
                    URL.revokeObjectURL(url);
                  }}>{VI_LABELS.download}</button>
                  {selectedArtifact.toLowerCase().endsWith(".csv") ? (
                    <>
                      <CsvChart rows={parseCsvRows(artifactContent)} />
                      <div className="table-wrap"><table><tbody>{parseCsvRows(artifactContent).map((row, i) => <tr key={i}>{row.map((v, j) => i === 0 ? <th key={j}>{v}</th> : <td key={j}>{v}</td>)}</tr>)}</tbody></table></div>
                    </>
                  ) : (() => {
                    try {
                      const parsed = JSON.parse(artifactContent);
                      if (selectedArtifact.toLowerCase().includes("walkforward")) return <WalkForwardDetail value={parsed} />;
                      if (selectedArtifact.toLowerCase().includes("shap")) return <ShapDetail value={parsed} />;
                      if (selectedArtifact.toLowerCase().includes("risk")) return <RiskDetail value={parsed} />;
                      return <JsonNode value={parsed} />;
                    } catch {
                      return <pre>{artifactContent}</pre>;
                    }
                  })()}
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
                <button type="submit">{VI_LABELS.notes.save}</button>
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
