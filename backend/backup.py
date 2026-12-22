"""Nightly consistent dump and independent restore into a generated empty database."""

import hashlib, json, os, secrets, subprocess, sys, time
from pathlib import Path
import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict
from app.operations import log


def command(tool, url, *args):
    # Do not put passwords or a connection string into the process argument list.
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG") if k in os.environ}
    env.update({"PG" + k.upper(): v for k, v in conninfo_to_dict(url).items()})
    if "PGDATABASE" not in env:
        env["PGDATABASE"] = env.pop("PGDBNAME")
    subprocess.run(
        [tool, *args], env=env, check=True, timeout=1800, stderr=subprocess.DEVNULL
    )


def summary(db):
    digest = hashlib.sha256()
    n = amount = 0
    with db.cursor(name="snapshot_orders") as cursor:
        cursor.execute(
            "SELECT id,network,registry,owner,buyer,amount,status,payment,answer FROM orders ORDER BY id"
        )
        for row in cursor:
            digest.update(json.dumps(row).encode())
            n += 1
            amount += int(row[5])
    return dict(
        orders=n,
        stroops=str(amount),
        digest=digest.hexdigest(),
        transfers=db.execute("SELECT COUNT(*) FROM escrow_transfers").fetchone()[0],
    )


def backup(root, url):
    path = root / (str(time.time_ns()) + ".dump")
    with psycopg.connect(url) as db:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        snapshot = db.execute("SELECT pg_export_snapshot()").fetchone()[0]
        expected = summary(db)
        command("pg_dump", url, "-Fc", "--snapshot", snapshot, "-f", str(path))
    path.with_suffix(".json").write_text(json.dumps(expected))
    log("backup.complete", count=expected["orders"])
    for old in root.glob("*.dump"):
        if old.stem.isdigit() and time.time() - old.stat().st_mtime > 30 * 86400:
            old.unlink()
            old.with_suffix(".json").unlink(missing_ok=True)


def drill(root, admin):
    path = max(
        (p for p in root.glob("*.json") if p.stem.isdigit()), key=lambda p: int(p.stem)
    )
    if time.time() - path.stat().st_mtime > 36 * 3600:
        raise ValueError("Missing current backup")
    expected = json.loads(path.read_text())
    name = "restore_" + secrets.token_hex(10)
    target = psycopg.conninfo.make_conninfo(admin, dbname=name)
    with psycopg.connect(admin, autocommit=True) as control:
        control.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
        try:
            command(
                "pg_restore",
                target,
                "--exit-on-error",
                "--no-owner",
                "--no-acl",
                "--dbname",
                name,
                str(path.with_suffix(".dump")),
            )
            with psycopg.connect(target) as db:
                if expected != summary(db):
                    raise ValueError("Restore mismatch")
            log("restore.verified", count=expected["orders"])
        finally:
            control.execute(sql.SQL("DROP DATABASE {}").format(sql.Identifier(name)))


if __name__ == "__main__":
    os.umask(0o077)
    try:
        root = Path(os.environ["BACKUP_DIR"])
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        if sys.argv[1:] == ["backup"]:
            backup(root, os.environ["BACKUP_DATABASE_URL"])
        elif sys.argv[1:] == ["drill"]:
            drill(root, os.environ["RESTORE_ADMIN_URL"])
        else:
            raise SystemExit("Use backup or drill.")
    except Exception:
        log("alert.backup_or_restore_failed")
        sys.exit(1)
