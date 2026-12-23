import { chain } from "./network.ts";
type Wallet = Pick<
  typeof import("@stellar-wallets-kit/kit").StellarWalletsKit,
  "getNetwork"
> & { selectedModule: { productId: string } };

export async function checkWalletNetwork(wallet: Wallet, expected: string) {
  if (expected !== chain.passphrase) throw Error("Unapproved network.");
  if (typeof wallet.getNetwork !== "function") return;
  const { networkPassphrase } = await wallet.getNetwork();
  if (!networkPassphrase) {
    throw Error(
      "Could not verify wallet network. Reconnect on Test Net and retry.",
    );
  }
  if (networkPassphrase !== expected) {
    if (wallet.selectedModule.productId !== "varial")
      throw Error("Switch your wallet to Stellar Testnet.");
    throw Error(
      "AgentVerse uses Stellar Testnet. In Varial, open Settings → Network and set the Current Network dropdown to Test Net. Then retry with the same account.",
    );
  }
}

export function actionError(error: unknown): string {
  // Kit adapters can reject with a plain object or a nested API error.
  for (let depth = 0; depth < 3; depth++) {
    if (error && typeof error === "object") {
      if ("message" in error && typeof error.message === "string")
        error = error.message;
      else if ("error" in error) {
        error = error.error;
        continue;
      }
    }
    if (
      typeof error === "string" &&
      error.trim() &&
      error !== "[object Object]"
    )
      return error;
    break;
  }
  return "The action failed. Check the task status and your connection before retrying.";
}
