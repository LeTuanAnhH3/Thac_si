import json
import os
import sys
import requests

API_BASE = os.environ.get("AURORA_API_BASE", "https://aurora-fx-api.anhle08012004.workers.dev")

def publish_json(key: str, payload: dict) -> None:
    url = f"{API_BASE.rstrip('/')}/api/artifacts/{key.lstrip('/')}"
    resp = requests.put(url, json=payload, timeout=30)
    resp.raise_for_status()
    print(f"Published {key} -> {resp.status_code}")

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python publish_artifact.py <r2_key> <json_file>")
        sys.exit(1)
    with open(sys.argv[2], "r", encoding="utf-8") as f:
        data = json.load(f)
    publish_json(sys.argv[1], data)
