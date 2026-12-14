import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
let url = process.env.LIVE,
  server = url
    ? null
    : await preview({ preview: { port: 4199, strictPort: true } });
url ||= "http://localhost:4199/";
let browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage({ viewport: { width: 390, height: 844 } }),
  errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(6000);
let click = (s) => p.getByText(s, { exact: true }).first().click(),
  nav = (s) => p.locator('nav button[aria-label="' + s + '"]').click(),
  open = async (s) => {
    await nav("Apps");
    await click(s);
  };
try {
  await p.goto(url);
  await p.waitForTimeout(1100);
  await open("Word count");
  await p.getByLabel("Word count").fill("one two");
  await p.getByText("2 words / 7 characters").waitFor();
  await open("JSON formatter");
  await p.getByLabel("JSON formatter").fill('{"moon":1}');
  await p
    .locator("pre")
    .getByText(/"moon": 1/)
    .waitFor();
  await nav("Games");
  await p.getByLabel("Sort games").selectOption({ label: "Name" });
  await p.getByLabel("Find game").fill("orbit pairs");
  await p.waitForFunction(() => document.querySelectorAll(".game").length === 1);
  await click("Orbit Pairs");
  await click("Play");
  await p.getByLabel("Tile 1", { exact: true }).click();
  await p.getByLabel("Tile 2", { exact: true }).click();
  await p.getByText(/Turns 1/).waitFor();
  await open("QR code");
  await p.getByLabel("QR code").fill(url);
  await click("Run");
  await p.locator("form img").waitFor();
  await open("Converter");
  await p.getByLabel("Converter").fill("10");
  await p.getByText("6.2137").waitFor();
  await open("Markdown");
  await p.locator("textarea").fill("**Luna**");
  await p.locator("article strong").waitFor();
  await open("Drawing");
  await p.locator(".pad").hover();
  await p.mouse.down();
  await p.mouse.move(170, 320, { steps: 4 });
  await p.mouse.up();
  await click("Clear");
  await open("Stopwatch");
  await click("Start");
  await p.getByText("0:01").waitFor();
  await click("Pause");
  await open("Pomodoro");
  await click("Short break");
  await p.getByText("5:00").waitFor();
  await open("Timer");
  await click("Start");
  await click("Pause");
  await open("Calendar");
  await p.locator("textarea").fill("Meeting");
  await open("Text editor");
  await p.locator("textarea").fill("Edit");
  await open("File viewer");
  await p.locator("section input[type=file]").setInputFiles({
    name: "test.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Example text"),
  });
  await p.getByText("Example text").waitFor();
  await open("Ambient");
  await click("Ocean");
  await click("Stop");
  for (let [name, term] of [
    ["Dictionary", "moon"],
    ["Weather", "Boston"],
  ]) {
    await open(name);
    await p.getByLabel(name).fill(term);
    await click("Run");
    await p.waitForFunction(
      () => {
        let r = document.querySelector("[aria-live]");
        return r?.textContent && r.textContent !== "Working…";
      },
      null,
      { timeout: 33000 },
    );
    console.log(name, await p.locator("[aria-live]").innerText());
  }
  for (let game of ["Night Shift", "Soft Landing", "Rebound", "Moonbound"]) {
    await nav("Home");
    await nav("Games");
    await click(game);
    await click("Play");
    await p.locator(".pad").click();
    await p.waitForTimeout(150);
    assert(
      await p.locator(".pad").evaluate((c) => c.toDataURL().length > 2000),
    );
  }
  await nav("Favorites");
  await click("Edit & share");
  await click("QR");
  await p.locator(".modal img").waitFor();
  await click("Cancel");
  await nav("Search");
  await p.locator(".search input").fill("moon");
  await p.evaluate(() => (window.open = () => {}));
  await p.locator(".search input").press("Enter");
  await p.locator(".tab button").last().click();
  await click("Restore moon");
  await p.goto(url + "status.html");
  await p.waitForFunction(
    () =>
      document.querySelectorAll("section b").length === 4 &&
      [...document.querySelectorAll("section b")].every(
        (x) => x.textContent === "Available",
      ),
  );
  assert.deepEqual(errors, []);
  console.log("Extended checks passed");
} finally {
  await browser.close();
  server?.httpServer.close();
}
