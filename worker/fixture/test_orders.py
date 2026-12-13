import unittest

from orders import sort_orders


class OrderTests(unittest.TestCase):
    def check_order(self, pairs, expected):
        orders = [{"id": name, "price": price} for name, price in pairs]
        self.assertEqual([o["id"] for o in sort_orders(orders)], expected)

    def test_issue(self):
        self.check_order([("B", 20), ("C", 10), ("A", 20)], ["C", "B", "A"])

    def test_other_ties(self):
        self.check_order([("Z", 5), ("A", 5)], ["Z", "A"])

    def test_empty(self):
        self.check_order([], [])

    def test_distinct(self):
        self.check_order([("D", 7), ("E", 2)], ["E", "D"])
