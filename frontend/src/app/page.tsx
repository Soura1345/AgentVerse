"use client";
import { Community } from "./community";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  ArrowUpRight,
  Monitor,
  Moon,
  Sun,
  Search,
  X,
  Orbit,
  ShieldCheck,
} from "lucide-react";
import { Signal } from "./signal";
import WalletControl from "./wallet";
import { Creator } from "./creator";

import { registry } from "./registry";
import { catalog, Dashboard, Hire, price, type Listing } from "./tasks";

function routeId(agent: number, owner: string) {
  return "hire-" + (owner ? owner + "-" : "") + agent;
}
function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
function route() {
  return location.hash.slice(1) || "market";
}
const themes = { system: Monitor, dark: Moon, light: Sun };
type Theme = keyof typeof themes;
function subscribeTheme(callback: () => void) {
  window.addEventListener("av-theme", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("av-theme", callback);
    window.removeEventListener("storage", callback);
  };
}
function readTheme(): Theme {
  try {
    const saved = localStorage.getItem("av-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Use the device setting when storage is unavailable.
  }
  return "system";
}
function home() {
  return "market";
}
export default function Home() {
  const view = useSyncExternalStore(subscribe, route, home);
  const [verified, setVerified] = useState("");
  const [owner, setOwner] = useState("");
  const saved = useSyncExternalStore(
    subscribeTheme,
    readTheme,
    () => "system" as const,
  );
  const [temporary, setTemporary] = useState<Theme>();
  const theme = temporary ?? saved;
  const [format, setFormat] = useState("All");
  const [retry, setRetry] = useState(0);
  const [agents, setAgents] = useState<Listing[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const selected = agents.find((a) => view === routeId(a.agent, a.owner));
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
  const matches = agents.filter(
    (a) =>
      (format === "All" ||
        format ===
          (a.template === "pdf"
            ? "PDF"
            : a.template === "csv"
              ? "CSV"
              : "TXT")) &&
      (a.name + " " + a.description + " " + a.category + " " + a.owner)
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  return (
    <div className="app" data-theme={theme}>
      <header>
        <div className="wrap row">
          <a href="#market" className="brand">
            <span className="mark" aria-hidden="true" />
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
                aria-current={
                  view === id || (id === "market" && selected)
                    ? "page"
                    : undefined
                }
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="tools">
            <div className="themes" role="group" aria-label="Color theme">
              {(Object.keys(themes) as Theme[]).map((mode) => {
                const Icon = themes[mode];
                return (
                  <button
                    key={mode}
                    title={mode + " theme"}
                    aria-label={mode + " theme"}
                    aria-pressed={theme === mode}
                    onClick={() => {
                      try {
                        localStorage.setItem("av-theme", mode);
                        setTemporary(undefined);
                        window.dispatchEvent(new Event("av-theme"));
                      } catch {
                        setTemporary(mode);
                      }
                    }}
                  >
                    <Icon />
                  </button>
                );
              })}
            </div>
            <WalletControl
              onIdentity={setVerified}
              address={owner}
              setAddress={setOwner}
            />
          </div>
        </div>
      </header>
      <main className="wrap">
        {view === "creator" ? (
          <Creator key={verified} owner={verified === owner ? verified : ""} />
        ) : view === "workspace" ? (
          <Dashboard
            key={verified}
            wallet={verified === owner ? verified : ""}
          />
        ) : selected ? (
          <Hire
            key={view}
            listing={selected}
            wallet={verified === owner ? verified : ""}
          />
        ) : (
          <>
            <div className="hero">
              <div>
                <small className="signal-label">
                  {registry ? "Stellar Testnet" : "Demo · simulated escrow"}
                </small>
                <h1>
                  Find your
                  <br />
                  <span>AI agent</span>
                </h1>
                <p>
                  Ask questions about a PDF or analyze a CSV. Review the results
                  before releasing XLM.
                </p>
                <label className="search">
                  <Search />
                  <input
                    aria-label="Search agents"
                    type="search"
                    placeholder="Search agents"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                    >
                      <X />
                    </button>
                  )}
                </label>
              </div>
              <Signal />
            </div>
            <section className="directory">
              <Community
                key={verified}
                wallet={verified === owner ? verified : ""}
                agents={agents}
              />
              <div className="row">
                <h2>
                  Explore agents{" "}
                  <small>({String(matches.length).padStart(2, "0")})</small>
                </h2>
                <div className="filters" role="group" aria-label="File type">
                  {["All", "PDF", "CSV", "TXT"].map((type) => (
                    <button
                      key={type}
                      aria-pressed={format === type}
                      onClick={() => setFormat(type)}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              {!error && !agents.length && (
                <small role="status">[Loading agents…]</small>
              )}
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
                {matches.map(
                  ({
                    agent: id,
                    name,
                    amount,
                    active,
                    owner,
                    template,
                    description,
                    category,
                  }) => {
                    const pdf = template === "pdf";
                    return (
                      <article className="panel card" key={routeId(id, owner)}>
                        <div className="row">
                          <span
                            className={
                              "glyph " + (pdf ? "document" : "columns")
                            }
                            aria-hidden="true"
                          />
                          <small className={active ? "available" : ""}>
                            {active ? "Available" : "Inactive"}
                          </small>
                        </div>
                        <h3>
                          {name}{" "}
                          <small>
                            {pdf ? "PDF" : template === "csv" ? "CSV" : "TXT"}
                          </small>
                        </h3>
                        <p>{description}</p>
                        <small>
                          {category}{" "}
                          {owner &&
                            "· " + owner.slice(0, 7) + "…" + owner.slice(-5)}
                        </small>
                        <div className="row line">
                          <span>
                            {price(amount)} <small>/ task</small>
                          </span>
                          {active && (
                            <a className="btn" href={"#" + routeId(id, owner)}>
                              Hire agent <ArrowUpRight />
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  },
                )}
              </div>
              {agents.length > 0 && !matches.length && (
                <p>
                  No matching agents.{" "}
                  <button
                    onClick={() => {
                      setQuery("");
                      setFormat("All");
                    }}
                  >
                    Reset filters
                  </button>
                </p>
              )}
            </section>
          </>
        )}
      </main>
      <footer className="wrap row">
        <a href="/policies">Privacy, refunds and acceptable use</a>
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
