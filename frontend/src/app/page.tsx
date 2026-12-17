"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  ChartColumn,
  Check,
  FileText,
  Layers,
  Sun,
  Moon,
  Search,
  Sparkles,
  ShieldCheck,
  Orbit,
} from "lucide-react";
import WalletControl from "./wallet";
import { Creator } from "./creator";

import { registry } from "./registry";
import { catalog, Dashboard, Hire, price, type Listing } from "./tasks";

function description(id: number) {
  return id === 3
    ? "Summarize a PDF or ask a question with page references."
    : "Profile a CSV with column averages, ranges and missing values.";
}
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
  const [retry, setRetry] = useState(0);
  const [agents, setAgents] = useState<Listing[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const selected = agents.find((a) => view === "hire-" + a.agent);
  useEffect(() => {
    let current = true;
    window.scrollTo(0, 0);
    if (view === "market" || view.startsWith("hire-"))
      catalog()
        .then((items) => {
          if (current) {
            setAgents(items);
            setError(items.length ? "" : "No listings published yet.");
          }
        })
        .catch((e) => {
          if (current) {
            setAgents([]);
            setError(
              "Marketplace unavailable. " +
                (e instanceof Error ? e.message : String(e)),
            );
          }
        });
    return () => {
      current = false;
    };
  }, [view, retry]);
  const matches = agents.filter((a) =>
    (a.name + " " + description(a.agent))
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
              ["workspace", "Tasks"],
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
          <Dashboard key={owner} wallet={owner} />
        ) : selected ? (
          <Hire key={selected.agent} listing={selected} wallet={owner} />
        ) : (
          <>
            <div className="hero">
              <div>
                <small className="pill">
                  <Sparkles />
                  {registry
                    ? "Stellar Testnet marketplace"
                    : "Demo marketplace · simulated escrow"}
                </small>
                <h1>
                  Find the right
                  <br />
                  <span>AI agent.</span>
                </h1>
                <p>
                  Get cited answers from a PDF or explore a CSV. Review your
                  results before releasing XLM.
                </p>
                <div className="actions">
                  <a className="btn" href="#workspace">
                    View tasks <ArrowRight />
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
                  <span>Ready for review</span>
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
              {error && (
                <p role="alert">
                  {error}{" "}
                  <button
                    onClick={() => {
                      setError("");
                      setRetry((n) => n + 1);
                    }}
                  >
                    Retry
                  </button>
                </p>
              )}
              <div className="grid3">
                {matches.map(({ agent: id, name, amount, active }) => {
                  const Icon = id === 3 ? FileText : ChartColumn;
                  return (
                    <article className="panel card" key={id}>
                      <div className="row">
                        <div className={"icon i" + id}>
                          <Icon />
                        </div>
                        <small>{active ? "Available" : "Inactive"}</small>
                      </div>
                      <h3>{name}</h3>
                      <p>{description(id)}</p>
                      <div className="row line">
                        <span>{price(amount)} / task</span>
                        {active && (
                          <a className="btn" href={"#hire-" + id}>
                            Hire Agent <ArrowRight />
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              {agents.length > 0 && !matches.length && (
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
          {registry ? "XLM escrow" : "Demo · simulated payments"}
        </span>
      </footer>
    </div>
  );
}
