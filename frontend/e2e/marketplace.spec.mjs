import { test, expect } from "@playwright/test";

test("guest can filter, search and inspect a listing without a wallet", async ({ page }) => {
  await page.goto("/marketplace");
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: "PDF", exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Document AI");
  await page.getByRole("searchbox").fill("DataMind");
  await expect(page.getByText("No matching agents.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("10 XLM");
  await cards.getByRole("link", { name: "Hire agent" }).click();
  await expect(page.getByRole("heading", { name: "Hire DataMind AI" })).toBeVisible();
});

test("buyer funds, runs, releases and reopens the original task", async ({ page, browser }) => {
  await page.goto("/marketplace");
  await page.getByRole("article").filter({ hasText: "DataMind" }).getByRole("link",{name:"Hire agent"}).click();
  await page.getByLabel("Choose a CSV file").setInputFiles({
    name: "synthetic.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("units\n80\n120\n"),
  });
  const capture = (tab, path) => tab.waitForResponse(
    (response) => response.url().endsWith(path) &&
      response.request().method() === "POST" && response.ok(),
  ).then((response) => response.json());
  const created = capture(page, "/orders");
  const firstStatus = capture(page, "/orders/status");
  await page.getByRole("button", { name: "Create order" }).click();
  const task = page.getByRole("article");
  await expect(task).toContainText("Awaiting funding");
  const { id } = await firstStatus;
  expect(id).toMatch(/^[a-f0-9]+$/);
  const original = `#${id.slice(0, 10)} · synthetic.csv`;
  await expect(task).toContainText(original);
  // Recreate the original browser format independently of the current writer.
  const { secret } = await created;
  const storageState = {
    cookies: [],
    origins: [{
      origin: new URL(page.url()).origin,
      localStorage: [{ name: "av-orders-demo", value: JSON.stringify([secret]) }],
    }],
  };
  await task.getByRole("button", { name: /Fund escrow/ }).click();
  await expect(task).toContainText("Ready");
  await expect(task).toContainText("mean 100");
  await task.getByRole("button", { name: "Release 10 XLM" }).click();
  await expect(task).toContainText("Released");

  const returning = await browser.newPage({ storageState });
  await returning.goto("/dashboard");
  await expect(returning.locator(".record")).toContainText("Released");
  const reopened = capture(returning, "/orders/status");
  await returning.getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(returning.getByRole("heading", { name: "Task dashboard" })).toBeVisible();
  expect((await reopened).id).toBe(id);
  const saved = returning.getByRole("article");
  await expect(saved).toContainText(original);
  await expect(saved).toContainText("Released");
  await expect(saved).toContainText("mean 100");
  await returning.reload();
  await expect(saved).toContainText("Released");
  await returning.getByRole("link", { name: "Transactions" }).click();
  await expect(returning.locator(".record")).toContainText("Released");
  await returning.close();
});

test("advanced discovery filters spreadsheets and compares listings", async ({page}) => {
  await page.goto("/marketplace");
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.getByText(/Advanced search, comparisons/).click();
  await page.getByRole("checkbox", {name:/DataMind/}).check();
  await page.getByRole("checkbox", {name:/Document AI/}).check();
  await expect(page.getByRole("table")).toContainText("10000 rows");
  await page.getByRole("combobox",{name:"file"}).selectOption("xlsx");
  await page.getByRole("button",{name:"Search catalog"}).click();
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await expect(page.getByRole("checkbox",{name:/DataMind/})).toBeChecked();
});
