"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  ChartColumn,
  Check,
  Compass,
  FileText,
  Layers,
  Sun,
  Moon,
  Search,
  Sparkles,
  Upload,
  ShieldCheck,
  Orbit,
} from "lucide-react";
import WalletControl from "./wallet";
import { Creator } from "./creator";

const api = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const catalog = [
  {
    id: 3,
    name: "Document AI",
    price: 3,
    icon: FileText,
    description: "Summarize a PDF or ask a question with page references.",
  },
  {
    id: 1,
    name: "Research AI",
    price: 5,
    icon: Compass,
    description: "Compare sources and turn a topic into a research brief.",
  },
  {
    id: 2,
    name: "DataMind AI",
    price: 10,
    icon: ChartColumn,
    description: "Explore trends and outliers in spreadsheet data.",
  },
];
type Run = {
  mode: string;
  pages: number;
  empty_pages: number[];
  answer: string;
};
function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
function route() {
  return location.hash.slice(1) || "market";
}
function subscribeTheme(callback: () => void) {
  window.addEventListener("av-theme", callback);
  return () => window.removeEventListener("av-theme", callback);
}
function readTheme() {
  try {
    return localStorage.getItem("av-theme") === "light";
  } catch {
    return false;
  }
}
function home() {
  return "market";
}
export default function Home() {
  const view = useSyncExternalStore(subscribe, route, home);
  const [owner, setOwner] = useState("");
  const light = useSyncExternalStore(subscribeTheme, readTheme, () => false);
  const [runs, setRuns] = useState<Run[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [agents, setAgents] = useState(catalog);
  const [query, setQuery] = useState("");
  useEffect(() => {
    fetch(api + "/agents")
      .then((r) => r.json())
      .then((items: { id: number; price: number }[]) =>
        setAgents(
          catalog.map((a) => ({
            ...a,
            price: items.find((i) => i.id === a.id)?.price ?? a.price,
          })),
        ),
      )
      .catch(() => {});
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  async function analyze(form: HTMLFormElement) {
    const data = new FormData(form);
    if ((data.get("file") as File).size > 5 * 1024 * 1024) {
      setError("Choose a PDF up to 5 MiB.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const response = await fetch(api + "/documents/analyze", {
        method: "POST",
        body: data,
      });
      const result = await response.json();
      if (!response.ok) {
        setError(
          typeof result.detail === "string"
            ? result.detail
            : "Check your PDF and question.",
        );
        return;
      }
      setRuns((old) => [result, ...old]);
      form.reset();
    } catch {
      setError(
        "Cannot reach Document AI. Check that FastAPI is running on " + api,
      );
    } finally {
      setBusy(false);
    }
  }
  const matches = agents.filter((a) =>
    (a.name + " " + a.description)
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <div className={"app " + (light ? "day" : "")}>
      <header>
        <div className="wrap row">
          <a href="#market" className="brand">
            <Layers />
            AgentVerse
          </a>
          <nav>
            {[
              ["market", "Marketplace"],
              ["workspace", "My workspace"],
              ["creator", "Creator studio"],
            ].map(([id, label]) => (
              <a
                href={"#" + id}
                key={id}
                aria-current={view === id ? "page" : undefined}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="tools">
            <button
              aria-label="Toggle theme"
              onClick={() => {
                localStorage.setItem("av-theme", light ? "dark" : "light");
                window.dispatchEvent(new Event("av-theme"));
              }}
            >
              {light ? <Moon /> : <Sun />}
            </button>
            <WalletControl address={owner} setAddress={setOwner} />
          </div>
        </div>
      </header>
      <main className="wrap">
        {view === "creator" ? (
          <Creator key={owner} owner={owner} />
        ) : view === "workspace" ? (
          <section>
            <small>My workspace · Customer</small>
            <h1>Document AI</h1>
            <div className="split">
              <form
                className="panel"
                onSubmit={(e) => {
                  e.preventDefault();
                  void analyze(e.currentTarget);
                }}
              >
                <label>
                  <Upload /> Choose a text PDF
                  <input
                    required
                    type="file"
                    name="file"
                    accept=".pdf,application/pdf"
                    disabled={busy}
                  />
                </label>
                <p>Up to 5 MiB, 25 pages and 50,000 characters.</p>
                <label>
                  Question (optional)
                  <textarea
                    name="question"
                    maxLength={1000}
                    disabled={busy}
                    placeholder="Leave blank for a summary"
                  />
                </label>
                <p>
                  Gemini receives extracted text and your question. Use
                  non-confidential files. No XLM is charged.
                </p>
                <button className="btn" disabled={busy}>
                  {busy ? "Analyzing…" : "Analyze PDF"}
                  <ArrowRight />
                </button>
                {error && <p role="alert">{error}</p>}
              </form>
              <div className="panel">
                <div className="row">
                  <h2>Session results</h2>
                  {runs.length > 0 && (
                    <button onClick={() => setRuns([])}>Clear all</button>
                  )}
                </div>
                <p role="status">
                  {busy
                    ? "Processing your PDF…"
                    : runs.length
                      ? "Verify page references against your PDF."
                      : "Your answers will appear here until you reload or clear this tab."}
                </p>
                {runs.map((r, i) => (
                  <article key={runs.length - i}>
                    <small>
                      {r.mode === "qa" ? "Answer" : "Summary"} · {r.pages} pages
                    </small>
                    {r.empty_pages.length > 0 && (
                      <p>No text on pages {r.empty_pages.join(", ")}</p>
                    )}
                    <div className="answer">{r.answer}</div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <>
            <div className="hero">
              <div>
                <small className="pill">
                  <Sparkles />
                  AI marketplace on Stellar Testnet
                </small>
                <h1>
                  Find the right
                  <br />
                  <span>AI agent.</span>
                </h1>
                <p>
                  Start with a PDF. Get a summary or ask a question and trace
                  the answer back to the page.
                </p>
                <div className="actions">
                  <a className="btn" href="#workspace">
                    Try Document AI <ArrowRight />
                  </a>
                  <a className="secondary" href="#creator">
                    Create a listing
                  </a>
                </div>
              </div>
              <div className="preview panel">
                <div className="row">
                  <div className="brand">
                    <FileText />
                    Document AI
                  </div>
                  <small>Example run</small>
                </div>
                <div className="paper">
                  <small>Sample.pdf · 2 pages</small>
                  <h3>What is the listed price?</h3>
                </div>
                <div className="response">
                  <Sparkles />
                  <div>
                    The listed price is <strong>10 XLM</strong>.<br />
                    <small>Source · Page 2</small>
                  </div>
                </div>
                <div className="row line">
                  <span>
                    <Check /> Analysis complete
                  </span>{" "}
                  <span>0 XLM charged</span>
                </div>
              </div>
            </div>
            <section className="directory">
              <div className="row">
                <h2>Explore agents</h2>
                <label className="search">
                  <Search />
                  <input
                    aria-label="Search agents"
                    placeholder="Search agents"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              </div>
              <div className="grid3">
                {matches.map(({ id, name, price, icon: Icon, description }) => (
                  <article className="panel card" key={id}>
                    <div className="row">
                      <div className={"icon i" + id}>
                        <Icon />
                      </div>
                      <small>{id === 3 ? "Available" : "Coming soon"}</small>
                    </div>
                    <h3>{name}</h3>
                    <p>{description}</p>
                    <div className="row line">
                      <span>{price} XLM · sample</span>
                      {id === 3 && (
                        <a href="#workspace">
                          Open <ArrowRight />
                        </a>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              {!matches.length && (
                <p>
                  No matching agents.{" "}
                  <button onClick={() => setQuery("")}>Clear search</button>
                </p>
              )}
            </section>
          </>
        )}
      </main>
      <footer className="wrap row">
        <span>
          <Orbit />
          Stellar Testnet
        </span>
        <span>
          <ShieldCheck />
          Demo prices · No payments
        </span>
      </footer>
    </div>
  );
}
