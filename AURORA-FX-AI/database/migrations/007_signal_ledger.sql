CREATE TABLE IF NOT EXISTS signal_ledger (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  signal TEXT NOT NULL,
  confidence INTEGER NOT NULL,
  entry_ref REAL NOT NULL,
  exit_ref REAL,
  pnl_pct REAL,
  outcome TEXT,
  horizon_sec INTEGER NOT NULL DEFAULT 300,
  session_utc TEXT NOT NULL,
  source_quality TEXT NOT NULL,
  has_real_candles INTEGER NOT NULL DEFAULT 0,
  staleness_sec INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_signal_ledger_created ON signal_ledger(created_at);
CREATE INDEX IF NOT EXISTS idx_signal_ledger_session ON signal_ledger(session_utc);
CREATE INDEX IF NOT EXISTS idx_signal_ledger_status ON signal_ledger(status);
