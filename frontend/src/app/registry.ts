import { initializeWalletKit } from "./wallet";
export const registry = process.env.NEXT_PUBLIC_REGISTRY_ID;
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
  const {
    rpc,
    Networks,
    Address,
    Contract,
    TransactionBuilder,
    nativeToScVal,
    BASE_FEE,
  } = await import("@stellar/stellar-sdk");
  const server = new rpc.Server("https://soroban-testnet.stellar.org");
  const networkPassphrase = Networks.TESTNET;
  const source = await server.getAccount(owner);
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
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const prepared = await server.prepareTransaction(tx);
  const { StellarWalletsKit } = await initializeWalletKit();
  progress("Review the Testnet transaction in your wallet.");
  const signed = await StellarWalletsKit.signTransaction(prepared.toXDR(), {
    address: owner,
    networkPassphrase,
  });
  const envelope = TransactionBuilder.fromXDR(
    signed.signedTxXdr,
    networkPassphrase,
  );
  if (prepared.hash().toString() !== envelope.hash().toString())
    throw Error("Wallet returned a different transaction.");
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
      return "Transaction failed · " + result.hash;
  }
  return (
    "Confirmation pending. Check this Testnet hash before retrying · " +
    result.hash
  );
}
