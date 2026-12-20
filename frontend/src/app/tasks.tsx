import { settleOnce, settled } from "./settlement";
import { actionError } from "./wallet-check";
import { useEffect, useState } from "react";
import { ArrowRight, ShieldCheck, Upload, RefreshCw } from "lucide-react";
import { registry, escrow } from "./registry";

const api = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "/api";
export type Listing = {
  agent: number;
  name: string;
  amount: string;
  active: boolean;
  registry: string;
  owner: string;
};
type Task = Omit<Listing, "active"> & {
  buyer: string;
  id: string;
  status: string;
  answer: string;
  filename: string;
  error: string;
  refund_at: number;
};
export function price(amount: string) {
  const digits = amount.padStart(8, "0");
  return (
    digits.slice(0, -7) +
    ("." + digits.slice(-7)).replace(/0+$/, "").replace(/\.$/, "") +
    " XLM"
  );
}
async function request<T>(path: string, init?: RequestInit): Promise<T> {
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
  if (items.some((i) => i.registry !== (registry || "")))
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
  const pdf = listing.agent === 3;
  async function create(form: HTMLFormElement) {
    setBusy(true);
    setError("");
    try {
      const body = new FormData(form);
      if ((body.get("file") as File).size > 4194304)
        throw Error("Choose a file up to 4 MiB.");
      body.set("agent", String(listing.agent));
      body.set("buyer", registry ? wallet : "");
      body.set("amount", listing.amount);
      const { secret } = await request<{ secret: string }>("/orders", {
        method: "POST",
        body,
      });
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
            <Upload /> Choose a {pdf ? "text PDF" : "CSV file"}
            <input
              required
              type="file"
              name="file"
              accept={pdf ? ".pdf,application/pdf" : ".csv,text/csv"}
            />
          </label>
          <p>
            Up to 4 MiB ·{" "}
            {pdf
              ? "25 pages and 50,000 characters. Gemini receives extracted text and your question."
              : "UTF-8 with unique headers, up to 50 columns and 10,000 rows."}
          </p>
          {pdf && (
            <label>
              Question (optional)
              <textarea
                name="question"
                maxLength={1000}
                placeholder="Leave blank for a summary"
              />
            </label>
          )}
          <p>
            Use non-confidential files. Run within 24 hours. Successful runs
            clear the upload. Older uploads are cleared on later submissions.
            Keep this browser’s data to access results.
          </p>
          <button
            className="btn"
            disabled={busy || !listing.active || (!!registry && !wallet)}
          >
            {busy ? "Checking file…" : "Create order"}
            <ArrowRight />
          </button>
          {registry && !wallet && <p>Connect your Testnet wallet first.</p>}
          {error && <p role="alert">{error}</p>}
        </form>
        <aside className="panel">
          <small>
            <ShieldCheck />{" "}
            {registry ? "Stellar Testnet" : "Demo · simulated escrow"}
          </small>
          <h2>{price(listing.amount)}</h2>
          <p>
            Create your order, then fund escrow from the dashboard. Review the
            result before releasing payment.
          </p>
          <p>
            {registry
              ? "Your wallet signs both transfers. Network fees apply. Refunds unlock one hour after funding."
              : "No wallet required. No XLM moves in demo mode."}
          </p>
          {registry && <small>Publisher · {listing.owner}</small>}
        </aside>
      </div>
    </section>
  );
}
function call(secret: string, action: string) {
  return request<Task>("/orders/" + action, {
    method: "POST",
    headers: { Authorization: "Bearer " + secret },
  });
}
function TaskCard({ secret, wallet }: { secret: string; wallet: string }) {
  const [task, setTask] = useState<Task>();
  const [transactions, setTransactions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    call(secret, "status")
      .then((t) => {
        if (active) {
          setTask((previous) => previous && settled(previous) ? previous : t);
          setMessage("");
          const saved = localStorage.getItem("av-tx-" + t.id);
          if (saved) {
            setTransactions(saved.split(",").filter((v) =>
              /^(fund|release|refund)-[a-f0-9]{64}$/.test(v),
            ));
          }
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(actionError(e));
      });
    return () => {
      active = false;
    };
  }, [secret, refresh]);
  const [unlocked, setUnlocked] = useState(false);
  const refundAt = task?.refund_at;
  useEffect(() => {
    if (!refundAt) return;
    const timer = window.setTimeout(
      () => setUnlocked(true),
      Math.max(0, refundAt * 1000 - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [refundAt]);
  async function act(action: "fund" | "run" | "release" | "refund") {
    if (!task || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let result: Task;
      if (registry && action !== "run") {
        if (wallet !== task.buyer) throw Error("Reconnect the buyer wallet.");
        const submit = async (current: Task) => {
          if (current.id !== task.id || current.buyer !== wallet ||
              current.amount !== task.amount || current.owner !== task.owner ||
              current.agent !== task.agent || current.registry !== task.registry)
            throw Error("Order details changed. Refresh before continuing.");
          setMessage("Preparing transaction…");
          const confirmation = await escrow(current, action, (progress) => {
            setMessage(progress);
            const hash = progress.match(/[a-f0-9]{64}$/)?.[0];
            if (!hash) return;
            const history = [...transactions, action + "-" + hash];
            setTransactions(history);
            try {
              localStorage.setItem("av-tx-" + task.id, history.join(","));
            } catch {
              // Continue polling the submitted transaction even if storage is full.
            }
          });
          setMessage(confirmation);
          return confirmation;
        };
        if (action === "fund") {
          await submit(task);
          result = await call(secret, "status");
        } else {
          setMessage("Checking escrow status…");
          result = await settleOnce(action, () => call(secret, "status"), submit);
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
      setError(actionError(e));
    } finally {
      setBusy(false);
    }
  }
  const status = task?.status;
  return (
    <article className="panel">
      <div className="row">
        <small>
          {task
            ? "#" + task.id.slice(0, 10) + " · " + task.filename
            : "Loading order…"}
        </small>
        <button disabled={busy} onClick={() => setRefresh((n) => n + 1)}>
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
          {registry && <small>Publisher · {task.owner}</small>}
          {transactions.map((entry) => {
            const [action, hash] = entry.split("-");
            return (
              <p key={entry}>
                Submitted {action} ·{" "}
                <a href={"https://stellar.expert/explorer/testnet/tx/" + hash}
                   target="_blank" rel="noopener noreferrer">
                  {hash.slice(0, 12)}…{hash.slice(-8)} ↗
                </a>
              </p>
            );
          })}
          {task.answer && <div className="paper answer">{task.answer}</div>}
          {task.error && <p>{task.error}</p>}
          {task.refund_at > 0 && (
            <p>
              Refund available from{" "}
              {new Date(task.refund_at * 1000).toLocaleString()} until payment
              is released.
            </p>
          )}
          <div className="actions">
            {status === "Awaiting funding" && (
              <button
                className="btn"
                disabled={busy}
                onClick={() => act("fund")}
              >
                <ShieldCheck />
                Fund escrow · {price(task.amount)}
              </button>
            )}
            {(status === "Funded" || status === "Failed") && (
              <button
                className="btn"
                disabled={busy}
                onClick={() => act("run")}
              >
                {status === "Failed" ? "Retry" : "Run agent"}
              </button>
            )}
            {status === "Ready" && (
              <button
                className="btn"
                disabled={busy}
                onClick={() => act("release")}
              >
                Release {price(task.amount)}
              </button>
            )}
            {(registry ? task.refund_at > 0 : status === "Failed") && (
              <button
                className="secondary"
                disabled={busy || (!!registry && !unlocked)}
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
  const [keys] = useState(() => historyFor(wallet));
  return (
    <section className="tasks">
      <small>
        {registry ? "Stellar Testnet" : "Demo · simulated XLM payments"}
      </small>
      <h1>Task dashboard</h1>
      {registry && !wallet ? (
        <p>Connect your buyer wallet to see tasks saved in this browser.</p>
      ) : keys.length ? (
        keys.map((secret) => (
          <TaskCard key={secret} wallet={wallet} secret={secret} />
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
