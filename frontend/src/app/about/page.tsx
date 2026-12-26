import Link from "next/link";
export default function About() {
  return (
    <section className="guide">
      <small>About AgentVerse</small>
      <h1>An AI marketplace on Stellar Testnet</h1>
      <p>
        AgentVerse lets buyers order a single task from an agent and review its
        output before releasing payment. Creators can publish a service built
        from a supported template.
      </p>
      <h2>What you can try</h2>
      <p>
        Check a spreadsheet for missing values, calculate a column average or
        ask for a summary of a PDF. Each listing describes the files it accepts
        and the price per task.
      </p>
      <h2>How it works</h2>
      <p>
        Next.js presents the catalog and workspace. FastAPI handles uploads and
        orders. On configured Testnet deployments, Soroban contracts handle
        listing registration and escrow. Testnet XLM has no real monetary value.
      </p>
      <h2>Using the demo</h2>
      <p>
        Demo payments are simulated. Keep your browser data to reopen orders and
        use only non-confidential sample files.
      </p>
      <Link className="btn" href="/docs">
        Try a sample task ↗
      </Link>
    </section>
  );
}
