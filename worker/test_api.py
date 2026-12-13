import base64
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from backend import create_app
from publisher import GitHub, PATH
from solve import ROOT


class Demo(GitHub):
    def __init__(self):
        super().__init__("demo/orders", "test", "bot")
        self.client.close()
        self.client = httpx.Client(base_url="https://api.github.com/",
            transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"login": "bot"})))
        self.head = self.pr = None
        self.posts = 0
        self.interrupt = False

    def publish(self, b, source):
        return dict(super().publish(b, source), simulated=True)

    def api(self, path, data=None, missing=False, **params):
        if path == "issues/1":
            return dict(state="open", title="Sort orders", body=(ROOT/"fixture/issue.md").read_text())
        if path == "branches/demo":
            return {"commit": {"sha": "base"}}
        if path.startswith("contents/"):
            text = self.source if params["ref"] == "head" else (ROOT/"fixture"/Path(path).name).read_text()
            return dict(content=base64.b64encode(text.encode()).decode())
        if path.startswith("git/ref/heads/"):
            return {"object": {"sha": "head"}} if self.head else None
        if path == "git/commits/base":
            return {"tree": {"sha": "tree"}}
        if path == "git/trees":
            self.source = data["tree"][0]["content"]
            return {"sha": "patched"}
        if path == "git/commits":
            return {"sha": "head"}
        if path == "git/refs":
            self.head = data["sha"]
            return {}
        if path == "commits/head":
            return dict(parents=[dict(sha="base")], files=[dict(filename=PATH)])
        if path == "pulls" and not data:
            return [self.pr] if self.pr else []
        if path == "pulls":
            self.posts += 1
            self.pr = dict(number=9, head=dict(sha="head", ref=data["head"], repo=dict(full_name=self.repo)),
                           base=dict(ref="demo"), user=dict(login="bot"), created_at="2026-12-13T00:00:00Z",
                           html_url="https://github.invalid/demo/orders/pull/9")
            if self.interrupt:
                raise RuntimeError("response lost")
            return self.pr
        if path == "pulls/9":
            return self.pr
        raise AssertionError(path)


class ApiTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.gh = Demo()
        self.addCleanup(self.gh.client.close)
        self.client = TestClient(create_app(self.gh, Path(tmp.name)/"db",
            dict(admin="maintainer", worker="worker"), "demo"), base_url="http://test/api/v1/")
        self.addCleanup(self.client.close)
        self.data = dict(issueUrl="https://github.com/demo/orders/issues/1", branch="demo", reward=5,
                         deadline=(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat())
        self.bid = self.post("bounties", "create", self.data, "maintainer").json()["id"]
        self.path = f"bounties/{self.bid}/claim"

    def post(self, path, key, data=None, role="worker"):
        return self.client.post(path, json=data, headers={"Authorization": "Bearer "+role,
                                                         "Idempotency-Key": key})

    def test_claim(self):
        with ThreadPoolExecutor(2) as pool:
            answers = list(pool.map(lambda k: self.post(self.path, k), ["a", "b"]))
        self.assertEqual(sorted(r.status_code for r in answers), [200, 409])
        i = next(i for i, r in enumerate(answers) if r.status_code == 200)
        self.assertEqual(self.post(self.path, "ab"[i]).json(), answers[i].json())

    def test_rules(self):
        self.assertEqual(self.post("bounties", "no", self.data).status_code, 401)
        self.assertEqual(self.post("bounties", "dup", self.data, "maintainer").status_code, 409)
        self.assertEqual(self.post(self.path, "bad", role="maintainer").status_code, 401)
        rid = self.post(self.path, "ok").json()["runId"]
        path = f"runs/{rid}/events"
        event = dict(name="read_issue", result="ok", seq=1)
        for key in ("e1", "e2"):
            self.assertEqual(self.post(path, key, event).status_code, 200)
        self.assertEqual(self.post(path, "e3", dict(event, seq=3)).status_code, 409)
        self.assertEqual(self.post(f"runs/{rid}/proposals", "bad",
                         dict(baseSha="base", source="print(1)", diff="x")).status_code, 409)
        self.assertEqual(self.gh.posts, 0)

    @patch("backend.verify")
    def test_recovery(self, verify):
        rid = self.post(self.path, "claim").json()["runId"]
        path = f"runs/{rid}/proposals"
        data = dict(baseSha="base", source="sample", diff="sample")
        self.gh.interrupt = True
        with self.assertRaises(RuntimeError):
            self.post(path, "publish", data)
        result = self.post(path, "publish", data)
        self.assertEqual(result.json()["headSha"], "head")
        self.assertEqual(self.post(path, "publish", data).json(), result.json())
        self.assertEqual(self.gh.posts, 1)
        self.assertEqual(verify.call_count, 2)
