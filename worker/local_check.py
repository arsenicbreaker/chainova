"""Integration checks using a disposable SQLite database and simulated GitHub."""
import difflib
import unittest

import test_api
from claim import run
from solve import ROOT


class LocalCheck(unittest.TestCase):
    def setUp(self):
        self.case = test_api.ApiTests()
        self.addCleanup(self.case.doCleanups)
        self.case.setUp()
        self.client = self.case.client
        self.client.headers["Authorization"] = "Bearer worker"

    def test_failed_regression_cannot_publish(self):
        original = (ROOT / "fixture/orders.py").read_text()
        bad = original.replace('order["price"]', 'order["id"]')
        diff = "".join(difflib.unified_diff(original.splitlines(True), bad.splitlines(True),
                                            "a/orders.py", "b/orders.py"))
        rid = self.case.post(self.case.path, "claim").json()["runId"]
        response = self.case.post(f"runs/{rid}/proposals", "proposal",
                                  dict(baseSha="base", source=bad, diff=diff))
        self.assertEqual(response.json()["detail"], "Publisher tests failed")
        self.assertEqual(self.case.gh.posts, 0)
        self.assertIsNone(self.case.gh.head)

    def test_model_to_publisher(self):
        bid = self.case.bid
        result = run(self.client, bid, bid)
        self.assertTrue(result["simulated"])
        self.assertEqual(run(self.client, bid, bid), result)
        self.assertEqual(self.case.gh.posts, 1)
        detail = self.client.get(f"bounties/{bid}").json()
        self.assertEqual(detail["status"], "submitted")
        self.assertEqual(detail["events"][-1]["result"], "PASS 4/4")


if __name__ == "__main__":
    unittest.main()
