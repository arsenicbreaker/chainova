import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import create_app
from verification import WORKFLOW, decide, review
from fastapi import HTTPException
import difflib
from web import LocalRepo


class VerificationTests(unittest.TestCase):
    def test_testnet_local_review(self):
        with tempfile.TemporaryDirectory() as tmp, patch("verification.ROOT", Path(tmp)):
            run = "a"*32
            folder = Path(tmp)/"evidence"/run
            folder.mkdir(parents=True)
            (Path(tmp)/"fixture").mkdir()
            old = 'def sort_orders(orders):\n    return sorted(orders, key=lambda x: x["id"])\n'
            new = old.replace('"id"', '"price"')
            (Path(tmp)/"fixture/orders.py").write_text(old)
            (folder/"orders.py.txt").write_text(new)
            diff = "".join(difflib.unified_diff(old.splitlines(True),new.splitlines(True),"a/orders.py","b/orders.py"))
            b = dict(self.b, runId=run, mode="testnet", diff=diff, escrow={"key":"0x"+"b".zfill(64)})
            self.assertEqual(review(b),new)
            for change in [dict(simulated=False),dict(status="claimed"),dict(escrow={}),dict(diff="tampered")]:
                with self.assertRaises(HTTPException):
                    review(dict(b,**change))

    def setUp(self):
        self.b = dict(id="b", status="submitted", simulated=True, mode="simulation",
                      repo="demo/orders", number=1, branch="demo", actor="OpenMinion",
                      runId="run", submittedAt=5, deadline=10)
        self.ev = dict(self.b, reviewer="maintainer", headSha="head", approvedSha="head", mergeSha="merge")
        self.ci = dict(id=1, result="success", workflow=WORKFLOW, sha="merge", log="4 tests passed")

    def test_all_checks(self):
        self.assertEqual(decide(self.b, self.ev, self.ci)["decision"], "eligible")

    def test_missing_or_unrelated_ci(self):
        for ci in [None, {}, dict(self.ci, sha="head"), dict(self.ci, workflow="other"),
                   dict(self.ci, result="skipped"), dict(self.ci, result="unavailable"),
                   dict(self.ci, result="pending"), dict(self.ci, log="")]:
            with self.subTest(ci=ci):
                self.assertEqual(decide(self.b, self.ev, ci)["decision"], "pending")

    def test_invalid_review(self):
        for change in [dict(actor="someone"), dict(number=2), dict(branch="main"), dict(repo="elsewhere"),
                       dict(approvedSha="other"), dict(reviewer="agent"), dict(submittedAt=11)]:
            with self.subTest(change=change):
                self.assertEqual(decide(self.b, dict(self.ev, **change), self.ci)["decision"], "blocked")
        for change in [dict(deadline=4), dict(paid=True), dict(refunded=True)]:
            self.assertEqual(decide(dict(self.b, **change), self.ev, self.ci)["decision"], "blocked")
        self.assertEqual(decide(self.b, dict(self.ev, mergeSha=None), self.ci)["decision"], "pending")
        for result in ("failure", "changed"):
            self.assertEqual(decide(self.b, self.ev, dict(self.ci, result=result))["decision"], "blocked")

    @patch("verification.snapshot", return_value=("head", "merge"))
    @patch("verification.check_local")
    def test_review_flow(self, check, snapshot):
        with tempfile.TemporaryDirectory() as folder:
            db = Path(folder)/"test.sqlite"
            app = create_app(LocalRepo(), db, {"admin":"maintainer","worker":"agent"}, "demo")
            with closing(sqlite3.connect(db)) as con, con:
                con.execute("INSERT INTO bounties VALUES (?,?)", ("b", json.dumps(self.b)))
            with TestClient(app) as client:
                path = "/api/v1/bounties/b"
                client.headers["Authorization"] = "Bearer maintainer"

                def post(action, key):
                    return client.post(path+"/review/"+action, headers={"Idempotency-Key":key})

                self.assertEqual(post("ci","early").status_code,409)
                client.headers["Authorization"] = "Bearer agent"
                self.assertEqual(post("merge","agent").status_code,401)
                client.headers["Authorization"] = "Bearer maintainer"
                self.assertEqual(post("merge","review").json()["decision"],"pending")
                self.assertEqual(post("merge","review").status_code,200)
                self.assertEqual(post("merge","again").status_code,409)
                snapshot.assert_called_once()
                for i, outcome in enumerate(["success","failure","success"], 1):
                    check.return_value = dict(self.ci, id=i, result=outcome)
                    self.assertEqual(post("ci",str(i)).json()["decision"],"pending")
                    post("ci",str(i))
                    b = client.get(path).json()
                    self.assertEqual(len(b["ciHistory"]),i)
                    self.assertEqual(b["verification"]["decision"],"blocked" if i==2 else "eligible")
                    self.assertEqual(b["verification"]["settlement"],"not_applicable")
