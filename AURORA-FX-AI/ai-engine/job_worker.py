import json, os, tempfile, time
from pathlib import Path
import requests

API_BASE = os.environ.get("AURORA_API_BASE", "http://localhost:8787")
POLL_SECONDS = float(os.environ.get("AURORA_POLL_SECONDS", "5"))

def status(job_id, state, error=None):
    requests.post(f"{API_BASE}/api/jobs/{job_id}", json={"status": state, "error": error}, timeout=15).raise_for_status()

def run_job(job):
    pipeline = job["pipeline"]
    input_key = job.get("input_key")
    if not input_key:
        raise ValueError("input_key is required")
    response = requests.get(f"{API_BASE}/api/artifacts/{input_key}", timeout=30)
    response.raise_for_status()
    with tempfile.TemporaryDirectory() as directory:
        input_path = Path(directory) / "input.csv"
        output_path = Path(directory) / "output.json"
        input_path.write_bytes(response.content)
        if pipeline == "compare":
            from pipeline_compare import run
            report = run(str(input_path), str(output_path))
        elif pipeline == "walkforward":
            from pipeline_walkforward import run_walkforward
            report = run_walkforward(str(input_path), str(output_path))
        elif pipeline == "shap":
            from pipeline_shap import run
            report = run(str(input_path), str(output_path))
        elif pipeline == "risk":
            from pipeline_risk import run
            report = run(str(input_path), str(output_path))
        else:
            raise ValueError(f"Unknown pipeline: {pipeline}")
        output_key = job.get("output_key") or f"jobs/{job['job_id']}/output.json"
        requests.put(f"{API_BASE}/api/artifacts/{output_key}", json=report, timeout=30).raise_for_status()

def main():
    while True:
        response = requests.get(f"{API_BASE}/api/jobs/next", timeout=15)
        response.raise_for_status()
        job = response.json().get("job")
        if not job:
            time.sleep(POLL_SECONDS)
            continue
        try:
            run_job(job)
            status(job["id"], "succeeded")
        except Exception as error:
            status(job["id"], "failed", str(error))

if __name__ == "__main__":
    main()
