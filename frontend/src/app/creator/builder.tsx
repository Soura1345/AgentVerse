import Link from "next/link";
import { useState, useEffect } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Circle,
  ChevronDown,
  Eye,
  FlaskConical,
  Send,
} from "lucide-react";
import { price, request } from "@/services/api";
import { publish, registry } from "../registry";
import { Report } from "../support";
import {
  initial,
  saveDraft,
  templates,
  templateKeys,
  type Draft,
  type Item,
} from "./model";
import { Modal, Preview, icons } from "./ui";

function Section({
  number,
  title,
  children,
  expanded = false,
}: {
  number: string;
  title: string;
  children: React.ReactNode;
  expanded?: boolean;
}) {
  return (
    <details open={expanded} className="stSection">
      <summary>
        <small>{number}</small>
        {title}
        <ChevronDown />
      </summary>
      <div>{children}</div>
    </details>
  );
}

function stroops(value: string) {
  if (!/^[0-9]{1,12}(\.[0-9]{1,7})?$/.test(value)) return "";
  const [units, fraction = ""] = value.split(".");
  const amount = BigInt(units + fraction.padEnd(7, "0"));
  return amount > BigInt(0) && amount <= BigInt("9223372036854775807")
    ? String(amount)
    : "";
}

export function Builder({
  source,
  next,
  mode,
  owner,
  by,
}: {
  source?: Item;
  next: number;
  mode: string;
  owner: string;
  by: string;
}) {
  const copy = mode === "duplicate" || mode === "copyLive";
  const base =
    (mode === "copyLive" ? source?.live : source?.draft || source?.live) ||
    initial;
  const [draft, setDraft] = useState<Draft>(() => ({
    ...base,
    agent: !source || copy ? next : base.agent,
    name: copy ? (base.name + " copy").slice(0, 64) : base.name,
    active: mode === "deactivate" ? false : base.active,
  }));
  const [cost, setCost] = useState(price(base.amount).split(" ")[0]);
  const [creating, setCreating] = useState(!source || copy);
  const [dirty, setDirty] = useState(copy || mode === "deactivate");
  const [notice, tell] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [result, tested] = useState("");
  const [dialog, show] = useState<"preview" | "publish" | null>(
    mode === "publish" && source?.draft && registry ? "publish" : null,
  );
  const [indexed, setIndexed] = useState(false);
  const [saved, setSaved] = useState(
    Boolean(!copy && mode !== "deactivate" && source?.draft),
  );
  const [file, choose] = useState<File>();
  const [name, , unit, accept] = templates[draft.template];
  const max = draft.template === "pdf" ? 25 : 10000;
  const amount = stroops(cost);
  const bytes = new TextEncoder().encode(draft.name.trim()).length;
  const basics = bytes > 0 && bytes <= 64 && !!draft.description.trim();
  const configured =
    Number.isInteger(draft.max_items) &&
    draft.max_items > 0 &&
    draft.max_items <= max;
  const validId =
    Number.isInteger(draft.agent) &&
    draft.agent >= 1 &&
    draft.agent <= 4294967295;
  const checks: [string, boolean][] = [
    ["Basic information", basics && validId],
    ["Template and limits", configured],
    ["Price and visibility", !!amount],
    ["Sample output", !!draft.sample.trim()],
  ];
  if (registry) checks.push(["Test run (optional)", !!result]);
  const progress = Math.round(
    (100 * checks.filter(([, done]) => done).length) / checks.length,
  );
  const issue = !validId
    ? "Enter a listing ID from 1 to 4294967295."
    : !basics
      ? "Enter a name (up to 64 bytes) and a description."
      : !configured
        ? "Enter a whole number from 1 to " + max + " for the file limit."
        : !amount
          ? "Enter a positive XLM price with up to seven decimal places."
          : !draft.sample.trim()
            ? "Add a sample output."
            : "";
  const priceText = amount ? price(amount) : "— XLM";
  useEffect(() => {
    if (!dirty) return;
    function leave(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  function change(update: Partial<Draft>) {
    setDraft((old) => ({ ...old, ...update }));
    setDirty(true);
    setSaved(false);
    setIndexed(false);
    tell("");
    fail("");
    if ("template" in update || "max_items" in update) tested("");
  }
  async function run(action: () => Promise<void>) {
    wait(true);
    fail("");
    tell("");
    try {
      await action();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Action cancelled.");
    } finally {
      wait(false);
    }
  }
  async function save() {
    const data = {
      ...draft,
      amount,
      name: draft.name.trim(),
      sample: draft.sample.trim(),
      description: draft.description.trim(),
    };
    const stored = await saveDraft(owner, data, creating);
    setDraft(stored);
    setCost(price(stored.amount).split(" ")[0]);
    setCreating(false);
    setDirty(false);
    setSaved(true);
    if (creating || mode === "deactivate" || mode === "publish")
      window.history.replaceState(
        null,
        "",
        "/creator/build?id=" + stored.agent + "&mode=edit",
      );
    tell("Draft saved.");
    return stored;
  }
  function submit(sign: boolean) {
    if (issue) {
      show(null);
      fail(issue);
      return;
    }
    show(null);
    void run(async () => {
      const stored = saved ? draft : await save();
      if (sign)
        await publish(
          owner,
          {
            id: stored.agent,
            name: stored.name,
            price: price(stored.amount).split(" ")[0],
            active: stored.active,
          },
          tell,
        );
      const response = await request<{ moderation: string }>(
        "/studio/publish",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(stored),
        },
      );
      setIndexed(true);
      tell(
        "Verified on Stellar Testnet · " +
          (stored.active ? response.moderation : "inactive"),
      );
    });
  }
  const preview = <Preview draft={draft} by={by} amount={priceText} />;
  return (
    <>
      <div className="row stBar">
        <Link
          className="stLink"
          href="/creator"
          onClick={(e) => {
            if (busy || (dirty && !window.confirm("Discard unsaved edits?")))
              e.preventDefault();
          }}
        >
          <ArrowLeft />
          Creator Studio
        </Link>
        <div className="stButtons">
          <small>
            {dirty
              ? "Unsaved changes"
              : indexed
                ? "Verified"
                : saved
                  ? "Saved"
                  : creating
                    ? "New draft"
                    : "Version " + source?.revision}
          </small>
          <button
            disabled={busy}
            className="secondary"
            onClick={() => {
              if (issue) {
                fail(issue);
                return;
              }
              void run(async () => {
                await save();
              });
            }}
          >
            Save draft
          </button>
          <button
            className="btn"
            disabled={busy || !registry}
            onClick={() => {
              if (issue) {
                fail(issue);
                return;
              }
              show("publish");
            }}
          >
            {draft.active ? "Publish" : "Publish inactive"}
            <Send />
          </button>
        </div>
      </div>
      <div className="stTitle">
        <h1>{creating ? "Create agent" : "Edit agent"}</h1>
        <p>
          {registry
            ? "Configure your agent and review the listing before signing on Stellar Testnet."
            : "Demo drafts stay in this browser. Testing and publishing require a configured Testnet marketplace."}
        </p>
      </div>
      {mode === "deactivate" && !indexed && (
        <p className="stWarning">
          Review the inactive listing before signing.{" "}
          {source?.draft
            ? "This will also publish your saved draft changes."
            : ""}{" "}
          Saving alone does not deactivate the published version.
        </p>
      )}
      {(error || notice || busy) && (
        <div className="stNotice" role={error ? "alert" : "status"}>
          {error || notice || "Working…"}
          {indexed && <Link href="/creator">Back to studio ↗</Link>}
        </div>
      )}
      <div className="stBuilder">
        <div>
          <div className="stForm" inert={busy}>
            <Section
              number="01"
              title="Basic information"
              expanded={!["templates", "test", "deactivate"].includes(mode)}
            >
              <label>
                Agent name <span>{bytes}/64 bytes</span>
                <input
                  placeholder="e.g. DataMind AI"
                  maxLength={64}
                  value={draft.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </label>
              <label>
                Description <span>{draft.description.length}/500</span>
                <textarea
                  rows={4}
                  maxLength={500}
                  placeholder="What can buyers do with this agent?"
                  value={draft.description}
                  onChange={(e) => change({ description: e.target.value })}
                />
              </label>
              <div className="stPair">
                <label>
                  Category
                  <select
                    value={draft.category}
                    onChange={(e) => change({ category: e.target.value })}
                  >
                    {["Analytics", "Documents", "Research"].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Listing ID
                  <input
                    type="number"
                    min={1}
                    max={4294967295}
                    value={draft.agent || ""}
                    disabled={!creating}
                    onChange={(e) => change({ agent: Number(e.target.value) })}
                  />
                </label>
              </div>
            </Section>
            <Section
              number="02"
              title="Agent configuration"
              expanded={mode === "templates"}
            >
              <div className="stTemplates">
                {templateKeys.map((k) => {
                  const Icon = icons[k];
                  const active = draft.template === k;
                  return (
                    <button
                      key={k}
                      aria-pressed={active}
                      onClick={() => {
                        if (active) return;
                        choose(undefined);
                        change({
                          template: k,
                          max_items: k === "csv" ? 10000 : 25,
                        });
                      }}
                    >
                      <span>
                        <Icon />
                        {active && <Check />}
                      </span>
                      {templates[k][0]}
                      <p>{templates[k][1]}</p>
                    </button>
                  );
                })}
              </div>
              <label>
                Maximum {unit}
                <input
                  type="number"
                  min={1}
                  max={max}
                  value={draft.max_items || ""}
                  onChange={(e) =>
                    change({ max_items: Number(e.target.value) })
                  }
                />
              </label>
            </Section>
            <Section
              number="03"
              title="Pricing & visibility"
              expanded={mode === "deactivate"}
            >
              <div className="stPair">
                <label>
                  Price in XLM
                  <input
                    inputMode="decimal"
                    value={cost}
                    onChange={(e) => {
                      setCost(e.target.value);
                      change({});
                    }}
                  />
                </label>
                <label>
                  Visibility
                  <select
                    value={draft.visibility}
                    onChange={(e) => change({ visibility: e.target.value })}
                  >
                    <option value="public">Public</option>
                    <option value="private">Unlisted</option>
                  </select>
                </label>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => change({ active: e.target.checked })}
                />{" "}
                Active on Stellar Testnet
              </label>
              <p>
                Unlisted agents are hidden from discovery. Contract fields
                remain public. Publish with Active cleared to deactivate a
                listing.
              </p>
            </Section>
            <Section
              number="04"
              title="Sample output & testing"
              expanded={mode === "test"}
            >
              <label>
                Sample output <span>{draft.sample.length}/1000</span>
                <textarea
                  rows={5}
                  placeholder="Show an example result"
                  maxLength={1000}
                  value={draft.sample}
                  onChange={(e) => change({ sample: e.target.value })}
                />
              </label>
              {registry && (
                <>
                  <label>
                    Test {name} with a synthetic file ({accept})
                    <input
                      key={draft.template}
                      type="file"
                      accept={accept}
                      onChange={(e) => {
                        choose(e.target.files?.[0]);
                        tested("");
                      }}
                    />
                  </label>
                  <button
                    className="secondary"
                    disabled={!file || !configured || busy}
                    onClick={() =>
                      run(async () => {
                        if (!file) return;
                        const data = new FormData();
                        data.set("template", draft.template);
                        data.set("max_items", String(draft.max_items));
                        data.set("file", file);
                        const response = await request<{ preview: string }>(
                          "/studio/preview",
                          { method: "POST", body: data },
                        );
                        tested(response.preview);
                        tell("Test complete.");
                      })
                    }
                  >
                    <FlaskConical />
                    {draft.template === "pdf"
                      ? "Test text extraction"
                      : "Run preview"}
                  </button>
                  {result && <p className="stSample">{result}</p>}
                </>
              )}
            </Section>
          </div>
          {registry && saved && !indexed && (
            <button disabled={busy} onClick={() => submit(false)}>
              Recheck publication
            </button>
          )}
          {registry && !copy && source?.live && (
            <Report kind="listing" target={owner + "-" + source.agent} />
          )}
        </div>
        <aside>
          <div className="stBox">
            <small>
              <Eye />
              Live preview
            </small>
            {preview}
            <button onClick={() => show("preview")}>
              View as buyer <ArrowUpRight />
            </button>
          </div>
          <div className="stBox stChecklist">
            <h3>Publishing checklist</h3>
            {checks.map(([label, done]) => (
              <p key={label}>
                {done ? <Check className="stMint" /> : <Circle />}
                {label}
              </p>
            ))}
            <progress value={progress} max={100} />
            <small>{progress}% complete</small>
          </div>
        </aside>
      </div>
      {dialog && (
        <Modal
          title={dialog === "preview" ? "Buyer preview" : "Review publication"}
          close={() => show(null)}
        >
          {dialog === "publish" && <h2>Review publication</h2>}
          <Preview draft={draft} amount={priceText} by={by} full />
          {dialog === "publish" && (
            <>
              <p>
                Listing #{draft.agent} · Stellar Testnet. Your draft will be
                saved before signing. Network fees may apply.
              </p>
              <div className="row">
                <button onClick={() => show(null)}>Cancel</button>
                <button className="btn" onClick={() => submit(true)}>
                  {draft.active ? "Sign and publish" : "Sign inactive listing"}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
