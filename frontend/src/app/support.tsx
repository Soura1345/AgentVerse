import { useState } from "react";
import { request } from "@/services/api";
import { post } from "@/services/api";
type Case = {
  id: string;
  kind: string;
  target: string;
  reason: string;
  response: string;
  state: string;
  reporter?: string;
  evidence?: string;
  appeal?: string;
};
type Queue = {
  role: string;
  reports: Case[];
  reviews?: {
    review_id: string;
    stars: number;
    body: string;
    revision: number;
    moderation: string;
  }[];
  listings?: {
    publisher: string;
    listing_id: number;
    live_version: number;
    restriction: string;
    metadata: string;
    approved: number;
  }[];
  actions: {
    actor: string;
    action: string;
    note: string;
    target: string;
    created: number;
  }[];
};
export function Report({ kind, target }: { kind: string; target: string }) {
  const [status, tell] = useState("");
  return (
    <details className="reports">
      <summary>Report {kind}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          post<{ id: string }>("report", {
            kind,
            target,
            ...Object.fromEntries(new FormData(e.currentTarget)),
          })
            .then((r) => tell("Submitted · " + r.id))
            .catch((e) => tell(e.message));
        }}
      >
        <textarea
          name="reason"
          required
          minLength={3}
          maxLength={1500}
          placeholder="Reason for report. Avoid private content."
        />
        <input
          name="evidence"
          placeholder="Private support reference (optional)"
          maxLength={100}
        />
        <button>Submit report</button>
      </form>
      <p role="status">{status}</p>
    </details>
  );
}
export function Support() {
  const [cases, set] = useState<Case[]>([]);
  const [staff, queue] = useState<Queue>();
  const [status, tell] = useState("");
  function load() {
    request<Case[]>("/community/reports")
      .then(set)
      .catch((e) => tell(e.message));
  }
  function admin() {
    request<Queue>("/community/queue")
      .then(queue)
      .catch((e) => {
        queue(undefined);
        tell(e.message);
      });
  }
  function decision(
    target: string,
    actions: string[],
    revision = 0,
    appeal = false,
  ) {
    return (
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const d = new FormData(form);
          const note = d.get("note");
          post(
            appeal ? "appeal" : "action",
            appeal
              ? { id: target, note }
              : { target, action: d.get("action"), note, revision },
          )
            .then(() => {
              form.reset();
              tell("Recorded.");
              if (appeal) load();
              else admin();
            })
            .catch((e) => tell(e.message));
        }}
      >
        <select name="action" aria-label="Action">
          {actions.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <input
          name="note"
          required
          minLength={3}
          maxLength={1500}
          placeholder="Response or audit reason"
        />
        <button>Submit</button>
      </form>
    );
  }
  function ticket(c: Case, adminView = false) {
    return (
      <article key={c.id}>
        <p>
          {c.kind} · {c.target} · {c.state}
        </p>
        <p>{c.reason}</p>
        {adminView && (
          <p>
            Reporter {c.reporter} · Evidence {c.evidence || "none"} · Appeal{" "}
            {c.appeal || "none"}
          </p>
        )}
        {c.response && <p>Response · {c.response}</p>}
        {adminView
          ? ["open", "appealed"].includes(c.state) && decision(c.id, ["answer"])
          : c.state === "answered" && decision(c.id, ["appeal"], 0, true)}
      </article>
    );
  }
  return (
    <details
      className="reports"
      onToggle={(e) => {
        if (e.currentTarget.open) load();
      }}
    >
      <summary>Support, appeals and staff queue</summary>
      <p>
        Reports do not pause escrow deadlines. Use the dispute action on your
        task for on-chain disputes.
      </p>
      {cases.map((c) => ticket(c))}
      <button onClick={admin}>Open staff queue</button>
      <p role="status">{status}</p>
      {staff && (
        <>
          <h2>{staff.role}</h2>
          {staff.reports.map((c) => ticket(c, true))}
          {staff.reviews?.map((r) => (
            <article key={r.review_id}>
              <p>
                {r.review_id} · {r.moderation} · {r.stars} ★ · {r.body}
              </p>
              {decision(r.review_id, ["approve", "reject"], r.revision)}
            </article>
          ))}
          {staff.listings && (
            <p>
              Verify only after reviewing the published sample for accuracy and
              privacy. This badge confirms signed listing control and manual
              sample review.
            </p>
          )}
          {staff.listings?.map((l) => {
            const target = l.publisher + "-" + l.listing_id;
            return (
              <article key={target}>
                <p>
                  {target} · {l.restriction} ·{" "}
                  {l.approved ? "Verified" : "Unverified"}
                </p>
                <p>{l.metadata}</p>
                {decision(
                  target,
                  ["pause", "hide", "restore", "verify", "revoke"],
                  l.live_version,
                )}
              </article>
            );
          })}
          <h2>Recent actions</h2>
          {staff.actions.map((a, i) => (
            <p key={i}>
              {new Date(a.created * 1000).toISOString()} · {a.actor} ·{" "}
              {a.action} · {a.target} · {a.note}
            </p>
          ))}
        </>
      )}
    </details>
  );
}
