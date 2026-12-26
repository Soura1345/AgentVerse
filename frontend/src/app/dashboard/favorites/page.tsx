"use client";
import { Catalog } from "../../directory";
import { Community } from "../../community";
import { useAccount } from "../../shell";
export default function Favorites() {
  const { wallet } = useAccount();
  return (
    <section>
      <small>Collection</small>
      <h1>Favorites</h1>
      {wallet ? (
        <Catalog>
          {(agents) => (
            <Community mode="favorites" wallet={wallet} agents={agents} />
          )}
        </Catalog>
      ) : (
        <p>Connect and sign in with your Testnet wallet to see saved agents.</p>
      )}
    </section>
  );
}
