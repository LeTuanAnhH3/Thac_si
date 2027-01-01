interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  ARTIFACTS: R2Bucket;
  ENVIRONMENT?: string;
  AI_ENGINE_URL?: string;
}

interface YahooChartData {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
        }>;
      };
      meta?: { regularMarketPrice?: number };
    }>;
  };
}

const H = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
  "access-control-allow-headers": "content-type",
};
const j = (data: unknown, status = 200) => {
  const requestId = crypto.randomUUID();
  const headers = { ...H, "x-request-id": requestId };
  console.info(JSON.stringify({ event: "api_response", request_id: requestId, status }));
  return new Response(JSON.stringify(data), { status, headers });
};

const ROLE_LEVEL: Record<string, number> = { viewer: 1, researcher: 2, reviewer: 3, admin: 4 };

async function actor(request: Request, env: Env): Promise<{ subject: string; role: string } | null> {
  const subject = request.headers.get("cf-access-authenticated-user-email") ||
    (env.ENVIRONMENT === "local" ? (request.headers.get("x-local-user") || "local-dev") : null);
  if (!subject) return null;
  const row = await env.DB.prepare("SELECT role FROM users WHERE subject=?1").bind(subject).first<{ role: string }>();
  return { subject, role: row?.role ?? (env.ENVIRONMENT === "local" ? "researcher" : "viewer") };
}

async function authorize(request: Request, env: Env, required: string): Promise<{ subject: string; role: string } | Response> {
  const user = await actor(request, env);
  if (!user || (ROLE_LEVEL[user.role] ?? 0) < (ROLE_LEVEL[required] ?? 99)) {
    return j({ error: "Forbidden" }, 403);
  }
  return user;
}

async function audit(env: Env, user: { subject: string; role: string }, action: string, resource: string, resourceId: string | number | null, details: unknown = {}) {
  await env.DB.prepare("INSERT INTO audit_log(actor,action,resource,resource_id,details_json) VALUES(?1,?2,?3,?4,?5)").bind(user.subject, action, resource, resourceId === null ? null : String(resourceId), JSON.stringify(details)).run();
}

function safeSlug(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((v) => v !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== "")) rows.push(row);
  return rows;
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function qualityReport(csv: string, timezone: string) {
  const rows = parseCsv(csv);
  const headers = (rows[0] ?? []).map((v) => v.toLowerCase());
  const required = ["timestamp", "open", "high", "low", "close"];
  const missingColumns = required.filter((c) => !headers.includes(c));
  const indexes = Object.fromEntries(required.map((c) => [c, headers.indexOf(c)]));
  const report = {
    schema: { required, missing_columns: missingColumns },
    rows_count: Math.max(0, rows.length - 1),
    invalid_rows: 0,
    missing_timestamp: 0,
    duplicate_timestamp: 0,
    non_increasing_timestamp: 0,
    invalid_ohlc: 0,
    zero_range: 0,
    missing_values: 0,
    start_at: null as string | null,
    end_at: null as string | null,
    timezone,
  };
  const seen = new Set<string>();
  let previous = 0;
  for (const row of rows.slice(1)) {
    const timestamp = row[indexes.timestamp] ?? "";
    const values = required.slice(1).map((c) => Number(row[indexes[c]]));
    const time = Date.parse(timestamp);
    if (!timestamp) report.missing_timestamp++;
    if (timestamp && seen.has(timestamp)) report.duplicate_timestamp++;
    seen.add(timestamp);
    if (Number.isFinite(time)) {
      if (previous && time <= previous) report.non_increasing_timestamp++;
      previous = time;
      report.start_at ??= timestamp;
      report.end_at = timestamp;
    }
    if (values.some((v) => !Number.isFinite(v))) report.missing_values++;
    const [open, high, low, close] = values;
    if (Number.isFinite(open) && Number.isFinite(high) && Number.isFinite(low) && Number.isFinite(close)) {
      if (high < Math.max(open, close) || low > Math.min(open, close) || high < low) report.invalid_ohlc++;
      if (high === low) report.zero_range++;
    }
    if (!timestamp || !Number.isFinite(time) || values.some((v) => !Number.isFinite(v))) report.invalid_rows++;
  }
  const issues = report.schema.missing_columns.length + report.invalid_rows + report.duplicate_timestamp +
    report.non_increasing_timestamp + report.invalid_ohlc + report.zero_range;
  const score = report.rows_count ? Math.max(0, Math.round(100 - (issues / report.rows_count) * 100)) : 0;
  return { ...report, quality_score: score, quality_status: score >= 95 ? "passed" : score >= 80 ? "warning" : "failed" };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") {
      const d1Start = Date.now();
      let d1 = "missing";
      try {
        await env.DB.prepare("SELECT 1").first();
        d1 = "connected";
      } catch {
        d1 = "error";
      }
      const d1Latency = Date.now() - d1Start;
      const r2Start = Date.now();
      let r2 = "missing";
      try {
        await env.ARTIFACTS.list({ limit: 1 });
        r2 = "connected";
      } catch {
        r2 = "error";
      }
      const r2Latency = Date.now() - r2Start;
      let aiEngine = "not_configured";
      if (env.AI_ENGINE_URL) {
        try {
          const response = await fetch(`${env.AI_ENGINE_URL.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(3000) });
          aiEngine = response.ok ? "connected" : "error";
        } catch {
          aiEngine = "error";
        }
      }
      console.info(JSON.stringify({ event: "health_check", d1, r2, ai_engine: aiEngine, d1_latency_ms: d1Latency, r2_latency_ms: r2Latency }));
      return j({ status: d1 === "connected" && r2 === "connected" ? "ok" : "degraded", service: "AURORA-FX AI Research API", version: "0.2.0", database: d1, artifacts: r2, ai_engine: aiEngine, latency_ms: { d1: d1Latency, r2: r2Latency } });
    }
    if (url.pathname === "/api/research/summary" && request.method === "GET") {
      const [d, e, n] = await Promise.all([
        env.DB.prepare("SELECT COUNT(*) AS count FROM datasets").first<{ count: number }>(),
        env.DB.prepare("SELECT COUNT(*) AS count FROM experiments").first<{ count: number }>(),
        env.DB.prepare("SELECT COUNT(*) AS count FROM research_notes").first<{ count: number }>(),
      ]);
      return j({ asset: "XAUUSD", mode: "historical_research", modules: ["research_dashboard", "market_data", "ai_laboratory", "explainable_ai", "risk_analytics", "anomaly_detection", "model_evaluation", "research_center"], counts: { datasets: d?.count ?? 0, experiments: e?.count ?? 0, research_notes: n?.count ?? 0 }, disclaimer: "Research output only; not investment advice or a live trading signal." });
    }
    if (url.pathname === "/api/realtime/xauusd" && request.method === "GET") {
      const timeframe = url.searchParams.get("timeframe") ?? "minute";
      const chartMap: Record<string, { interval: string; range: string }> = {
        minute: { interval: "1m", range: "1d" },
        hour: { interval: "5m", range: "5d" },
        day: { interval: "15m", range: "5d" },
        month: { interval: "1d", range: "1mo" },
        year: { interval: "1wk", range: "1y" },
      };
      const chartConfig = chartMap[timeframe] ?? chartMap.minute;
      let currentPrice: number | null = null;
      let updatedAt: string | null = null;
      let currentSource = "unavailable";
      try {
        const current = await fetch("https://api.gold-api.com/price/XAU", { signal: AbortSignal.timeout(8000) });
        if (current.ok) {
          const data = await current.json() as { price?: number; updatedAt?: string };
          if (typeof data.price === "number") {
            currentPrice = data.price;
            updatedAt = data.updatedAt ?? null;
            currentSource = "GoldAPI XAU";
          }
        }
      } catch {
        currentSource = "unavailable";
      }
      const chartUrl = new URL("https://query2.finance.yahoo.com/v8/finance/chart/GC=F");
      chartUrl.searchParams.set("interval", chartConfig.interval);
      chartUrl.searchParams.set("range", chartConfig.range);
      let candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number }> = [];
      let chartSource = "unavailable";
      try {
        const chart = await fetch(chartUrl, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0" } });
        if (chart.ok) {
          const data = await chart.json() as YahooChartData;
          const result = data.chart?.result?.[0];
          const quote = result?.indicators?.quote?.[0];
          const timestamps = result?.timestamp ?? [];
          candles = timestamps.map((timestamp, i) => ({
            timestamp,
            open: Number(quote?.open?.[i]),
            high: Number(quote?.high?.[i]),
            low: Number(quote?.low?.[i]),
            close: Number(quote?.close?.[i]),
          })).filter((c) => [c.open, c.high, c.low, c.close].every(Number.isFinite));
          if (currentPrice === null && typeof result?.meta?.regularMarketPrice === "number") {
            currentPrice = result.meta.regularMarketPrice;
            currentSource = "Yahoo GC=F";
          }
          chartSource = "Yahoo GC=F";
        }
      } catch {
        chartSource = "unavailable";
      }
      return j({
        symbol: "XAU",
        currency: "USD",
        current_price: currentPrice,
        updated_at: updatedAt,
        current_source: currentSource,
        chart_source: chartSource,
        timeframe,
        candles,
        disclaimer: "Academic real-time observation only; not investment advice or a live trading signal.",
      });
    }
    if (url.pathname === "/api/audit" && request.method === "GET") {
      const auth = await authorize(request, env, "admin");
      if (auth instanceof Response) return auth;
      const { results } = await env.DB.prepare("SELECT id,actor,action,resource,resource_id,details_json,created_at FROM audit_log ORDER BY id DESC LIMIT 500").all();
      return j({ audit: results });
    }
    if (url.pathname === "/api/datasets" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,name,asset,timeframe,source_name,license_note,rows_count,version,checksum_sha256,timezone,start_at,end_at,quality_status,quality_report_key,source_artifact_key,created_at FROM datasets ORDER BY id DESC").all();
      return j({ datasets: results });
    }
    if (url.pathname === "/api/datasets" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const body = await request.json().catch(() => null) as { name?: string; asset?: string; timeframe?: string; source_name?: string; license_note?: string; timezone?: string; source_key?: string } | null;
      if (!body?.name?.trim() || !body.timeframe?.trim() || !body.source_key?.trim()) return j({ error: "name, timeframe and source_key are required" }, 400);
      const source = await env.ARTIFACTS.get(body.source_key);
      if (!source) return j({ error: "Source artifact not found" }, 404);
      const csv = await source.text();
      const report = qualityReport(csv, body.timezone?.trim() || "UTC");
      if (report.schema.missing_columns.length) return j({ error: "Missing required CSV columns", missing_columns: report.schema.missing_columns }, 400);
      const checksum = await sha256(csv);
      const slug = safeSlug(body.name);
      const existing = await env.DB.prepare("SELECT COALESCE(MAX(version),0) AS version FROM datasets WHERE name=?1").bind(body.name.trim()).first<{ version: number }>();
      const version = (existing?.version ?? 0) + 1;
      const sourceKey = `datasets/${slug}/v${version}/source.csv`;
      const qualityKey = `datasets/${slug}/v${version}/quality.json`;
      await env.ARTIFACTS.put(sourceKey, csv, { httpMetadata: { contentType: "text/csv; charset=utf-8" } });
      await env.ARTIFACTS.put(qualityKey, JSON.stringify({ ...report, checksum_sha256: checksum, dataset: body.name.trim(), version }, null, 2), { httpMetadata: { contentType: "application/json" } });
      const result = await env.DB.prepare("INSERT INTO datasets(name,asset,timeframe,source_name,license_note,rows_count,version,checksum_sha256,timezone,start_at,end_at,quality_status,quality_report_key,source_artifact_key) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)").bind(body.name.trim(), body.asset?.trim() || "XAUUSD", body.timeframe.trim(), body.source_name?.trim() || null, body.license_note?.trim() || null, report.rows_count, version, checksum, report.timezone, report.start_at, report.end_at, report.quality_status, qualityKey, sourceKey).run();
      await env.ARTIFACTS.delete(body.source_key);
      await audit(env, auth, "dataset.register", "dataset", result.meta.last_row_id, { version, checksum_sha256: checksum, quality_status: report.quality_status });
      return j({ ok: true, id: result.meta.last_row_id, version, checksum_sha256: checksum, quality_status: report.quality_status, quality_report_key: qualityKey, source_artifact_key: sourceKey }, 201);
    }
    if (url.pathname === "/api/research-runs" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,run_id,name,dataset_id,dataset_version,code_commit,code_version,config_json,seed,split_json,status,artifact_key,metrics_json,created_at,completed_at FROM research_runs ORDER BY id DESC").all();
      return j({ research_runs: results });
    }
    if (url.pathname === "/api/research-runs" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const b = await request.json().catch(() => null) as { run_id?: string; name?: string; dataset_id?: number | null; dataset_version?: number | null; code_commit?: string; code_version?: string; config_json?: unknown; seed?: number | null; split_json?: unknown; status?: string; artifact_key?: string; metrics_json?: unknown } | null;
      if (!b?.name?.trim()) return j({ error: "name is required" }, 400);
      const runId = b.run_id?.trim() || crypto.randomUUID();
      const config = typeof b.config_json === "string" ? b.config_json : JSON.stringify(b.config_json ?? {});
      const split = typeof b.split_json === "string" ? b.split_json : JSON.stringify(b.split_json ?? {});
      const metrics = typeof b.metrics_json === "string" ? b.metrics_json : b.metrics_json ? JSON.stringify(b.metrics_json) : null;
      const status = b.status?.trim() || "draft";
      const r = await env.DB.prepare("INSERT INTO research_runs(run_id,name,dataset_id,dataset_version,code_commit,code_version,config_json,seed,split_json,status,artifact_key,metrics_json,completed_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)").bind(runId, b.name.trim(), b.dataset_id ?? null, b.dataset_version ?? null, b.code_commit?.trim() || null, b.code_version?.trim() || null, config, b.seed ?? null, split, status, b.artifact_key?.trim() || null, metrics, status === "completed" || status === "failed" ? new Date().toISOString() : null).run();
      await audit(env, auth, "research_run.create", "research_run", r.meta.last_row_id, { run_id: runId, status });
      return j({ ok: true, id: r.meta.last_row_id, run_id: runId }, 201);
    }
    if (url.pathname === "/api/models" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,model_key,name,version,framework,status,config_json,artifact_key,created_at FROM model_registry ORDER BY id DESC").all();
      return j({ models: results });
    }
    if (url.pathname === "/api/models" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const b = await request.json().catch(() => null) as { model_key?: string; name?: string; version?: string; framework?: string; status?: string; config_json?: unknown; artifact_key?: string } | null;
      if (!b?.name?.trim() || !b.version?.trim()) return j({ error: "name and version are required" }, 400);
      const key = b.model_key?.trim() || `${safeSlug(b.name)}-${safeSlug(b.version)}`;
      const config = typeof b.config_json === "string" ? b.config_json : JSON.stringify(b.config_json ?? {});
      const r = await env.DB.prepare("INSERT INTO model_registry(model_key,name,version,framework,status,config_json,artifact_key) VALUES(?1,?2,?3,?4,?5,?6,?7)").bind(key, b.name.trim(), b.version.trim(), b.framework?.trim() || null, b.status?.trim() || "draft", config, b.artifact_key?.trim() || null).run();
      await audit(env, auth, "model.register", "model", r.meta.last_row_id, { model_key: key, version: b.version.trim() });
      return j({ ok: true, id: r.meta.last_row_id, model_key: key }, 201);
    }
    if (url.pathname === "/api/model-evaluations" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,model_id,run_id,dataset_id,metrics_json,baseline_model_id,baseline_metrics_json,alert_json,created_at FROM model_evaluations ORDER BY id DESC").all();
      return j({ evaluations: results });
    }
    if (url.pathname === "/api/model-evaluations" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const b = await request.json().catch(() => null) as { model_id?: number; run_id?: string; dataset_id?: number; metrics_json?: unknown; baseline_model_id?: number; baseline_metrics_json?: unknown } | null;
      if (!b?.model_id || !b.metrics_json) return j({ error: "model_id and metrics_json are required" }, 400);
      const metrics = typeof b.metrics_json === "string" ? JSON.parse(b.metrics_json) as Record<string, number> : b.metrics_json as Record<string, number>;
      const baseline = typeof b.baseline_metrics_json === "string" ? JSON.parse(b.baseline_metrics_json) as Record<string, number> : (b.baseline_metrics_json ?? {}) as Record<string, number>;
      const alerts: string[] = [];
      for (const metric of ["accuracy", "macro_f1", "f1"]) {
        if (typeof metrics[metric] === "number" && typeof baseline[metric] === "number" && metrics[metric] < baseline[metric] - 0.02) alerts.push(`${metric}_degraded`);
      }
      const alertJson = JSON.stringify({ alerts, threshold: 0.02, status: alerts.length ? "warning" : "ok" });
      const r = await env.DB.prepare("INSERT INTO model_evaluations(model_id,run_id,dataset_id,metrics_json,baseline_model_id,baseline_metrics_json,alert_json) VALUES(?1,?2,?3,?4,?5,?6,?7)").bind(b.model_id, b.run_id?.trim() || null, b.dataset_id ?? null, JSON.stringify(metrics), b.baseline_model_id ?? null, Object.keys(baseline).length ? JSON.stringify(baseline) : null, alertJson).run();
      await audit(env, auth, "model_evaluation.create", "model_evaluation", r.meta.last_row_id, { model_id: b.model_id, alerts });
      return j({ ok: true, id: r.meta.last_row_id, alert_json: alertJson }, 201);
    }
    if (url.pathname === "/api/anomaly-feedback" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,dataset_id,run_id,timestamp,anomaly_score,label,notes,created_at FROM anomaly_feedback ORDER BY id DESC").all();
      return j({ feedback: results });
    }
    if (url.pathname === "/api/anomaly-feedback" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const b = await request.json().catch(() => null) as { dataset_id?: number; run_id?: string; timestamp?: string; anomaly_score?: number; label?: string; notes?: string } | null;
      if (!b?.timestamp?.trim() || !b.label?.trim()) return j({ error: "timestamp and label are required" }, 400);
      const labels = ["valid", "false_positive", "false_negative", "review"];
      if (!labels.includes(b.label)) return j({ error: "Invalid anomaly label" }, 400);
      const r = await env.DB.prepare("INSERT INTO anomaly_feedback(dataset_id,run_id,timestamp,anomaly_score,label,notes) VALUES(?1,?2,?3,?4,?5,?6)").bind(b.dataset_id ?? null, b.run_id?.trim() || null, b.timestamp.trim(), typeof b.anomaly_score === "number" ? b.anomaly_score : null, b.label, b.notes?.trim() || null).run();
      await audit(env, auth, "anomaly_feedback.create", "anomaly_feedback", r.meta.last_row_id, { label: b.label, timestamp: b.timestamp.trim() });
      return j({ ok: true, id: r.meta.last_row_id }, 201);
    }
    if (url.pathname === "/api/jobs" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,job_id,pipeline,input_key,output_key,config_json,status,attempts,error,created_at,started_at,completed_at FROM ai_jobs ORDER BY id DESC").all();
      return j({ jobs: results });
    }
    if (url.pathname === "/api/jobs" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const b = await request.json().catch(() => null) as { job_id?: string; pipeline?: string; input_key?: string; output_key?: string; config_json?: unknown } | null;
      if (!b?.pipeline?.trim()) return j({ error: "pipeline is required" }, 400);
      const jobId = b.job_id?.trim() || crypto.randomUUID();
      const config = typeof b.config_json === "string" ? b.config_json : JSON.stringify(b.config_json ?? {});
      const r = await env.DB.prepare("INSERT INTO ai_jobs(job_id,pipeline,input_key,output_key,config_json,status) VALUES(?1,?2,?3,?4,?5,'queued')").bind(jobId, b.pipeline.trim(), b.input_key?.trim() || null, b.output_key?.trim() || null, config).run();
      await audit(env, auth, "job.create", "ai_job", r.meta.last_row_id, { job_id: jobId, pipeline: b.pipeline.trim() });
      return j({ ok: true, id: r.meta.last_row_id, job_id: jobId }, 201);
    }
    if (url.pathname === "/api/jobs/next" && request.method === "GET") {
      const job = await env.DB.prepare("SELECT id,job_id,pipeline,input_key,output_key,config_json,status,attempts FROM ai_jobs WHERE status='queued' ORDER BY id ASC LIMIT 1").first<{ id: number; job_id: string; pipeline: string; input_key: string | null; output_key: string | null; config_json: string; status: string; attempts: number }>();
      if (!job) return j({ job: null });
      await env.DB.prepare("UPDATE ai_jobs SET status='running',attempts=attempts+1,started_at=?1 WHERE id=?2 AND status='queued'").bind(new Date().toISOString(), job.id).run();
      return j({ job: { ...job, status: "running" } });
    }
    if (url.pathname.startsWith("/api/jobs/") && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const id = Number(url.pathname.slice("/api/jobs/".length));
      const b = await request.json().catch(() => null) as { status?: string; error?: string } | null;
      if (!Number.isFinite(id) || !b?.status) return j({ error: "id and status are required" }, 400);
      const terminal = b.status === "succeeded" || b.status === "failed";
      await env.DB.prepare("UPDATE ai_jobs SET status=?1,error=?2,completed_at=?3 WHERE id=?4").bind(b.status, b.error?.trim() || null, terminal ? new Date().toISOString() : null, id).run();
      await audit(env, auth, "job.status", "ai_job", id, { status: b.status, error: b.error?.trim() || null });
      return j({ ok: true });
    }
    if (url.pathname === "/api/experiments" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const b = await request.json().catch(() => null) as { name?: string; objective?: string; model_name?: string; dataset_id?: number | null; parameters_json?: unknown; metrics_json?: unknown; status?: string } | null;
      if (!b?.name?.trim() || !b.model_name?.trim()) return j({ error: "name and model_name are required" }, 400);
      const pj = typeof b.parameters_json === "string" ? b.parameters_json : JSON.stringify(b.parameters_json ?? {});
      const mj = typeof b.metrics_json === "string" ? b.metrics_json : JSON.stringify(b.metrics_json ?? {});
      const r = await env.DB.prepare("INSERT INTO experiments(name,objective,model_name,dataset_id,parameters_json,metrics_json,status)VALUES(?1,?2,?3,?4,?5,?6,?7)").bind(b.name.trim(), (b.objective || "regime_classification").trim(), b.model_name.trim(), b.dataset_id ?? null, pj, mj, (b.status || "completed").trim()).run();
      await audit(env, auth, "experiment.create", "experiment", r.meta.last_row_id, { name: b.name.trim(), model_name: b.model_name.trim() });
      return j({ id: r.meta.last_row_id, ok: true }, 201);
    }
    if (url.pathname === "/api/experiments" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,name,objective,model_name,dataset_id,parameters_json,metrics_json,status,created_at FROM experiments ORDER BY id DESC").all();
      return j({ experiments: results });
    }
    if (url.pathname === "/api/research-notes" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT id,title,body,created_at FROM research_notes ORDER BY id DESC").all();
      return j({ research_notes: results });
    }
    if (url.pathname === "/api/research-notes" && request.method === "POST") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const p = await request.json().catch(() => null) as { title?: string; body?: string } | null;
      if (!p?.title?.trim() || !p.body?.trim()) return j({ error: "title and body are required" }, 400);
      const r = await env.DB.prepare("INSERT INTO research_notes(title,body)VALUES(?1,?2)").bind(p.title.trim(), p.body.trim()).run();
      await audit(env, auth, "research_note.create", "research_note", r.meta.last_row_id, { title: p.title.trim() });
      return j({ id: r.meta.last_row_id, ok: true }, 201);
    }
    if (url.pathname === "/api/artifacts" && request.method === "GET") {
      const listed = await env.ARTIFACTS.list({ limit: 100 });
      return j({ objects: listed.objects.map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded })) });
    }
    if (url.pathname.startsWith("/api/artifacts/") && request.method === "PUT") {
      const auth = await authorize(request, env, "researcher");
      if (auth instanceof Response) return auth;
      const key = decodeURIComponent(url.pathname.slice("/api/artifacts/".length));
      if (!key) return j({ error: "key is required" }, 400);
      await env.ARTIFACTS.put(key, request.body, { httpMetadata: { contentType: request.headers.get("content-type") || "application/octet-stream" } });
      await audit(env, auth, "artifact.publish", "artifact", key, { key });
      return j({ ok: true, key }, 201);
    }
    if (url.pathname.startsWith("/api/artifacts/") && request.method === "DELETE") {
      const auth = await authorize(request, env, "admin");
      if (auth instanceof Response) return auth;
      const key = decodeURIComponent(url.pathname.slice("/api/artifacts/".length));
      await env.ARTIFACTS.delete(key);
      await audit(env, auth, "artifact.delete", "artifact", key, { key });
      return j({ ok: true, key });
    }
    if (url.pathname.startsWith("/api/artifacts/") && request.method === "GET") {
      const key = decodeURIComponent(url.pathname.slice("/api/artifacts/".length));
      const obj = await env.ARTIFACTS.get(key);
      if (!obj) return j({ error: "Artifact not found" }, 404);
      return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType || "application/octet-stream", "access-control-allow-origin": "*" } });
    }
    if (url.pathname.startsWith("/api/")) return j({ error: "API route not found" }, 404);
    return env.ASSETS.fetch(request);
  },
};