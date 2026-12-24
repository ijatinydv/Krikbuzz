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
  if (process.env.CHECK_OPENAI === "1") {
    await page.getByText("GPT-6 Luna · OpenAI").waitFor();
    const result = await page.locator(".result").boundingBox();
    const nav = await page.locator("footer").boundingBox();
    assert.ok(
      result.y + result.height <= nav.y,
      "Answer hidden behind navigation",
    );
    await page.screenshot({ path: "test-results/answer.png" });
  }
  if (process.env.CHECK_DEMO_FAN === "1") {
    await page.getByRole("button", { name: "Sign in" }).click();
    await page
      .locator("dialog input[name=email]")
      .fill("viewer@krikbuzz.example");
    await page.locator("dialog input[name=password]").fill("StadiumDemo24!");
    await page.getByText("Continue", { exact: true }).click();
    await page.getByRole("button", { name: "Demo Fan" }).waitFor();
    await page.locator("footer").getByText("Chat").click();
    await page.getByLabel("Chat message").waitFor();
    await page.locator("footer").getByText("Predict").click();
    await page.locator(".options").waitFor();
  }
  await page.locator("footer").getByText("Match").click();
  if (process.env.CHECK_OPENAI === "1")
    await page.locator(".ai-star").first().waitFor();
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
