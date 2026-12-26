import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

test("playground computes live CSV and PDF results and keeps only run metadata", async ({
  page,
}) => {
  await page.goto("/playground");
  await page.getByLabel("Agent input").fill("units\n12\n16");
  await page.getByLabel("Optional question").fill("mean of units");
  await page.getByRole("button", { name: "Run agent" }).click();
  await expect(page.locator(".outputs")).toContainText("mean · units = 14");
  await page.getByRole("button", { name: /PDF reader/ }).click();
  await page.getByLabel("Input file").setInputFiles({
    name: "demo.pdf",
    mimeType: "application/pdf",
    buffer: readFileSync("../backend/sample.pdf"),
  });
  await page.getByRole("button", { name: "Run agent" }).click();
  await expect(page.locator(".outputs")).toContainText("[p. 1]");
  await page.reload();
  await expect(page.locator(".runHistory")).toContainText("2 / 40 runs");
  await expect(page.locator(".outputs")).toHaveCount(0);
});
test("builder saves, runs, reopens, edits and deletes a pipeline on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/workflows");
  await page.getByLabel("Workflow name").fill("Weekly metrics");
  await page.getByRole("button", { name: "Add step" }).click();
  await page.getByLabel("Move Keywords up").click();
  await expect(page.locator(".node").nth(1)).toContainText("Keywords");
  await page.getByLabel("Remove Keywords").click();
  await page.getByLabel("Agent input").fill("units\n100\n150");
  await page.getByRole("button", { name: "Save workflow" }).click();
  await page.getByRole("button", { name: "Run workflow" }).click();
  await expect(page.locator(".outputs details").last()).toContainText(
    "mean 125",
  );
  await expect(page.locator(".runHistory")).toContainText(
    "Weekly metrics · v1 · Completed",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.reload();
  await page
    .getByLabel("Saved workflows")
    .selectOption({ label: "Weekly metrics" });
  await page.getByLabel("Remove Report").click();
  await page.getByRole("button", { name: "Save workflow" }).click();
  await expect(page.getByText("Saved · v2")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(
    page.getByLabel("Saved workflows").locator("option"),
  ).toHaveCount(1);
});
test("demo preferences survive a page reload", async ({ page }) => {
  await page.goto("/dashboard/settings");
  await page.getByLabel("Reduce motion").check();
  await page.getByRole("button", { name: "dark", exact: true }).click();
  await page.reload();
  await expect(page.locator(".app")).toHaveAttribute("data-motion", "reduced");
  await expect(page.locator(".app")).toHaveAttribute("data-theme", "dark");
});

test("same-origin rewrites reach listing and workflow APIs", async ({
  request,
}) => {
  const listing = await request.get("/api/agents/demo/2");
  expect(listing.ok()).toBeTruthy();
  expect((await listing.json()).name).toBe("DataMind AI");
  const plans = await request.get("/api/workflows", {
    headers: { "X-AV-Demo": "f".repeat(64) },
  });
  expect(plans.ok()).toBeTruthy();
  expect(plans.headers()["cache-control"]).toContain("no-store");
  expect(await plans.json()).toEqual([]);
});
