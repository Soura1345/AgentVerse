import { currentSession } from "@/app/auth-client";
import { registry, escrowV2 } from "@/app/registry";
const api = registry
  ? "/api"
  : process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "/api";
export type Listing = {
  verified?: boolean;
  reviews?: number;
  rating?: number;
  seconds?: number;
  agent: number;
  revision: number;
  description: string;
  category: string;
  sample: string;
  template: "csv" | "pdf" | "resume" | "code" | "research";
  max_items: number;
  name: string;
  amount: string;
  active: boolean;
  registry: string;
  escrow: string;
  owner: string;
};
export function price(amount: string) {
  const digits = amount.padStart(8, "0");
  return (
    digits.slice(0, -7) +
    ("." + digits.slice(-7)).replace(/0+$/, "").replace(/\.$/, "") +
    " XLM"
  );
}
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (registry && init?.method && !["GET", "HEAD"].includes(init.method)) {
    const session = await currentSession();
    if (!session) throw Error("Sign in from Dashboard → Profile.");
    init.headers = { ...init.headers, "X-CSRF-Token": session.csrf };
  }
  const unavailable = process.env.NEXT_PUBLIC_API_URL
    ? "Check the configured API address and connection."
    : "The marketplace API is unavailable. Please retry shortly.";
  if (!registry && /^\/(workflows|workflow-runs|playground)(\/|$)/.test(path)) {
    let token = localStorage.getItem("av-demo-lab");
    if (!token) {
      token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      localStorage.setItem("av-demo-lab", token);
    }
    init = { ...init, headers: { ...init?.headers, "X-AV-Demo": token } };
  }
  const response = await fetch(api + path, init).catch(() => {
    throw Error(unavailable);
  });
  const data = await response.json().catch(() => {
    throw Error(unavailable);
  });
  if (!response.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Check your order details.",
    );
  return data;
}
export async function catalog(path?: string) {
  const items = path
    ? [await request<Listing>(path)]
    : await request<Listing[]>("/agents");
  if (
    items.some(
      (i) =>
        i.registry !== (registry || "") ||
        i.escrow !== (escrowV2 || registry || ""),
    )
  )
    throw Error("Configure the same registry on both servers.");
  return items;
}

export function agentPath(agent: number, owner: string) {
  return "/agents/" + encodeURIComponent(owner || "demo") + "/" + agent;
}
export function post<T>(path: string, value: object) {
  return request<T>("/community/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
}
