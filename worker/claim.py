"""Claim one bounty and submit the native worker's evidence."""
import argparse
import json
import os
import uuid

import httpx

from solve import ROOT, solve


def run(client, bid, key, reserved=None):
    def post(path, suffix, data=None):
        response = client.post(path, json=data, headers={"Idempotency-Key": key + ":" + suffix})
        response.raise_for_status()
        return response.json()

    def send_event(seq, event):
        post(f"runs/{rid}/events", str(seq),
             dict(seq=seq, name=event["tool"], result=event["result"], seconds=event.get("seconds")))

    claim = reserved or post(f"bounties/{bid}/claim", "claim")
    rid = uuid.UUID(claim["runId"]).hex
    folder = ROOT / "evidence" / rid
    if not (folder / "run.json").exists():
        solve(rid, claim=claim, on_event=send_event)
    report = json.loads((folder / "run.json").read_text())
    events = list(report["events"])
    if report["status"] != "Passed":
        events.append({"tool": "failed", "result": report["reason"]})
    for seq, event in enumerate(events, 1):
        send_event(seq, event)
    if report["status"] != "Passed":
        raise SystemExit("Worker failed. No PR requested.")
    proposal = dict(baseSha=report["baseSha"], source=(folder / "orders.py.txt").read_text(),
                    diff=(folder / f"patch-{report['attempts']}.diff").read_text())
    result = post(f"runs/{rid}/proposals", "proposal", proposal)
    (folder / "submission.json").write_text(json.dumps(result, indent=2))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("bounty")
    args = parser.parse_args()
    bid = uuid.UUID(args.bounty).hex
    with httpx.Client(base_url="http://127.0.0.1:8000/api/v1/", timeout=180,
                      headers={"Authorization": "Bearer " + os.environ["WORKER_KEY"]}) as client:
        print(run(client, bid, bid))
