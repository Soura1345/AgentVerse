"""Operator-only CLI. Does not disable paid tasks or settlement actions."""

import argparse
from app import orders, operations
from app.storage import database

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("pause", "resume", "status"))
    action = parser.parse_args().action
    with database(orders.DB) as db:
        if action != "status":
            if action == "resume":
                orders.preflight()
            db.execute(
                "UPDATE operations SET paused=? WHERE singleton=1",
                (int(action == "pause"),),
            )
        operations.log("sales.paused" if operations.paused(db) else "sales.open")
