import { Report } from "./support";
import { ReviewForm } from "./community";
import { ReportTools, type Stats } from "./report-tools";
import { currentSession } from "./auth-client";
import {
  settleOnce,
  settled,
  reviewOnce,
  reviewActions,
  type ReviewAction,
} from "./settlement";
import { actionError } from "./wallet-check";
import { useEffect, useState, useRef } from "react";
import { ArrowRight, ShieldCheck, Upload, RefreshCw } from "lucide-react";
import { chain, label } from "./network";
import { registry, escrow, escrowV2 } from "./registry";

const api = registry
  ? "/api"
  : process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "/api";
export type Listing = {
  verified?: boolean;
  reviews?: number;
  rating?: number;
  seconds?: number;
  agent: number;
  revision: number;
  description: string;
  category: string;
  sample: string;
  template: "csv" | "pdf" | "resume" | "code" | "research";
  max_items: number;
  name: string;
  amount: string;
  active: boolean;
  registry: string;
  escrow: string;
  owner: string;
};
type Task = Omit<Listing, "active"> & {
  buyer: string;
  network: string;
  id: string;
  status: string;
  answer: string;
  pages?: number[];
  structured?: Stats;
  filename: string;
  error: string;
  refund_at: number;
  expired: boolean;
  registry_version: number;
  deadline: number;
  payment: string;
  execution: string;
  attempt: number;
  transactions: {
    action: string;
    tx_hash: string;
    confirmation: string;
    ledger?: number;
  }[];
};
export function price(amount: string) {
  const digits = amount.padStart(8, "0");
  return (
    digits.slice(0, -7) +
    ("." + digits.slice(-7)).replace(/0+$/, "").replace(/\.$/, "") +
    " XLM"
  );
}
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (registry && init?.method === "POST") {
    const session = await currentSession();
    if (!session) throw Error("Sign in from the wallet menu.");
    init.headers = { ...init.headers, "X-CSRF-Token": session.csrf };
  }
  const unavailable = process.env.NEXT_PUBLIC_API_URL
    ? "Check the configured API address and connection."
    : "The marketplace API is unavailable. Please retry shortly.";
  const response = await fetch(api + path, init).catch(() => {
    throw Error(unavailable);
  });
  const data = await response.json().catch(() => {
    throw Error(unavailable);
  });
  if (!response.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Check your order details.",
    );
  return data;
}
export async function catalog() {
  const items = await request<Listing[]>("/agents");
  if (
    items.some(
      (i) =>
        i.registry !== (registry || "") ||
        i.escrow !== (escrowV2 || registry || ""),
    )
  )
    throw Error("Configure the same registry on both servers.");
  return items;
}
function key(wallet: string) {
  return "av-orders-" + (registry ? registry + "-" + wallet : "demo");
}
function historyFor(wallet: string): string[] {
  return JSON.parse(localStorage.getItem(key(wallet)) || "[]");
}
export function Hire({
  listing,
  wallet,
}: {
  listing: Listing;
  wallet: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pdf = listing.template === "pdf";
  const plain = !pdf && listing.template !== "csv";
  async function create(form: HTMLFormElement) {
    setBusy(true);
    setError("");
    try {
      const body = new FormData(form);
      if (!(body.get("extra") as File | null)?.name) body.delete("extra");
      if ((body.get("file") as File).size > 4194304)
        throw Error("Choose a file up to 4 MiB.");
      body.set("agent", String(listing.agent));
      body.set("publisher", listing.owner);
      body.set("revision", String(listing.revision));

      body.set("amount", listing.amount);
      const { secret } = await request<{ secret: string }>("/orders", {
        method: "POST",
        body,
      });
      if (!registry)
        localStorage.setItem(
          key(wallet),
          JSON.stringify([secret, ...historyFor(wallet)]),
        );
      location.hash = "workspace";
    } catch (e) {
      setError(actionError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <a href="#market">← Marketplace</a>
      <h1>Hire {listing.name}</h1>
      <div className="split">
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            void create(e.currentTarget);
          }}
        >
          <label>
            <Upload /> Choose a{" "}
            {plain ? "UTF-8 text file" : pdf ? "PDF" : "CSV file or XLSX"}
            <input
              required
              type="file"
              name="file"
              accept={
                plain
                  ? ".txt"
                  : pdf
                    ? ".pdf,application/pdf"
                    : ".csv,.xlsx,text/csv"
              }
            />
          </label>
          <p>
            {plain
              ? "64 KiB · " + listing.max_items + " lines. "
              : "Up to 4 MiB · "}
            {plain
              ? listing.template === "resume"
                ? "Redacted resume, then ---JOB--- on its own line, then job description."
                : listing.template === "code"
                  ? "One source file saved as source.txt. Static lint checks only."
                  : "Up to 240 characters. Searches JSON and CSV standards, RFC 8259 and 4180."
              : pdf
                ? "25 pages and 50,000 characters. Gemini receives extracted text and your question."
                : "UTF-8 with unique headers, up to 50 columns and 10,000 rows."}
          </p>
          {pdf && registry && (
            <label>
              Additional PDFs (up to two, 4 MiB combined)
              <input type="file" multiple name="extra" accept=".pdf" />
            </label>
          )}
          {(pdf || listing.template === "csv") && (
            <label>
              Question (optional)
              <textarea
                name="question"
                maxLength={1000}
                placeholder={
                  pdf
                    ? "Leave blank for a summary"
                    : "Mean of Units, missing in City, min, max, trend or distinct"
                }
              />
            </label>
          )}
          <p>
            Use non-confidential files. Run within 24 hours. Successful runs
            clear the upload. Uploads expire in 24 hours. Results expire after
            30 days.
            {registry
              ? "Sign in to access results across devices."
              : "Keep this browser’s data to access results."}
          </p>
          <button
            className="btn"
            disabled={busy || !listing.active || (!!registry && !wallet)}
          >
            {busy ? "Checking file…" : "Create order"}
            <ArrowRight />
          </button>
          {registry && !wallet && (
            <p>Connect and sign in with your Testnet wallet first.</p>
          )}
          {error && <p role="alert">{error}</p>}
        </form>
        <aside className="panel">
          <small>
            <ShieldCheck /> {registry ? label : "Demo · simulated escrow"}
          </small>
          <h2>{price(listing.amount)}</h2>
          <p>{listing.description}</p>
          <p>
            Input · {listing.template.toUpperCase()} · up to {listing.max_items}{" "}
            {pdf ? "pages" : "rows"}
          </p>
          <p>Example result · {listing.sample}</p>
          <p>
            Create your order, then fund escrow from the dashboard. Review the
            result before releasing payment.
          </p>
          <p>
            {registry
              ? listing.escrow === escrowV2
                ? "Escrow v2 · No platform fee. Delivery within 24 hours. Accept or dispute in 48 hours. Resolver timeout after 7 days refunds the buyer. A finalization transaction is required."
                : "Your wallet signs both transfers. Network fees apply. Refunds unlock one hour after funding."
              : "No wallet required. No XLM moves in demo mode."}
          </p>
          {registry && <small>Publisher · {listing.owner}</small>}
        </aside>
      </div>
    </section>
  );
}
function call(secret: string, action: string) {
  if (registry)
    return request<Task>(
      "/orders/" + secret + (action === "status" ? "" : "/" + action),
      action === "status" ? undefined : { method: "POST" },
    );
  return request<Task>("/orders/" + action, {
    method: "POST",
    headers: { Authorization: "Bearer " + secret },
  });
}
function TaskCard({ secret, wallet }: { secret: string; wallet: string }) {
  const [task, setTask] = useState<Task>();

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    call(secret, "status")
      .then((t) => {
        if (active) {
          setTask((previous) => (previous && settled(previous) ? previous : t));
          setMessage("");
        }
      })
      .catch((e) => {
        if (active) setError(actionError(e));
      });
    return () => {
      active = false;
    };
  }, [secret, refresh]);
  const [now, setNow] = useState(() => Date.now() / 1000);
  const refundAt = task?.refund_at || task?.deadline;
  useEffect(() => {
    if (!refundAt) return;
    const timer = window.setTimeout(
      () => setNow(Date.now() / 1000),
      Math.max(0, refundAt * 1000 - Date.now() + 100),
    );
    return () => window.clearTimeout(timer);
  }, [refundAt]);
  async function act(
    action: "fund" | "run" | "release" | "refund" | ReviewAction,
  ) {
    if (!task || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let result: Task;
      if (registry && action !== "run") {
        if (wallet !== task.buyer) throw Error("Reconnect the buyer wallet.");
        const submit = async (current: Task) => {
          if (
            current.id !== task.id ||
            current.buyer !== wallet ||
            current.amount !== task.amount ||
            current.owner !== task.owner ||
            current.agent !== task.agent ||
            current.registry !== task.registry
          )
            throw Error("Order details changed. Refresh before continuing.");
          setMessage("Preparing transaction…");
          if (current.transactions.some((tx) => tx.confirmation === "pending"))
            throw Error(
              "Waiting for the previous transaction. Refresh shortly.",
            );
          const confirmation = await escrow(
            current,
            action,
            setMessage,
            async (envelope) => {
              await request("/orders/" + current.id + "/transactions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, envelope }),
              });
            },
          );
          setMessage(confirmation);
          return confirmation;
        };
        if (action === "fund") {
          const latest = await call(secret, "status");
          if (latest.expired && latest.status === "Awaiting funding")
            throw Error("Upload expired. Create a new order.");
          if (latest.status === "Awaiting funding") {
            const quote = await request<Task>("/orders/" + task.id + "/quote", {
              method: "POST",
            });
            await submit(quote);
          }
          result = await call(secret, "status");
        } else if (
          action === "accept" ||
          action === "dispute" ||
          action === "finalize"
        ) {
          result = await reviewOnce(
            action,
            () => call(secret, "status"),
            submit,
          );
          setRefresh((n) => n + 1);
        } else {
          setMessage("Checking escrow status…");
          result = await settleOnce(
            action,
            () => call(secret, "status"),
            submit,
          );
          setMessage("");
          if (settled(result)) setRefresh((n) => n + 1);
        }
      } else result = await call(secret, action);
      setTask(result);
      if (action === "fund" && result.status === "Funded") {
        setMessage("Escrow funded. Processing your file…");
        setTask(await call(secret, "run"));
        setMessage("");
      }
    } catch (e) {
      setMessage("");
      setRefresh((n) => n + 1);
      setError(actionError(e));
    } finally {
      setBusy(false);
    }
  }
  async function download(id: string) {
    const { token } = await request<{ token: string }>(
      "/orders/" + id + "/download",
      { method: "POST" },
    );
    const response = await fetch("/api/orders/" + id + "/result", {
      headers: { "X-Download": token },
    });
    if (!response.ok) throw Error("Download expired. Try again.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = "result.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const status = task?.status;
  const delay = useRef(750);
  const attesting =
    task?.registry_version === 2 &&
    task.payment === "Funded" &&
    status === "Ready";
  const pending = task?.transactions.some(
    (tx) => tx.confirmation === "pending",
  );
  useEffect(() => {
    if (
      busy ||
      (!pending && !attesting && status !== "Queued" && status !== "Running")
    ) {
      delay.current = 750;
      return;
    }
    const timer = setTimeout(() => {
      delay.current = Math.min(12000, delay.current * 1.7);
      setRefresh((n) => n + 1);
    }, delay.current);
    return () => clearTimeout(timer);
  }, [pending, busy, task, status, refresh, attesting]);
  return (
    <article className="panel">
      <div className="row">
        <small>
          {task
            ? "#" + task.id.slice(0, 10) + " · " + task.filename
            : "Loading order…"}
        </small>
        <button
          disabled={busy}
          onClick={() => {
            setError("");
            setRefresh((n) => n + 1);
          }}
        >
          <RefreshCw />
          Refresh
        </button>
      </div>
      {task && (
        <>
          <div className="row">
            <h3>{task.name}</h3>
            <strong>
              {price(task.amount)} · {status}
            </strong>
          </div>
          <small>
            Payment · {task.payment} · Execution · {task.execution} · Attempt{" "}
            {task.attempt}
          </small>
          {registry && <small>Publisher · {task.owner}</small>}
          {registry && <Report kind="order" target={task.id} />}
          {task.transactions.map(
            ({ action, tx_hash: hash, confirmation, ledger }) => {
              return (
                <p key={hash}>
                  {confirmation} · {action} {ledger ? "· ledger " + ledger : ""}{" "}
                  ·{" "}
                  <a
                    href={chain.explorer + "/tx/" + hash}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {hash.slice(0, 12)}…{hash.slice(-8)} ↗
                  </a>
                </p>
              );
            },
          )}
          {registry &&
            task.payment === "Released" &&
            task.execution === "Ready" && (
              <ReviewForm key={task.id} nonce={task.id} />
            )}
          {task.answer && <ReportTools key={task.id} task={task} />}
          {task.answer && registry && (
            <button
              onClick={() =>
                download(task.id).catch((e) => setError(actionError(e)))
              }
            >
              Download result
            </button>
          )}
          {task.error && <p>{task.error}</p>}
          {task.refund_at > 0 && (
            <p>
              Refund available from{" "}
              {new Date(task.refund_at * 1000).toLocaleString()} until payment
              is released.
            </p>
          )}
          {task.registry_version === 2 && !!task.deadline && !settled(task) && (
            <p>
              {attesting ? "Awaiting delivery attestation. " : ""}
              {task.payment === "Funded"
                ? "Delivery"
                : task.payment === "Disputed"
                  ? "Resolution"
                  : "Review"}{" "}
              deadline · {new Date(task.deadline * 1000).toLocaleString()}. A
              transaction is required to finalize.
            </p>
          )}
          <div className="actions">
            {reviewActions(task, now).map((action) => (
              <button
                key={action}
                disabled={busy || pending}
                onClick={() => act(action)}
              >
                {action === "accept"
                  ? "Accept and release"
                  : action === "dispute"
                    ? "Dispute delivery"
                    : task.payment === "Delivered"
                      ? "Finalize release"
                      : "Finalize refund"}
              </button>
            ))}
            {task.expired && !settled(task) && !task.answer && (
              <p>
                Upload expired. Create a new order or request an eligible
                refund.
              </p>
            )}
            {!task.expired && status === "Awaiting funding" && (
              <button
                className="btn"
                disabled={busy || pending}
                onClick={() => act("fund")}
              >
                <ShieldCheck />
                Fund escrow · {price(task.amount)}
              </button>
            )}
            {!task.expired && (status === "Funded" || status === "Failed") && (
              <button
                className="btn"
                disabled={busy || pending}
                onClick={() => act("run")}
              >
                {status === "Failed" ? "Retry" : "Run agent"}
              </button>
            )}
            {status === "Ready" && task.registry_version !== 2 && (
              <button
                className="btn"
                disabled={busy || pending}
                onClick={() => act("release")}
              >
                Release {price(task.amount)}
              </button>
            )}
            {(registry ? task.refund_at > 0 : status === "Failed") && (
              <button
                className="secondary"
                disabled={
                  busy || pending || (!!registry && now < task.refund_at)
                }
                onClick={() => act("refund")}
              >
                Request refund
              </button>
            )}
          </div>
        </>
      )}
      <div role="status">{message || (busy ? "Working…" : "")}</div>
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
export function Dashboard({ wallet }: { wallet: string }) {
  const [keys, setKeys] = useState<string[]>(() =>
    registry ? [] : historyFor(wallet),
  );
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const [more, setMore] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!registry || !wallet) return;
    let active = true;
    async function loadPage() {
      const session = await currentSession();
      if (session?.account !== wallet)
        throw Error("Sign in from the wallet menu to view tasks.");
      let failed = false;
      for (const secret of historyFor(wallet)) {
        try {
          const { id } = await request<{ id: string }>("/orders/claim", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ secret }),
          });
          const txKey = "av-tx-" + id;
          for (const entry of (localStorage.getItem(txKey) || "")
            .split(",")
            .filter(Boolean)) {
            const [action, tx_hash] = entry.split("-");
            await request("/orders/" + id + "/receipt", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action, tx_hash }),
            });
          }
          localStorage.removeItem(txKey);
          localStorage.setItem(
            key(wallet),
            JSON.stringify(historyFor(wallet).filter((s) => s !== secret)),
          );
        } catch {
          failed = true;
        }
      }
      const page = await request<{ items: { id: string }[]; more: boolean }>(
        "/orders?offset=" + offset + "&status=" + encodeURIComponent(filter),
      );
      if (active) {
        setKeys(page.items.map((row) => row.id));
        setMore(page.more);
        setError(
          failed
            ? "Some old tasks could not be verified. Their original keys were kept. Refresh to retry."
            : "",
        );
      }
    }
    loadPage().catch((e) => {
      if (active) {
        setKeys([]);
        setError(actionError(e));
      }
    });
    return () => {
      active = false;
    };
  }, [wallet, offset, filter, refresh]);
  return (
    <section className="tasks">
      <small>{registry ? label : "Demo · simulated XLM payments"}</small>
      <h1>Task dashboard</h1>
      {registry && wallet && (
        <div className="row">
          <select
            aria-label="Task status"
            value={filter}
            onChange={(e) => {
              setOffset(0);
              setFilter(e.target.value);
            }}
          >
            <option value="">All tasks</option>
            {[
              "Awaiting funding",
              "Funded",
              "Queued",
              "Running",
              "Ready",
              "Failed",
              "Delivered",
              "Disputed",
              "Released",
              "Refunded",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button onClick={() => setRefresh((n) => n + 1)}>
            Refresh tasks
          </button>
          <button disabled={!offset} onClick={() => setOffset(offset - 10)}>
            Previous
          </button>
          <button disabled={!more} onClick={() => setOffset(offset + 10)}>
            Next
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {registry && !wallet ? (
        <p>Connect and sign in with the buyer wallet to restore your tasks.</p>
      ) : keys.length ? (
        keys.map((secret) => (
          <TaskCard key={secret + refresh} wallet={wallet} secret={secret} />
        ))
      ) : (
        <p>Hire an agent to create your first task.</p>
      )}
      <a href="#market" className="secondary">
        Browse agents <ArrowRight />
      </a>
    </section>
  );
}
