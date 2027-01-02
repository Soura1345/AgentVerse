"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  Boxes,
  Globe,
  FilePenLine,
  Wallet,
  Plus,
  Search,
  LayoutGrid,
  List,
  Ellipsis,
  Trash2,
  Eye,
  Copy,
  FlaskConical,
  Pause,
  Send,
  ChartNoAxesColumn,
  PenLine,
} from "lucide-react";
import { agentPath, price, request } from "@/services/api";
import { useAccount } from "./shell";
import { registry } from "./registry";
import {
  isPublished,
  stateLabel,
  templates,
  loadItems,
  removeDraft,
  type Item,
  type Mode,
} from "./creator/model";
import { Modal, Preview, Glyph } from "./creator/ui";
import { Builder } from "./creator/builder";
import "./creator/studio.css";

type Build = { id?: number; mode: string };
const createPath = "/creator/build";
const path = (item: Item, mode: Mode = "edit") =>
  createPath + "?id=" + item.agent + "&mode=" + mode;
export function Creator({ build }: { build?: Build }) {
  const { wallet, openSignIn, session } = useAccount();
  if (registry && !wallet)
    return (
      <section className="studio">
        <div className="stEmpty">
          <div className="stPattern">
            <span className="mark" />
          </div>
          <small>Stellar Testnet</small>
          <h1>Creator Studio</h1>
          <p>Sign in to build agents, manage drafts and track your earnings.</p>
          <button className="btn" onClick={openSignIn}>
            Sign in <ArrowUpRight />
          </button>
        </div>
      </section>
    );
  return (
    <section className="studio">
      <Workspace
        key={[wallet, build?.id, build?.mode].join("/")}
        owner={wallet}
        by={
          registry
            ? session?.display_name ||
              wallet.slice(0, 5) + "…" + wallet.slice(-4)
            : "Demo creator"
        }
        build={build}
      />
    </section>
  );
}
function Workspace({
  owner,
  by,
  build,
}: {
  owner: string;
  by: string;
  build?: Build;
}) {
  const [items, setItems] = useState<Item[]>();
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    loadItems(owner)
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [owner, attempt]);
  if (!items)
    return (
      <div className="stEmpty">
        <h1>Creator Studio</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button
              onClick={() => {
                fail("");
                retry(attempt + 1);
              }}
            >
              Retry
            </button>
          </>
        ) : (
          <p role="status">Loading agents…</p>
        )}
      </div>
    );
  if (build) {
    const source = items.find((i) => i.agent === build.id);
    if (build.id !== undefined && !source)
      return (
        <div className="stEmpty">
          <h1>Agent not found</h1>
          <Link href="/creator">Back to Creator Studio</Link>
        </div>
      );
    const used = new Set(items.map((i) => i.agent));
    let next = 1;
    while (used.has(next)) next++;
    return <Builder {...{ owner, by, source, next }} mode={build.mode} />;
  }
  return <Overview {...{ items, by, owner }} update={setItems} />;
}

function Overview({
  items,
  by,
  owner,
  update,
}: {
  items: Item[];
  by: string;
  owner: string;
  update: (next: Item[]) => void;
}) {
  const [query, search] = useState("");
  const [tab, filter] = useState("All");
  const [list, setList] = useState(false);
  const [target, setTarget] = useState<{
    item: Item;
    action: "preview" | "delete";
  }>();
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  const [earnings, setEarnings] = useState("—");
  const published = items.filter(isPublished).length;
  const drafts = items.filter((i) => i.draft).length;
  const hasVersions = items.some((i) => i.live);
  useEffect(() => {
    if (!registry || !hasVersions) return;
    let active = true;
    request<{ totals: { released: string } }>("/studio/dashboard")
      .then((r) => {
        if (active) setEarnings(price(r.totals.released));
      })
      .catch(() => {
        if (active) setEarnings("Unavailable");
      });
    return () => {
      active = false;
    };
  }, [hasVersions]);
  const visible = items.filter((i) => {
    if (
      (tab === "Drafts" && !i.draft) ||
      (tab === "Published" && !isPublished(i))
    )
      return false;
    const d = tab === "Published" ? i.live! : (i.draft || i.live)!;
    return [d.name, d.category, templates[d.template][0], "#" + d.agent]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });
  const viewed =
    target &&
    (tab === "Published"
      ? target.item.live
      : target.item.draft || target.item.live);
  async function discard(item: Item) {
    wait(true);
    try {
      await removeDraft(owner, item.agent);
      update(
        items.flatMap((i) =>
          i.agent !== item.agent ? [i] : i.live ? [{ ...i, draft: null }] : [],
        ),
      );
      setTarget(undefined);
      tell("Deleted draft · " + item.draft!.name);
    } catch (e) {
      tell(e instanceof Error ? e.message : "Could not delete the draft.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="row stTitle">
        <div>
          <small className="signal-label">
            {registry
              ? "Creator workspace · Stellar Testnet"
              : "Demo · Drafts saved in this browser"}
          </small>
          <h1>Creator Studio</h1>
          <p>Build, publish and manage your AI agents.</p>
        </div>
        <Link className="btn" href={createPath}>
          <Plus />
          Create agent
        </Link>
      </div>
      <div className="stStats">
        <div>
          <small>
            <Boxes />
            Total agents
          </small>
          <strong>{items.length}</strong>
        </div>
        <div>
          <small>
            <Globe />
            Published
          </small>
          <strong>{published}</strong>
        </div>
        <div>
          <small>
            <FilePenLine />
            Drafts
          </small>
          <strong>{drafts}</strong>
        </div>
        <div>
          <small>
            <Wallet />
            Earnings{" "}
            {registry && hasVersions && (
              <Link href="/creator/dashboard" aria-label="View earnings report">
                <ArrowUpRight />
              </Link>
            )}
          </small>
          <strong>{!hasVersions ? "0 XLM" : earnings}</strong>
        </div>
      </div>
      <div className="row">
        <h2>My agents</h2>
        {registry && hasVersions && (
          <Link className="stLink" href="/creator/dashboard">
            View analytics <ArrowUpRight />
          </Link>
        )}
      </div>
      {items.length > 0 && (
        <div className="row stToolbar">
          <div className="stTabs">
            {Object.entries({
              All: items.length,
              Published: published,
              Drafts: drafts,
            }).map(([label, count]) => (
              <button
                key={label}
                aria-pressed={tab === label}
                onClick={() => filter(label)}
              >
                {label} <span>{count}</span>
              </button>
            ))}
          </div>
          <div className="stTools">
            <label>
              <Search />
              <input
                type="search"
                aria-label="Search agents"
                placeholder="Search agents"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <button
              aria-label="Grid view"
              aria-pressed={!list}
              onClick={() => setList(false)}
            >
              <LayoutGrid />
            </button>
            <button
              aria-label="List view"
              aria-pressed={list}
              onClick={() => setList(true)}
            >
              <List />
            </button>
          </div>
        </div>
      )}
      {!target && message && <p role="status">{message}</p>}
      {!items.length ? (
        <div className="stEmpty">
          <div className="stPattern">
            <span className="mark" />
          </div>
          <h2>Create your first agent</h2>
          <p>Choose a template and see how your listing will look to buyers.</p>
          <Link className="btn" href={createPath}>
            <Plus />
            Create your first agent
          </Link>
          <Link className="stLink" href={createPath + "?mode=templates"}>
            Explore templates <ArrowUpRight />
          </Link>
        </div>
      ) : !visible.length ? (
        <div className="stEmpty">
          <h3>No matching agents</h3>
          <button
            onClick={() => {
              search("");
              filter("All");
            }}
          >
            Show all agents
          </button>
        </div>
      ) : (
        <div className={"stCards" + (list ? " stList" : "")}>
          {visible.map((item) => {
            const d = (
              tab === "Published" ? item.live : item.draft || item.live
            )!;
            const draft = d === item.draft;
            return (
              <article key={item.agent} className="stCard">
                <div className="row stCardHead">
                  <Glyph kind={d.template} />
                  <small
                    className={
                      draft ? "stAmber" : isPublished(item) ? "stMint" : ""
                    }
                  >
                    {draft
                      ? item.live
                        ? "Draft changes"
                        : "Draft"
                      : stateLabel(item)}
                  </small>
                  <details
                    className="stMenu"
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget))
                        e.currentTarget.open = false;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") e.currentTarget.open = false;
                    }}
                  >
                    <summary aria-label={"Actions for " + d.name}>
                      <Ellipsis />
                    </summary>
                    <div
                      onClick={(e) => {
                        e.currentTarget.closest("details")!.open = false;
                      }}
                    >
                      <Link href={path(item)}>
                        <PenLine />
                        {item.draft && !draft ? "Edit draft" : "Edit agent"}
                      </Link>
                      <button
                        onClick={() => {
                          tell("");
                          setTarget({ item, action: "preview" });
                        }}
                      >
                        <Eye />
                        Preview
                      </button>
                      <Link href={path(item, draft ? "duplicate" : "copyLive")}>
                        <Copy />
                        Duplicate
                      </Link>
                      {registry && (
                        <Link href={path(item, "test")}>
                          <FlaskConical />
                          Test agent
                        </Link>
                      )}
                      {draft && registry && (
                        <Link href={path(item, "publish")}>
                          <Send />
                          Review & publish
                        </Link>
                      )}
                      {item.listed && (
                        <Link href={agentPath(item.agent, owner)}>
                          <ArrowUpRight />
                          View listing
                        </Link>
                      )}
                      {item.live && (
                        <Link href={"/creator/dashboard#agent-" + item.agent}>
                          <ChartNoAxesColumn />
                          View analytics
                        </Link>
                      )}
                      {isPublished(item) && !draft && (
                        <Link href={path(item, "deactivate")}>
                          <Pause />
                          Deactivate
                        </Link>
                      )}
                      {draft && (
                        <button
                          className="stDanger"
                          onClick={() => {
                            tell("");
                            setTarget({ item, action: "delete" });
                          }}
                        >
                          <Trash2 />
                          Delete draft
                        </button>
                      )}
                    </div>
                  </details>
                </div>
                <div className="stInfo">
                  <h3>{d.name}</h3>
                  <p>{d.description}</p>
                </div>
                <div className="stTags">
                  <span>{templates[d.template][0]}</span>
                  <span>{d.category}</span>
                </div>
                <div className="row stBottom">
                  <strong>{price(d.amount)}</strong>
                  <Link href={path(item)}>
                    {item.draft && !draft ? "Edit draft" : "Edit"}{" "}
                    <ArrowUpRight />
                  </Link>
                </div>
              </article>
            );
          })}
          <Link href={createPath} className="stAdd">
            <Plus />
            Create a new agent
          </Link>
        </div>
      )}
      {target && viewed && (
        <Modal
          title={target.action === "delete" ? "Delete draft" : "Buyer preview"}
          busy={busy}
          close={() => {
            tell("");
            setTarget(undefined);
          }}
        >
          {target.action === "preview" ? (
            <Preview
              draft={viewed}
              amount={price(viewed.amount)}
              by={by}
              full
            />
          ) : (
            <>
              <Trash2 className="stDanger" />
              <h2>Delete draft?</h2>
              <p>
                This permanently removes the saved draft. Published versions
                will stay unchanged.
              </p>
              <div className="stConfirm">
                <Glyph kind={viewed.template} />
                <div>
                  {viewed.name}
                  <br />
                  <small>
                    #{viewed.agent} · {price(viewed.amount)}
                  </small>
                </div>
              </div>
              {message && <p role="alert">{message}</p>}
              <div className="row">
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    tell("");
                    setTarget(undefined);
                  }}
                >
                  Cancel
                </button>
                <button
                  className="stDelete"
                  disabled={busy}
                  onClick={() => discard(target.item)}
                >
                  {busy ? "Deleting…" : "Delete draft"}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
