import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from solve import Job, valid


class WorkerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.job = Job(Path(tmp.name), Path(tmp.name))

    def test_paths(self):
        for target in ("test_orders.py", "../.github/workflows/test.yml"):
            self.assertIn("Rejected", self.job.patch(target, self.job.original))
        self.assertEqual(self.job.source.read_text(), self.job.original)

    def test_expression(self):
        self.assertTrue(valid(self.job.original))
        self.assertFalse(valid(self.job.original + "print(1)"))
        self.assertFalse(valid(self.job.original.replace("sorted", "other")))
        self.assertFalse(valid(self.job.original.replace('order["price"]', 'other()')))

    def test_restore_indent_only(self):
        flat = self.job.original.replace("    return", "return")
        self.assertIn("Applied", self.job.patch("orders.py", flat))
        self.assertEqual(self.job.source.read_text(), self.job.original)

    @patch("solve.test_suite", return_value=(1, "failed"))
    def test_limit(self, suite):
        for _ in range(2):
            self.assertIn("Applied", self.job.patch("orders.py", self.job.original))
            self.assertIn("FAIL", self.job.check())
        self.assertIn("Blocked", self.job.patch("orders.py", self.job.original))
        self.assertEqual(suite.call_count, 2)
        self.assertFalse(self.job.done)

    def test_timeout(self):
        self.job.start -= 301
        with self.assertRaises(TimeoutError):
            self.job.patch("orders.py", self.job.original)
