# AURORA-FX AI

A research-oriented prototype for historical XAUUSD market-regime classification,
volatility analysis, and anomaly detection. It is not a trading system and does not
generate live trading signals or execute transactions.

## Architecture
- `frontend/`: React + TypeScript + Vite dashboard
- `backend/`: Cloudflare Worker API + D1 binding
- `database/`: D1 schema and seed metadata
- `ai-engine/`: Python research pipeline (pandas, scikit-learn)

## Prerequisites
- Node.js 20+
- Python 3.10+
- A Cloudflare account for deployment (optional during local development)

## 1. Frontend
```bash
cd frontend
npm install
npm run dev
```

## 2. Worker API locally
```bash
cd backend
npm install
npx wrangler dev
```
The Worker runs on `http://localhost:8787`. For local D1, Wrangler uses the
`preview_database_id` placeholder only after you create a local database or update
the config. You can first test `/api/health` without D1.

## 3. Initialize D1
Create a D1 database:
```bash
cd backend
npx wrangler d1 create aurora_fx_db
```
Copy the returned `database_id` into `backend/wrangler.jsonc`, replacing
`REPLACE_WITH_D1_DATABASE_ID`. Then apply the schema:
```bash
npx wrangler d1 execute aurora_fx_db --remote --file ../database/schema.sql
```

## 4. Deploy
From `backend/`:
```bash
npm install
npx wrangler deploy
```
The Worker serves the Vite build from `frontend/dist` through the `assets` binding.
Build the frontend before deploying:
```bash
cd frontend
npm run build
cd ../backend
npx wrangler deploy
```

## 5. AI research engine
```bash
cd ai-engine
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
source .venv/bin/activate
pip install -r requirements.txt
python run_research.py --input data/sample_xauusd.csv --output outputs
```
The included sample is synthetic and is only for testing the pipeline. Replace it
with appropriately licensed historical data before conducting research.

## CSV format
Required columns: `timestamp, open, high, low, close`
Optional: `volume`. Timestamps should be ISO-8601 or parseable by pandas.

## Research safeguards
Use historical/offline data only. Evaluate models with chronological splits to reduce
look-ahead leakage. Report uncertainty and limitations; do not interpret model outputs
as investment recommendations.
