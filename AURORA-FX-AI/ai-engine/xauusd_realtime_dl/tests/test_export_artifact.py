from xauusd_realtime_dl.export_artifact import build_artifact, main, train_from_csv

def test_schema_and_dry_run(tmp_path):
    artifact = build_artifact()
    assert artifact["artifact_schema_version"] == "1.0.0"
    assert artifact["disclaimer"].startswith("Academic")
    assert artifact["training_status"]["trained_weights"] is False
    output = tmp_path / "artifact.json"
    assert main(["--output", str(output), "--dry-run"]) == 0
    assert output.exists()

def test_train_csv_metrics(tmp_path):
    import csv
    path=tmp_path/"candles.csv"
    with path.open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=["timestamp","open","high","low","close","volume","timeframe"]);w.writeheader()
        for i in range(300):
            phase=i%30
            close=100+(phase if phase<10 else 10-phase if phase<20 else 0)*.5
            w.writerow({"timestamp":i*60,"open":close-.2,"high":close+2,"low":close-2,"close":close,"volume":10,"timeframe":"1m"})
    data=train_from_csv(str(path))
    assert data["training_status"]["trained_weights"] is True
    assert data["brier_score"] is not None
    assert data["edge_surrogate"]["buy_confidence_threshold"] > 0
