"use client";
import { useParams } from "next/navigation";
import Link from "next/link";
import { agentPath, price } from "@/services/api";
import { useAccount } from "@/app/shell";
import { Catalog } from "@/app/directory";
import { Hire } from "@/app/tasks";
import { Reviews, Favorite } from "@/app/community";
export default function Listing({ hire = false }: { hire?: boolean }) {
  const { publisher, id } = useParams<{ publisher: string; id: string }>();
  const { wallet } = useAccount();
  return (
    <Catalog
      key={publisher + "-" + id}
      path={
        "/agents/" +
        encodeURIComponent(publisher) +
        "/" +
        encodeURIComponent(id)
      }
    >
      {(items) => {
        const item = items.find(
          (i) => (i.owner || "demo") === publisher && String(i.agent) === id,
        );
        if (!item)
          return (
            <section>
              <h1>Listing unavailable</h1>
              <Link href="/marketplace">Browse agents</Link>
            </section>
          );
        if (hire && item.active)
          return <Hire key={wallet} listing={item} wallet={wallet} />;
        const pdf = item.template === "pdf",
          csv = item.template === "csv";
        return (
          <section>
            <Link href="/marketplace">← Marketplace</Link>
            <h1>{item.name}</h1>
            <div className="split">
              <div className="guide">
                <small>
                  {item.category} · Revision {item.revision}
                </small>
                <p>{item.description}</p>
                <h2>Supported files</h2>
                <p>
                  {pdf ? "PDF" : csv ? "CSV or XLSX" : "UTF-8 text"} · Up to{" "}
                  {item.max_items} {pdf ? "pages" : csv ? "rows" : "lines"} ·{" "}
                  {pdf || csv ? "4 MiB" : "64 KiB"}
                </p>
                {item.sample && (
                  <>
                    <h2>Example result</h2>
                    <div className="answer">{item.sample}</div>
                  </>
                )}
                <h2>Buyer reviews</h2>
                <Reviews item={item} />
              </div>
              <aside className="panel">
                <small>{item.active ? "Available" : "Inactive"}</small>
                <h2>
                  {price(item.amount)} <small>/ task</small>
                </h2>
                {item.active && (
                  <Link
                    className="btn"
                    href={agentPath(item.agent, item.owner) + "/hire"}
                  >
                    Hire agent ↗
                  </Link>
                )}
                {wallet && <Favorite key={wallet} item={item} />}
                <Link href="/compare">Compare agents</Link>
                <small>Publisher · {item.owner || "AgentVerse demo"}</small>
              </aside>
            </div>
          </section>
        );
      }}
    </Catalog>
  );
}
