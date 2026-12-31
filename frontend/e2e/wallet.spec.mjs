import { test, expect } from "@playwright/test";
import { Keypair, Transaction, Networks } from "@stellar/stellar-sdk";

async function mockWallet(page) {
  const wallet = Keypair.random();
  const address = wallet.publicKey();
  await page.exposeFunction("signTestRequest", (xdr) => {
    const tx = new Transaction(xdr, Networks.TESTNET);
    tx.sign(wallet);
    return tx.toXDR();
  });
  await page.addInitScript((publicKey) => {
    window.freighter = true;
    window.requests = [];
    window.addEventListener("message", async ({ data }) => {
      if (data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      window.requests.push(data.type);
      window.postMessage(
        {
          source: "FREIGHTER_EXTERNAL_MSG_RESPONSE",
          messagedId: data.messageId,
          publicKey,
          signedTransaction: data.transactionXdr
            ? await window.signTestRequest(data.transactionXdr)
            : undefined,
          signerAddress: publicKey,
          isConnected: true,
          isAllowed: true,
          networkDetails: {
            network: "TESTNET",
            networkPassphrase: "Test SDF Network ; September 2015",
          },
          network: "TESTNET",
          networkPassphrase: "Test SDF Network ; September 2015",
        },
        location.origin,
      );
    });
  }, address);
  await page.route("https://horizon-testnet.stellar.org/accounts/**", (r) =>
    r.fulfill({
      json: { balances: [{ asset_type: "native", balance: "42.5" }] },
    }),
  );
  return address;
}

test("wallet opens centered without requesting a signature", async ({
  page,
}) => {
  const address = await mockWallet(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page
    .getByRole("button", { name: "Connect Varial" })
    .first()
    .click({ timeout: 7000 });
  const dialog = page.getByRole("dialog", { name: "Verify your identity" });
  await expect(dialog).toContainText(address);
  await expect(
    dialog.getByRole("button", { name: "Verify wallet" }),
  ).toBeVisible();
  for (const [width, height] of [
    [1280, 800],
    [375, 740],
  ]) {
    await page.setViewportSize({ width, height });
    await dialog.evaluate((el) =>
      Promise.all(
        el
          .getAnimations({ subtree: true })
          .filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished),
      ),
    );
    const box = await dialog.boundingBox();
    expect(Math.abs(box.x * 2 + box.width - width)).toBeLessThan(2);
    expect(Math.abs(box.y * 2 + box.height - height)).toBeLessThan(2);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.goto("/dashboard/profile");
  await page.getByRole("button", { name: "Sign in to edit profile" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.requests.filter((x) => x.startsWith("SUBMIT")),
    ),
  ).toEqual([]);
});

test("verify in place, open identity and sign out", async ({
  page,
  baseURL,
}) => {
  const address = await mockWallet(page);
  await page.route("https://wallet.test/**", async (route) => {
    const url = new URL(route.request().url());
    const headers = await route.request().allHeaders();
    if (url.pathname.startsWith("/_next/")) {
      headers.origin = baseURL;
      headers.referer = baseURL + "/";
      headers.host = new URL(baseURL).host;
    }
    const response = await route.fetch({
      url: baseURL + url.pathname + url.search,
      headers,
    });
    await route.fulfill({ response });
  });
  // Next dev waits for its HMR connection before hydration.
  await page.routeWebSocket("wss://wallet.test/_next/**", (route) => {
    const socket = new WebSocket(
      route.url().replace("wss://wallet.test", baseURL.replace("http:", "ws:")),
    );
    socket.binaryType = "arraybuffer";
    socket.onmessage = ({ data }) =>
      route.send(typeof data === "string" ? data : Buffer.from(data));
    route.onMessage((data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
      else
        socket.addEventListener("open", () => socket.send(data), {
          once: true,
        });
    });
    route.onClose(() => socket.close());
  });
  const ready = page.waitForResponse("https://wallet.test/api/auth/session", {
    timeout: 10000,
  });
  await page.goto("https://wallet.test/dashboard/profile");
  await ready;
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Connect Varial" }).waitFor();
  await dialog.getByRole("button", { name: "Connect Varial" }).click();
  await dialog.getByRole("button", { name: "Verify wallet" }).click();
  await expect(dialog).toContainText("Signed in", { timeout: 10000 });
  await dialog.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Open wallet/ }).click();
  await expect(dialog).toContainText("42.5 XLM");
  await dialog.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(dialog).toContainText(address);
});
