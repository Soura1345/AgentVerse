"""Seed known IDs and verify the latest indexed revision without publishing drafts."""

import argparse

from app import catalog, orders
from app.storage import database

if __name__ == "__main__":
    from app.network import preflight
    preflight()
    parser = argparse.ArgumentParser()
    parser.add_argument("--approve", nargs=3, metavar=("PUBLISHER", "ID", "REVISION"))
    args = parser.parse_args()
    with database(orders.DB) as db:
        catalog.seed(db)
        rows = db.execute(
            """SELECT publisher,listing_id,metadata,live_version,moderation FROM agents a
            JOIN agent_versions v USING(network,registry,publisher,listing_id)
            WHERE a.live_version=v.revision AND registry=?""",
            (orders.REGISTRY,),
        ).fetchall()
        for row in rows:
            owner, agent = row["publisher"], row["listing_id"]
            draft = catalog.Draft.model_validate_json(row["metadata"])
            wanted = args.approve == [owner, str(agent), str(row["live_version"])]
            if wanted:
                catalog.index(db, owner, draft, True)
                continue
            visible = (
                draft.active
                and draft.visibility == "public"
                and row["moderation"] == "approved"
                and (not orders.REGISTRY or catalog.agrees(draft, catalog.chain(owner, agent)))
            )
            db.execute(
                "UPDATE agents SET discoverable=? WHERE " + catalog.KEY + " AND live_version=?",
                (int(visible), *catalog.scope(owner, agent), row["live_version"]),
            )
