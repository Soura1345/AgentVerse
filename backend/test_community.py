"""Run against a migrated disposable store, with real signed sessions."""

import os, time, tempfile, hashlib
from pathlib import Path
from unittest.mock import patch
from stellar_sdk import Keypair, Address
from test_recovery import (
    login,
    buyer,
    wrong,
    domain,
    server,
    auth,
    orders,
    REGISTRY,
    OWNER,
    isolated_postgres,
)
from app import alerts, catalog
from migrate import migrate


def run(url=""):
    mod, staff = Keypair.random(), Keypair.random()
    with (
        tempfile.TemporaryDirectory() as root,
        patch.multiple(
            orders,
            DB=Path(root) / "tests",
            REGISTRY=REGISTRY,
            ESCROW_V2="",
            PUBLISHER=OWNER,
        ),
        patch.dict(
            os.environ,
            APP_ENV="test",
            VERCEL="",
            DATABASE_URL=url,
            SEP10_HOME_DOMAIN=domain,
            SEP10_WEB_AUTH_DOMAIN=domain,
            SEP10_SIGNING_SEED=server.secret,
            MODERATOR_ACCOUNTS=mod.public_key,
            DISPUTE_ACCOUNTS=staff.public_key,
        ),
        patch.object(
            auth,
            "authority",
            side_effect=lambda key: (1, [auth.Ed25519PublicKeySigner(key, 1)]),
        ),
        patch.object(orders, "ledger") as ledger,
    ):
        if url:
            migrate(url=url)
        else:
            migrate(orders.DB)
        customer, other, moderator, resolver = map(login, [buyer, wrong, mod, staff])
        ledger.return_value = dict(name="Data", active=True, price_stroops=500)
        now = int(time.time())
        nonce = "01" * 32
        with orders.database(orders.DB) as db:
            d = catalog.Draft(
                template="csv",
                agent=2,
                amount="500",
                active=True,
                category="Analytics",
                description="Synthetic",
                sample="Example",
                max_items=100,
                name="Data",
            )
            catalog.save(db, OWNER, d)
            catalog.index(db, OWNER, d, True)
            db.execute(
                """INSERT INTO orders(id,registry,listing_registry,agent,owner,buyer,verified_buyer,amount,status,payment,execution,question,answer,result_expires,upload_expires,filename_expires)
            VALUES (?,?,?,2,?,?,?,'500','Released','Released','Ready','private question','private answer',?,0,0)""",
                (
                    nonce,
                    REGISTRY,
                    REGISTRY,
                    OWNER,
                    buyer.public_key,
                    buyer.public_key,
                    now + 600,
                ),
            )
            db.execute(
                "INSERT INTO escrow_transfers VALUES (?,'released',?,2,?,'500')",
                (nonce, "12" * 32, now),
            )
            for _ in range(2):
                alerts.emit(db, nonce, "Released")
        api = "/api/community/"

        def post(c, path, status=200, **payload):
            r = c.post(api + path, json=payload)
            assert r.status_code == status, (path, r.status_code, r.text)
            return r.json()

        def queue(c):
            return c.get(api + "queue").json()

        key = OWNER + "-2"
        assert len(customer.get(api + "me").json()["events"]) == 1
        post(customer, "read")
        assert customer.get(api + "me").json()["events"][0]["seen"]
        for _ in range(2):
            post(customer, "favorite", publisher=OWNER, agent=2, selected=True)
        assert (
            customer.get(api + "me").json()["favorites"] == [key]
            and not other.get(api + "me").json()["favorites"]
        )
        assert (
            customer.get(api + "search?q=synthetic&file=xlsx&maximum=500").json()[
                "total"
            ]
            == 1
        )
        assert customer.get(api + "queue").status_code == 403
        payload = dict(order_id=nonce, stars=4, body="Good")
        post(other, "review", 404, **payload)
        for _ in range(2):
            assert post(customer, "review", **payload)["revision"] == 1
        q = queue(moderator)
        assert len(q["reviews"]) == 1 and "private" not in str(q)
        rid = q["reviews"][0]["review_id"]

        def act(name, target=key, client=moderator, code=200):
            return post(
                client,
                "action",
                code,
                action=name,
                target=target,
                note="Sample reviewed",
                revision=1,
            )

        act("approve", rid)
        act("verify")
        item = customer.get("/agents").json()[0]
        assert item["rating"] == 4 and item["verified"]
        act("revoke")
        assert not customer.get("/agents").json()[0]["verified"]
        post(customer, "review", order_id=nonce, stars=5, body="Updated", revision=1)
        assert customer.get("/agents").json()[0]["rating"] is None
        case = post(
            customer,
            "report",
            kind="listing",
            target=key,
            reason="Synthetic report",
            evidence="ticket123",
        )["id"]
        post(
            customer,
            "report",
            kind="order",
            target=nonce,
            reason="Order question",
            evidence="",
        )
        assert len(queue(resolver)["reports"]) == len(queue(moderator)["reports"]) == 1
        act("pause", client=resolver, code=403)
        act("answer", case)
        post(customer, "appeal", id=case, note="Please check")
        act("answer", case)
        assert any(c["state"] == "closed" for c in customer.get(api + "reports").json())
        act("pause")
        assert not customer.get("/agents").json()[0]["active"]
        assert (
            customer.post(
                "/orders",
                data=dict(agent=2, publisher=OWNER, amount="500"),
                files={"file": ("data.csv", b"x\n1")},
            ).status_code
            == 409
        )
        act("hide")
        assert customer.get("/agents").json() == []
        assert customer.get("/orders/" + nonce).json()["answer"] == "private answer"
        # A hidden listing must still permit a funded buyer to register a refund.
        from stellar_sdk import Account, Network, TransactionBuilder, scval

        pending = "03" * 32
        with orders.database(orders.DB) as db:
            db.execute(
                """INSERT INTO orders(id,registry,listing_registry,agent,owner,buyer,verified_buyer,amount,status,payment,execution,upload_expires,result_expires,filename_expires)
                VALUES (?,?,?,2,?,?,?,'500','Failed','Funded','Failed',0,0,0)""",
                (
                    pending,
                    REGISTRY,
                    REGISTRY,
                    OWNER,
                    buyer.public_key,
                    buyer.public_key,
                ),
            )
        ledger.return_value = dict(
            owner=Address(OWNER), id=2, amount=500, status=0, refund_at=1
        )
        envelope = (
            TransactionBuilder(
                Account(buyer.public_key, 1), Network.TESTNET_NETWORK_PASSPHRASE, 100
            )
            .append_invoke_contract_function_op(
                REGISTRY,
                "settle",
                [
                    scval.to_address(buyer.public_key),
                    scval.to_bytes(bytes.fromhex(pending)),
                    scval.to_bool(True),
                ],
            )
            .set_timeout(120)
            .build()
        )
        assert (
            customer.post(
                "/orders/" + pending + "/transactions",
                json={"action": "refund", "envelope": envelope.to_xdr()},
            ).json()["hash"]
            == envelope.hash_hex()
        )
        # Page and follow-up tools check buyer, document identity and page bounds.
        import json
        from app import document_agent
        from langchain_core.messages import AIMessage

        pdf = Path("sample.pdf").read_bytes()
        pdf_id = "04" * 32
        parts = [dict(hash=hashlib.sha256(pdf).hexdigest(), count=2, size=len(pdf))]
        with orders.database(orders.DB) as db:
            db.execute(
                """INSERT INTO orders(id,registry,listing_registry,agent,owner,buyer,verified_buyer,amount,status,payment,execution,template,parameters,answer,result_expires)
            VALUES(?,?,?,3,?,?,?,'500','Released','Released','Ready','pdf',?,'Verified [D1 p. 2]',?)""",
                (
                    pdf_id,
                    REGISTRY,
                    REGISTRY,
                    OWNER,
                    buyer.public_key,
                    buyer.public_key,
                    json.dumps(dict(parts=parts)),
                    now + 3600,
                ),
            )

        def view(user, content=pdf, **fields):
            return user.post(
                "/orders/" + pdf_id + "/tools",
                files={"file": ("sample.pdf", content)},
                data=fields,
            )

        assert view(other).status_code == 404
        assert view(customer, b"wrong file").status_code == 422
        assert view(customer, page=3).status_code == 422
        assert view(customer, page=2).json()["png"].startswith("iVBOR")
        with (
            patch.dict(os.environ, GEMINI_API_KEY="offline"),
            patch.object(document_agent, "ChatGoogleGenerativeAI") as model,
        ):
            model.return_value.invoke.return_value = AIMessage(content="Answer [p. 2]")
            assert (
                view(customer, question="What else?").json()["answer"]
                == "Answer [D1 p. 2]"
            )
        act("restore")
        assert customer.get("/agents").json()[0]["active"]
        with patch.object(alerts, "send") as send:
            post(customer, "email", action="request", value="test@example.invalid")
            code = send.call_args.args[1].split()[-1]
            assert not customer.get(api + "me").json()["email"]
            post(customer, "email", action="verify", value=code)
            post(customer, "email", 422, action="verify", value=code)
            with orders.database(orders.DB) as db:
                alerts.emit(db, nonce, "Ready")
                alerts.dispatch(db)
                alerts.dispatch(db)
            assert send.call_count == 2 and "private" not in str(send.call_args)


if __name__ == "__main__":
    run()
    if os.getenv("TEST_DATABASE_URL"):
        with isolated_postgres(os.environ["TEST_DATABASE_URL"]) as url:
            run(url)
    print("PASS trust and moderation")
