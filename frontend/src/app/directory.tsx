"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Search, X } from "lucide-react";
import { agentPath, catalog, price, type Listing } from "@/services/api";
import { Community } from "./community";
import { useAccount } from "./shell";

export function Catalog({
  children,
  path,
}: {
  path?: string;
  children: (items: Listing[]) => React.ReactNode;
}) {
  const [retry, setRetry] = useState(0);
  const [items, setItems] = useState<Listing[]>();
  const [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    catalog(path)
      .then((data) => {
        if (live) setItems(data);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [retry, path]);
  if (error)
    return (
      <p role="alert">
        Marketplace unavailable. {error}{" "}
        <button
          onClick={() => {
            fail("");
            setRetry((n) => n + 1);
          }}
        >
          Retry
        </button>
      </p>
    );
  if (!items) return <p role="status">Loading agents…</p>;
  if (!items.length) return <p>No listings published yet.</p>;
  return children(items);
}
export function Cards({ agents }: { agents: Listing[] }) {
  return (
    <div className="grid3">
      {agents.map(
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
            <article className="panel card" key={agentPath(id, owner)}>
              <div className="row">
                <span
                  className={"glyph " + (pdf ? "document" : "columns")}
                  aria-hidden="true"
                />
                <small className={active ? "available" : ""}>
                  {active ? "Available" : "Inactive"}
                </small>
              </div>
              <h3>
                <Link href={agentPath(id, owner)}>{name}</Link>{" "}
                <small>
                  {pdf ? "PDF" : template === "csv" ? "CSV" : "TXT"}
                </small>
              </h3>
              <p>{description}</p>
              <small>
                {category}{" "}
                {owner && "· " + owner.slice(0, 7) + "…" + owner.slice(-5)}
              </small>
              <div className="row line">
                <span>
                  {price(amount)} <small>/ task</small>
                </span>
                {active && (
                  <Link className="btn" href={agentPath(id, owner) + "/hire"}>
                    Hire agent <ArrowUpRight />
                  </Link>
                )}
              </div>
            </article>
          );
        },
      )}
    </div>
  );
}
export function Directory({ agents }: { agents: Listing[] }) {
  const { wallet } = useAccount();
  const [format, setFormat] = useState("All");
  const [query, setQuery] = useState("");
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
    <div className="directory">
      <div className="row marketSearch">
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
      <Community key={wallet} wallet={wallet} agents={agents} />
      <div className="row shelf">
        <h2>
          Explore agents <small>({matches.length})</small>
        </h2>
        <Link href="/compare">Compare agents ↗</Link>
      </div>
      <Cards agents={matches} />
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
    </div>
  );
}
