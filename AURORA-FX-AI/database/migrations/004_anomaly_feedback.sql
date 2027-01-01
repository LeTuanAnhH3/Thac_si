CREATE TABLE IF NOT EXISTS anomaly_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dataset_id INTEGER,
  run_id TEXT,
  timestamp TEXT NOT NULL,
  anomaly_score REAL,
  label TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(dataset_id) REFERENCES datasets(id)
);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_timestamp ON anomaly_feedback(timestamp);
CREATE INDEX IF NOT EXISTS idx_anomaly_feedback_label ON anomaly_feedback(label);
