// Opt-in only. Use a disposable Testnet CLI profile, never a real wallet.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { WebAuth, Networks } from "@stellar/stellar-sdk";
const dir = process.env.XDG_CONFIG_HOME;
assert.equal(process.env.APP_ENV, "preview");
assert.equal(process.env.STELLAR_NETWORK, "testnet");
const order = JSON.parse(readFileSync(dir + "/candidate.json"))["2"];
assert.equal(order.verified, "Released");
const cli = (...args) =>
  execFileSync("stellar", args, { encoding: "utf8" }).trim();
const account = cli("keys", "address", "avbuyer");
const browser = await chromium.launch();
const host = "candidate.test";
const origin = "https://" + host;
try {
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route(origin + "/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: "<title>Recovery</title>",
        });
      const response = await route.fetch({
        url: "http://127.0.0.1:8029" + u.pathname + u.search,
        headers: await route.request().allHeaders(),
        maxRedirects: 0,
      });
      await route.fulfill({ response });
    });
    await page.goto(origin);
    assert.equal(
      await page.evaluate(async () => (await fetch("/api/orders")).status),
      401,
    );
    const signer = (
      await page.evaluate(() =>
        fetch("/.well-known/stellar.toml").then((r) => r.text()),
      )
    ).match(/SIGNING_KEY="([A-Z2-7]+)"/)[1];
    const challenge = await page.evaluate(
      (a) => fetch("/api/auth/challenge?account=" + a).then((r) => r.json()),
      account,
    );
    assert.equal(challenge.network_passphrase, Networks.TESTNET);
    const checked = WebAuth.readChallengeTx(
      challenge.transaction,
      signer,
      Networks.TESTNET,
      host,
      host,
    );
    assert.equal(checked.clientAccountID, account);
    assert.equal(checked.tx.operations.length, 2);
    const signed = cli(
      "tx",
      "sign",
      "--network",
      "testnet",
      "--sign-with-key",
      "avbuyer",
      challenge.transaction,
    );
    assert.equal(
      await page.evaluate(
        async (transaction) =>
          (
            await fetch("/api/auth/verify", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-AV-Signin": "1",
              },
              body: JSON.stringify({ transaction }),
            })
          ).status,
        signed,
      ),
      200,
    );
    const recovered = await page.evaluate(async (id) => {
      const history = await fetch("/api/orders").then((r) => r.json());
      const task = await fetch("/api/orders/" + id).then((r) => r.json());
      return (
        history.items.some((x) => x.id === id) &&
        task.payment === "Released" &&
        task.answer.includes("mean 100")
      );
    }, order.nonce);
    assert.ok(recovered);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await context.clearCookies();
    assert.equal(
      await page.evaluate(async () => (await fetch("/api/orders")).status),
      401,
    );
    await context.close();
  }
  console.log(
    "PASS original Testnet task after clearing browser state and signing in independently",
  );
} finally {
  await browser.close();
}
