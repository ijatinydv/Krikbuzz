import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
await mkdir("test-results", { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 950 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.setDefaultTimeout(30000);
  await page.goto(process.argv[2] || "http://localhost:3000");
  await page
    .locator(".live")
    .getByText(/LIVE/)
    .or(page.locator(".live").filter({ hasText: "LIVE" }))
    .first()
    .waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390, 320, 820]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      "Layout overflow at " + width,
    );
    await page.screenshot({ path: "test-results/" + width + ".png" });
  }
  await page.setViewportSize({ width: 390, height: 850 });
  await page.locator("footer").getByText("Ask").click();
  await page.getByText("Who is the top scorer?").click();
  await page.getByLabel("Send question").click();
  await page.getByText(/Delivery #/).waitFor();
  await page.locator("footer").getByText("Match").click();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await page.locator(".live").filter({ hasText: "OFFLINE" }).waitFor();
  await page.waitForTimeout(4500);
  await context.setOffline(false);
  await page.getByText("Welcome back").waitFor();
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".teams").waitFor();
  await page.getByRole("button", { name: "Scorecard" }).click();
  await page.locator("table").first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Responsive widths, grounded question, catch-up and offline reload passed",
  );
} finally {
  await browser.close();
}
