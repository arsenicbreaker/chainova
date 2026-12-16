import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from public_gateway import build, reserve


class GatewayTests(unittest.TestCase):
    @patch.dict(os.environ, CHAINOVA_CLOUDFLARED="1", CHAINOVA_QUOTA_SECRET="test"*10)
    def test_tunnel(self):
        with TestClient(build(),base_url="https://chainova.ai.id") as client:
            self.assertEqual(client.get("/", headers={"X-Real-IP":"192.0.2.1"}).status_code,403)
            res = client.get("https://www.chainova.ai.id/",follow_redirects=False)
            self.assertEqual(res.headers["location"],"https://chainova.ai.id/")
            self.assertEqual(client.post("/api/v1/bounties",content=b"x"*2049,headers={
                "CF-Connecting-IP":"192.0.2.2","Origin":"https://chainova.ai.id",
                "X-Chainova":"local"}).status_code,413)

    def test_quota(self):
        with tempfile.TemporaryDirectory() as folder:
            db = Path(folder)/"quota"
            reserve(db, "a", "model", 1, 2)
            with self.assertRaises(HTTPException):
                reserve(db, "a", "model", 1, 2)
            reserve(db, "b", "model", 1, 2)
            with self.assertRaises(HTTPException):
                reserve(db, "c", "model", 1, 2)

    @patch.dict(os.environ, CHAINOVA_PER_IP="1", CHAINOVA_TOTAL="5", CHAINOVA_QUOTA_SECRET="test"*10)
    def test_routes(self):
        with TestClient(build(),base_url="https://chainova.ai.id") as client:
            self.assertEqual(client.get("/api/v1/bounties").status_code,403)
            client.headers["x-real-ip"]="192.0.2.2"
            self.assertEqual(client.post("/local/start/"+"a"*32).status_code,403)
            self.assertIn(client.post("/api/v1/runs/abc/proposals").status_code,[404,405])
            self.assertEqual(client.get("/local.html").status_code,200)
