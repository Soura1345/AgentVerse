import { registry } from "../registry";
import { request } from "@/services/api";

export type Draft = {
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
export const initial: Draft = {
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

export type Item = {
  agent: number;
  draft: Draft | null;
  live: Draft | null;
  moderation: string | null;
  revision: number;
  restriction: string;
  listed: boolean;
};
export type Mode =
  | "new"
  | "edit"
  | "copyLive"
  | "duplicate"
  | "test"
  | "deactivate"
  | "publish"
  | "templates";
export const templates = {
  csv: ["CSV analysis", "Find trends in datasets", "rows", ".csv,.xlsx"],
  pdf: ["PDF intelligence", "Extract document insights", "pages", ".pdf"],
  resume: ["Resume AI", "Identify skill gaps", "lines", ".txt"],
  code: ["Code review", "Check source code", "lines", ".txt"],
  research: ["Research AI", "Analyze RFC evidence", "lines", ".txt"],
} as const;
export const templateKeys = Object.keys(templates) as Draft["template"][];
export function isPublished(item: Item) {
  return Boolean(
    item.live?.active &&
    item.moderation === "approved" &&
    item.restriction === "open",
  );
}
export function stateLabel(item: Item) {
  if (!item.live) return "Draft";
  if (item.restriction !== "open") return item.restriction;
  if (!item.live.active) return "Inactive";
  if (item.moderation !== "approved") return item.moderation || "In review";
  return item.live.visibility === "private" ? "Unlisted" : "Published";
}
const localKey = "av-studio-demo-v1";
function localDrafts(): Draft[] {
  return JSON.parse(localStorage.getItem(localKey) || "[]");
}
export async function loadItems(owner: string): Promise<Item[]> {
  if (!registry)
    return localDrafts().map((draft) => ({
      agent: draft.agent,
      draft,
      live: null,
      restriction: "open",
      listed: false,
      moderation: null,
      revision: 0,
    }));
  const response = await request<{ owner: string; items: Item[] }>(
    "/studio/agents",
  );
  if (response.owner !== owner)
    throw Error("Wallet changed. Reload Creator Studio.");
  return response.items;
}
export async function saveDraft(owner: string, draft: Draft, create: boolean) {
  if (!registry) {
    const current = localDrafts();
    if (create && current.some((d) => d.agent === draft.agent))
      throw Error("Listing ID already used. Choose another ID.");
    localStorage.setItem(
      localKey,
      JSON.stringify([
        draft,
        ...current.filter((d) => d.agent !== draft.agent),
      ]),
    );
    return draft;
  }
  return request<Draft>(
    "/studio/drafts?" +
      new URLSearchParams({ publisher: owner, create: String(create) }),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    },
  );
}
export async function removeDraft(owner: string, agent: number) {
  if (!registry) {
    localStorage.setItem(
      localKey,
      JSON.stringify(localDrafts().filter((d) => d.agent !== agent)),
    );
    return;
  }
  await request(
    "/studio/drafts?" +
      new URLSearchParams({ publisher: owner, agent: String(agent) }),
    { method: "DELETE" },
  );
}
