# xauusd_realtime_dl

Module AI độc lập cho nghiên cứu XAUUSD real-time. Không import pipeline/model cũ.

## Cài dependency

```bash
cd AURORA-FX-AI/ai-engine
python -m pip install -r requirements.txt
python -m pip install torch lightgbm pytest
```

PyTorch/LightGBM là optional cho inference/training. Nếu thiếu LightGBM, `LightGBMContextModel.fit()` báo lỗi rõ ràng. NumPy fallback chỉ dùng prior/sequence deterministic, không tạo fake metrics.

## Test

```bash
cd AURORA-FX-AI/ai-engine
python -m pytest xauusd_realtime_dl/tests
```

## Export sample

```bash
python -m xauusd_realtime_dl.export_artifact --dry-run
python -m xauusd_realtime_dl.export_artifact --input sample.json --output artifact.json
```

R2 upload:

```bash
export CLOUDFLARE_API_TOKEN='...'
python -m xauusd_realtime_dl.export_artifact --upload-r2 --account-id ACCOUNT_ID --api-token-env CLOUDFLARE_API_TOKEN
```

Token chỉ đọc từ env. Không đưa token vào argv hoặc source.

## Data contract

Candle hợp lệ phải có open/high/low/close > 0, hữu hạn, high >= low và OHLC nằm trong [low, high]. Candle sai bị loại và đếm trong `invalid_candle_count`.

Quality gate chặn BUY/SELL khi `has_real_candles=false`, staleness quá ngưỡng, history < 64, hoặc invalid ratio quá cao.

## Disclaimer

Chỉ phục vụ nghiên cứu học thuật trên dữ liệu lịch sử/real-time. Không phải khuyến nghị đầu tư hay tín hiệu giao dịch.
