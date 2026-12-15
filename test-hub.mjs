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
  await click("Dashboard");
  await p.getByLabel("New reminder").fill("Practice");
  await click("Add reminder");
  await p.getByText("Practice").first().waitFor();
  await p.getByTitle("Lock screen").click();
  await p.locator(".lunar-lock").waitFor();await p.keyboard.press("Space");
  await p.locator(".lunar-lock").waitFor({state:"detached"});
  await mode.click();
  await p.getByTitle("Float Music").click();
  await p.getByText(/Jingle Bells/).first().click();
  await p.waitForFunction(()=>document.querySelector("audio")?.duration>1);
  await click("Close panel");
  await p.getByTitle("Close",{exact:true}).click();
  await click("Entertainment");
  await p.getByLabel("Find a game or movie").fill("Space race");
  assert((await p.locator('a[href*="steampowered"]').getAttribute('href')).includes("Space%20race"));
  await p.route("https://api.coingecko.com/**",r=>r.fulfill({json:[{name:"Bitcoin",id:"bitcoin",symbol:"btc",current_price:10,sparkline_in_7d:{price:[2,3,4]}}]}));
  await p.getByTitle("Float Markets").click();
  await p.locator(".market-view polyline").waitFor();
  await click("Close panel");
  await p.locator('nav [aria-label="Chat"]').click();
  await p.getByLabel("#design",{exact:true}).click();
  await p.getByLabel("Message #design").waitFor();
  console.log("PASS");
}finally{await browser.close();server.httpServer.close()}


