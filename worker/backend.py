"""Single-worker local API. Run with uvicorn backend:build --factory."""
import difflib
import hashlib
import json
import os
import re
import secrets
import sqlite3
import tempfile
import time
import uuid
from contextlib import closing, contextmanager
from pathlib import Path

from fastapi import BackgroundTasks, FastAPI, Header, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from publisher import GitHub, require
from solve import ROOT, Job, valid

PREFIX = "/api/v1"


def settlement_proof(b):
    from verification import decide
    if not (b.get("mode") == "testnet" and b.get("simulated") and b.get("status") == "submitted"
            and b.get("review") and b.get("ciHistory") and not b.get("runningCI")
            and b["escrow"]["key"] == "0x"+b["id"].zfill(64)):
        return None
    review = b["review"]
    result = decide(b, review, b["ciHistory"][-1])
    if result["decision"] != "eligible" or result != b.get("verification"):
        return None
    return dict(revision="0x"+review["headSha"].zfill(64), evidence="0x"+result["evidenceHash"])


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Bounty(Body):
    issueUrl: str
    branch: str
    reward: int = Field(gt=0)
    deadline: AwareDatetime
    poster: str | None = Field(default=None, pattern=r"^0x[0-9a-fA-F]{40}$")
    agent: str | None = Field(default=None, pattern=r"^0x[0-9a-fA-F]{40}$")


class Event(Body):
    seq: int = Field(ge=1)
    seconds: float | None = Field(default=None, ge=0)
    name: str = Field(pattern="^(baseline|read_issue|read_source|apply_patch|run_tests|failed)$")
    result: str = Field(max_length=160)


class Proposal(Body):
    baseSha: str
    source: str = Field(max_length=1200)
    diff: str = Field(max_length=4000)


def verify(source, diff):
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / "work"
        folder.mkdir()
        job = Job(folder, Path(tmp))
        expected = "".join(difflib.unified_diff(job.original.splitlines(True), source.splitlines(True),
                                               "a/orders.py", "b/orders.py"))
        require(valid(source) and diff == expected and diff, "Invalid source or diff")
        job.check(baseline=True)
        job.patch("orders.py", source)
        job.check()
        require(job.done, "Publisher tests failed")


def create_app(github, db, keys, branch):
    if len(set(keys.values())) != 2 or any(not k for k in keys.values()):
        raise ValueError("Set separate maintainer and worker credentials")
    app = FastAPI()
    with closing(sqlite3.connect(db)) as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS bounties(id TEXT PRIMARY KEY, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS requests(key TEXT PRIMARY KEY, hash TEXT, result TEXT);
        """)

    @contextmanager
    def transaction(request, role=None, key=None, body=None):
        auth = request.headers.get("Authorization", "")
        if not any(secrets.compare_digest(auth, "Bearer " + token)
                   for name, token in keys.items() if role is None or name == role):
            raise HTTPException(401, "Invalid credentials")
        con = sqlite3.connect(db, timeout=90)
        try:
            with con:
                if role:
                    if not key or len(key) > 150:
                        raise HTTPException(400, "Missing or invalid Idempotency-Key")
                    con.execute("BEGIN IMMEDIATE")
                    k = role + ":" + key
                    digest = hashlib.sha256((request.url.path + json.dumps(body, sort_keys=True)).encode()).hexdigest()
                    row = con.execute("SELECT hash,result FROM requests WHERE key=?", (k,)).fetchone()
                    if row:
                        require(row[0] == digest, "Key reused with different request")
                        yield con, json.loads(row[1])
                        return
                result = {}
                yield con, result
                if role:
                    con.execute("INSERT INTO requests VALUES (?,?,?)", (k, digest, json.dumps(result)))
        finally:
            con.close()

    def all_rows(con):
        return [json.loads(r[0]) for r in con.execute("SELECT data FROM bounties")]

    def find(con, value, field="id"):
        for b in all_rows(con):
            if b.get(field) == value and b["repo"] == github.repo:
                return b
        raise HTTPException(404, "Unknown bounty or run")

    def save(con, b):
        con.execute("INSERT OR REPLACE INTO bounties VALUES (?,?)", (b["id"], json.dumps(b)))

    @app.get(PREFIX + "/bounties")
    def listing(request: Request, status: str = "", repo: str = "", mode: str = ""):
        with transaction(request) as (con, _):
            return [b for b in all_rows(con) if b.get("visitor") == request.headers.get("x-visitor")
                    and b["repo"] == github.repo and
                    (not status or b["status"] == status) and (not repo or b["repo"] == repo)
                    and (not mode or b["mode"] == mode)]

    @app.get(PREFIX + "/bounties/{bid}")
    def detail(request: Request, bid: str):
        with transaction(request) as (con, _):
            b = find(con, bid)
            if request.headers.get("x-visitor") and request.headers["x-visitor"] != b.get("visitor"):
                raise HTTPException(404, "Unknown bounty")
            if b.get("escrow"):
                b["settlementProof"] = settlement_proof(b)
            return b

    @app.post(PREFIX + "/bounties")
    def create(request: Request, data: Bounty, idempotency_key: str = Header()):
        with transaction(request, "admin", idempotency_key, data.model_dump(mode="json")) as (con, res):
            if res:
                return res
            match = re.fullmatch(re.escape(f"https://github.com/{github.repo}/issues/") + r"([1-9]\d*)", data.issueUrl)
            require(match and data.branch == branch and data.deadline.timestamp() > time.time(), "Invalid demo bounty")
            terminal = {"failed", "submitted"} if getattr(github, "local", False) else {"failed"}
            owner = request.headers.get("x-visitor")
            if data.poster or data.agent:
                require(getattr(github, "local", False) and data.poster and data.agent
                        and int(data.poster, 16) and int(data.agent, 16)
                        and data.agent.lower() != "0x360199e70fc97331c6404e9074f1ff67f1da887a"
                        and data.reward <= 1_000_000 and not data.deadline.microsecond,
                        "Invalid Base Sepolia terms")
            require(not any(b.get("visitor") == owner and b["issueUrl"] == data.issueUrl and b["status"] not in terminal
                            and bool(b.get("escrow")) == bool(data.poster)
                            and b.get("expires" if b["status"] == "claimed" else "deadline", b["deadline"]) > time.time()
                            for b in all_rows(con)), "Duplicate bounty")
            number = int(match[1])
            github.inspect(number, branch)
            res.update(id=uuid.uuid4().hex, issueUrl=data.issueUrl, repo=github.repo, branch=branch,
                       number=number, reward=data.reward, deadline=data.deadline.timestamp(),
                       status="open", mode="simulation", events=[])
            if owner:
                res["visitor"] = owner
            if data.poster:
                res.update(mode="testnet", escrow=dict(poster=data.poster.lower(), agent=data.agent.lower(),
                           key="0x"+res["id"].zfill(64)))
            save(con, res)
            return res

    @app.post(PREFIX + "/bounties/{bid}/claim")
    def claim(request: Request, bid: str, idempotency_key: str = Header()):
        with transaction(request, "worker", idempotency_key) as (con, res):
            if res:
                return res
            b = find(con, bid)
            require(b["status"] == "open" and time.time() < b["deadline"] and b["branch"] == branch, "Unavailable")
            res.update(github.inspect(b["number"], branch), runId=uuid.uuid4().hex)
            b.update(runId=res["runId"], baseSha=res["baseSha"], status="claimed",
                     expires=min(time.time()+600, b["deadline"]), actor=github.actor)
            save(con, b)
            return res

    @app.post(PREFIX + "/runs/{rid}/events")
    def event(request: Request, rid: str, data: Event, idempotency_key: str = Header()):
        with transaction(request, "worker", idempotency_key, data.model_dump()) as (con, res):
            if res:
                return res
            b = find(con, rid, "runId")
            events = b["events"]
            if data.seq <= len(events):
                require(events[data.seq-1] == data.model_dump(), "Event conflict")
            else:
                require(data.seq == len(events)+1 and b["status"] == "claimed", "Invalid event sequence")
                events.append(data.model_dump())
                if data.name == "failed":
                    b["status"] = "failed"
                save(con, b)
            res.update(seq=data.seq)
            return res

    @app.post(PREFIX + "/runs/{rid}/proposals")
    def propose(request: Request, rid: str, data: Proposal, idempotency_key: str = Header()):
        with transaction(request, "worker", idempotency_key, data.model_dump()) as (con, res):
            if res:
                return res
            b = find(con, rid, "runId")
            require(b["status"] == "claimed" and b["baseSha"] == data.baseSha
                    and b["actor"] == github.actor and b["branch"] == branch
                    and time.time() < b["expires"], "Stale or invalid claim")
            verify(data.source, data.diff)
            require(time.time() < b["expires"], "Expired during tests")
            res.update(github.publish(b, data.source))
            b.update(res, status="submitted", diff=data.diff)
            save(con, b)
            return res

    if getattr(github, "local", False):
        from verification import merge_local, check_local, decide

        def finish_ci(b, attempt):
            ci = check_local(b)
            with closing(sqlite3.connect(db, timeout=90)) as con, con:
                con.execute("BEGIN IMMEDIATE")
                current = find(con, b["id"])
                if current.get("runningCI") != attempt:
                    return
                current.pop("runningCI")
                current["ciHistory"].append(ci)
                current["verification"] = decide(current, current["review"], ci)
                save(con, current)

        @app.post(PREFIX + "/bounties/{bid}/review/{action}")
        def review_action(bid: str, action: str, request: Request, tasks: BackgroundTasks,
                          idempotency_key: str = Header()):
            with transaction(request, "admin", idempotency_key) as (con, res):
                if res:
                    return res
                b = find(con, bid)
                require(b.get("visitor") == request.headers.get("x-visitor"), "Unknown submission")
                require(b["status"] == "submitted" and b.get("simulated"), "No local submission")
                if action == "merge":
                    merge_local(b)
                elif action == "ci":
                    require("review" in b, "Review the patch first")
                    require(not settlement_proof(b), "Passing testnet evidence is frozen for settlement")
                    require(b.get("runningCI", 0) < time.time()-120, "CI already running")
                    b["verification"] = decide(b, b["review"])
                    b["runningCI"] = time.time()
                    tasks.add_task(finish_ci, b, b["runningCI"])
                else:
                    raise HTTPException(404, "Unknown review action")
                save(con, b)
                res.update(b["verification"])
                return res

    return app


def build():
    env = os.environ
    github = GitHub(env["DEMO_REPO"], env["GITHUB_TOKEN"], env["AGENT_LOGIN"])
    return create_app(github, ROOT / "chainova.sqlite",
                      {"admin": env["ADMIN_KEY"], "worker": env["WORKER_KEY"]}, env["DEMO_BRANCH"])
