from dataclasses import dataclass

@dataclass(frozen=True)
class FeatureConfig:
    atr_period: int = 14
    atr7_period: int = 7
    atr30_period: int = 30
    log_return_std_period: int = 30
    liquidity_lookback: int = 20
    swing_lookback: int = 5
    bos_atr_multiplier: float = 1.0
    sequence_length: int = 64
    max_staleness_sec: float = 120.0
    max_invalid_candle_ratio: float = 0.10
    adx_period: int = 14

@dataclass(frozen=True)
class LabelConfig:
    atr_multiplier: float = 1.5
    horizon_sec: int = 300
