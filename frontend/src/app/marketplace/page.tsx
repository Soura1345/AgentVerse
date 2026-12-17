import Link from "next/link";
import {
  Address,
  BASE_FEE,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

export const dynamic = "force-dynamic";

type Agent = {
  name: string;
  price_stroops: bigint;
};

const rpcServer = new rpc.Server("https://soroban-testnet.stellar.org");

async function readAgent(serviceId: string): Promise<Agent | null> {
  const contractId = process.env.NEXT_PUBLIC_AGENT_REGISTRY_CONTRACT_ID;
  const developer = process.env.AGENT_REGISTRY_DEVELOPER_ADDRESS;

  if (!contractId || !developer) {
    throw new Error("Set the registry contract ID and developer address in .env.local.");
  }

  const account = await rpcServer.getAccount(developer);

  const transaction = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      new Contract(contractId).call(
        "get_agent",
        new Address(developer).toScVal(),
        nativeToScVal(serviceId, { type: "symbol" }),
      ),
    )
    .setTimeout(30)
    .build();

  const simulation = await rpcServer.simulateTransaction(transaction);

  if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result) {
    throw new Error(`Could not read ${serviceId} from Stellar Testnet.`);
  }

  // Soroban encodes a missing Option value as Void.
  if (simulation.result.retval.type === "scvVoid") {
    return null;
  }

  return scValToNative(simulation.result.retval) as Agent;
}

function formatXlm(stroops: bigint): string {
  const units = BigInt(10_000_000);
  const whole = stroops / units;
  const fraction = (stroops % units).toString().padStart(7, "0").replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export default async function MarketplacePage() {
  let agent: Agent | null = null;
  let error: string | null = null;

  try {
    agent = await readAgent("csv_analysis");
  } catch (cause) {
    console.error("Agent registry read failed", cause);
    error = "Could not load the listing. Check your frontend terminal.";
  }

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-6 py-12">
      <Link href="/" className="text-sm text-violet-500 hover:underline">
        Back to AgentVerse
      </Link>

      <h1 className="mt-6 text-3xl font-bold">Agent Marketplace</h1>
      <p className="mt-2 text-sm">Listings from Stellar Testnet</p>

      {error && <p className="mt-6" role="alert">{error}</p>}

      {!error && !agent && (
        <p className="mt-6">No CSV Analysis listing was found for this developer.</p>
      )}

      {agent && (
        <article className="mt-6 rounded-xl border p-6">
          <h2 className="text-xl font-semibold">{agent.name}</h2>
          <p className="mt-2 font-mono">{formatXlm(agent.price_stroops)} XLM</p>
        </article>
      )}
    </main>
  );
}