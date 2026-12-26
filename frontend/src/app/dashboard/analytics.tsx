"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { request, price } from "@/services/api";
import type { Task } from "@/services/orders";
import { registry } from "../registry";
type Summary = {
  total_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  pending_tasks: number;
  total_spent_stroops: string;
  favorite_agents: number;
  unique_agents_used: number;
  unread: number;
};
export default function Analytics({ items }: { items: Task[] }) {
  const [summary, set] = useState<Summary>();
  const [error, fail] = useState("");
  useEffect(() => {
    if (!registry) return;
    let live = true;
    request<Summary>("/dashboard/overview")
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  if (error) return <p role="alert">{error}</p>;
  if (registry && !summary) return <p>Loading analytics…</p>;
  const ready =
    summary?.completed_tasks ??
    items.filter((t) => t.execution === "Ready").length;
  const failed =
    summary?.failed_tasks ??
    items.filter((t) => t.execution === "Failed").length;
  const pending =
    summary?.pending_tasks ??
    items.filter(
      (t) =>
        !["Failed", "Ready"].includes(t.execution) &&
        !["Released", "Refunded"].includes(t.payment),
    ).length;
  const total = summary?.total_tasks ?? items.length;
  const spent =
    summary?.total_spent_stroops ??
    String(
      items.reduce(
        (sum, t) => (t.payment === "Released" ? sum + BigInt(t.amount) : sum),
        BigInt(0),
      ),
    );
  return (
    <div className="stats panel">
      <small>
        {registry ? "All verified orders" : "Demo · orders on this page"}
      </small>
      <div className="row">
        <h2>{total} tasks</h2>
        <strong>{price(spent)} released</strong>
      </div>
      <div className="meter" aria-hidden="true">
        {[ready, pending, failed].map((n, i) => (
          <span
            key={i}
            style={{ width: (n / Math.max(1, total)) * 100 + "%" }}
          />
        ))}
      </div>
      <div className="row">
        <small>
          {ready} ready · {pending} pending · {failed} failed
        </small>
        {summary && (
          <span>
            {summary.unique_agents_used} agents ·{" "}
            <Link href="/dashboard/favorites">
              {summary.favorite_agents} saved
            </Link>{" "}
            ·{" "}
            <Link href="/dashboard/notifications">{summary.unread} unread</Link>
          </span>
        )}
      </div>
    </div>
  );
}
