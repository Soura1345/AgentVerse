"use client";
import { Community } from "../../community";
import { useAccount } from "../../shell";
export default function Notifications() {
  const { wallet } = useAccount();
  return (
    <section>
      <small>Account</small>
      <h1>Notifications</h1>
      {wallet ? (
        <Community mode="notifications" wallet={wallet} agents={[]} />
      ) : (
        <p>Connect and sign in with your Testnet wallet to manage alerts.</p>
      )}
    </section>
  );
}
