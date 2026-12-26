import { Report, Support } from "./support";
import { useState, useEffect } from "react";
import Link from "next/link";
import { request, agentPath, price, type Listing } from "@/services/api";
import { post } from "@/services/api";
type Profile = {
  favorites: string[];
  events: { order_id: string; event: string; seen: number; created: number }[];
  email: boolean;
};
type Review = {
  revision: number;
  body: string;
  stars: number;
  moderation: string;
};
export function ReviewForm({ nonce }: { nonce: string }) {
  const [review, set] = useState<Review | null>();
  const [message, tell] = useState("");
  function load() {
    request<Review | null>("/community/review/" + nonce)
      .then(set)
      .catch((e) => tell(e.message));
  }
  return (
    <details
      className="reports"
      onToggle={(e) => {
        if (e.currentTarget.open) load();
      }}
    >
      <summary>Review this purchase</summary>
      {review !== undefined && (
        <form
          key={review?.revision}
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            post("review", {
              order_id: nonce,
              revision: review?.revision || 0,
              stars: Number(d.get("stars")),
              body: d.get("body"),
            })
              .then(() => {
                tell("Review saved for moderation.");
                load();
              })
              .catch((e) => tell(e.message));
          }}
        >
          <label>
            Stars{" "}
            <select name="stars" defaultValue={review?.stars || 5}>
              {[5, 4, 3, 2, 1].map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
          <textarea
            aria-label="Public review"
            name="body"
            maxLength={1000}
            defaultValue={review?.body}
            required
            placeholder="Public review. Leave out private details."
          />
          <button>{review ? "Edit review" : "Submit review"}</button>{" "}
          {review?.moderation}
        </form>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
export function Reviews({ item }: { item: Listing }) {
  const [rows, set] = useState<
    { review_id: string; stars: number; body: string }[]
  >([]);
  const [message, tell] = useState("");
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open)
          request<typeof rows>(
            "/community/reviews?" +
              new URLSearchParams({
                publisher: item.owner,
                agent: String(item.agent),
              }),
          )
            .then((data) => {
              set(data);
              tell(data.length ? "" : "No published reviews yet.");
            })
            .catch(() => tell("Could not load reviews. Reopen to retry."));
      }}
    >
      <summary>
        {item.rating ?? "—"} ★ · {item.reviews} verified reviews
      </summary>
      <p role="status">{message}</p>
      {rows.map((r) => (
        <div key={r.review_id}>
          {r.stars} ★ {r.body}
          <Report kind="review" target={r.review_id} />
        </div>
      ))}
    </details>
  );
}
const id = (i: Listing) => i.owner + "-" + i.agent;
export function Community({
  wallet,
  agents,
  mode = "market",
}: {
  wallet: string;
  agents: Listing[];
  mode?: "market" | "compare" | "favorites" | "notifications";
}) {
  const [unread, filterUnread] = useState(false);
  const [me, set] = useState<Profile>();
  const [selected, choose] = useState<Listing[]>([]);
  const [results, show] = useState<{ items: Listing[]; total: number }>();
  const [params, filters] = useState("");
  const [offset, move] = useState(0);
  const [error, tell] = useState("");
  const [saved, only] = useState(mode === "favorites");
  useEffect(() => {
    if (wallet)
      request<Profile>("/community/me")
        .then(set)
        .catch((e) => tell(e.message));
  }, [wallet]);
  async function change(path: string, data: object) {
    try {
      await post(path, data);
      set(await request<Profile>("/community/me"));
      tell(
        path === "email"
          ? "Email settings updated. Check your inbox if you requested a code."
          : "Saved.",
      );
    } catch (e) {
      tell((e as Error).message);
    }
  }
  async function search(query: string, n: number) {
    try {
      show(await request("/community/search?" + query + "&offset=" + n));
      filters(query);
      move(n);
      only(false);
      tell("");
    } catch (e) {
      tell((e as Error).message);
    }
  }
  const items = saved
    ? agents.filter((i) => me?.favorites.includes(id(i)))
    : results?.items || agents.slice(0, 12);
  const notices = me && (
    <details open={mode === "notifications"}>
      <summary>Notifications and email settings</summary>
      <div className="actions">
        <button aria-pressed={unread} onClick={() => filterUnread(!unread)}>
          Unread only
        </button>
        <button
          onClick={() =>
            request<Profile>("/community/me")
              .then(set)
              .catch((e) => tell(e.message))
          }
        >
          Refresh alerts
        </button>
      </div>
      {!me.events.some((e) => !unread || !e.seen) && (
        <p>No {unread ? "unread " : ""}notifications.</p>
      )}
      {me.events
        .filter((e) => !unread || !e.seen)
        .map((e) => (
          <p key={e.order_id + e.event}>
            {e.seen ? "" : "New · "}
            {e.order_id.slice(0, 10)} · {e.event} ·{" "}
            {new Date(e.created * 1000).toLocaleString()}
            <button
              onClick={() =>
                change("alert", {
                  order_id: e.order_id,
                  event: e.event,
                  seen: !e.seen,
                })
              }
            >
              {e.seen ? "Mark unread" : "Mark read"}
            </button>
          </p>
        ))}
      <button onClick={() => change("read", {})}>Mark all read</button>
      {!me.email &&
        ["request", "verify"].map((action) => (
          <form
            key={action}
            onSubmit={(e) => {
              e.preventDefault();
              void change("email", {
                action,
                value: new FormData(e.currentTarget).get("value"),
              });
            }}
          >
            <input
              name="value"
              type={action === "request" ? "email" : "text"}
              placeholder={
                action === "request" ? "Email address" : "Verification code"
              }
              required
            />
            <button>
              {action === "request"
                ? "Send verification code"
                : "Verify and enable email alerts"}
            </button>
          </form>
        ))}
      <button onClick={() => change("email", { action: "disable" })}>
        Disable email and remove address
      </button>
    </details>
  );
  if (mode === "notifications")
    return (
      <div className="reports">
        <p role="status">{error}</p>
        {notices}
      </div>
    );
  const content = (
    <>
      <p role="status">{error}</p>
      {mode === "market" && me && (
        <>
          <Support />
          {notices}
        </>
      )}
      {mode !== "favorites" && (
        <>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new URLSearchParams();
              new FormData(e.currentTarget).forEach((v, k) => {
                if (v) q.set(k, String(v));
              });
              void search(q.toString(), 0);
            }}
          >
            <input
              name="q"
              aria-label="Catalog query"
              placeholder="Search all listings"
            />
            {Object.entries({
              category: ["Analytics", "Documents", "Research"],
              file: ["csv", "xlsx", "pdf", "txt"],
              availability: ["available", "paused"],
              sort: ["name", "price", "rating"],
            }).map(([key, options]) => (
              <label key={key}>
                {key}{" "}
                <select name={key}>
                  <option value="">{key === "sort" ? "name" : "All"}</option>
                  {options.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            {["minimum", "maximum"].map((k) => (
              <input
                key={k}
                name={k}
                type="number"
                min="0"
                placeholder={k + " stroops"}
              />
            ))}
            <button>Search catalog</button>
          </form>
          {me && (
            <button onClick={() => only(!saved)}>
              {saved ? "Show results" : "My favorites"}
            </button>
          )}
        </>
      )}
      {saved && me && !items.length && (
        <p>
          No saved agents yet.{" "}
          <Link href="/marketplace">Explore the marketplace</Link>
        </p>
      )}
      <p>
        Select up to four agents. Processing limits exclude queue time. Creator
        verification covers signed listing control and manual sample review
        only.
      </p>
      {items.map((i) => {
        const fav = me?.favorites.includes(id(i));
        const checked = selected.some((x) => id(x) === id(i));
        return (
          <div className="row" key={id(i)}>
            <label>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && selected.length >= 4}
                onChange={() =>
                  choose(
                    checked
                      ? selected.filter((x) => id(x) !== id(i))
                      : [...selected, i],
                  )
                }
              />{" "}
              {i.name} · {price(i.amount)} {i.verified && "✓ Verified creator"}
            </label>
            <Reviews item={i} />
            {me && <Report kind="listing" target={id(i)} />}
            {me && (
              <button
                onClick={() =>
                  change("favorite", {
                    publisher: i.owner,
                    agent: i.agent,
                    selected: !fav,
                  })
                }
              >
                {fav ? "Remove favorite" : "Save favorite"}
              </button>
            )}
            {i.active && (
              <Link href={agentPath(i.agent, i.owner)}>View listing</Link>
            )}
          </div>
        );
      })}
      {!saved && results && (
        <p>
          <button
            disabled={!offset}
            onClick={() => search(params, offset - 12)}
          >
            Previous
          </button>{" "}
          {results.total} results{" "}
          <button
            disabled={offset + 12 >= results.total}
            onClick={() => search(params, offset + 12)}
          >
            Next
          </button>
        </p>
      )}
      {!!selected.length && (
        <table>
          <thead>
            <tr>
              <th>Agent</th>
              <th>Price</th>
              <th>Input</th>
              <th>Processing cap</th>
              <th>Rating</th>
            </tr>
          </thead>
          <tbody>
            {selected.map((i) => (
              <tr key={id(i)}>
                <th>{i.name}</th>
                <td>{price(i.amount)}</td>
                <td>
                  {i.max_items}{" "}
                  {i.template === "pdf"
                    ? "pages · 4 MiB"
                    : i.template === "csv"
                      ? "rows · 4 MiB"
                      : "lines · 64 KiB"}
                </td>
                <td>{i.seconds}s</td>
                <td>
                  {i.rating ?? "—"} ({i.reviews})
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
  return mode === "market" ? (
    <details className="panel reports">
      <summary>
        Advanced search, comparisons, favorites & alerts{" "}
        {me && "(" + me.events.filter((e) => !e.seen).length + " unread)"}
      </summary>
      {content}
    </details>
  ) : (
    <div className="reports">{content}</div>
  );
}

export function Favorite({ item }: { item: Listing }) {
  const [saved, set] = useState<boolean>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    request<Profile>("/community/me")
      .then((me) => set(me.favorites.includes(id(item))))
      .catch((e) => fail(e.message));
  }, [item]);
  return (
    <>
      <button
        className="secondary"
        disabled={busy || saved === undefined}
        onClick={async () => {
          wait(true);
          try {
            await post("favorite", {
              publisher: item.owner,
              agent: item.agent,
              selected: !saved,
            });
            set(!saved);
            fail("");
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        {saved ? "Remove favorite" : "Save favorite"}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
