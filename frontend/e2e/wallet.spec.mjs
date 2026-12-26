import { test, expect } from "@playwright/test";
import { Keypair } from "@stellar/stellar-sdk";

test("wallet opens centered without requesting a signature", async ({
  page,
}) => {
  const address = Keypair.random().publicKey();
  await page.addInitScript((publicKey) => {
    window.freighter = true;
    window.requests = [];
    window.addEventListener("message", ({ data }) => {
      if (data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      window.requests.push(data.type);
      window.postMessage(
        {
          source: "FREIGHTER_EXTERNAL_MSG_RESPONSE",
          messagedId: data.messageId,
          publicKey,
          isConnected: true,
          isAllowed: true,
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
  await page.goto("/");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page
    .getByRole("button", { name: "Connect Varial" })
    .first()
    .click({ timeout: 7000 });
  const dialog = page.getByRole("dialog", { name: "Wallet", exact: true });
  await expect(dialog).toContainText("42.5 XLM");
  await expect(dialog).not.toContainText(
    /sign in with wallet|one-time request/i,
  );
  for (const [width, height] of [
    [1280, 800],
    [375, 740],
  ]) {
    await page.setViewportSize({ width, height });
    const box = await dialog.boundingBox();
    expect(Math.abs(box.x * 2 + box.width - width)).toBeLessThan(2);
    expect(Math.abs(box.y * 2 + box.height - height)).toBeLessThan(2);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: /Open wallet/ }).click();
  await dialog.getByRole("link", { name: "Profile" }).click();
  await expect(
    page.getByRole("button", { name: "Verify wallet" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.requests.filter((x) => x.startsWith("SUBMIT")),
    ),
  ).toEqual([]);
});
