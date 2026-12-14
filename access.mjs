import { chromium } from "playwright";
import { preview } from "vite";
let url = process.env.LIVE,
  server = url
    ? null
    : await preview({ preview: { port: 4197, strictPort: true } });
url ||= "http://localhost:4197/";
let browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage({ reducedMotion: "reduce" });
try {
  await p.goto(url);
  await p.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  for (let name of [
    "Home",
    "Search",
    "Games",
    "Apps",
    "Chat",
    "Favorites",
    "Customize",
    "Settings",
  ]) {
    await p.locator('nav button[aria-label="' + name + '"]').click();
    await p.waitForTimeout(250);
    let issues = await p.evaluate(async () =>
      (
        await axe.run({ runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] })
      ).violations.map((v) => [v.id, v.nodes[0].target]),
    );
    console.log(name, JSON.stringify(issues));
    if (issues.length) process.exitCode = 1;
  }
} finally {
  await browser.close();
  server?.httpServer.close();
}
