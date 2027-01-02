CREATE TABLE IF NOT EXISTS risk_config (
  account TEXT PRIMARY KEY,
  equity REAL NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'Standard',
  contract_size REAL NOT NULL DEFAULT 100,
  risk_pct REAL NOT NULL DEFAULT 1,
  daily_loss_limit_pct REAL NOT NULL DEFAULT 3,
  max_open_risk_pct REAL NOT NULL DEFAULT 5,
  max_spread_usd REAL NOT NULL DEFAULT 0.35,
  min_rr REAL NOT NULL DEFAULT 1.5,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_risk_config_updated ON risk_config(updated_at);
