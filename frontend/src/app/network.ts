export const networks = {
  testnet: {
    network: "testnet",
    passphrase: "Test SDF Network ; September 2015",
    rpc: "https://soroban-testnet.stellar.org",
    horizon: "https://horizon-testnet.stellar.org",
    explorer: "https://stellar.expert/explorer/testnet",
    asset: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    registry: process.env.NEXT_PUBLIC_REGISTRY_ID || "",
    escrow: process.env.NEXT_PUBLIC_ESCROW_V2_ID || "",
    publisher: process.env.NEXT_PUBLIC_AGENT_PUBLISHER || "",
  },
  mainnet: {
    network: "mainnet",
    passphrase: "Public Global Stellar Network ; September 2015",
    rpc: "https://mainnet.sorobanrpc.com",
    horizon: "https://horizon.stellar.org",
    explorer: "https://stellar.expert/explorer/public",
    asset: "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA",
    registry: "",
    publisher: "",
    escrow: "",
  },
} as const;
export const chain = networks.testnet;
export const label = "Stellar Testnet";
export function verifyNetwork(
  remote: Record<string, string>,
  rpcPassphrase: string,
  local = chain,
) {
  if (
    (process.env.NEXT_PUBLIC_STELLAR_NETWORK || "testnet") !== local.network ||
    rpcPassphrase !== local.passphrase ||
    !local.registry ||
    (process.env.NEXT_PUBLIC_NATIVE_ASSET_ID || local.asset) !== local.asset ||
    (process.env.NEXT_PUBLIC_RPC_URL || local.rpc) !== local.rpc ||
    (process.env.NEXT_PUBLIC_HORIZON_URL || local.horizon) !== local.horizon ||
    (process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE || local.passphrase) !==
      local.passphrase ||
    !local.publisher ||
    Object.entries(local).some(([key, value]) => remote[key] !== value)
  )
    throw Error("Testnet configuration mismatch. No transaction prepared.");
}
export async function verifyDeployment(passphrase: string) {
  const response = await fetch("/api/network", {
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok)
    throw Error("Testnet verification unavailable. Retry before signing.");
  verifyNetwork(await response.json(), passphrase);
}
