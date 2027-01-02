"""Deterministic candle feature extraction for XAUUSD research."""
from __future__ import annotations
from datetime import datetime, timezone
import math
from typing import Any, Iterable
import numpy as np
from .config import FeatureConfig
from .schema import FEATURE_NAMES, FEATURE_SCHEMA_VERSION

def _timestamp(value: Any) -> float:
    if isinstance(value, (int, float)):
        return float(value)
    return datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()

def _valid(c: dict[str, Any]) -> bool:
    vals = [c.get(k) for k in ("open", "high", "low", "close")]
    if any(not isinstance(v, (int, float)) or not math.isfinite(float(v)) or float(v) <= 0 for v in vals):
        return False
    o, h, l, x = map(float, vals)
    return h >= l and l <= o <= h and l <= x <= h

def _atr(candles: list[dict[str, Any]], period: int, index: int) -> float:
    start = max(0, index - period + 1)
    ranges = [float(c["high"]) - float(c["low"]) for c in candles[start:index + 1]]
    return float(np.mean(ranges)) if ranges else 0.0

def _session_flags(hour: float) -> dict[str, float]:
    return {
        "is_asia": float(0 <= hour < 8),
        "is_europe": float(7 <= hour < 16),
        "is_overlap": float(12 <= hour < 16),
        "is_us": float(12 <= hour < 21),
        "is_outside_session": float(not (0 <= hour < 8 or 7 <= hour < 16 or 12 <= hour < 21)),
    }

def extract_candle_features(
    candles: Iterable[dict[str, Any]],
    alignment: dict[str, float] | None = None,
    has_real_candles: bool = True,
    staleness_sec: float = 0.0,
    config: FeatureConfig | None = None,
) -> dict[str, Any]:
    """Extract one feature vector per valid candle. Invalid candles are counted and skipped."""
    cfg = config or FeatureConfig()
    raw = list(candles)
    valid = [c for c in raw if _valid(c)]
    invalid_count = len(raw) - len(valid)
    valid.sort(key=lambda c: _timestamp(c["timestamp"]))
    if not valid:
        return {"feature_schema_version": FEATURE_SCHEMA_VERSION, "timestamp": None, "timeframe": None,
                "feature_names": FEATURE_NAMES, "feature_values": {}, "invalid_candle_count": invalid_count,
                "has_real_candles": has_real_candles, "staleness_sec": staleness_sec,
                "data_quality_score": 0.0, "rows": []}
    rows: list[dict[str, Any]] = []
    alignment = alignment or {}
    directions = [alignment.get(k, 0.0) for k in ("1m","3m","5m","15m","30m","1h","2h","4h","1d","1w","1mo","1y")]
    up = sum(x > 0 for x in directions)
    down = sum(x < 0 for x in directions)
    flat = sum(x == 0 for x in directions)
    align_score = float(alignment.get("alignment_score", 0.0))
    for i, c in enumerate(valid):
        o, h, l, x = map(float, (c["open"], c["high"], c["low"], c["close"]))
        span = h - l
        body = abs(x - o)
        atr14 = _atr(valid, cfg.atr_period, i)
        atr7 = _atr(valid, cfg.atr7_period, i)
        atr30 = _atr(valid, cfg.atr30_period, i)
        prev = float(valid[i - 1]["close"]) if i else x
        log_ret = math.log(x / prev) if prev > 0 and i else 0.0
        returns = []
        for j in range(max(1, i - cfg.log_return_std_period + 1), i + 1):
            a, b = float(valid[j - 1]["close"]), float(valid[j]["close"])
            if a > 0 and b > 0: returns.append(math.log(b / a))
        std_ret = float(np.std(returns)) if len(returns) > 1 else 0.0
        fvg_bull = float(i >= 2 and l > float(valid[i - 2]["high"]))
        fvg_bear = float(i >= 2 and h < float(valid[i - 2]["low"]))
        fvg_size = max(0.0, l - float(valid[i - 2]["high"])) if fvg_bull else max(0.0, float(valid[i - 2]["low"]) - h) if fvg_bear else 0.0
        lookback = valid[max(0, i - cfg.liquidity_lookback):i]
        sweep_h = float(bool(lookback and h > max(float(v["high"]) for v in lookback) and x < max(float(v["high"]) for v in lookback)))
        sweep_l = float(bool(lookback and l < min(float(v["low"]) for v in lookback) and x > min(float(v["low"]) for v in lookback)))
        swing = valid[max(0, i - cfg.swing_lookback):i]
        swing_h = max((float(v["high"]) for v in swing), default=h)
        swing_l = min((float(v["low"]) for v in swing), default=l)
        bos_bull = float(x > swing_h and body > cfg.bos_atr_multiplier * atr14)
        bos_bear = float(x < swing_l and body > cfg.bos_atr_multiplier * atr14)
        ts = _timestamp(c["timestamp"])
        hour = datetime.fromtimestamp(ts, timezone.utc).hour + datetime.fromtimestamp(ts, timezone.utc).minute / 60
        session = _session_flags(hour)
        quality = 1.0 if has_real_candles and staleness_sec <= cfg.max_staleness_sec else 0.25
        asia=[v for v in valid[max(0,i-24):i+1] if 0<=datetime.fromtimestamp(_timestamp(v["timestamp"]),timezone.utc).hour<8]
        asia_high=max((float(v["high"]) for v in asia),default=h);asia_low=min((float(v["low"]) for v in asia),default=l)
        tr=[]
        for j in range(max(1,i-cfg.adx_period+1),i+1):
            prev=float(valid[j-1]["close"]);v=valid[j];tr.append(max(float(v["high"])-float(v["low"]),abs(float(v["high"])-prev),abs(float(v["low"])-prev)))
        adx=float(np.mean(tr))/atr14 if atr14 and tr else 0.0
        values = {
            "body_ratio": body / span if span else 0.0,
            "upper_wick_ratio": (h - max(o, x)) / span if span else 0.0,
            "lower_wick_ratio": (min(o, x) - l) / span if span else 0.0,
            "clv": ((x - l) - (h - x)) / span if span else 0.0,
            "direction": 1.0 if x > o else -1.0 if x < o else 0.0,
            "log_return": log_ret, "normalized_range": span / atr14 if atr14 else 0.0,
            "fvg_bull": fvg_bull, "fvg_bear": fvg_bear,
            "fvg_normalized": fvg_size / atr14 if atr14 else 0.0,
            "liquidity_sweep_high": sweep_h, "liquidity_sweep_low": sweep_l,
            "sweep_asia_high": 0.0, "sweep_asia_low": 0.0,
            "bos_bull": bos_bull, "bos_bear": bos_bear,
            "choch_bull": float(bos_bull and i > 0 and float(valid[i - 1]["close"]) < swing_h),
            "choch_bear": float(bos_bear and i > 0 and float(valid[i - 1]["close"]) > swing_l),
            "hour_sin": math.sin(2 * math.pi * hour / 24),
            "hour_cos": math.cos(2 * math.pi * hour / 24),
            **session,
            "alignment_score": align_score,
            "alignment_up_ratio": up / 12, "alignment_down_ratio": down / 12,
            "alignment_flat_ratio": flat / 12,
            "alignment_dispersion": float(np.std(directions)),
            "alignment_is_consensus": float(up == 5 or down == 5),
            "alignment_is_conflict": float(up > 0 and down > 0),
            "atr_7": atr7, "atr_30": atr30,
            "atr_ratio_7_30": atr7 / atr30 if atr30 else 0.0,
            "std_log_return_30": std_ret,
            "has_real_candles": float(has_real_candles),
            "staleness_sec": staleness_sec,
            "data_quality_score": quality,
            "adx_14": adx,
            "asia_high_distance": (h-asia_high)/atr14 if atr14 else 0.0,
            "asia_low_distance": (l-asia_low)/atr14 if atr14 else 0.0,
            "range_compression": 1.0 if atr7 and atr30 and atr7/atr30<.7 else 0.0,
            "volatility_spike": 1.0 if atr7 and atr30 and atr7/atr30>1.3 else 0.0,
        }
        rows.append({"timestamp": ts, "timeframe": c.get("timeframe"), "feature_values": values})
    return {"feature_schema_version": FEATURE_SCHEMA_VERSION, "timestamp": rows[-1]["timestamp"],
            "timeframe": rows[-1]["timeframe"], "feature_names": FEATURE_NAMES,
            "feature_values": rows[-1]["feature_values"], "invalid_candle_count": invalid_count,
            "has_real_candles": has_real_candles, "staleness_sec": staleness_sec,
            "data_quality_score": rows[-1]["feature_values"]["data_quality_score"], "rows": rows}

def build_sequence(features: dict[str, Any], sequence_length: int = 64) -> np.ndarray:
    rows = features.get("rows", [])
    names = features.get("feature_names", FEATURE_NAMES)
    if len(rows) < sequence_length:
        raise ValueError("insufficient_history")
    values = np.array([[r["feature_values"].get(n, 0.0) for n in names] for r in rows[-sequence_length:]], dtype=float)
    mean, std = values.mean(axis=0), values.std(axis=0)
    std[std == 0] = 1.0
    return (values - mean) / std
