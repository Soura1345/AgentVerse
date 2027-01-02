import { test, expect } from "@playwright/test";

test("create, preview, duplicate and delete a browser draft", async ({
  page,
}) => {
  const main = page.getByRole("main");
  await page.goto("/creator");
  await page.getByRole("button", { name: "dark theme" }).click();
  await main.getByRole("link", { name: "Create agent", exact: true }).click();
  await main.getByLabel(/Agent name/).fill("Orbit reports");
  await main
    .getByLabel(/Description/)
    .fill("Find patterns across quarterly reports.");
  await main.getByText("Agent configuration", { exact: false }).click();
  await main.getByRole("button", { name: /PDF intelligence/ }).click();
  await main.getByText(/Pricing & visibility/).click();
  await main.getByLabel("Price in XLM").fill("3.25");
  await main.getByText(/Sample output & testing/).click();
  await main.getByLabel(/Sample output/).fill("Sales rose by 12%.");
  await expect(main.locator("aside")).toContainText("3.25 XLM");
  await main.getByRole("button", { name: /View as buyer/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Sales rose");
  await page.keyboard.press("Escape");
  await main.getByRole("button", { name: "Save draft" }).click();
  await expect(main.getByRole("status")).toHaveText("Draft saved.");
  await main.getByRole("link", { name: "Creator Studio" }).click();
  await expect(main.getByRole("article")).toHaveCount(1);
  await page.reload();
  await main.getByLabel("Actions for Orbit reports").click();
  await main.getByRole("link", { name: "Duplicate" }).click();
  await expect(main.getByLabel(/Agent name/)).toHaveValue("Orbit reports copy");
  await main.getByRole("button", { name: "Save draft" }).click();
  await expect(main.getByRole("status")).toHaveText("Draft saved.");
  await main.getByRole("link", { name: "Creator Studio" }).click();
  await expect(main.getByRole("article")).toHaveCount(2);
  await main.getByRole("button", { name: /Published/ }).click();
  await expect(main.getByText("No matching agents")).toBeVisible();
  await main.getByRole("button", { name: /Drafts/ }).click();
  await main.getByRole("button", { name: "List view" }).click();
  await main.getByRole("searchbox").fill("copy");
  await expect(main.getByRole("article")).toHaveCount(1);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 375);
  await main.getByLabel("Actions for Orbit reports copy").click();
  await main.getByRole("button", { name: "Delete draft" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(main.getByRole("article")).toHaveCount(1);
  await main.getByLabel("Actions for Orbit reports copy").click();
  await main.getByRole("button", { name: "Delete draft" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete draft" })
    .click();
  await page.reload();
  await expect(main.getByRole("article")).toHaveCount(1);
  await main.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(main.getByLabel(/Agent name/)).toHaveValue("Orbit reports");
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 375);
});
