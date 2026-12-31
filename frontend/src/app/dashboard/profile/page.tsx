"use client";
import { WalletProfile } from "../../wallet-profile";
import { useAccount } from "../../shell";
export default function Profile() {
  const { session, update, address, openSignIn } = useAccount();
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
      ) : (
        <>
          <p>
            Sign in with your Testnet wallet to edit your display name and
            avatar.
          </p>
          <button className="btn" onClick={openSignIn}>
            Sign in to edit profile
          </button>
        </>
      )}
    </section>
  );
}
