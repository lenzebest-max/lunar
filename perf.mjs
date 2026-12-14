import { preview } from "vite";
import { chromium } from "playwright";
const server = await preview({ preview: { port: 4212, strictPort: true } });
const b = await chromium.launch({ channel: "chrome" });
try {
  for (let i = 0; i < 5; i++) {
    let p = await b.newPage(),
      nav = (s) =>
        p
          .locator('nav button[aria-label="' + s + '"]')
          .evaluate((e) => e.click());
    await p.goto("http://localhost:4212/");
    await p.waitForSelector(".hospital");
    await p.keyboard.press("Escape");
    let data = await p.evaluate(() => [
      performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd,
      performance
        .getEntriesByType("resource")
        .filter((r) => /\.(js|css|woff2)$/.test(r.name))
        .reduce((a, r) => a + r.encodedBodySize, 0),
    ]);
    await nav("Apps");
    await p.getByText("Calculator", { exact: true }).waitFor();
    data.push(
      await p.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .filter((r) => r.name.endsWith(".js"))
          .reduce((a, r) => a + r.encodedBodySize, 0),
      ),
    );
    for (let j = 0; j < 2; j++) {
      await nav("Games");
      await p.getByText("Bridges", { exact: true }).first().waitFor();
      data.push(
        await p.evaluate(() => {
          let e = document.querySelector('[aria-label="Find game"]'),
            t = performance.now();
          return (async () => {
            for (let c of "moonbound") {
              e.value += c;
              e.dispatchEvent(new Event("input", { bubbles: true }));
              await new Promise(queueMicrotask);
            }
            return performance.now() - t;
          })();
        }),
      );
      await p.waitForFunction(
        () => document.querySelectorAll(".game").length === 1,
      );
      await nav("Home");
    }
    // Input handler time excludes the trailing debounce and paint.
    console.log(
      "DCL ms, initial bytes, JS through Apps, input burst ms x2, directory requests",
      data,
      await p.evaluate(
        () =>
          performance
            .getEntriesByType("resource")
            .filter((r) => r.name.endsWith("directory.json")).length,
      ),
    );
    await p.close();
  }
} finally {
  await b.close();
  await server.close();
}
