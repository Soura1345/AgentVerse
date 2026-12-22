"""Scheduled email outbox. No signing keys required."""

from app import orders, alerts
from app.storage import database

if __name__ == "__main__":
    with database(orders.DB) as db:
        alerts.dispatch(db)
