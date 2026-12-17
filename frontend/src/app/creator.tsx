import { useState } from "react";
import { registry, type Draft } from "./registry";
import { Plus, CloudUpload } from "lucide-react";
export function Creator({ owner }: { owner: string }) {
  const key = "agentverse-drafts-" + (owner || "guest");
  const [drafts, setDrafts] = useState<Draft[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
    } catch {
      return [];
    }
  });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const hash = status.match(/[a-f0-9]{64}$/)?.[0];
  async function submit(d: Draft) {
    setBusy(true);
    setStatus("Preparing transaction…");
    try {
      const { publish } = await import("./registry");
      setStatus(await publish(owner, d, setStatus));
    } catch (e) {
      setStatus(
        e instanceof Error
          ? e.message
          : "Unable to publish. Check your wallet and Testnet configuration.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <small>Creator studio</small>
      <h1>My listings</h1>
      <p>
        Drafts stay in this browser under{" "}
        {owner ? owner.slice(0, 7) + "…" + owner.slice(-4) : "Guest"}. Connect
        your wallet before drafting to publish on Testnet.
      </p>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fields = new FormData(form);
          const name = String(fields.get("name")).trim();
          const price = String(fields.get("price"));
          if (
            !name ||
            new TextEncoder().encode(name).length > 64 ||
            !Number(price)
          ) {
            setStatus("Enter a name of 1–64 bytes and a positive price.");
            return;
          }
          const id = Number(fields.get("id"));
          const next = [
            { id, name, price, active: fields.has("active") },
            ...drafts.filter((d) => d.id !== id),
          ];
          try {
            localStorage.setItem(key, JSON.stringify(next));
            setDrafts(next);
            form.reset();
            setStatus("Draft saved.");
          } catch {
            setStatus("Browser storage unavailable.");
          }
        }}
      >
        <div className="grid3">
          <label>
            Agent name
            <input
              name="name"
              required
              maxLength={64}
              placeholder="Document AI"
            />
          </label>
          <label>
            Listing ID
            <input
              type="number"
              name="id"
              required
              min="1"
              max="4294967295"
              placeholder="1"
            />
          </label>
          <label>
            Price in XLM
            <input
              name="price"
              inputMode="decimal"
              required
              pattern="[0-9]{1,12}([.][0-9]{1,7})?"
              placeholder="3.5"
            />
          </label>
        </div>
        <label>
          <input type="checkbox" name="active" defaultChecked /> Active listing
        </label>
        <p>
          Reusing an ID replaces your draft and updates that listing when
          published. Publishing records metadata only.
        </p>
        <button className="btn" disabled={busy}>
          <Plus />
          Save draft
        </button>
      </form>
      {!registry && (
        <p>Publishing is disabled until a Testnet registry is configured.</p>
      )}
      <p role="status">{status}</p>
      {hash && (
        <a href={"https://stellar.expert/explorer/testnet/tx/" + hash}
           target="_blank" rel="noopener noreferrer">View Testnet transaction ↗</a>
      )}
      {drafts.map((d) => (
        <div className="panel row" key={d.id}>
          <strong>
            #{d.id} · {d.name}
          </strong>{" "}
          {d.price} XLM · {d.active ? "Active" : "Inactive"}
          <button
            className="btn"
            disabled={!registry || !owner || busy}
            onClick={() => submit(d)}
          >
            <CloudUpload />
            Publish to Testnet
          </button>
        </div>
      ))}
    </section>
  );
}
