import Link from "next/link";

export default function Policies() {
  return (
    <section className="guide">
      <Link href="/marketplace">← Marketplace</Link>
      <h1>Marketplace policies</h1>
      <h2>Privacy and deletion</h2>
      <p>
        Upload only synthetic, non-confidential files you have permission to
        use. Files are limited to 4 MiB. CSV analysis stays on the service.
        Document AI sends extracted PDF text and your question to Google Gemini.
        Model output may contain mistakes. Verify it before accepting delivery.
      </p>
      <p>
        Private uploads and questions expire after 24 hours or are cleared on
        success or settlement. Filenames expire after 7 days and results after
        30 days. Cleanup runs every five minutes on configured servers.
        Encrypted backup copies should rotate out within 30 days. We retain
        wallet addresses, order IDs, prices and settlement records for
        accounting. Public Testnet transactions cannot be erased by this
        service.
      </p>
      <h2>Playground and workflows</h2>
      <p>
        Use only non-confidential sample data. The service saves workflow names
        and steps until you delete them. Run records include step names, timing,
        status and size counts for 30 days. Inputs and results are processed in
        memory and excluded from run history. If you enable Document AI for a
        run, its input and your question go to Gemini.
      </p>
      <p>
        Demo access relies on a key in this browser. Clearing browser storage
        removes your access to saved demo workflows. Delete them first if you
        want to remove them from the service.
      </p>
      <h2>Viewer, reviews and support</h2>
      <p>
        Re-upload matching originals for page viewing, follow-ups and
        spreadsheet cleaning. File fingerprints expire with results. Follow-up
        messages stay in the current view. English OCR can misread scans. Review
        original pages before relying on a citation. Text agents use local
        matching. Research retrieves fixed RFCs without sending your question.
      </p>
      <p>
        Approved reviews are public. We retain edit history, private support
        reports and audit records for moderation. Use a private reference for
        evidence. Support reports do not stop escrow deadlines. Email alerts
        require verification and can be disabled in the marketplace to remove
        the address.
      </p>
      <h2>Refunds</h2>
      <p>
        This prototype uses simulated payments or Stellar Testnet only. Legacy
        escrow allows buyer refunds one hour after funding until payment is
        released. Network fees are separate. Submit the refund with your
        connected buyer wallet. Time passing alone does not send funds.
      </p>
      <h2>Provisional Testnet escrow v2</h2>
      <p>
        The designated delivery signer may attest only after the result is saved
        and available. If delivery is missing at 24 hours, anyone may finalize a
        full buyer refund. After attestation the buyer has 48 hours to accept or
        dispute. At the deadline anyone can finalize an undisputed release. The
        independent resolver has 7 days from dispute to choose a full release or
        refund based on private evidence. A missed resolution deadline permits
        anyone to finalize a full refund. Keep evidence off the ledger. No
        platform fee applies. The service and resolver are trusted roles. Every
        payout requires a submitted transaction.
      </p>
      <h2>Acceptable use</h2>
      <p>
        No personal or regulated data, secrets, harmful files, unauthorized
        material, abuse of capacity or attempts to bypass controls. Use only
        your own wallet. Never share its seed.
      </p>
    </section>
  );
}
