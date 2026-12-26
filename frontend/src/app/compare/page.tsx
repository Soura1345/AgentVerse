"use client";
import { Catalog } from "../directory";
import { Community } from "../community";
import { useAccount } from "../shell";
export default function Compare() {
  const { wallet } = useAccount();
  return (
    <section>
      <small>Marketplace</small>
      <h1>Compare agents</h1>
      <Catalog>
        {(agents) => (
          <Community
            mode="compare"
            key={wallet}
            wallet={wallet}
            agents={agents}
          />
        )}
      </Catalog>
    </section>
  );
}
