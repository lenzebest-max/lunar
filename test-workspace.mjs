import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await preview({
  configLoader: "native",
  preview: { port: 4221, strictPort: true },
});
const browser = await chromium.launch();
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(3500);
  p.on("pageerror", (e) => console.error(e));
  await p.route("https://**", (r) => r.abort());
  await p.addInitScript(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      window.stream = document.createElement("canvas").captureStream();
      return window.stream;
    };
  });
  const click = (t) => p.getByText(t, { exact: true }).first().click(),
    mode = p.getByRole("switch", { name: "Desktop mode" });
  await p.goto("http://localhost:4221/");
  await p.locator(".hospital input").first().fill("0");
  await click("Feature requests");
  await p.getByLabel("Feature name").fill("Radio");
  await p.locator(".idea-form textarea").fill("Music");
  await p.locator(".idea-form a[href*='issues/new']").waitFor();
  await mode.click();
  await p.getByTitle("Minimize", { exact: true }).click();
  await p.locator(".desktop-icons").getByText("Feature requests").click();
  assert.equal(await p.getByLabel("Feature name").inputValue(), "Radio");
  await p.getByTitle("Maximize window").click();
  await p.getByTitle("Close", { exact: true }).click();
  await click("Screen mirror");
  await click("Choose screen");
  await click("Stop sharing");
  await p.waitForFunction(() => stream.getTracks()[0].readyState === "ended");
  await click("Choose screen");
  await p.getByText("Stop sharing").waitFor();
  await p.getByTitle("Close", { exact: true }).click();
  await p.waitForFunction(() => stream.getTracks()[0].readyState === "ended");
  await p.reload();
  await p.locator(".hospital input").first().fill("0");
  await mode.waitFor();
  assert.equal(await mode.getAttribute("aria-checked"), "true");
  await p.locator(".desktop-icons").getByText("Games").click();
  await p.getByLabel("Find game").fill("Mines");
  await p.getByTitle("Minimize", { exact: true }).click();
  await p.locator('nav [aria-label="Games"]').click();
  assert.equal(await p.getByLabel("Find game").inputValue(), "Mines");
  await click("Mines");
  await click("Play");
  const frame = p.frameLocator(".lunar-player iframe");
  await frame.locator("canvas").first().waitFor();
  await frame.locator("body").evaluate((el) => (el.dataset.session = "active"));
  await p.getByTitle("Minimize", { exact: true }).click();
  await p.locator('nav [aria-label="Games"]').click();
  await mode.click();
  assert.equal(
    await frame.locator("body").getAttribute("data-session"),
    "active",
  );
  await p.locator('nav [aria-label="Home"]').click();
  for (const width of [1366, 1024, 390, 320]) {
    await p.setViewportSize({ width, height: 768 });
    console.log(
      width,
      await p.evaluate(() => [
        document.body.scrollWidth,
        document.querySelector("header").scrollWidth,
        document.querySelector("nav").offsetWidth,
      ]),
    );
  }
  await click("Site links");
  await p.locator(".link-line").first().waitFor();
  console.log("PASS");
} finally {
  await browser.close();
  server.httpServer.close();
}
