import { useEffect, useRef, type ReactNode } from "react";
import { X, FileText, Table2, Search, Code2, ContactRound } from "lucide-react";
import { templates, type Draft } from "./model";
export const icons = {
  csv: Table2,
  pdf: FileText,
  research: Search,
  code: Code2,
  resume: ContactRound,
};
export function Glyph({ kind }: { kind: Draft["template"] }) {
  const Icon = icons[kind];
  return (
    <span className="stGlyph">
      <Icon aria-hidden="true" />
    </span>
  );
}
export function Modal({
  title,
  children,
  close,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="stModal"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <div>
        <button
          className="stClose"
          disabled={busy}
          aria-label="Close"
          onClick={close}
        >
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}
export function Preview({
  draft,
  amount,
  by,
  full = false,
}: {
  draft: Draft;
  amount: string;
  by: string;
  full?: boolean;
}) {
  return (
    <div className="stPreview">
      <div className="stPattern">
        <Glyph kind={draft.template} />
      </div>
      <h2>{draft.name.trim() || "Your agent"}</h2>
      <p>by {by}</p>
      <p>{draft.description.trim() || "Your description will appear here."}</p>
      <div className="stTags">
        <span>{draft.category}</span>
        <span>{templates[draft.template][0]}</span>
      </div>
      {full && (
        <>
          <small>Sample output</small>
          <p className="stSample">{draft.sample || "No sample yet."}</p>
          <p>
            Up to {draft.max_items} {templates[draft.template][2]} per file
          </p>
        </>
      )}
      <div className="row stBottom">
        <strong>
          {amount} <span>/ run</span>
        </strong>
        <small>
          {draft.active
            ? draft.visibility === "private"
              ? "Unlisted"
              : "Public"
            : "Inactive"}
        </small>
      </div>
    </div>
  );
}
