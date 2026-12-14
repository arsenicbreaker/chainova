"""Loopback-only demo. GitHub is simulated, model and Docker are real."""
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

ORIGIN = "http://127.0.0.1:8000"
DIST = ROOT.parent / "dist"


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

    @app.post("/local/start/{bid}", status_code=202)
    def start(bid: UUID, request: Request, tasks: BackgroundTasks):
        if request.headers.get("x-chainova") != "local" or request.headers.get("origin") != ORIGIN:
            raise HTTPException(403, "Local browser required")
        with worker() as client:
            b = client.get("bounties/" + bid.hex)
            require(b.is_success and b.json()["status"] == "open", "Bounty unavailable")
            result = client.post(f"bounties/{bid.hex}/claim",
                                 headers={"Idempotency-Key": secrets.token_hex(16)})
            require(result.is_success, "Bounty already claimed or expired")
        tasks.add_task(execute, bid.hex, result.json())
        return {"status": "claimed"}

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
    uvicorn.run(build(), host="127.0.0.1", port=8000)
