import { chromium } from "playwright";
let b = await chromium.launch({ channel: "chrome" });
await Promise.all(
  [
    "https://duckduckgo.com/?q=moon%20phases",
    "https://search.brave.com/search?q=moon%20phases",
    "https://api.dictionaryapi.dev/api/v2/entries/en/moon",
    "https://geocoding-api.open-meteo.com/v1/search?name=Boston",
  ].map(async (u) => {
    let p = await b.newPage();
    try {
      let r = await p.goto(u, {
        waitUntil: "domcontentloaded",
        timeout: 14000,
      });
      await p.waitForTimeout(1200);
      console.log(
        u,
        r.status(),
        await p.title(),
        (await p.locator("body").innerText()).slice(0, 120),
      );
    } catch (e) {
      console.log(u, e.message.slice(0, 100));
    }
  }),
);
await b.close();
