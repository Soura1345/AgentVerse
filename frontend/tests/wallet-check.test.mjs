import assert from "node:assert/strict";
import test from "node:test";
import { Networks } from "@stellar/stellar-sdk";
import { actionError, checkWalletNetwork } from "../src/app/wallet-check.ts";

test("Varial rejects Main Net and rechecks after switching to Test Net", async () => {
  let networkPassphrase = Networks.PUBLIC;
  const wallet = {
    selectedModule: { productId: "varial" },
    getNetwork: async () => ({ networkPassphrase }),
  };
  await assert.rejects(checkWalletNetwork(wallet, Networks.TESTNET), /Settings → Network/);
  networkPassphrase = Networks.TESTNET;
  await checkWalletNetwork(wallet, Networks.TESTNET);
  networkPassphrase = "";
  await assert.rejects(checkWalletNetwork(wallet, Networks.TESTNET), /Could not verify/);
});

test("wallets without network lookup keep the existing signing path", async () => {
  await checkWalletNetwork({ selectedModule: { productId: "lobstr" } }, Networks.TESTNET);
});

test("wallet rejection messages are readable", () => {
  assert.equal(actionError({ message: "Cancelled" }), "Cancelled");
  assert.equal(actionError({ error: { message: "Rejected" } }), "Rejected");
  assert.equal(actionError(Error("Pending")), "Pending");
  assert.match(actionError({ code: -1 }), /action failed/);
  assert.doesNotMatch(actionError(Error("[object Object]")), /object Object/);
});
