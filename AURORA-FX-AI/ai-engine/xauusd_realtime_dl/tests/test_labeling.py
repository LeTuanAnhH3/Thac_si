from xauusd_realtime_dl.labeling import label_triple_barrier, walk_forward_splits

def test_barriers():
    candles = [{"timestamp": i, "close": 100, "high": 101.7 if i == 2 else 100, "low": 98.3 if i == 2 else 100} for i in range(4)]
    assert label_triple_barrier(candles, 0, 1)["label"] == "BUY"
    candles[2]["high"] = 100; candles[2]["low"] = 98.3
    assert label_triple_barrier(candles, 0, 1)["label"] == "SELL"

def test_walk_forward_embargo_and_no_overlap():
    ts = list(range(1000))
    splits = walk_forward_splits(ts, n_splits=3, test_ratio=.2, embargo_sec=300)
    assert splits
    for s in splits:
        assert s["train_end"] < s["test_start"]
        assert s["embargo_start"] <= s["embargo_end"] <= s["test_start"]
