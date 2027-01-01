INSERT OR IGNORE INTO datasets (id, name, asset, timeframe, source_name, license_note, rows_count)
VALUES
  (1, 'XAUUSD_H1_2022_2026', 'XAUUSD', 'H1', 'Historical Research Feed', 'Academic offline research only', 35040),
  (2, 'XAUUSD_H4_2020_2026', 'XAUUSD', 'H4', 'Historical Research Feed', 'Academic offline research only', 13140);

INSERT OR IGNORE INTO experiments (id, name, objective, model_name, dataset_id, parameters_json, metrics_json, status)
VALUES
  (1, 'HMM Regime Baseline', 'regime_classification', 'HMM-3State', 1, '{"n_components":3}', '{"accuracy":0.78,"macro_f1":0.74}', 'completed'),
  (2, 'Hybrid Explainable Classifier', 'regime_classification', 'XGBoost+SHAP', 1, '{"max_depth":5,"n_estimators":300}', '{"accuracy":0.83,"macro_f1":0.80}', 'completed'),
  (3, 'Tail-Event Detector', 'anomaly_detection', 'IsolationForest', 2, '{"contamination":0.02}', '{"precision":0.71,"recall":0.66}', 'completed');

INSERT OR IGNORE INTO research_notes (id, title, body)
VALUES
  (1, 'Data Quality Checklist', 'Verify missing timestamps, zero-range bars, and DST gaps before training.'),
  (2, 'Scope Disclaimer', 'Historical XAUUSD research only; no live execution or trading advice.');
