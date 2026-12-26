import Image from "next/image";
import { useState } from "react";
import { request } from "@/services/api";
import { registry } from "./registry";
export type Stats = {
  rows: number;
  trim_count: number;
  columns: {
    name: string;
    missing: number;
    trend?: number;
    distribution: [string, number][];
  }[];
};
export function ReportTools({
  task,
}: {
  task: {
    id: string;
    template: string;
    pages?: number[];
    answer: string;
    structured?: Stats;
  };
}) {
  const [files, set] = useState<Record<number, File>>({});
  const [doc, choose] = useState(1);
  const [page, go] = useState(1);
  const [image, show] = useState("");
  const [messages, append] = useState<{ doc: number; text: string }[]>([]);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const stats = task.structured;
  const pdf = task.template === "pdf";
  async function open(d: number, n: number, q = "", file = files[d]) {
    choose(d);
    go(n);
    show("");
    fail("");
    if (!file) {
      fail("Select the original file for D" + d + ".");
      return;
    }
    wait(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("doc", String(d));
      body.set("page", String(n));
      body.set("question", q);
      if (!pdf) body.set("confirm", "true");
      const r = await request<{ png?: string; csv?: string; answer?: string }>(
        "/orders/" + task.id + "/tools",
        { method: "POST", body },
      );
      if (r.png) show(r.png);
      if (r.csv) save(r.csv, "clean.csv");
      if (r.answer)
        append((prev) => [...prev, { doc: d, text: q + "\n" + r.answer }]);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function save(text: string, name: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function links(text: string) {
    if (task.template === "research")
      return text.split("\n").map((line, i) => (
        <p key={i}>
          {[
            "https://www.rfc-editor.org/rfc/rfc8259.txt",
            "https://www.rfc-editor.org/rfc/rfc4180.txt",
          ].includes(line) ? (
            <a href={line} rel="noreferrer" target="_blank">
              {line}
            </a>
          ) : (
            line
          )}
        </p>
      ));
    return text.split(/(\[D\d+ p\. \d+\])/).map((s, i) => {
      const m = s.match(/^\[D(\d+) p\. (\d+)\]$/);
      return m && registry && Number(m[2]) <= (task.pages?.[+m[1] - 1] || 0) ? (
        <button key={i} disabled={busy} onClick={() => open(+m[1], +m[2])}>
          {s}
        </button>
      ) : (
        s
      );
    });
  }
  return (
    <div className="reports">
      <div className="paper answer">{links(task.answer)}</div>
      {stats && (
        <>
          <div style={{ overflowX: "auto" }}>
            <table>
              <caption>
                Top five values by frequency. Change uses last minus first
                nonempty number.
              </caption>
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Missing</th>
                  <th>Change</th>
                  <th>Distribution</th>
                </tr>
              </thead>
              <tbody>
                {stats.columns.map((c) => (
                  <tr key={c.name}>
                    <th>{c.name}</th>
                    <td>{c.missing}</td>
                    <td>{c.trend ?? "—"}</td>
                    <td>
                      {c.distribution.map(([v, n], i) => (
                        <div key={i}>
                          {v} · {n}{" "}
                          <meter
                            aria-label={v + " occurrences"}
                            max={stats.rows}
                            value={n}
                          />
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            onClick={() => save(JSON.stringify(stats, null, 2), "report.json")}
          >
            Export JSON
          </button>
        </>
      )}
      {registry && !!task.pages?.length && (pdf || stats) && (
        <>
          <p>
            Re-upload the original to{" "}
            {pdf
              ? "view pages or ask follow-ups. Messages last for this view only."
              : "clean a copy."}
          </p>
          {pdf && (
            <select
              aria-label="Document"
              disabled={busy}
              value={doc}
              onChange={(e) => {
                choose(+e.target.value);
                go(1);
                show("");
              }}
            >
              {task.pages.map((n, i) => (
                <option key={i} value={i + 1}>
                  D{i + 1} · {n} pages
                </option>
              ))}
            </select>
          )}
          <label>
            Original D{doc}
            <input
              key={doc}
              disabled={busy}
              type="file"
              accept={pdf ? ".pdf" : ".csv,.xlsx"}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  set({ ...files, [doc]: f });
                  if (pdf) void open(doc, page, "", f);
                }
              }}
            />
          </label>
          {pdf ? (
            <>
              <div className="row">
                <button
                  disabled={busy || page === 1}
                  onClick={() => open(doc, page - 1)}
                >
                  Previous
                </button>
                Page {page}
                <button
                  disabled={busy || page >= task.pages[doc - 1]}
                  onClick={() => open(doc, page + 1)}
                >
                  Next
                </button>
              </div>
              {image && (
                <Image
                  width={1600}
                  height={1600}
                  unoptimized
                  alt={"Document " + doc + " page " + page}
                  style={{ width: "100%", height: "auto" }}
                  src={"data:image/png;base64," + image}
                />
              )}
              {messages
                .filter((m) => m.doc === doc)
                .map((m, i) => (
                  <p key={i}>{links(m.text)}</p>
                ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void open(
                    doc,
                    page,
                    String(new FormData(e.currentTarget).get("q")),
                  );
                  e.currentTarget.reset();
                }}
              >
                <input
                  required
                  name="q"
                  maxLength={1000}
                  aria-label="Follow-up question"
                />
                <button disabled={busy}>Ask about D{doc}</button>
              </form>
            </>
          ) : (
            stats && (
              <>
                <p>
                  Cleaning preview · Trim whitespace in {stats.trim_count} data
                  cells, normalize headers and escape spreadsheet formulas.
                  Original unchanged.
                </p>
                <button disabled={busy || !files[1]} onClick={() => open(1, 1)}>
                  Confirm and export cleaned CSV
                </button>
              </>
            )
          )}
          <p role="status">{busy ? "Processing…" : error}</p>
        </>
      )}
      <button
        onClick={() =>
          save(
            [task.answer, ...messages.map((m) => m.text)].join("\n\n"),
            "report.txt",
          )
        }
      >
        Export report with references
      </button>
    </div>
  );
}
