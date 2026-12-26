"use client";
import { useState } from "react";
import { WalletProfile } from "../../wallet-profile";
import { useAccount } from "../../shell";
export default function Profile() {
  const { session, update, address, verify } = useAccount();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function authenticate() {
    wait(true);
    fail("");
    try {
      await verify();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Verification cancelled.");
    } finally {
      wait(false);
    }
  }
  return (
    <section>
      <small>Account</small>
      <h1>Profile</h1>
      {address && <p>{address}</p>}
      {session ? (
        <WalletProfile
          key={session.csrf + session.display_name + session.avatar}
          session={session}
          onSave={update}
        />
      ) : address ? (
        <>
          <p>
            Verify your wallet to access private tasks and profile settings.
            This signature costs no XLM.
          </p>
          <button className="btn" disabled={busy} onClick={authenticate}>
            {busy ? "Verifying…" : "Verify wallet"}
          </button>
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <p>
          Connect and sign in with your Testnet wallet to edit your display name
          and avatar.
        </p>
      )}
    </section>
  );
}
