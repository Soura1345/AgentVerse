import { registry } from "@/app/registry";
import type { Stats } from "@/app/report-tools";
import { request, type Listing } from "./api";
export type Task = Omit<Listing, "active"> & {
  buyer: string;
  network: string;
  id: string;
  status: string;
  answer: string;
  pages?: number[];
  structured?: Stats;
  filename: string;
  error: string;
  refund_at: number;
  expired: boolean;
  registry_version: number;
  deadline: number;
  payment: string;
  execution: string;
  attempt: number;
  transactions: {
    action: string;
    tx_hash: string;
    confirmation: string;
    ledger?: number;
  }[];
};
export function key(wallet: string) {
  return "av-orders-" + (registry ? registry + "-" + wallet : "demo");
}
export function historyFor(wallet: string): string[] {
  return JSON.parse(localStorage.getItem(key(wallet)) || "[]");
}
export function call(secret: string, action: string) {
  if (registry)
    return request<Task>(
      "/orders/" + secret + (action === "status" ? "" : "/" + action),
      action === "status" ? undefined : { method: "POST" },
    );
  return request<Task>("/orders/" + action, {
    method: "POST",
    headers: { Authorization: "Bearer " + secret },
  });
}
