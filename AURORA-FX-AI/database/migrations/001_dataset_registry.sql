ALTER TABLE datasets ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE datasets ADD COLUMN checksum_sha256 TEXT;
ALTER TABLE datasets ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE datasets ADD COLUMN start_at TEXT;
ALTER TABLE datasets ADD COLUMN end_at TEXT;
ALTER TABLE datasets ADD COLUMN quality_status TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE datasets ADD COLUMN quality_report_key TEXT;
ALTER TABLE datasets ADD COLUMN source_artifact_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_datasets_name_version ON datasets(name, version);
