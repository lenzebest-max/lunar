import fs from "node:fs";
import { chromium } from "playwright";
import { preview } from "vite";
const folder = "public/play/",
  read = (f) => fs.readFileSync(folder + f, "utf8");
if (!read("LICENCE").includes("Permission is hereby granted"))
  throw Error("Licence missing");
const server = await preview({
  preview: { port: 4389 },
  build: { outDir: "public" },
});
const browser = await chromium.launch({ channel: "chrome" });
let games = [],
  queue = [],
  seen = new Set();
fs.mkdirSync("public/covers", { recursive: true });
let list = [
  ...read("CMakeLists.txt")
    .replace(/\\\r?\n\s*/g, "")
    .matchAll(
      /^puzzle\((\w+)[^)]*?DISPLAYNAME "([^"]+)"\s+DESCRIPTION "[^"]+"\s+OBJECTIVE "([^"]+)"/gm,
    ),
];
async function worker() {
  let page = await browser.newPage();
  while (list.length) {
    let [, id, name, desc] = list.shift();
    try {
      if (seen.has(id)) throw Error("duplicate");
      seen.add(id);
      let path = id + ".html",
        html = read(path);
      if (
        !html.includes("puzzlecanvas") ||
        !WebAssembly.validate(fs.readFileSync(folder + id + ".wasm"))
      )
        throw Error("unsupported");
      html = html.replace(
        /<p align="center">\s*<a href="\.\.\/doc\/[\s\S]*?<\/body>/,
        "</body>",
      );
      if (!html.includes("lunar-css"))
        html = html.replace(
          "</head>",
          '<style id="lunar-css">body{font:15px system-ui;background:#eee;margin:10px}h1{display:none}canvas{max-width:100%;height:auto}p{max-width:660px;margin:12px auto}</style></head>',
        );
      fs.writeFileSync(folder + path, html);
      await page.goto(
        "http://localhost:" +
          server.httpServer.address().port +
          "/play/" +
          path,
      );
      let canvas = page.locator("#puzzlecanvas");
      await canvas.screenshot({
        path: "public/covers/" + id + ".png",
        timeout: 4500,
      });
      if (
        !(await canvas.evaluate(
          (c) => c.width > 10 && c.height > 10 && c.toDataURL().length > 500,
        ))
      )
        throw Error("blank");
      games.push({ id, name, desc });
    } catch (e) {
      queue.push([id, e.message.slice(0, 130)]);
    }
  }
  await page.close();
}
await Promise.all([worker(), worker(), worker()]);
await browser.close();
server.httpServer.close();
console.log(games.length, queue);
fs.writeFileSync("review.json", JSON.stringify(queue, null, 2));
if (games.length < 35) throw Error("Check source");
fs.writeFileSync(
  "public/catalog.json",
  JSON.stringify(
    games.sort((a, b) => a.name.localeCompare(b.name)),
    null,
    2,
  ),
);
