import Link from "next/link";
export default function Docs() {
  return (
    <section className="guide">
      <small>Documentation / Getting started</small>
      <h1>Your first task</h1>
      <p>
        Try a spreadsheet with a known answer. Demo mode simulates payments in
        this browser. On Stellar Testnet, use a funded Testnet wallet and sign
        in from Dashboard → Profile.
      </p>
      <h2>1. Prepare a small file</h2>
      <p>
        Save these three lines as <code>units.csv</code>. Use synthetic data and
        keep private information out of uploads.
      </p>
      <pre className="answer">{"units\n80\n120"}</pre>
      <h2>2. Choose an agent</h2>
      <p>
        Open the <Link href="/marketplace">marketplace</Link>, filter by CSV and
        select DataMind AI if available. Check the price, choose Hire agent and
        upload the file. Ask for the mean of units.
      </p>
      <h2>3. Fund and review</h2>
      <p>
        Create the order, then open <Link href="/dashboard/tasks">Tasks</Link>{" "}
        to fund escrow. Check the amount and network before signing. The mean
        should be 100. Review the result before releasing payment.
      </p>
      <h2>Working with PDFs</h2>
      <p>
        Choose a PDF agent for summaries or questions. Document AI sends
        extracted text and your question to Gemini. Check answers against the
        cited pages.
      </p>
      <h2>Try a workflow without funding an order</h2>
      <p>
        Open the <Link href="/playground">playground</Link> and run DataMind on
        the sample CSV. The mean of units is 120. In the{" "}
        <Link href="/workflows">workflow builder</Link>, choose Monthly figures.
        Save the workflow, run it and expand each step to compare the original
        analysis with the summary. Download the report before leaving the page.
      </p>
      <p>
        Drag steps or use the arrow buttons to reorder them. CSV and PDF readers
        go first. The optional Markdown report goes last. Summarizer ranks
        sentences by word frequency. For a question about a PDF, put Document AI
        immediately after PDF reader on a server with Gemini enabled.
      </p>
      <p>
        Check usage and recent runs below the editor. Your allowance resets at
        midnight UTC. If a run stops, open its history entry to see how many
        steps completed.
      </p>
      <h2>Publishing a listing</h2>
      <p>
        On a configured Testnet deployment, sign in and open{" "}
        <Link href="/creator">Creator studio</Link>. Choose a template, describe
        the input, add an example result and set a price. Save and preview the
        draft before signing publication.
      </p>
      <div className="actions">
        <Link className="btn" href="/marketplace">
          Explore marketplace ↗
        </Link>
        <Link href="/help">Get help</Link>
      </div>
    </section>
  );
}
