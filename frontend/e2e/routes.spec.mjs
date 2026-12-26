import { test, expect } from "@playwright/test";
test("landing to listing to checkout preserves theme and supports reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "dark theme" }).click();
  await page.getByRole("link", { name: "Explore marketplace" }).click();
  await page.getByRole("link", { name: "DataMind AI" }).click();
  await expect(page).toHaveURL(/\/agents\/[^/]+\/\d+$/);
  await page.reload();
  await expect(page.locator(".app")).toHaveAttribute("data-theme", "dark");
  await page.getByText(/verified reviews/).click();
  await page.getByRole("link", { name: "Hire agent" }).click();
  await expect(page.getByLabel("Choose a CSV file")).toBeVisible();
});
test("old bookmarks resolve to app routes", async ({ page }) => {
  for (const [hash, path] of [
    ["market", "marketplace"],
    ["workspace", "dashboard/tasks"],
    ["creator", "creator"],
    ["hire-1", "agents/demo/1/hire"],
  ]) {
    await page.goto("/#" + hash);
    await expect(page).toHaveURL("/" + path);
  }
});
test("workspace and information routes load directly on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of [
    "/",
    "/dashboard",
    "/dashboard/profile",
    "/dashboard/favorites",
    "/dashboard/notifications",
    "/dashboard/transactions",
    "/dashboard/tasks",
    "/creator/dashboard",
    "/about",
    "/docs",
    "/help",
    "/policies",
    "/compare",
  ]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      path,
    ).toBeTruthy();
  }
});
