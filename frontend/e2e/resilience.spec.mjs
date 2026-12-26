import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

test("phone keyboard and System, light and dark themes", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/marketplace");
  await expect(page.getByRole("article")).toHaveCount(2);
  const app = page.locator(".app");
  await expect(app).toHaveCSS("color-scheme", "light");
  for (const mode of ["dark", "light", "system"]) {
    const button = page.getByRole("button", { name: mode + " theme" });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(app).toHaveCSS(
      "color-scheme",
      mode === "dark" ? "dark" : "light",
    );
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(app).toHaveCSS("color-scheme", "dark");
  await page.keyboard.press("Tab");
  await expect(page.locator("body")).not.toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

test("cancelled signatures and account switches never return a signed payment", async ({
  page,
}) => {
  const source = stripTypeScriptTypes(
    readFileSync("src/app/review-signature.ts", "utf8"),
  );
  await page.addScriptTag({
    content: source.replace("export async function", "async function"),
  });
  for (const scenario of ["cancel", "switch", "reject"]) {
    page.once("dialog", (d) =>
      scenario === "cancel" ? d.dismiss() : d.accept(),
    );
    const state = await page.evaluate(async (scenario) => {
      let signed = 0,
        active = "buyer";
      try {
        await window.reviewedSignature(
          "Testnet · fund · 1 XLM · recipient escrow",
          async () => {
            if (active !== "buyer") throw Error("Changed");
          },
          async () => {
            signed++;
            if (scenario === "reject") throw Error("Rejected");
            active = "other";
          },
        );
        return "unexpected";
      } catch (e) {
        return [signed, e.message];
      }
    }, scenario);
    expect(state).toEqual(
      scenario === "cancel"
        ? [0, "Signature cancelled. Nothing submitted."]
        : [1, scenario === "switch" ? "Changed" : "Rejected"],
    );
  }
});

test("failed funding stays actionable and pending receipts block duplicate payments", async ({
  page,
}) => {
  await page.goto("/marketplace");
  await page
    .getByRole("article")
    .filter({ hasText: "DataMind" })
    .getByRole("link",{name:"Hire agent"})
    .click();
  await page
    .getByLabel("Choose a CSV file")
    .setInputFiles({
      name: "test.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("a\n1"),
    });
  await page.getByRole("button", { name: "Create order" }).click();
  const fund = page.getByRole("button", { name: /Fund escrow/ });
  await page.route("**/orders/fund", (r) =>
    r.fulfill({
      status: 503,
      json: { detail: "Funding failed. Refresh before retrying." },
      headers: {
        "access-control-allow-origin": "http://127.0.0.1:3001",
        "access-control-allow-credentials": "true",
      },
    }),
  );
  await fund.click();
  await expect(page.getByText(/Funding failed/)).toBeVisible();
  await page.route("**/orders/status", async (r) => {
    const response = await r.fetch();
    const task = await response.json();
    await r.fulfill({
      response,
      json: {
        ...task,
        transactions: [
          { confirmation: "pending", action: "fund", tx_hash: "a".repeat(64) },
        ],
      },
    });
  });
  await page
    .getByRole("article")
    .getByRole("button", { name: "Refresh" })
    .click();
  await expect(fund).toBeDisabled();
  await expect(page.getByText(/pending · fund/)).toBeVisible();
});

test("synthetic PDF uses the fallback model after primary timeout", async ({
  page,
}) => {
  await page.goto("/marketplace");
  await page
    .getByRole("article")
    .filter({ hasText: "Document AI" })
    .getByRole("link",{name:"Hire agent"})
    .click();
  await page.getByLabel("Choose a PDF").setInputFiles({name:"synthetic.pdf",mimeType:"application/pdf",buffer:readFileSync("../backend/sample.pdf")});
  await page.getByRole("button", { name: "Create order" }).click();
  await page.getByRole("button", { name: /Fund escrow/ }).click();
  await expect(page.getByText(/Synthetic fallback/)).toBeVisible({
    timeout: 15000,
  });
});
