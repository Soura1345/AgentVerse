import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, Networks, WebAuth, Transaction, StellarToml } from "@stellar/stellar-sdk";
import { assertWallet, validateChallenge, signIn } from "../src/app/auth-client.ts";

const server = Keypair.random();
const account = Keypair.random().publicKey();
const home = "market.test";
const web = "auth.test";
const signer = server.publicKey();

function challenge(network = Networks.TESTNET, seconds = 180) {
  return {
    transaction: WebAuth.buildChallengeTx(server, account, home, seconds, network, web),
    network_passphrase: network,
  };
}

test("SEP-10 client validates the server, account, network, domains and validity before signing", async () => {
  const valid = challenge();
  const args = [account, signer, home, web];
  const tx = await validateChallenge(valid, ...args);
  assert.equal(tx.sequence, "0");
  for (const bad of [
    [valid, Keypair.random().publicKey(), signer, home, web],
    [valid, account, Keypair.random().publicKey(), home, web],
    [valid, account, signer, "malicious.test", web],
    [valid, account, signer, home, "malicious.test"],
    [challenge(Networks.PUBLIC), ...args],
    [challenge(Networks.TESTNET, 600), ...args],
    [{ ...valid, network_passphrase: Networks.PUBLIC }, ...args],
  ]) await assert.rejects(validateChallenge(...bad));
  const altered = new Transaction(valid.transaction, Networks.TESTNET);
  altered.signatures.splice(0);
  await assert.rejects(validateChallenge({ ...valid, transaction: altered.toXDR() }, ...args));
});

test("wallet changes prevent signing or retaining a session", async () => {
  const state = { activeAddress: account, selectedNetwork: Networks.TESTNET };
  const adapter = { instance: { getSnapshot: () => state }, selectedModule: { productId: "varial", getAddress: async () => ({ address: account }) },
    getNetwork: async () => ({ networkPassphrase: Networks.TESTNET }),
  };
  await assertWallet(adapter, account);
  state.selectedNetwork = Networks.PUBLIC;
  await assert.rejects(assertWallet(adapter, account));
  state.selectedNetwork = Networks.TESTNET;
  state.activeAddress = "";
  await assert.rejects(assertWallet(adapter, account));
  state.activeAddress = account;
  adapter.getNetwork = async () => ({ networkPassphrase: Networks.PUBLIC });
  await assert.rejects(assertWallet(adapter, account));
});

test("sign-in checks metadata before prompting and only posts the signature to verify", async (t) => {
  const wallet = Keypair.random();
  const address = wallet.publicKey();
  const origin = "https://" + web;
  const previous = globalThis.location;
  globalThis.location = new URL(origin);
  t.after(() => {
    if (previous) globalThis.location = previous;
    else delete globalThis.location;
  });
  const metadata = {
    WEB_AUTH_ENDPOINT: origin + "/api/auth/challenge",
    NETWORK_PASSPHRASE: Networks.TESTNET,
    SIGNING_KEY: signer,
  };
  t.mock.method(StellarToml.Resolver, "resolve", async () => metadata);
  let prompts = 0;
  const kit = {
    instance: { getSnapshot: () => ({ activeAddress: address, selectedNetwork: Networks.TESTNET }) },
    selectedModule: { productId: "example" },
    getNetwork: async () => ({ networkPassphrase: Networks.TESTNET }),
    signTransaction: async (xdr, opts) => {
      prompts++;
      assert.equal(opts.address, address);
      const tx = new Transaction(xdr, opts.networkPassphrase);
      tx.sign(wallet);
      return { signedTxXdr: tx.toXDR() };
    },
  };
  let requested = account;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path, opts) => {
    calls.push(path.split("?")[0]);
    if (path.startsWith("/api/auth/challenge?")) {
      const domain = new URL(path, origin).searchParams.get("home_domain");
      return Response.json({
        network_passphrase: Networks.TESTNET,
        transaction: WebAuth.buildChallengeTx(server, requested, domain, 180, Networks.TESTNET, web),
      });
    }
    assert.equal(path, "/api/auth/verify");
    const tx = new Transaction(JSON.parse(opts.body).transaction, Networks.TESTNET);
    assert.equal(tx.signatures.length, 2);
    return Response.json({ account: address, network: "testnet" });
  });
  await assert.rejects(signIn(kit, address));
  assert.equal(prompts, 0);
  requested = address;
  assert.equal((await signIn(kit, address)).account, address);
  assert.equal(prompts, 1);
  assert.deepEqual(calls, ["/api/auth/challenge", "/api/auth/challenge", "/api/auth/verify"]);
});
