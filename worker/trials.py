"""Three sequential local trials. Keeps failures and never approves a merge."""
import hashlib
import json
import secrets
import subprocess
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from backend import create_app
from claim import run
from solve import ROOT
from web import LocalRepo


def fixture_hash():
    return hashlib.sha256(b"\0".join((ROOT/"fixture"/name).read_bytes()
                          for name in ("orders.py", "test_orders.py", "issue.md"))).hexdigest()


def trial():
    keys = {r: secrets.token_hex(24) for r in ("admin", "worker")}
    with tempfile.TemporaryDirectory() as temp:
        app = create_app(LocalRepo(), Path(temp)/"db", keys, "demo")
        with TestClient(app, base_url="http://test/api/v1/") as client:
            deadline = datetime.now(timezone.utc) + timedelta(hours=1)
            creation = client.post("bounties", headers={"Authorization":"Bearer "+keys["admin"],
                                   "Idempotency-Key":uuid4().hex},
                                   json=dict(issueUrl="https://github.com/demo/orders/issues/1",
                                             branch="demo", reward=25, deadline=deadline.isoformat()))
            bid = creation.raise_for_status().json()["id"]
            client.headers["Authorization"] = "Bearer "+keys["worker"]
            started = time.monotonic()
            error = None
            try:
                run(client, bid, bid)
            except (Exception, SystemExit) as exc:
                error = type(exc).__name__
            detail = client.get("bounties/"+bid).raise_for_status().json()
            rid = detail.get("runId")
            report = ROOT/"evidence"/str(rid)/"run.json"
            data = json.loads(report.read_text()) if report.exists() else {}
            return dict(bounty=bid, session=rid, sdk=data.get("sdk"), model=data.get("model"),
                        mode=data.get("mode"), status=detail["status"], reason=data.get("reason", error),
                        seconds=data.get("seconds"), totalSeconds=round(time.monotonic()-started,2),
                        calls=data.get("llm_calls"), tools=data.get("sdk_tool_calls"), attempts=data.get("attempts"))


if __name__ == "__main__":
    revision = None
    if (ROOT.parent/".git").exists():
        revision = subprocess.check_output(["git","rev-parse","HEAD"], cwd=ROOT, text=True).strip()
    batch = dict(revision=revision, fixtureSha256=fixture_hash(), scope="local simulation", trials=[])
    output = ROOT/"evidence"/("trials-"+uuid4().hex+".json")
    print(output, flush=True)
    for i in range(3):
        if fixture_hash() != batch["fixtureSha256"]:
            raise RuntimeError("Fixture changed")
        result = trial()
        batch["trials"].append(result)
        output.write_text(json.dumps(batch, indent=2), encoding="utf8")
        print(result, flush=True)
    raise SystemExit(sum(t["status"] == "submitted" for t in batch["trials"]) < 2)
