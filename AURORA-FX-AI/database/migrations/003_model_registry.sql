CREATE TABLE IF NOT EXISTS model_registry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  framework TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  config_json TEXT NOT NULL DEFAULT '{}',
  artifact_key TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS model_evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_id INTEGER NOT NULL,
  run_id TEXT,
  dataset_id INTEGER,
  metrics_json TEXT NOT NULL,
  baseline_model_id INTEGER,
  baseline_metrics_json TEXT,
  alert_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(model_id) REFERENCES model_registry(id),
  FOREIGN KEY(baseline_model_id) REFERENCES model_registry(id),
  FOREIGN KEY(dataset_id) REFERENCES datasets(id)
);
CREATE INDEX IF NOT EXISTS idx_model_eval_model ON model_evaluations(model_id);
CREATE INDEX IF NOT EXISTS idx_model_eval_run ON model_evaluations(run_id);
