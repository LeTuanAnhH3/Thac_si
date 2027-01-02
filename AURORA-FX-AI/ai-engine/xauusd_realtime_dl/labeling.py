"""Triple-barrier labels and embargoed walk-forward splits."""
from __future__ import annotations
from typing import Any, Iterable
from .config import LabelConfig

def barrier_event(candles: list[dict[str, Any]], entry_index: int, atr: float, config: LabelConfig | None = None) -> dict[str, Any]:
    cfg = config or LabelConfig()
    entry = float(candles[entry_index]["close"])
    upper, lower = entry + cfg.atr_multiplier * atr, entry - cfg.atr_multiplier * atr
    start = candles[entry_index]["timestamp"]
    for c in candles[entry_index + 1:]:
        if float(c["timestamp"]) - float(start) > cfg.horizon_sec:
            return {"label": "HOLD", "outcome": "FLAT", "event": "horizon", "barrier": None}
        high, low = float(c["high"]), float(c["low"])
        if high >= upper:
            return {"label": "BUY", "outcome": "WIN", "event": "upper", "barrier": upper}
        if low <= lower:
            return {"label": "SELL", "outcome": "LOSS", "event": "lower", "barrier": lower}
    return {"label": "UNKNOWN", "outcome": None, "event": "insufficient_future", "barrier": None}

def label_triple_barrier(candles: list[dict[str, Any]], entry_index: int, atr: float, config: LabelConfig | None = None) -> dict[str, Any]:
    return barrier_event(candles, entry_index, atr, config)

def generate_labels(candles: list[dict[str, Any]], atrs: list[float], config: LabelConfig | None = None) -> list[dict[str, Any]]:
    out = []
    for i, atr in enumerate(atrs):
        if i >= len(candles): break
        result = label_triple_barrier(candles, i, atr, config)
        out.append({"timestamp": candles[i]["timestamp"], **result})
    return out

def horizon_remaining(created_at: float, now: float, horizon_sec: int = 300) -> float:
    return max(0.0, horizon_sec - (now - created_at))

def walk_forward_splits(timestamps: list[float], n_splits: int = 5, test_ratio: float = .2, embargo_sec: int = 300) -> list[dict[str, Any]]:
    if len(timestamps) < 2 or n_splits < 1: return []
    test_size = max(1, int(len(timestamps) * test_ratio))
    step = max(1, (len(timestamps) - test_size) // n_splits)
    out = []
    for fold in range(n_splits):
        test_end = len(timestamps) - fold * step
        test_start = max(0, test_end - test_size)
        train_end = max(0, test_start - 1)
        if train_end < 1: continue
        embargo_start = timestamps[test_start] - embargo_sec
        embargo_end = timestamps[test_start]
        out.append({"fold": fold, "train_start": timestamps[0], "train_end": timestamps[train_end - 1],
                    "embargo_start": embargo_start, "embargo_end": embargo_end,
                    "test_start": timestamps[test_start], "test_end": timestamps[test_end - 1],
                    "train_count": train_end, "test_count": test_end - test_start})
    return out

def embargoed_walk_forward_splits(timestamps: list[float], n_splits: int = 5, test_ratio: float = .2, embargo_sec: int = 300) -> list[dict[str, Any]]:
    return walk_forward_splits(timestamps, n_splits, test_ratio, embargo_sec)
