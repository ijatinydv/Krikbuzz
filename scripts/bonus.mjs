import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = new URL(process.argv[2] || "http://localhost:3000").origin;
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await context.grantPermissions(["notifications"], { origin: base });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  let id;
  cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
    for (const reg of registrations)
      if (reg.scopeURL === base + "/") id = reg.registrationId;
  });
  await cdp.send("ServiceWorker.enable");
  await page.goto(base);
  await page.locator(".teams").waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // Isolate voice UI from the operating system microphone and speech service.
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({
          results: [[{ transcript: "Who is the top scorer?" }]],
        });
      }
    };
  });
  await page.locator("footer").getByText("Ask").click();
  await page.getByLabel("Voice question").click();
  assert.equal(
    await page.getByLabel("Question", { exact: true }).inputValue(),
    "Who is the top scorer?",
  );
  await page.getByLabel("Send question").click();
  await page.getByText(/Delivery #/).waitFor();
  console.log(
    "Synthetic speech recognition to real question submission passed",
  );
  assert.ok(id, "No service worker registration");
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: base,
    registrationId: id,
    data: JSON.stringify({ body: "Wicket test" }),
  });
  await page.waitForFunction(
    async () => {
      const reg = await navigator.serviceWorker.ready;
      const n = (await reg.getNotifications()).find(
        (n) => n.title.includes("Wicket") && n.body === "Wicket test",
      );
      if (n) n.close();
      return Boolean(n);
    },
    null,
    { timeout: 10000 },
  );
  console.log(
    "Injected Chrome push to service worker and notification display passed",
  );
} finally {
  await browser.close();
}
