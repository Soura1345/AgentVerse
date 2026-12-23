type Order = { status: string; refund_at: number };

export function settled(order: Order) {
  return order.status === "Released" || order.status === "Refunded";
}

// A submitted hash alone doesn't prove settlement. Only a successful transaction
// or a terminal status from the ledger-backed API can close the order.
export async function settleOnce<T extends Order>(
  action: "release" | "refund",
  read: () => Promise<T>,
  submit: (current: T) => Promise<string>,
) {
  const current = await read();
  if (settled(current)) return current;
  if (action === "release" && current.status !== "Ready") return current;
  if (action === "refund" && !current.refund_at) return current;

  try {
    await submit(current);
  } catch (error) {
    // A different tab or a previous submission may have settled meanwhile.
    const latest = await read().catch(() => null);
    if (latest && settled(latest)) return latest;
    throw error;
  }

  // submit resolves only after Stellar reports SUCCESS. The API's RPC node
  // can still be a ledger behind, so never reopen the payment controls.
  const confirmed = {
    ...current,
    status: action === "release" ? "Released" : "Refunded",
    refund_at: 0,
  };
  return confirmed;
}

export type ReviewAction = "accept" | "dispute" | "finalize";

export function reviewActions(
  task: Order & { payment: string; deadline: number; registry_version: number },
  now: number,
): ReviewAction[] {
  if (task.registry_version !== 2 || settled(task) || !task.deadline) return [];
  if (now >= task.deadline) return ["finalize"];
  if (task.payment !== "Delivered") return [];
  return task.status === "Ready" ? ["accept", "dispute"] : ["dispute"];
}

export async function reviewOnce<
  T extends Order & {
    payment: string;
    deadline: number;
    registry_version: number;
  },
>(
  action: ReviewAction,
  read: () => Promise<T>,
  submit: (task: T) => Promise<string>,
) {
  const current = await read();
  if (!reviewActions(current, Date.now() / 1000).includes(action))
    return current;
  try {
    await submit(current);
  } catch (error) {
    const after = await read();
    if (settled(after) || after.payment !== current.payment) return after;
    throw error;
  }
  return read();
}
