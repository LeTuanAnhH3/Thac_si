CREATE TABLE IF NOT EXISTS research_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  dataset_id INTEGER,
  dataset_version INTEGER,
  code_commit TEXT,
  code_version TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  seed INTEGER,
  split_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft',
  artifact_key TEXT,
  metrics_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  FOREIGN KEY(dataset_id) REFERENCES datasets(id)
);
CREATE INDEX IF NOT EXISTS idx_research_runs_dataset ON research_runs(dataset_id, dataset_version);
CREATE INDEX IF NOT EXISTS idx_research_runs_status ON research_runs(status);
