import test from "node:test";
import assert from "node:assert/strict";
import { networks, verifyNetwork } from "../src/app/network.ts";
import { checkWalletNetwork } from "../src/app/wallet-check.ts";
test("mismatched asset, network, contract or publisher blocks preparation", async () => {
  const local = {
    ...networks.testnet,
    registry: "candidate",
    escrow: "v2",
    publisher: "creator",
  };
  verifyNetwork(local, local.passphrase, local);
  for (const k of Object.keys(local))
    assert.throws(() =>
      verifyNetwork({ ...local, [k]: "different" }, local.passphrase, local),
    );
  assert.throws(() => verifyNetwork(local, networks.mainnet.passphrase, local));
  await assert.rejects(
    checkWalletNetwork(
      {
        selectedModule: { productId: "other" },
        getNetwork: async () => ({
          networkPassphrase: networks.mainnet.passphrase,
        }),
      },
      local.passphrase,
    ),
  );
});
