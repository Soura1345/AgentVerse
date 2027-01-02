"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { request } from "@/services/api";
type Report = {
  totals: Record<string, string>;
  unverified: number;
  agents: {
    id: number;
    name: string;
    orders: number;
    ready: number;
    failed: number;
    released: number;
    refunded: number;
  }[];
  failed: { agent: number; created: number; attempt: number }[];
  events: {
    agent: number;
    closed: number;
    tx_hash: string;
    stroops: string;
    kind: string;
  }[];
};
const utc = (s: number) =>
  new Date(s * 1000).toISOString().slice(0, 16).replace("T", " ");
const rate = (n: number, total: number) =>
  total ? ((100 * n) / total).toFixed(1) + "%" : "—";
import { useAccount } from "../../shell";
export default function Dashboard() {
  const { wallet } = useAccount();
  return wallet ? (
    <ReportView key={wallet} />
  ) : (
    <section>
      <h1>Creator dashboard</h1>
      <p>Connect and sign in with your creator wallet to view your report.</p>
    </section>
  );
}
function ReportView() {
  const [query, setQuery] = useState("");
  const [data, set] = useState<Report>();
  const [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    request<Report>("/studio/dashboard?" + query)
      .then((d) => {
        if (live) set(d);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [query]);
  useEffect(() => {
    if (data && location.hash.startsWith("#agent-")) {
      document
        .getElementById(location.hash.slice(1))
        ?.scrollIntoView({ block: "center" });
    }
  }, [data]);
  return (
    <section className="reports">
      <strong className="testbanner">
        Stellar Testnet · Simulated value only
      </strong>
      <Link href="/creator">← Creator studio</Link>
      <h1>Creator dashboard</h1>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const params = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (v) params.set(k, String(v));
          });
          const q = params.toString();
          if (q !== query) {
            set(undefined);
            fail("");
            setQuery(q);
          }
        }}
      >
        <label>
          From UTC
          <input type="date" name="start" />
        </label>
        <label>
          Through UTC
          <input type="date" name="end" />
        </label>
        <button>Apply dates</button>
      </form>
      <p role="status">{error}</p>
      {data && (
        <>
          <div className="row">
            {Object.entries(data.totals).map(([k, v]) => (
              <div className="panel" key={k}>
                {k}
                <h2>{v} stroops</h2>
              </div>
            ))}
          </div>
          <p>
            Pending includes open deposits funded in this range. Released
            proceeds and refunds use transfer dates. {data.unverified} settled
            orders created in range lack transfer evidence and are excluded from
            payouts.
          </p>
          <h2>Orders by creation date</h2>
          <p>
            Execution success is ready orders divided by ready plus failed
            orders. Payment success is verified releases divided by all verified
            settlements.
          </p>
          <table>
            <thead>
              <tr>
                <th>Agent</th>
                <th>Orders</th>
                <th>Execution</th>
                <th>Payment</th>
              </tr>
            </thead>
            <tbody>
              {data.agents.map((a) => (
                <tr key={a.id} id={"agent-" + a.id}>
                  <td>
                    #{a.id} {a.name}
                  </td>
                  <td>{a.orders}</td>
                  <td>{rate(a.ready, a.ready + a.failed)}</td>
                  <td>{rate(a.released, a.released + a.refunded)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Failed jobs ({data.failed.length})</h2>
          {data.failed.map((j, i) => (
            <p key={i}>
              Agent #{j.agent} · Attempt {j.attempt} · {utc(j.created)} UTC
            </p>
          ))}
          <h2>Verified transfers</h2>
          <a href={"/api/studio/dashboard?export=true&" + query}>Export CSV</a>
          {data.events.map((e) => (
            <p key={e.tx_hash}>
              {utc(e.closed)} UTC · Agent #{e.agent} · {e.kind} · {e.stroops}{" "}
              stroops ·{" "}
              <a
                href={"https://stellar.expert/explorer/testnet/tx/" + e.tx_hash}
              >
                {e.tx_hash.slice(0, 14)} ↗
              </a>
            </p>
          ))}
        </>
      )}
    </section>
  );
}
