import os
import shutil
import socket
import tempfile
import threading
import time
import unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch

import uvicorn
from fastapi.testclient import TestClient
import public_gateway
import web


class HostedTests(unittest.TestCase):
    @patch.dict(os.environ, CHAINOVA_QUOTA_SECRET="test"*10, CHAINOVA_PER_IP="1", CHAINOVA_TOTAL="5",
                ANTHROPIC_MODEL="mock", ANTHROPIC_BASE_URL="https://example.invalid", ANTHROPIC_AUTH_TOKEN="mock")
    def test_isolation(self):
        with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
            root = Path(temp)/"worker"
            (root.parent/"dist").mkdir()
            shutil.copytree(web.ROOT/"fixture", root/"fixture")
            sock.bind(("127.0.0.1", 0))
            origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
            with patch.multiple(web, ROOT=root, ORIGIN=origin), patch.multiple(public_gateway, ROOT=root, INTERNAL=origin):
                server = uvicorn.Server(uvicorn.Config(web.build(), log_level="error"))
                thread = threading.Thread(target=server.run, kwargs={"sockets":[sock]}, daemon=True)
                thread.start()
                try:
                    for _ in range(50):
                        if server.started:
                            break
                        time.sleep(.1)
                    self.assertTrue(server.started)
                    app = public_gateway.build()
                    def session():
                        return TestClient(app, base_url=public_gateway.ORIGIN, headers={
                            "X-Real-IP":"192.0.2.1", "X-Chainova":"local",
                            "Origin":public_gateway.ORIGIN, "Idempotency-Key":"abc"})
                    with session() as a, session() as b:
                        path = "/api/v1/bounties"
                        self.assertEqual(a.get(path).json(), [])
                        created = a.post(path, json=dict(issueUrl="https://github.com/demo/orders/issues/1",
                            branch="demo", reward=25, deadline=(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()))
                        self.assertTrue(created.is_success, created.text)
                        bid = created.json()["id"]
                        self.assertEqual(len(a.get(path).json()), 1)
                        self.assertEqual(b.get(path).json(), [])
                        self.assertEqual(b.get(path+"/"+bid).status_code, 404)
                        with patch.dict(os.environ, ANTHROPIC_AUTH_TOKEN=""):
                            self.assertEqual(b.post("/local/start/"+bid).status_code, 503)
                        self.assertEqual(b.post("/local/start/"+bid).status_code, 409)
                        self.assertEqual(b.post("/local/start/"+bid).status_code, 429)
                finally:
                    server.should_exit = True
                    thread.join(5)
