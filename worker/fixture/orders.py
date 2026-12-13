def sort_orders(orders):
    return sorted(orders, key=lambda order: (order["price"], order["id"]))
