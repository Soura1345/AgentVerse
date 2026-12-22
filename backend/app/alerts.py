import hashlib, os, secrets, smtplib, ssl, time
from email.message import EmailMessage
from fastapi import HTTPException
from app.storage import reserve


def emit(db, nonce, event):
    r = db.execute(
        "SELECT verified_buyer,owner FROM orders WHERE id=? AND network='testnet'",
        (nonce,),
    ).fetchone()
    if not r:
        return
    for wallet in {r["verified_buyer"], r["owner"]}:
        if wallet:
            db.execute(
                """INSERT INTO alerts(wallet,order_id,event,created,mailed)
            VALUES (?,?,?,?,CASE WHEN EXISTS (SELECT 1 FROM email_settings WHERE wallet=? AND verified=1 AND enabled=1) THEN 0 ELSE 1 END)
            ON CONFLICT DO NOTHING""",
                (wallet, nonce, event, int(time.time()), wallet),
            )


def send(address, text):
    msg = EmailMessage()
    msg["From"] = os.environ["SMTP_FROM"]
    msg["To"] = address
    msg["Subject"] = "AgentVerse Testnet"
    msg.set_content(text)
    with smtplib.SMTP_SSL(
        os.environ["SMTP_HOST"], 465, timeout=8, context=ssl.create_default_context()
    ) as smtp:
        smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        smtp.send_message(msg)


def configure(db, wallet, action, value):
    if action == "disable":
        db.execute("DELETE FROM email_settings WHERE wallet=?", (wallet,))
        db.execute("UPDATE alerts SET mailed=1 WHERE wallet=?", (wallet,))
        return
    if action == "verify":
        reserve(db, "verify-email:" + wallet, 600, 6)
        if not db.execute(
            """UPDATE email_settings SET verified=1,enabled=1,challenge=NULL
        WHERE wallet=? AND challenge=? AND expires>?""",
            (wallet, hashlib.sha256(value.encode()).hexdigest(), int(time.time())),
        ).rowcount:
            raise HTTPException(422, "Invalid or expired code.")
        return
    import re

    if not re.fullmatch(r"[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", value):
        raise HTTPException(422, "Invalid email.")
    reserve(db, "email:" + wallet, 3600, 3)
    reserve(
        db, "email-dest:" + hashlib.sha256(value.lower().encode()).hexdigest(), 3600, 3
    )
    code = secrets.token_hex(6)
    try:
        send(
            value,
            "Enter this code within 10 minutes to enable alerts for "
            + wallet
            + ": "
            + code,
        )
    except Exception:
        raise HTTPException(503, "Email delivery unavailable.") from None
    db.execute(
        """INSERT INTO email_settings(wallet,address,challenge,expires) VALUES (?,?,?,?)
        ON CONFLICT(wallet) DO UPDATE SET address=excluded.address,challenge=excluded.challenge,
        expires=excluded.expires,verified=0,enabled=0""",
        (
            wallet,
            value,
            hashlib.sha256(code.encode()).hexdigest(),
            int(time.time()) + 600,
        ),
    )
    db.execute("UPDATE alerts SET mailed=1 WHERE wallet=?", (wallet,))


def dispatch(db):
    for r in db.execute("""SELECT a.wallet,a.event,a.order_id,e.address FROM alerts a JOIN email_settings e USING(wallet)
       WHERE e.verified=1 AND e.enabled=1 AND a.mailed=0 LIMIT 50""").fetchall():
        key = (r["wallet"], r["order_id"], r["event"])
        if db.execute(
            "UPDATE alerts SET mailed=1 WHERE wallet=? AND order_id=? AND event=? AND mailed=0",
            key,
        ).rowcount:
            send(
                r["address"],
                "Order update · "
                + r["event"]
                + ". Sign in to AgentVerse to see your tasks.",
            )
