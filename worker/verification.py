"""Local review and CI evidence. Never runs git against the project checkout."""
import difflib
import hashlib
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException
from publisher import require
from solve import ROOT, test_suite, valid

WORKFLOW = "orders-regression"
FILES = ("orders.py", "test_orders.py")


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def review(b):
    # Funding mode is independent of the simulated GitHub submission.
    local_review = b.get("mode") == "simulation" or (
        b.get("mode") == "testnet" and b.get("escrow", {}).get("key") == "0x" + b["id"].zfill(64))
    require(b.get("simulated") and local_review and b["status"] == "submitted",
            "A verified simulated submission is required")
    folder = ROOT / "evidence" / UUID(b["runId"]).hex
    source = (folder / "orders.py.txt").read_text(encoding="utf8")
    original = (ROOT / "fixture/orders.py").read_text()
    diff = "".join(difflib.unified_diff(original.splitlines(True), source.splitlines(True),
                                        "a/orders.py", "b/orders.py"))
    require(valid(source) and diff and diff == b["diff"], "Submitted patch changed")
    return source


def snapshot(b, output=None):
    """Rebuild a two-parent local merge from the reviewed submission, with fixed metadata."""
    source = review(b)
    with tempfile.TemporaryDirectory() as temp:
        env = {k: v for k, v in os.environ.items() if k in {"PATH", "SYSTEMROOT", "TEMP", "TMP"}}
        env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
                   GIT_AUTHOR_NAME="OpenMinion", GIT_COMMITTER_NAME="Chainova",
                   GIT_AUTHOR_EMAIL="agent@local.invalid", GIT_COMMITTER_EMAIL="review@local.invalid",
                   GIT_AUTHOR_DATE=f"@{int(b['submittedAt'])} +0000",
                   GIT_COMMITTER_DATE=f"@{int(b['submittedAt'])} +0000")

        def git(*args):
            return subprocess.run(["git", "-c", "core.autocrlf=false", *args], cwd=temp,
                                  capture_output=True, env=env, check=True, timeout=10).stdout.decode()

        git("init", "-q", "-b", "demo")
        for name in FILES:
            (Path(temp)/name).write_bytes((ROOT/"fixture"/name).read_text().encode())
        git("add", *FILES)
        git("commit", "-qm", "Demo baseline")
        git("switch", "-qc", "agent")
        (Path(temp)/FILES[0]).write_bytes(source.encode())
        git("commit", "-qam", "Fix orders " + b["runId"])
        head = git("rev-parse", "HEAD").strip()
        git("switch", "-q", "demo")
        env["GIT_AUTHOR_NAME"] = "Maintainer"
        env["GIT_AUTHOR_EMAIL"] = "review@local.invalid"
        git("merge", "--no-ff", "-q", "-m", "Review " + b["id"], "agent")
        merge = git("rev-parse", "HEAD").strip()
        if output:
            for name in FILES:
                (output/name).write_bytes(git("show", merge + ":" + name).encode())
        return head, merge


def decide(b, evidence, ci=None):
    checks = {}

    def check(label, ok):
        checks[label] = "pending" if ok is None else "pass" if ok else "fail"

    check("Repository, issue and branch", all(b.get(k) == evidence.get(k) and b.get(k)
          for k in ("repo", "number", "branch", "runId")))
    check("Agent identity", bool(b.get("actor")) and b["actor"] == evidence.get("actor"))
    submitted = evidence.get("submittedAt")
    check("Submission deadline", submitted is not None and submitted == b.get("submittedAt")
          and submitted <= b["deadline"])
    check("Reviewed revision", bool(evidence.get("headSha")) and
          evidence["headSha"] == evidence.get("approvedSha"))
    merge = evidence.get("mergeSha")
    check("Maintainer merge", evidence.get("reviewer") == "maintainer" if merge else None)
    check("No prior settlement", not b.get("paid") and not b.get("refunded") and not b.get("transactionHash"))
    relevant = (ci and merge and ci.get("sha") == merge and ci.get("workflow") == WORKFLOW
                and ci.get("id") and ci.get("log"))
    outcome = ci.get("result") if relevant else None
    check("Regression CI on merge SHA", {"success": True, "failure": False}.get(outcome))
    if ci and ci.get("result") == "changed":
        check("Reviewed revision", False)
    decision = "blocked" if "fail" in checks.values() else "pending" if "pending" in checks.values() else "eligible"
    return dict(decision=decision, checks=checks, settlement="not_applicable",
                evidenceHash=digest([evidence, ci, checks]))


def merge_local(b):
    require("review" not in b, "Already merged")
    head, merge = snapshot(b)
    evidence = dict(repo="demo/orders", number=1, branch="demo", actor="OpenMinion",
                    runId=b["runId"], submittedAt=b["submittedAt"], headSha=head, approvedSha=head,
                    mergeSha=merge, reviewer="maintainer", reviewedAt=time.time())
    decision = decide(b, evidence)
    require(decision["decision"] == "pending", "Submission checks failed")
    b.update(review=evidence, verification=decision, ciHistory=[])


def check_local(b):
    evidence = b["review"]
    ci = dict(id=len(b["ciHistory"])+1, workflow=WORKFLOW, sha=evidence["mergeSha"],
              result="unavailable", log="")
    try:
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            head, merge = snapshot(b, folder)
            if head != evidence["headSha"] or merge != evidence["mergeSha"]:
                ci["result"] = "changed"
            else:
                code, log = test_suite(folder, 45)
                ci.update(result="success" if code == 0 else "failure", log=log[-5000:])
    except HTTPException:
        ci["result"] = "changed"
    except (OSError, subprocess.SubprocessError, RuntimeError):
        ci["log"] = "Check Docker Desktop, Git and the local evidence files."
    ci["finishedAt"] = time.time()
    return ci
