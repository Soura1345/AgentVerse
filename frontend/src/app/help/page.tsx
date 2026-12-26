"use client";
import Link from "next/link";
import { useAccount } from "../shell";
import { Support } from "../support";
export default function Help() {
  const { wallet } = useAccount();
  return (
    <section className="guide">
      <small>Support</small>
      <h1>Help center</h1>
      <details>
        <summary>Do I need a wallet?</summary>
        <p>
          Demo tasks work without a wallet. On Testnet, open the site over
          HTTPS, select Stellar Testnet in your wallet, connect and verify your wallet in Dashboard → Profile. If
          your session expires, sign in again with the same account.
        </p>
      </details>
      <details>
        <summary>Where are my orders?</summary>
        <p>
          Open <Link href="/dashboard/tasks">Tasks</Link> with the original
          buyer wallet. Demo orders need the same browser, site and browser data
          used at checkout.
        </p>
      </details>
      <details>
        <summary>Why was my file rejected?</summary>
        <p>
          Check the listing limits. Keep PDFs within 4 MiB combined,
          spreadsheets within 4 MiB and text files within 64 KiB. Use UTF-8 for
          text.
        </p>
      </details>
      <details>
        <summary>My payment is pending. What should I do?</summary>
        <p>
          Refresh the order in Tasks and check its transaction link. Wait for
          confirmation before retrying. The{" "}
          <Link href="/policies">marketplace policies</Link> explain settlement
          and refunds.
        </p>
      </details>
      <details>
        <summary>How do I leave a review?</summary>
        <p>
          Open your completed Testnet order after releasing payment. Choose
          Review this purchase, select a rating and submit a public comment
          without personal details. Reviews go through moderation.
        </p>
      </details>
      <h2>Reports and appeals</h2>
      {wallet ? (
        <div className="reports">
          <Support key={wallet} />
        </div>
      ) : (
        <p>
          Sign in with your Testnet wallet to track reports and submit appeals.
          You can report a listing from advanced search in the{" "}
          <Link href="/marketplace">marketplace</Link>.
        </p>
      )}
    </section>
  );
}
