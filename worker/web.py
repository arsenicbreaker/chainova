"""Loopback-only demo. GitHub is simulated, model and Docker are real."""
import json
import os
import subprocess
from threading import Lock

import secrets
import time
from uuid import UUID

import httpx
import uvicorn
from fastapi import BackgroundTasks, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from backend import PREFIX, create_app
from claim import run
from publisher import require
from solve import ROOT
from verification import decide

PORT = int(os.environ.get("CHAINOVA_INTERNAL_PORT", "8000"))
ORIGIN = f"http://127.0.0.1:{PORT}"
DIST = ROOT.parent / "dist"


def check_funding(b):
    terms = b["escrow"]
    expected = [int(terms["poster"], 16), int(terms["agent"], 16),
                int(b["deadline"]), b["reward"] * 10**6, 1, 0, 0]
    call = {"to": "0x360199E70FC97331C6404E9074f1Ff67f1da887A",
            "data": "0xbf5522da" + terms["key"][2:]}
    try:
        response = httpx.post("https://base-sepolia-rpc.publicnode.com", timeout=10,
                              json={"jsonrpc":"2.0","id":1,"method":"eth_call","params":[call,"latest"]})
        raw = response.raise_for_status().json()["result"]
        if not isinstance(raw, str) or len(raw) != 450 or not raw.startswith("0x"):
            raise ValueError()
        actual = [int(raw[i:i+64], 16) for i in range(2,450,64)]
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        raise HTTPException(503, "Could not verify Base Sepolia escrow")
    require(actual == expected, "Fund this bounty on Base Sepolia first")


class LocalRepo:
    repo = "demo/orders"
    actor = "OpenMinion"
    local = True

    def inspect(self, issue, branch):
        require(issue == 1 and branch == "demo", "Select demo/orders issue #1 on demo")
        return dict(baseSha="local-fixture", issue=(ROOT / "fixture/issue.md").read_text(),
                    source=(ROOT / "fixture/orders.py").read_text())

    def publish(self, b, source):
        return dict(simulated=True, submittedAt=time.time())


def build():
    keys = {role: secrets.token_hex(32) for role in ("admin", "worker")}
    app = create_app(LocalRepo(), ROOT / "chainova.sqlite", keys, "demo")

    @app.middleware("http")
    async def browser(request: Request, call_next):
        path = request.url.path
        if request.method == "POST":
            if request.headers.get("origin") not in (None, ORIGIN):
                return JSONResponse({"detail": "Invalid origin"}, 403)
        if request.headers.get("x-chainova") == "local":
            if request.method == "GET" or path == PREFIX + "/bounties" or "/review/" in path:
                request.scope["headers"].append((b"authorization", ("Bearer "+keys["admin"]).encode()))
        response = await call_next(request)
        response.headers["X-Frame-Options"] = "DENY"
        return response

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])

    def worker():
        return httpx.Client(base_url=ORIGIN + PREFIX + "/", trust_env=False, timeout=180,
                            headers={"Authorization": "Bearer " + keys["worker"]})

    def execute(bid, reserved):
        with worker() as client:
            try:
                run(client, bid, bid, reserved)
            except (Exception, SystemExit) as error:
                b = client.get("bounties/" + bid).raise_for_status().json()
                if b["status"] == "claimed":
                    client.post(f"runs/{b['runId']}/events",
                                headers={"Idempotency-Key": bid + ":error"},
                                json=dict(seq=len(b["events"])+1, name="failed",
                                          result=type(error).__name__)).raise_for_status()

    @app.get("/local/model")
    def model_status():
        return {"enabled": all(os.environ.get(k,"").strip() for k in
                ("ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "ANTHROPIC_MODEL"))}

    @app.post("/local/start/{bid}", status_code=202)
    def start(bid: UUID, request: Request, tasks: BackgroundTasks):
        if request.headers.get("x-chainova") != "local" or request.headers.get("origin") != ORIGIN:
            raise HTTPException(403, "Local browser required")
        with worker() as client:
            b = client.get("bounties/" + bid.hex)
            require(b.is_success and b.json()["status"] == "open"
                    and b.json().get("visitor") == request.headers.get("x-visitor"), "Bounty unavailable")
            if b.json().get("escrow"):
                check_funding(b.json())
            result = client.post(f"bounties/{bid.hex}/claim",
                                 headers={"Idempotency-Key": secrets.token_hex(16)})
            require(result.is_success, "Bounty already claimed or expired")
        tasks.add_task(execute, bid.hex, result.json())
        return {"status": "claimed"}

    lab_lock = Lock()

    @app.post("/local/escrow/{scenario}")
    def escrow_lab(scenario: str, request: Request, bid: UUID | None = None):
        if request.headers.get("x-chainova") != "local" or request.headers.get("origin") != ORIGIN:
            raise HTTPException(403, "Local browser required")
        require(scenario in ("release", "refund"), "Unknown scenario")
        if not lab_lock.acquire(blocking=False):
            raise HTTPException(409, "Another escrow demo is running")
        try:
            data = dict(scenario=scenario, amount=20)
            if scenario == "release":
                require(bid, "Choose a verified local example")
                with worker() as client:
                    response = client.get("bounties/" + bid.hex)
                    require(response.is_success, "Unknown example")
                    b = response.json()
                require(b.get("visitor") == request.headers.get("x-visitor"), "Unknown example")
                require(b.get("simulated") and b.get("review") and b.get("ciHistory")
                        and not b.get("runningCI"), "Completed local verification required")
                result = decide(b, b["review"], b["ciHistory"][-1])
                require(result["decision"] == "eligible" and result == b.get("verification"),
                        "Evidence changed or incomplete")
                require(0 < b["reward"] <= 1_000_000, "Amount outside demo range")
                data.update(amount=b["reward"], session=b["runId"], hash=result["evidenceHash"],
                            revision=b["review"]["headSha"])
            output = subprocess.run(["node", "replay.mjs"], cwd=ROOT.parent/"escrow",
                                    input=json.dumps(data), capture_output=True, text=True, timeout=60,
                                    env={k:v for k,v in os.environ.items()
                                         if k in {"PATH", "SYSTEMROOT", "TEMP", "TMP", "USERPROFILE"}})
            if output.returncode:
                raise HTTPException(503, "Local EVM unavailable. Check the escrow dependencies.")
            return json.loads(output.stdout)
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise HTTPException(503, "Local Node or Anvil unavailable") from exc
        finally:
            lab_lock.release()

    @app.get("/index.html")
    def legacy_home():
        return RedirectResponse("/")

    @app.get("/prototype.html")
    def prototype():
        return FileResponse(DIST / "index.html")

    @app.get("/")
    def home():
        return FileResponse(DIST / "local.html")

    app.mount("/", StaticFiles(directory=DIST))
    return app


if __name__ == "__main__":
    uvicorn.run(build(), host="127.0.0.1", port=PORT)
