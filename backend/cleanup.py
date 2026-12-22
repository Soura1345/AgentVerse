"""Run from a scheduled job every five minutes."""

from app import orders
from app.uploads import cleanup

if __name__ == "__main__":
    with orders.database(orders.DB) as db:
        cleanup(db)
