FEATURE_SCHEMA_VERSION = "1.0.0"
ARTIFACT_SCHEMA_VERSION = "1.0.0"
TIMEFRAMES = ["1m","3m","5m","15m","30m","1h","2h","4h","1d","1w","1mo","1y"]
SHORT_TIMEFRAMES=["1m","3m","5m","15m","30m"];MEDIUM_TIMEFRAMES=["1h","2h","4h"];LONG_TIMEFRAMES=["1d","1w","1mo","1y"]
FEATURE_NAMES = [
    "body_ratio", "upper_wick_ratio", "lower_wick_ratio", "clv", "direction",
    "log_return", "normalized_range", "fvg_bull", "fvg_bear", "fvg_normalized",
    "liquidity_sweep_high", "liquidity_sweep_low", "sweep_asia_high",
    "sweep_asia_low", "bos_bull", "bos_bear", "choch_bull", "choch_bear",
    "hour_sin", "hour_cos", "is_asia", "is_europe", "is_overlap", "is_us",
    "is_outside_session", "alignment_score", "alignment_up_ratio",
    "alignment_down_ratio", "alignment_flat_ratio", "alignment_dispersion",
    "alignment_is_consensus", "alignment_is_conflict", "atr_7", "atr_30",
    "atr_ratio_7_30", "std_log_return_30", "has_real_candles",
    "staleness_sec", "data_quality_score", "adx_14", "asia_high_distance",
    "asia_low_distance", "range_compression", "volatility_spike",
]
