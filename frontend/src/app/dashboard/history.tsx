"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount } from "../shell";
import { registry } from "../registry";
import Analytics from "./analytics";
import { chain } from "../network";
import { request, price } from "@/services/api";
import { call, historyFor, type Task } from "@/services/orders";

export default function History({ payments = false }: { payments?: boolean }) {
  const { wallet } = useAccount();
  const [offset, move] = useState(0);
  const [retry, refresh] = useState(0);
  const [page, set] = useState<{
    items: Task[];
    more: boolean;
    failed: number;
  }>();
  const [error, fail] = useState("");
  const locked = !!registry && !wallet;
  useEffect(() => {
    if (locked) return;
    let live = true;
    async function load() {
      const local = registry ? [] : historyFor(wallet);
      const batch = registry
        ? await request<{ items: { id: string }[]; more: boolean }>(
            "/orders?offset=" + offset + "&limit=10",
          )
        : {
            items: local.slice(offset, offset + 10).map((id) => ({ id })),
            more: local.length > offset + 10,
          };
      const responses = await Promise.allSettled(
        batch.items.map(({ id }) => call(id, "status")),
      );
      const items = responses.flatMap((r) =>
        r.status === "fulfilled" ? [r.value] : [],
      );
      if (live)
        set({
          items,
          more: batch.more,
          failed: batch.items.length - items.length,
        });
    }
    load().catch((e) => {
      if (live) fail(e.message);
    });
    return () => {
      live = false;
    };
  }, [wallet, locked, offset, retry]);
  function go(n: number) {
    set(undefined);
    fail("");
    move(n);
    refresh((r) => r + 1);
  }
  return (
    <section>
      <small>
        {registry ? "Stellar Testnet" : "Demo · simulated payments"}
      </small>
      <h1>{payments ? "Transactions" : "Dashboard"}</h1>
      {!payments && (
        <div className="actions">
          <Link className="btn" href="/marketplace">
            Find an agent ↗
          </Link>
          <Link className="secondary" href="/dashboard/tasks">
            Manage tasks
          </Link>
        </div>
      )}
      {locked ? (
        <p>Connect and sign in with your buyer wallet to see your orders.</p>
      ) : (
        <>
          {!payments && page && <Analytics items={page.items} />}
          <div className="row shelf">
            <h2>
              {payments
                ? "Order payments"
                : offset
                  ? "Earlier orders"
                  : "Recent orders"}
            </h2>
            <button onClick={() => go(offset)}>Refresh</button>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : !page ? (
            <p role="status">Loading orders…</p>
          ) : (
            <>
              {page.failed > 0 && (
                <p role="alert">
                  Could not load {page.failed} orders. Refresh to retry.
                </p>
              )}
              {!page.items.length && !page.failed && (
                <p>
                  No orders yet. <Link href="/marketplace">Browse agents</Link>{" "}
                  to start a task.
                </p>
              )}
              {page.items.map((t) => (
                <div className="record" key={t.id}>
                  <div className="row">
                    <h3>{t.name}</h3>
                    <strong>{price(t.amount)}</strong>
                  </div>
                  <div className="row">
                    <small>
                      #{t.id.slice(0, 10)} · {t.filename}
                    </small>
                    <span>{payments ? t.payment : t.status}</span>
                  </div>
                  {payments &&
                    t.transactions.map((tx) => (
                      <p key={tx.tx_hash}>
                        {tx.action} · {tx.confirmation} ·{" "}
                        <a
                          target="_blank"
                          rel="noreferrer"
                          href={chain.explorer + "/tx/" + tx.tx_hash}
                        >
                          {tx.tx_hash.slice(0, 12)}… ↗
                        </a>
                      </p>
                    ))}
                </div>
              ))}
              {(offset > 0 || page.more) && (
                <div className="actions">
                  <button disabled={!offset} onClick={() => go(offset - 10)}>
                    Previous
                  </button>
                  <button disabled={!page.more} onClick={() => go(offset + 10)}>
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
