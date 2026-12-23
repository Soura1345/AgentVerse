# Order database migrations

Run commands from `backend/`. The API never initializes the schema. For local
SQLite, run `.venv/bin/python migrate.py --sqlite orders.sqlite` before the first
start and after pulling new migrations. Back up any existing SQLite file first
with the SQLite backup command while the app is stopped.

## PostgreSQL rehearsal

Use a direct database connection as the schema owner. Keep credentials out of
shell history and version control. For the example below, configure libpq
connection settings for an isolated development cluster, with an existing
`agentverse_dev` and a new, independently named restore database on that cluster.
Use PostgreSQL client tools compatible with the server. Pause writes for a
consistent comparison. Keep the archive in private storage outside the checkout
because it can contain uploads and answers.

```sh
set -eu
umask 077
backup_dir=$(mktemp -d)
pg_dump -Fc -f "$backup_dir/orders.dump" agentverse_dev
createdb agentverse_rehearsal
pg_restore --exit-on-error --single-transaction --no-owner --no-acl \
  -d agentverse_rehearsal "$backup_dir/orders.dump"

for db in agentverse_dev agentverse_rehearsal; do
  psql -X -v ON_ERROR_STOP=1 -d "$db" -c \
    'SELECT status, count(*), sum(amount::numeric) FROM orders GROUP BY status ORDER BY status'
done
```

Confirm both reports match before continuing. The runner uses an explicitly
exported connection string and does not load the app's dotenv files.

```sh
export DATABASE_URL='dbname=agentverse_rehearsal'
.venv/bin/python migrate.py --postgres
.venv/bin/python migrate.py --postgres
psql -X -v ON_ERROR_STOP=1 -d agentverse_rehearsal -c \
  'SELECT status, count(*), sum(amount::numeric) FROM orders GROUP BY status ORDER BY status'
psql -X -v ON_ERROR_STOP=1 -d agentverse_rehearsal -c \
  'SELECT network, count(*), sum(amount::numeric) FROM orders GROUP BY network'
```

Compare the status totals with the source. The first run also verifies the
aggregate count and stroop total inside the transaction. The second should
report `Already up to date`. Verify old paid and open orders through the status
endpoint with their original test tokens. Keep the source unchanged until
verification succeeds. Restore into a fresh database for any recovery and
reapply role grants before switching connections.

## Rollout and compatibility

1. Keep legacy reads and inserts active. They work before and after the
   additive changes on initialized databases. The API response stays unchanged.
2. After a verified backup, run the same migration command against the intended
   target in a maintenance window. The backfill and ordinary index builds lock
   the orders table. Run migrations before starting a fresh API instance.
3. Check totals, readiness and existing tasks before resuming writes. Older
   application versions can still use the expanded tables. Leave the new
   fields nullable until all deployments have compatible reads and writes.

Registry-backed rows use `testnet`. Empty or absent registries use
`simulated`. Existing creation times are retained. Missing times use migration
time, so they are estimates. Initial update time equals creation time. New
orders start at version 1 and updates increment it. Database triggers support
the old insert and update statements.

## Development checks

Run `.venv/bin/python test_migrations.py` and `.venv/bin/python test_orders.py`.
Both use temporary SQLite by default. Set `TEST_DATABASE_URL` only for a
disposable PostgreSQL database. The migration suite creates and removes a
random test schema and the order suite writes to the configured database.

Append consecutive numbered SQL files under `backend/migrations/`. Use the
same filename in both dialect directories for database-specific SQL. Put one
SQLite statement per block ending on its own line. Keep transaction control
in the runner. Applied filenames and checksums are immutable. A failed batch
rolls back together with its migration records.
