from xauusd_realtime_dl.features import extract_candle_features, build_sequence

def candle(ts, o=100, h=104, l=99, x=102, timeframe="1m"):
    return {"timestamp": ts, "open": o, "high": h, "low": l, "close": x, "timeframe": timeframe}

def test_invalid_candles_filtered_and_microstructure():
    rows = [candle(1), candle(2, 100, 0, 99, 102), candle(3, 100, 104, 99, float("nan")), candle(4, 100, 104, 99, 102)]
    result = extract_candle_features(rows)
    assert result["invalid_candle_count"] == 2
    assert result["feature_values"]["body_ratio"] == 0.4
    assert result["feature_values"]["clv"] == 0.2

def test_sequence_requires_64():
    rows = [candle(i, x=100 + i * .01) for i in range(64)]
    result = extract_candle_features(rows)
    assert build_sequence(result).shape == (64, len(result["feature_names"]))

def test_12_timeframes_and_asia_adx():
    rows=[candle(i,x=100+i*.01,timeframe=["1m","3m","5m","15m","30m","1h","2h","4h","1d","1w","1mo","1y"][i%12]) for i in range(64)]
    result=extract_candle_features(rows)
    assert result["feature_values"]["adx_14"] >= 0
    assert "asia_high_distance" in result["feature_values"]
