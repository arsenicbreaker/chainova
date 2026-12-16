"""Public HTTP entry point. Only the reverse proxy may reach port 3010."""
import hashlib
import hmac
import ipaddress
import os
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parent
ORIGIN = "https://chainova.ai.id"
INTERNAL = "http://127.0.0.1:13010"


def reserve(db, user, action, per_user, total):
    day = int(time.time() // 86400)
    with closing(sqlite3.connect(db, timeout=5)) as con, con:
        con.execute("BEGIN IMMEDIATE")
        con.execute("CREATE TABLE IF NOT EXISTS usage(day INTEGER, visitor TEXT, action TEXT)")
        con.execute("DELETE FROM usage WHERE day < ?", (day,))
        count, personal = con.execute(
            "SELECT count(*),coalesce(sum(visitor=?),0) FROM usage WHERE day=? AND action=?",
            (user, day, action)).fetchone()
        if count >= total or personal >= per_user:
            raise HTTPException(429, "Daily demo limit reached. Resets at 00:00 UTC.")
        con.execute("INSERT INTO usage VALUES(?,?,?)", (day, user, action))


def build():
    secret = os.environ["CHAINOVA_QUOTA_SECRET"].encode()
    if len(secret) < 32:
        raise ValueError("Use a random server secret of at least 32 bytes")
    personal = int(os.environ.get("CHAINOVA_PER_IP", "1"))
    total = int(os.environ.get("CHAINOVA_TOTAL", "5"))
    db = ROOT / "chainova.sqlite.usage"
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    tunnel = os.environ.get("CHAINOVA_CLOUDFLARED") == "1"
    hosts = ["chainova.ai.id"]
    if tunnel:
        hosts.extend(["www.chainova.ai.id", "chainova.conoisseur.xyz"])
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

    @app.middleware("http")
    async def headers(request, call_next):
        if tunnel and request.url.hostname in hosts[1:]:
            return RedirectResponse(ORIGIN + "/" + request.url.path.lstrip("/"), status_code=308)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    async def forward(request: Request):
        try:
            address = ipaddress.ip_address(request.headers["cf-connecting-ip" if tunnel else "x-real-ip"])
        except (KeyError, ValueError):
            raise HTTPException(403, "Missing trusted proxy address")
        ip = str(ipaddress.ip_network(f"{address}/64", strict=False)) if address.version == 6 else str(address)
        visitor = hmac.new(secret, ip.encode(), hashlib.sha256).hexdigest()
        cookie = request.cookies.get("__Host-chainova") or secrets.token_hex(32)
        owner = hmac.new(secret, ("session:"+cookie).encode(), hashlib.sha256).hexdigest()
        headers = {"X-Chainova": "local", "X-Visitor": owner}
        path = request.url.path
        payload = b""
        if request.method == "POST":
            if request.headers.get("origin") != ORIGIN or request.headers.get("x-chainova") != "local":
                raise HTTPException(403, "Invalid origin")
            async for chunk in request.stream():
                if len(payload) + len(chunk) > 2048:
                    raise HTTPException(413, "Request too large")
                payload += chunk
            key = request.headers.get("idempotency-key", "")
            if not key or len(key) > 70:
                raise HTTPException(400, "Request key required")
            headers.update({"Origin": INTERNAL, "Content-Type": "application/json",
                            "Idempotency-Key": owner + ":" + key})
            if path.startswith("/local/start/"):
                async with httpx.AsyncClient(base_url=INTERNAL, trust_env=False) as client:
                    ready = (await client.get("/local/model")).raise_for_status().json()["enabled"]
                if not ready:
                    raise HTTPException(503, "Agent temporarily unavailable. No quota used.")
                reserve(db, visitor, "model", personal, total)
            elif path.startswith("/local/escrow/"):
                reserve(db, visitor, "lab", 4, 40)
            elif "/review/" in path:
                reserve(db, visitor, "review", 6, 80)
            else:
                reserve(db, visitor, "create", 4, 60)
        async with httpx.AsyncClient(base_url=INTERNAL, trust_env=False, timeout=70) as client:
            result = await client.request(request.method, path, params=request.query_params,
                                          content=payload, headers=headers)
        response = Response(result.content, result.status_code, media_type=result.headers.get("content-type"))
        if not request.cookies.get("__Host-chainova"):
            response.set_cookie("__Host-chainova", cookie, secure=True, httponly=True, samesite="lax", max_age=604800)
        return response

    @app.get("/index.html")
    def home():
        return RedirectResponse("/")

    app.add_api_route("/", forward, methods=["GET"])
    app.add_api_route("/local/model", forward, methods=["GET"])
    app.add_api_route("/api/v1/bounties", forward, methods=["GET","POST"])
    app.add_api_route("/api/v1/bounties/{bid:uuid}", forward, methods=["GET"])
    app.add_api_route("/api/v1/bounties/{bid:uuid}/review/{action}", forward, methods=["POST"])
    app.add_api_route("/local/start/{bid:uuid}", forward, methods=["POST"])
    app.add_api_route("/local/escrow/{scenario}", forward, methods=["POST"])
    app.add_api_route("/prototype.html", forward, methods=["GET"])
    app.mount("/", StaticFiles(directory=ROOT.parent/"dist"))
    return app
