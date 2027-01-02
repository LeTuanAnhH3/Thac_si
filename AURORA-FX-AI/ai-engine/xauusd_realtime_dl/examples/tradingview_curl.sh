#!/usr/bin/env bash
set -euo pipefail
WORKER_URL="${WORKER_URL:-https://aurora-fx-api.anhle08012004.workers.dev}"
SECRET="${TRADINGVIEW_SECRET:-<SECRET>}"
curl -i -X POST "${WORKER_URL}/api/ingest/tradingview" \
  -H "content-type: application/json" \
  -H "x-tradingview-secret: ${SECRET}" \
  --data-binary @examples/tradingview_multiframe_payload.json
