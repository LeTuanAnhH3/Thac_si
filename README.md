# Thac_si - AURORA-FX AI Research Lab

Nen tang nghien cuu du lieu lich su XAUUSD tren Cloudflare Workers, D1 (aurora_fx_db), R2 (aurora-fx-artifacts), va Python AI Engine offline.

> Luu y: Ket qua chi phuc vu nghien cuu hoc thuat tren du lieu lich su; khong phai khuyen nghi dau tu hay tin hieu giao dich.

## Chay AI Engine
```bash
cd AURORA-FX-AI/ai-engine
python3 -m pip install -r requirements.txt
python3 run_research.py --input data/sample_xauusd.csv --output reports/kmeans_baseline
python3 publish_artifact.py experiments/kmeans_baseline.json reports/kmeans_baseline/experiment_report.json
```
