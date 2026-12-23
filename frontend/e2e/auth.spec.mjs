import { test, expect } from "@playwright/test";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { validateChallenge } from "../src/app/auth-client";

const host = "wallet.test";
const origin = "https://" + host;

// Give Chromium an isolated secure origin. Route only this test host through
// Next's local proxy, keeping session cookies in each real browser context.
async function openBrowser(page, baseURL) {
  await page.route(origin + "/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: "<title>Session</title>" });
    const response = await route.fetch({
      url: baseURL + url.pathname + url.search,
      headers: await route.request().allHeaders(),
    });
    await route.fulfill({ response });
  });
  await page.goto(origin);
}

test("a signed challenge creates a session in one browser only", async ({ page, browser, baseURL }) => {
  const other = await browser.newPage();
  await openBrowser(page, baseURL);
  await openBrowser(other, baseURL);
  const wallet = Keypair.random();
  const account = wallet.publicKey();
  const toml = await page.evaluate(() => fetch("/.well-known/stellar.toml").then(r => r.text()));
  const signer = toml.match(/SIGNING_KEY="(G[A-Z2-7]+)"/)[1];
  const challenge = await page.evaluate((account) =>
    fetch("/api/auth/challenge?account=" + account).then(r => r.json()), account);
  expect(challenge.network_passphrase).toBe(Networks.TESTNET);
  const transaction = await validateChallenge(challenge, account, signer, host, host);
  transaction.sign(wallet);
  const signed = transaction.toXDR();
  const verify = (tab) => tab.evaluate(async (transaction) => (await fetch("/api/auth/verify", {
    method: "POST", headers: { "Content-Type": "application/json", "X-AV-Signin": "1" },
    body: JSON.stringify({ transaction }),
  })).status, signed);
  expect(await verify(page)).toBe(200);
  expect(await verify(other)).toBe(401);
  expect(await other.evaluate(async () => (await fetch("/api/auth/session")).status)).toBe(401);
  expect(await page.evaluate(() => document.cookie)).not.toContain("__Host-av-session");
  const session = await page.evaluate(() => fetch("/api/auth/session").then(r => r.json()));
  expect(session.account).toBe(account);
  expect(await page.evaluate(async (csrf) => (await fetch("/api/auth/logout", {
    method: "POST", headers: { "X-CSRF-Token": csrf },
  })).status, session.csrf)).toBe(200);
  expect(await page.evaluate(async () => (await fetch("/api/auth/session")).status)).toBe(401);
  await other.close();
});
