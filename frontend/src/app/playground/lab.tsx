"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  ArrowDown,
  ArrowDownToLine,
  Play,
  GripVertical,
  X,
  Plus,
} from "lucide-react";
import { request } from "@/services/api";
import { useAccount } from "../shell";
import { registry } from "../registry";

const agents = {
  csv: ["DataMind", "Calculate column statistics from CSV."],
  pdf: ["PDF reader", "Extract text with page numbers."],
  summary: ["Summarizer", "Rank sentences and keep up to three."],
  keywords: ["Keywords", "Count the ten most frequent terms."],
  gemini: ["Document AI", "Ask Gemini a question about the input."],
  report: ["Report", "Format the result as Markdown."],
};
type Step = keyof typeof agents;
const keys = Object.keys(agents) as Step[];
type Plan = { name: string; steps: Step[]; id?: string; revision?: number };
const templates: Plan[] = [
  { name: "Monthly figures", steps: ["csv", "summary", "report"] },
  { name: "Reading notes", steps: ["pdf", "summary", "keywords"] },
  { name: "Text highlights", steps: ["summary", "report"] },
];
type Setup = {
  samples: { csv: string; text: string };
  gemini: boolean;
  limit: number;
};
type Result = { duration_ms: number; outputs: { step: Step; text: string }[] };
type History = {
  usage: { runs: number; bytes: number; models: number };
  limit: number;
  items: {
    id: string;
    steps: Step[];
    state: string;
    workflow_id: string | null;
    revision: number;
    started: number;
    duration_ms: number;
    completed: number;
    input_bytes: number;
    output_chars: number;
  }[];
};

function submit<T>(path: string, body: object, method = "POST") {
  return request<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export default function Lab({ builder = false }: { builder?: boolean }) {
  const { wallet } = useAccount();
  return (
    <section className="lab">
      <small>
        {registry ? "Stellar Testnet" : "Local demo"} · No XLM transfers
      </small>
      <div className="row labTitle">
        <h1>{builder ? "Workflow builder" : "Playground"}</h1>
        <Link
          className="secondary"
          href={builder ? "/playground" : "/workflows"}
        >
          {builder ? "Try one agent" : "Build a workflow"} ↗
        </Link>
      </div>
      <p>
        {builder
          ? "Combine up to five steps. Each step receives the previous result. Save the sequence to use it with new files."
          : "Try a built-in agent on sample data or your own non-confidential file. No marketplace order is created."}
      </p>
      {registry && !wallet ? (
        <p>
          Connect and sign in with your Testnet wallet to run agents and access
          your history.
        </p>
      ) : (
        <Studio key={wallet} builder={builder} />
      )}
    </section>
  );
}

function Studio({ builder }: { builder: boolean }) {
  const [setup, configure] = useState<Setup>();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [plan, setPlan] = useState<Plan>(
    builder ? templates[0] : { name: "", steps: ["csv"] },
  );
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [refresh, reload] = useState(0);
  const [activity, update] = useState(0);
  const [adding, choose] = useState<Step>("keywords");
  const [remove, confirmDelete] = useState(false);
  const saved = plans.find((p) => p.id === plan.id);
  const dirty =
    !saved ||
    plan.name !== saved.name ||
    plan.steps.join() !== saved.steps.join();
  const disabled = busy || !setup;
  useEffect(() => {
    let live = true;
    Promise.all([
      request<Setup>("/playground/examples"),
      builder ? request<Plan[]>("/workflows") : Promise.resolve([]),
    ])
      .then(([settings, items]) => {
        if (live) {
          configure(settings);
          setPlans(items);
        }
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [builder, refresh]);
  function select(next: Plan) {
    setPlan(next);
    fail("");
    confirmDelete(false);
  }
  function change(steps: Step[]) {
    if (
      steps.slice(1).some((s) => s === "csv" || s === "pdf") ||
      steps.slice(0, -1).includes("report")
    ) {
      fail("Place CSV or PDF first and Report last.");
      return;
    }
    select({ ...plan, steps });
  }
  function move(from: number, to: number) {
    if (from < 0 || from >= plan.steps.length || from === to) return;
    const next = [...plan.steps];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  }
  async function save() {
    wait(true);
    fail("");
    try {
      const updated = await submit<Plan>(
        plan.id ? "/workflows/" + plan.id : "/workflows",
        { name: plan.name, steps: plan.steps, revision: plan.revision ?? 0 },
        plan.id ? "PATCH" : "POST",
      );
      setPlans([updated, ...plans.filter((p) => p.id !== updated.id)]);
      select(updated);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function erase() {
    wait(true);
    fail("");
    try {
      await request("/workflows/" + plan.id, { method: "DELETE" });
      setPlans(plans.filter((p) => p.id !== plan.id));
      select(templates[0]);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const available = keys.filter(
    (s) =>
      !plan.steps.includes(s) &&
      !(["pdf", "csv"].includes(s) && ["pdf", "csv"].includes(plan.steps[0])) &&
      (s !== "gemini" || setup?.gemini),
  );
  const next = available.includes(adding) ? adding : available[0];
  return (
    <>
      {builder && (
        <div className="actions presets">
          <small>Start from</small>
          {templates.map((t) => (
            <button
              key={t.name}
              disabled={disabled}
              className="secondary"
              onClick={() => select(t)}
            >
              {t.name}
            </button>
          ))}
          <label>
            Saved workflows
            <select
              value={plan.id || ""}
              disabled={disabled}
              onChange={(e) =>
                select(
                  plans.find((p) => p.id === e.target.value) ?? templates[0],
                )
              }
            >
              <option value="">New workflow</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="labGrid">
        <div>
          {builder ? (
            <fieldset className="builder panel" disabled={disabled}>
              <label>
                Workflow name
                <input
                  maxLength={64}
                  value={plan.name}
                  onChange={(e) => select({ ...plan, name: e.target.value })}
                />
              </label>
              <div className="pipeline">
                {plan.steps.map((s, i) => (
                  <div
                    className="node"
                    key={s}
                    draggable={!disabled}
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/x-step", String(i))
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const index =
                        e.dataTransfer.getData("application/x-step");
                      if (index && !disabled) move(Number(index), i);
                    }}
                  >
                    <GripVertical />
                    <small>0{i + 1}</small>
                    <strong>{agents[s][0]}</strong>
                    <button
                      aria-label={"Move " + agents[s][0] + " up"}
                      disabled={!i}
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      aria-label={"Move " + agents[s][0] + " down"}
                      disabled={i === plan.steps.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown />
                    </button>
                    <button
                      aria-label={"Remove " + agents[s][0]}
                      disabled={plan.steps.length === 1}
                      onClick={() => change(plan.steps.filter((x) => x !== s))}
                    >
                      <X />
                    </button>
                  </div>
                ))}
              </div>
              {next && plan.steps.length < 5 && (
                <div className="actions">
                  <select
                    aria-label="Next step"
                    value={next}
                    onChange={(e) => choose(e.target.value as Step)}
                  >
                    {available.map((s) => (
                      <option key={s} value={s}>
                        {agents[s][0]}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      const steps = [...plan.steps];
                      steps.splice(
                        ["csv", "pdf"].includes(next)
                          ? 0
                          : steps.length - Number(steps.at(-1) === "report"),
                        0,
                        next,
                      );
                      change(steps);
                    }}
                  >
                    <Plus />
                    Add step
                  </button>
                  <p>{agents[next][1]}</p>
                </div>
              )}
              <div className="actions">
                <button
                  className="btn"
                  disabled={!dirty || !plan.name.trim()}
                  onClick={save}
                >
                  {dirty ? "Save workflow" : "Saved · v" + plan.revision}
                </button>
                {plan.id &&
                  (remove ? (
                    <>
                      <button onClick={erase}>Confirm delete</button>
                      <button onClick={() => confirmDelete(false)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button onClick={() => confirmDelete(true)}>Delete</button>
                  ))}
              </div>
            </fieldset>
          ) : (
            <div className="agentMenu">
              {keys
                .filter((s) => s !== "report")
                .map((s) => (
                  <button
                    key={s}
                    aria-pressed={plan.steps[0] === s}
                    disabled={disabled || (s === "gemini" && !setup?.gemini)}
                    onClick={() => select({ name: "", steps: [s] })}
                  >
                    <strong>{agents[s][0]}</strong>
                    <span>
                      {s === "gemini" && !setup?.gemini
                        ? "Gemini is disabled on this server."
                        : agents[s][1]}
                    </span>
                  </button>
                ))}
            </div>
          )}
          {error && (
            <p role="alert">
              {error}{" "}
              <button
                onClick={() => {
                  fail("");
                  reload((n) => n + 1);
                }}
              >
                Reload
              </button>
            </p>
          )}
        </div>
        {setup ? (
          <Runner
            key={plan.steps.join("-")}
            plan={plan}
            setup={setup}
            blocked={builder && dirty}
            busy={busy}
            wait={wait}
            refresh={() => update((n) => n + 1)}
          />
        ) : (
          <p role="status">{error ? "" : "Loading tools…"}</p>
        )}
      </div>
      <RunHistory key={activity} plans={plans} />
    </>
  );
}

function Runner({
  plan,
  setup,
  blocked,
  busy,
  wait,
  refresh,
}: {
  plan: Plan;
  setup: Setup;
  blocked: boolean;
  busy: boolean;
  wait: (value: boolean) => void;
  refresh: () => void;
}) {
  const first = plan.steps[0],
    pdf = first === "pdf",
    csv = first === "csv",
    gemini = plan.steps.includes("gemini");
  const sample = csv ? setup.samples.csv : setup.samples.text;
  const [text, setText] = useState(pdf ? "" : sample);
  const [question, ask] = useState("");
  const [consent, allow] = useState(false);
  const [result, set] = useState<Result>();
  const [error, fail] = useState("");
  async function run() {
    wait(true);
    fail("");
    set(undefined);
    try {
      const body = {
        text,
        question,
        consent,
        run_id: crypto.randomUUID().replaceAll("-", ""),
        revision: plan.revision ?? 0,
      };
      set(
        await submit<Result>(
          plan.id ? "/workflows/" + plan.id + "/run" : "/playground/run",
          plan.id ? body : { ...body, agent: first },
        ),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
      allow(false);
      refresh();
    }
  }
  const final = result?.outputs.at(-1);
  return (
    <div className="panel runner">
      <h2>{pdf ? "Upload a PDF" : csv ? "CSV input" : "Text input"}</h2>
      <small>
        {pdf ? "1 MiB · 25 pages" : "32 KiB · UTF-8"} · Use synthetic data
      </small>
      <input
        type="file"
        disabled={busy}
        aria-label="Input file"
        accept={pdf ? ".pdf" : csv ? ".csv" : ".txt"}
        onChange={async (e) => {
          allow(false);
          const file = e.target.files?.[0];
          setText("");
          set(undefined);
          fail("");
          if (!file) return;
          if (file.size > (pdf ? 1048576 : 32768)) {
            fail("File exceeds the input limit.");
            return;
          }
          wait(true);
          try {
            if (pdf) {
              const reader = new FileReader();
              const data = await new Promise<string>((resolve, reject) => {
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = reject;
                reader.readAsDataURL(file);
              });
              setText(data.split(",")[1] || "");
            } else setText(await file.text());
          } catch {
            fail("Unable to read this file.");
          } finally {
            wait(false);
          }
        }}
      />
      {!pdf && (
        <>
          <textarea
            aria-label="Agent input"
            rows={6}
            value={text}
            disabled={busy}
            onChange={(e) => {
              allow(false);
              setText(e.target.value);
              set(undefined);
            }}
          />
          <button
            disabled={busy}
            onClick={() => {
              allow(false);
              setText(sample);
              set(undefined);
              ask("");
            }}
          >
            Restore sample
          </button>
        </>
      )}
      {(csv || gemini) && (
        <label>
          Optional question
          <input
            placeholder={
              gemini ? "What are the main findings?" : "mean of units"
            }
            maxLength={400}
            value={question}
            disabled={busy}
            onChange={(e) => {
              allow(false);
              ask(e.target.value);
              set(undefined);
            }}
          />
        </label>
      )}
      {gemini && (
        <label className="check">
          <input
            type="checkbox"
            disabled={busy || !setup.gemini}
            checked={consent}
            onChange={(e) => allow(e.target.checked)}
          />
          Send this step’s input and question to Gemini. Provider charges may
          apply.
        </label>
      )}
      {blocked && <p>Save your changes before running.</p>}
      <button
        className="btn"
        disabled={blocked || busy || !text.trim() || (gemini && !consent)}
        onClick={run}
      >
        <Play />
        {busy ? "Working…" : plan.id ? "Run workflow" : "Run agent"}
      </button>
      {error && <p role="alert">{error}</p>}
      {result && final && (
        <div className="outputs">
          <small role="status">Completed · {result.duration_ms} ms</small>
          {result.outputs.map((o, i) => (
            <details key={o.step} open={o === final}>
              <summary>
                {i + 1}. {agents[o.step][0]}
              </summary>
              <pre className="answer">{o.text}</pre>
            </details>
          ))}
          <a
            download={final.step === "report" ? "report.md" : "result.txt"}
            href={
              "data:text/plain;charset=utf-8," + encodeURIComponent(final.text)
            }
            className="secondary"
          >
            <ArrowDownToLine />
            Download result
          </a>
        </div>
      )}
      <p>
        Download your result before leaving. History stores run details without
        your input or output.
      </p>
    </div>
  );
}

function RunHistory({ plans }: { plans: Plan[] }) {
  const [history, set] = useState<History>();
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    request<History>("/workflow-runs")
      .then((h) => {
        if (live) set(h);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  return (
    <div className="runHistory">
      <div className="row">
        <h2>Usage & run history</h2>
        <button
          onClick={() => {
            fail("");
            refresh((n) => n + 1);
          }}
        >
          Refresh history
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {history && (
        <>
          <div className="stats panel">
            <small>Today · UTC</small>
            <div className="row">
              <strong>
                {history.usage.runs} / {history.limit} runs
              </strong>
              <span>{history.usage.bytes.toLocaleString()} input bytes</span>
              <span>{history.usage.models} Gemini steps</span>
            </div>
            <div className="meter">
              <span
                style={{
                  width: (100 * history.usage.runs) / history.limit + "%",
                }}
              />
            </div>
          </div>
          <p>Latest 50 runs · 30-day retention</p>
          {history.items.map((r) => (
            <details className="record" key={r.id}>
              <summary>
                {r.workflow_id
                  ? (plans.find((p) => p.id === r.workflow_id)?.name ||
                      "Workflow") +
                    " · v" +
                    r.revision
                  : agents[r.steps[0]][0]}{" "}
                · {r.state} · {new Date(r.started * 1000).toLocaleString()}
              </summary>
              <p>{r.steps.map((s) => agents[s][0]).join(" → ")}</p>
              <small>
                {r.completed} of {r.steps.length} steps · {r.duration_ms} ms ·{" "}
                {r.input_bytes} bytes in · {r.output_chars} characters out
              </small>
            </details>
          ))}
        </>
      )}
    </div>
  );
}
