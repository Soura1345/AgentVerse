import Link from "next/link";
import {label} from "./network";
import { Report } from "./support";
import { useEffect, useState } from "react";
import { publish, registry } from "./registry";
import { request, price } from "@/services/api";

type Draft = {
  agent: number;
  name: string;
  amount: string;
  active: boolean;
  template: "pdf" | "csv" | "resume" | "code" | "research";
  max_items: number;
  description: string;
  category: string;
  sample: string;
  visibility: string;
};
const initial: Draft = {
  agent: 1,
  name: "",
  amount: "10000000",
  active: true,
  template: "csv",
  max_items: 10000,
  description: "",
  category: "Analytics",
  sample: "",
  visibility: "public",
};

function post<T>(path: string, data: Draft) {
  return request<T>("/studio/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function Creator({ owner }: { owner: string }) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [editing, setEditing] = useState(initial);
  const [template, setTemplate] = useState(initial.template);
  const [saved, setSaved] = useState<Draft>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (owner && registry)
      request<Draft[]>("/studio/drafts")
        .then(setDrafts)
        .catch((e) => setStatus(e.message));
  }, [owner]);
  if (!owner || !registry)
    return (
      <section>
        <h1>Creator studio</h1>
        <p>
          Connect and sign in with a Testnet wallet on a configured marketplace
          to manage listings.
        </p>
      </section>
    );

  async function perform(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Action cancelled.");
    } finally {
      setBusy(false);
    }
  }
  function select(d: Draft) {
    setEditing(d);
    setTemplate(d.template);
    setSaved(undefined);
    setStatus("");
  }
  return (
    <section>
      <h1>Creator studio</h1>
      <p>Publisher · {owner}</p>
      <Link href="/creator/dashboard">Open creator dashboard →</Link>
      <div className="split">
        <form
          className="panel"
          key={JSON.stringify(editing)}
          onChange={() => setSaved(undefined)}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const [units, fraction = ""] = String(form.get("price")).split(".");
            const amount = String(BigInt(units + fraction.padEnd(7, "0")));
            const d: Draft = {
              agent: Number(form.get("agent")),
              name: String(form.get("name")).trim(),
              description: String(form.get("description")),
              sample: String(form.get("sample")),
              category: String(form.get("category")),
              visibility: String(form.get("visibility")),
              template,
              max_items: Number(form.get("max_items")),
              active: form.has("active"),
              amount,
            };
            void perform(async () => {
              const draft = await post<Draft>("drafts", d);
              setDrafts((old) => [
                draft,
                ...old.filter((a) => a.agent !== draft.agent),
              ]);
              setSaved(draft);
              setStatus("Saved. Check the preview before signing.");
            });
          }}
        >
          <label>
            Listing ID
            <input
              type="number"
              name="agent"
              required
              min="1"
              max="4294967295"
              defaultValue={editing.agent}
            />
          </label>
          <label>
            Agent name
            <input
              name="name"
              required
              maxLength={64}
              defaultValue={editing.name}
            />
          </label>
          <label>
            Price in XLM
            <input
              name="price"
              required
              pattern="[0-9]{1,12}([.][0-9]{1,7})?"
              defaultValue={price(editing.amount).split(" ")[0]}
            />
          </label>
          <label>
            What it does
            <textarea
              required
              name="description"
              maxLength={500}
              defaultValue={editing.description}
            />
          </label>
          <label>
            Category{" "}
            <select name="category" defaultValue={editing.category}>
              {["Analytics", "Documents", "Research"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Template{" "}
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as Draft["template"])}
            >
              <option value="csv">CSV analysis</option>
              <option value="pdf">PDF with Gemini</option>
              <option value="resume">Resume AI · skills gaps</option>
              <option value="code">Code Review AI · static checks</option>
              <option value="research">Research AI · RFC evidence</option>
            </select>
          </label>
          <label>
            Maximum{" "}
            {template === "csv"
              ? "rows"
              : template === "pdf"
                ? "pages"
                : "lines"}
            <input
              key={template}
              name="max_items"
              type="number"
              min={1}
              max={template === "pdf" ? 25 : 10000}
              required
              defaultValue={
                template === editing.template
                  ? editing.max_items
                  : template === "csv"
                    ? 10000
                    : 25
              }
            />
          </label>
          <label>
            Sample output
            <textarea
              required
              name="sample"
              maxLength={1000}
              defaultValue={editing.sample}
            />
          </label>
          <label>
            Visibility{" "}
            <select name="visibility" defaultValue={editing.visibility}>
              <option value="public">Public</option>
              <option value="private">Unlisted</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              name="active"
              defaultChecked={editing.active}
            />
            Active on {label}
          </label>
          <button className="btn" disabled={busy}>
            Save and preview
          </button>
        </form>
        <aside>
          <div className="panel">
            <h2>My drafts</h2>
            <button onClick={() => select(initial)}>New listing</button>
            {drafts.map((d) => (
              <div key={d.agent}>
                <button onClick={() => select(d)}>
                  Edit #{d.agent} · {d.name}
                </button>
                <Report kind="listing" target={owner + "-" + d.agent} />
              </div>
            ))}
            <p>
              Use Report listing to request a review of a paused or hidden
              publication. Clear Active and republish to deactivate. Unlisted
              items are hidden from discovery. Published contract fields remain
              public.
            </p>
          </div>
          {saved && (
            <div className="panel">
              <h2>
                {saved.name} · {price(saved.amount)}
              </h2>
              <p>
                #{saved.agent} · {saved.category} · {saved.template} ·{" "}
                {saved.visibility} · {saved.active ? "Active" : "Inactive"}
              </p>
              <p>{saved.description}</p>
              <p>Example · {saved.sample}</p>
              <p>
                Estimated buyer cost · {price(saved.amount)} per run, excluding
                network fees
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  data.set("template", saved.template);
                  data.set("max_items", String(saved.max_items));
                  void perform(async () =>
                    setStatus(
                      (
                        await request<{ preview: string }>("/studio/preview", {
                          method: "POST",
                          body: data,
                        })
                      ).preview,
                    ),
                  );
                }}
              >
                <label>
                  Test with a synthetic file
                  <input
                    type="file"
                    name="file"
                    accept={
                      saved.template === "csv"
                        ? ".csv,.xlsx"
                        : saved.template === "pdf"
                          ? ".pdf"
                          : ".txt"
                    }
                    required
                  />
                </label>
                <button disabled={busy}>
                  {saved.template === "pdf"
                    ? "Test text extraction"
                    : "Run preview"}
                </button>
              </form>
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await publish(
                      owner,
                      {
                        id: saved.agent,
                        name: saved.name,
                        active: saved.active,
                        price: price(saved.amount).split(" ")[0],
                      },
                      setStatus,
                    );
                    const result = await post<{ moderation: string }>(
                      "publish",
                      saved,
                    );
                    setStatus("Verified on "+label+" · " + result.moderation);
                  })
                }
              >
                Sign and publish
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    const result = await post<{ moderation: string }>(
                      "publish",
                      saved,
                    );
                    setStatus("Verified on "+label+" · " + result.moderation);
                  })
                }
              >
                Recheck publication
              </button>
            </div>
          )}
          <p role="status">{status}</p>
        </aside>
      </div>
    </section>
  );
}
