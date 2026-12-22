import { checkWalletNetwork } from "./wallet-check";
import { initializeWalletKit } from "./wallet";
import { chain, label, verifyDeployment } from "./network";
import { assertWallet } from "./auth-client";
export const registry = chain.registry;
export const escrowV2 = chain.escrow;
export type Draft = {
  id: number;
  name: string;
  price: string;
  active: boolean;
};

export async function publish(
  owner: string,
  draft: Draft,
  progress: (s: string) => void,
) {
  if (!registry || !owner)
    throw Error("Connect a wallet and configure the registry.");
  const { Address, Contract, nativeToScVal } =
    await import("@stellar/stellar-sdk");
  const [units, fraction = ""] = draft.price.split(".");
  const stroops = BigInt(units + fraction.padEnd(7, "0"));
  const operation = new Contract(registry).call(
    "publish",
    new Address(owner).toScVal(),
    nativeToScVal(draft.id, { type: "u32" }),
    nativeToScVal(
      {
        active: draft.active,
        name: draft.name,
        price_stroops: stroops,
      },
      {
        type: {
          active: ["symbol"],
          name: ["symbol", "string"],
          price_stroops: ["symbol", "i128"],
        },
      },
    ),
  );
  return submit(
    owner,
    operation,
    progress,
    "Publish listing at " +
      draft.price +
      " XLM · no transfer · registry " +
      registry,
  );
}

export async function escrow(
  order: {
    buyer: string;
    owner: string;
    agent: number;
    amount: string;
    id: string;
    registry: string;
    registry_version: number;
    network: string;
    payment: string;
  },
  action: "fund" | "release" | "refund" | "accept" | "dispute" | "finalize",
  progress: (s: string) => void,
  beforeSend?: (envelope: string) => Promise<void>,
) {
  const target = order.registry_version === 2 ? escrowV2 : registry;
  if (
    order.network !== chain.network ||
    ![1, 2].includes(order.registry_version) ||
    !target ||
    target !== order.registry
  )
    throw Error("Registry configuration mismatch.");
  const { Address, Contract, nativeToScVal, xdr } =
    await import("@stellar/stellar-sdk");
  const contract = new Contract(target);
  const buyer = new Address(order.buyer).toScVal();
  const nonce = xdr.ScVal.scvBytes(
    Uint8Array.from(order.id.match(/../g)!, (byte) => parseInt(byte, 16)),
  );
  const operation =
    action === "fund"
      ? contract.call(
          "hire",
          buyer,
          nonce,
          new Address(order.owner).toScVal(),
          nativeToScVal(order.agent, { type: "u32" }),
          nativeToScVal(BigInt(order.amount), { type: "i128" }),
        )
      : order.registry_version === 2
        ? contract.call(action, buyer, nonce)
        : contract.call(
            "settle",
            buyer,
            nonce,
            nativeToScVal(action === "refund"),
          );
  const refund =
    action === "refund" ||
    (action === "finalize" && order.payment !== "Delivered");
  const recipient =
    action === "fund"
      ? target
      : action === "dispute"
        ? "No transfer, held by " + target
        : refund
          ? order.buyer
          : order.owner;
  const digits = order.amount.padStart(8, "0");
  const summary =
    action +
    " · " +
    digits.slice(0, -7) +
    "." +
    digits.slice(-7) +
    " XLM · recipient " +
    recipient +
    " · publisher " +
    order.owner;
  return submit(order.buyer, operation, progress, summary, beforeSend);
}

async function submit(
  owner: string,
  operation: import("@stellar/stellar-sdk").xdr.Operation,

  progress: (s: string) => void,
  summary: string,
  beforeSend?: (envelope: string) => Promise<void>,
) {
  const { rpc, TransactionBuilder, BASE_FEE } =
    await import("@stellar/stellar-sdk");
  const server = new rpc.Server(chain.rpc);
  await verifyDeployment((await server.getNetwork()).passphrase);
  const networkPassphrase = chain.passphrase;
  const { StellarWalletsKit } = await initializeWalletKit();
  await checkWalletNetwork(StellarWalletsKit, networkPassphrase);
  const source = await server.getAccount(owner);
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const prepared = await server.prepareTransaction(tx);
  if (
    !window.confirm(
      label +
        " · " +
        summary +
        " · source " +
        owner +
        " · network fees apply. Continue to wallet?",
    )
  )
    throw Error("Signature cancelled. Nothing submitted.");
  await assertWallet(StellarWalletsKit, owner);
  progress("Review the Testnet transaction in your wallet.");
  const signed = await StellarWalletsKit.signTransaction(prepared.toXDR(), {
    address: owner,
    networkPassphrase,
  });
  const envelope = TransactionBuilder.fromXDR(
    signed.signedTxXdr,
    networkPassphrase,
  );
  const signedHash = envelope.hash();
  if (!prepared.hash().every((byte, i) => byte === signedHash[i]))
    throw Error("Wallet returned a different transaction.");
  await assertWallet(StellarWalletsKit, owner);
  await beforeSend?.(prepared.toXDR());
  const result = await server.sendTransaction(envelope);
  if (!["PENDING", "DUPLICATE"].includes(result.status))
    throw Error("Submission rejected. Check your account and try again.");
  progress("Awaiting confirmation · " + result.hash);
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const check = await server.getTransaction(result.hash).catch(() => null);
    if (check?.status === "SUCCESS")
      return "Confirmed on Testnet · " + result.hash;
    if (check?.status === "FAILED")
      throw Error("Transaction failed · " + result.hash);
  }
  throw Error(
    "Confirmation pending. Check this Testnet hash before retrying · " +
      result.hash,
  );
}
