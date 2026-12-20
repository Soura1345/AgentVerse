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
