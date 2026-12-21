import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  CLOAK_PROFILES,
  S3_KEYS,
  buildLauncher,
  buildMirrorKit,
  buildProxiesHubPage,
  buildServiceWorker,
  buildSvgWrapper,
  cdnMirrorVariants,
  escapeHtml,
  getCloakProfile,
  kitLinks,
  listCloakProfiles,
  mirrorHubGroups,
  normalizeMirrorConfig,
  normalizeMirrorList,
  relayLinkVariants,
  s3UrlVariants,
} from "./mirrors.mjs";
import { isRelayPath, targetFromRequest } from "./proxy-fetch.mjs";

const sample = "https://example.com/a b?x=1&y=2";
const sampleHref = "https://example.com/a%20b?x=1&y=2";

// S3 link multiplication matches the endpoint shapes used by bucket link lists.
let s3 = s3UrlVariants({ bucket: "bullproxmwah", key: "index.svg", region: "us-east-1" });
assert.equal(s3.length, 6);
assert.deepEqual(
  new Set(s3.map((item) => item.url)),
  new Set([
    "https://bullproxmwah.s3.us-east-1.amazonaws.com/index.svg",
    "https://s3.us-east-1.amazonaws.com/bullproxmwah/index.svg",
    "https://s3.dualstack.us-east-1.amazonaws.com/bullproxmwah/index.svg",
    "https://bullproxmwah.s3.amazonaws.com/index.svg",
    "https://s3.amazonaws.com/bullproxmwah/index.svg",
    "https://bullproxmwah.s3.dualstack.us-east-1.amazonaws.com/index.svg",
  ]),
);
let eu = s3UrlVariants({ bucket: "kit", key: "math.html", region: "eu-west-1" });
assert.equal(eu.length, 6);
assert.equal(eu.filter((item) => item.url.includes("eu-west-1")).length, 4);
for (let bad of ["ab", "Bad_Bucket", "a..b", "192.168.1.1", "-bad", "bad-"])
  assert.deepEqual(s3UrlVariants({ bucket: bad, key: "index.html" }), [], "bad bucket " + bad);
assert.deepEqual(s3UrlVariants({ bucket: "good-kit", key: "../secret" })[0].url, "https://good-kit.s3.us-east-1.amazonaws.com/secret");
assert.equal(kitLinks({ bucket: "lunar-kit", region: "us-east-1", keys: S3_KEYS }).length, 24);

// CDN mirror variants mirror the jsDelivr/jsdmirror/raw.githack rotation.
let cdn = cdnMirrorVariants({ repo: "frnlol/frn", ref: "main", file: "index.svg" });
assert.equal(cdn.length, 12);
for (let needle of [
  "cdn.jsdelivr.net/gh/frnlol/frn@main/index.svg",
  "fastly.jsdelivr.net/gh/frnlol/frn@main/index.svg",
  "gcore.jsdelivr.net/gh/frnlol/frn@main/index.svg",
  "cdn.jsdmirror.com/gh/frnlol/frn@main/index.svg",
  "jsd.onmicrosoft.cn/gh/frnlol/frn@main/index.svg",
  "jsd.liiiu.cn/gh/frnlol/frn@main/index.svg",
  "raw.githubusercontent.com/frnlol/frn/main/index.svg",
  "raw.githack.com/frnlol/frn/main/index.svg",
])
  assert(cdn.some((item) => item.url === "https://" + needle), "missing CDN " + needle);
assert.deepEqual(cdnMirrorVariants({ repo: "not-a-repo" }), []);
assert.deepEqual(cdnMirrorVariants({ repo: "owner/name", ref: "bad ref" }), []);

// Relay link variants all resolve back to the same destination through the
// relay's own target parser.
let relayLinks = relayLinkVariants("https://relay.example.com/api/proxy?url={url}", sample, {
  limit: 500,
});
assert(relayLinks.length > 100);
assert.equal(relayLinks[0].url, "https://relay.example.com/api/proxy?url=" + encodeURIComponent(sample));
for (let item of relayLinks) {
  let url = new URL(item.url);
  assert.equal(url.origin, "https://relay.example.com");
  assert(isRelayPath(url.pathname), "relay path " + url.pathname);
  assert.equal(targetFromRequest(item.url).href, sampleHref, "target for " + item.url);
}
assert(relayLinks.some((item) => item.url.includes("?b64=")));
assert(relayLinks.some((item) => item.url.includes("?hex=")));
assert(relayLinks.some((item) => item.label.endsWith("· path")));
assert.equal(relayLinkVariants("not a url", sample).length, 0);
assert.equal(relayLinkVariants("https://relay.example.com", "javascript:alert(1)").length, 0);

// Mirror list normalisation.
assert.deepEqual(
  normalizeMirrorList(
    "https://a.example/x?y=1#z\nhttps://a.example/x/\nftp://bad/\nhttps://user:pass@bad.example/\nhttps://b.example",
  ),
  ["https://a.example/x/", "https://b.example/"],
);
assert.equal(normalizeMirrorList(Array.from({ length: 100 }, (_, i) => "https://m" + i + ".example/")).length, 64);

// Decoy profiles and escaping.
assert.equal(CLOAK_PROFILES.physics.title, "Motion and Forces Physics Lab Worksheet");
assert.equal(CLOAK_PROFILES.books.title, "BullBooks — Books for Investors & Traders");
assert.equal(listCloakProfiles().length, 4);
assert.equal(getCloakProfile("nope").id, "study");
assert.equal(escapeHtml('<script>"x"&'), "&lt;script&gt;&quot;x&quot;&amp;");

let mirrors = ["https://lenzebest-max.github.io/lunar/"];
let launcher = buildLauncher({ mirrors, profile: "physics" });
assert(launcher.startsWith("<!doctype html>"));
assert(launcher.includes("<title>Motion and Forces Physics Lab Worksheet</title>"));
assert(launcher.includes('id="lunar-frame"'));
assert(launcher.includes('"https://lenzebest-max.github.io/lunar/"'));
assert(launcher.includes("serviceWorker.register"));
assert(launcher.includes("location.hash"));
assert(launcher.includes("lunar-prime"));
let noSw = buildLauncher({ mirrors, profile: "books", sw: null });
assert(noSw.includes("var SW=null"));
assert(noSw.includes("BullBooks"));

let svg = buildSvgWrapper({ mirrors, profile: "math" });
assert(svg.startsWith("<svg xmlns="));
assert(svg.includes("<foreignObject"));
assert(svg.includes("<![CDATA["));
assert(svg.includes("lunar-frame"));
assert(svg.includes("Numera | Math practice"));
assert(!svg.includes("]]></script>") || svg.indexOf("]]></script>") > 0);

let worker = buildServiceWorker({ mirrors, version: "test" });
new Function(worker);
assert(worker.includes('addEventListener("fetch"'));
assert(worker.includes('addEventListener("install"'));
assert(worker.includes("https://lenzebest-max.github.io/lunar/"));
assert(worker.includes("lunar-relay"));

let kit = buildMirrorKit({ mirrors, profile: "study" });
assert.deepEqual(
  Object.keys(kit.files).sort(),
  ["index.html", "index.svg", "logo.svg", "math.html", "mirror.json", "sw.js"],
);
assert.equal(kit.files["index.svg"], kit.files["logo.svg"]);
assert.equal(kit.files["math.html"].includes('"index.svg"+location.hash'), true);
let directKit = buildMirrorKit({ mirrors, profile: "study", sw: false });
assert(!directKit.files["sw.js"]);
assert(directKit.files["index.html"].includes("var SW=null"));
assert.deepEqual(buildMirrorKit({ mirrors: [] }).files, {});

// Mirror config, hub groups and generated /proxies/ page.
let config = normalizeMirrorConfig({
  mirrors,
  relay: "https://relay.example.com/api/proxy?url={url}",
  repo: "lenzebest-max/lunar",
  ref: "main",
  buckets: [{ bucket: "lunar-kit", region: "us-west-2", keys: ["index.html", "index.svg"] }],
  cdnFiles: ["index.html"],
  targets: [sample, "ftp://nope"],
  relayLimit: 6,
  profile: "math",
});
assert.equal(config.buckets.length, 1);
assert.equal(config.targets.length, 1);
assert.equal(config.relay, "https://relay.example.com");
let groups = mirrorHubGroups(config);
assert(groups.some((group) => group.id === "s3-lunar-kit" && group.links.length === 12));
assert(groups.some((group) => group.id === "cdn" && group.links.length === 12));
assert(groups.some((group) => group.id === "relay" && group.links.length === 6));
let hub = buildProxiesHubPage(config);
assert(hub.includes("Study Notes · Study links &amp; mirrors"));
assert(hub.includes("https://s3.us-west-2.amazonaws.com/lunar-kit/index.html"));
assert(hub.includes("https://lunar-kit.s3.dualstack.us-west-2.amazonaws.com/index.svg"));
assert(hub.includes("makeStudyLinks"));
assert(hub.includes("navigator.serviceWorker") === false);

// CLI: writes kit files and the S3 link list.
let cliOut = path.join(os.tmpdir(), "lunar-kit-cli-test");
await rm(cliOut, { recursive: true, force: true });
let cli = spawn(
  process.execPath,
  ["make-kit.mjs", "--bucket", "lunar-cli-test", "--region", "us-east-1", "--profile", "books", "--out", cliOut],
  { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"] },
);
let cliLog = "";
cli.stdout.on("data", (data) => (cliLog += data));
cli.stderr.on("data", (data) => (cliLog += data));
let cliCode = await new Promise((resolve) => cli.on("close", resolve));
assert.equal(cliCode, 0, cliLog);
assert(cliLog.includes("Wrote"));
for (let file of ["index.html", "index.svg", "logo.svg", "math.html", "sw.js", "links.txt", "mirror.json"])
  assert(existsSync(path.join(cliOut, file)), "CLI missing " + file);
let cliLinks = (await readFile(path.join(cliOut, "links.txt"), "utf8")).trim().split(/\r?\n/);
assert.equal(cliLinks.length, 24);
assert(cliLinks.includes("https://s3.dualstack.us-east-1.amazonaws.com/lunar-cli-test/index.svg"));
assert(cliLog.includes('"bucket": "lunar-cli-test"'));
await rm(cliOut, { recursive: true, force: true });

// Browser end-to-end: serve the generated kit on one origin and dist on
// another (with CORS), then confirm the service-worker loader boots LUNAR via
// the launcher, the SVG wrapper and the iframe shell, and that /proxies/ works.
if (existsSync("dist/index.html")) {
  const { chromium } = await import("playwright");
  const dist = path.resolve("dist");
  const kitDir = path.join(os.tmpdir(), "lunar-kit-e2e");
  await rm(kitDir, { recursive: true, force: true });
  await mkdir(kitDir, { recursive: true });
  const e2eKit = buildMirrorKit({
    mirrors: ["http://127.0.0.1:8812/lunar/"],
    profile: "physics",
  });
  for (let [name, content] of Object.entries(e2eKit.files))
    await writeFile(path.join(kitDir, name), content);

  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".txt": "text/plain; charset=utf-8",
    ".wasm": "application/wasm",
  };
  const typeOf = (file) => types[path.extname(file).toLowerCase()] || "application/octet-stream";

  const kitServer = http.createServer(async (request, response) => {
    let pathname = decodeURIComponent(new URL(request.url, "http://x").pathname);
    if (pathname === "/") pathname = "/index.html";
    let file = path.resolve(kitDir, "." + pathname);
    if (file !== kitDir && !file.startsWith(kitDir + path.sep)) {
      response.writeHead(403);
      return response.end();
    }
    try {
      let body = await readFile(file);
      response.writeHead(200, {
        "content-type": typeOf(file),
        "cache-control": "no-store",
        "service-worker-allowed": "/",
      });
      response.end(body);
    } catch {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("not found");
    }
  });
  const mirrorServer = http.createServer(async (request, response) => {
    let pathname = decodeURIComponent(new URL(request.url, "http://x").pathname);
    if (!pathname.startsWith("/lunar")) {
      response.writeHead(404, { "content-type": "text/plain" });
      return response.end("not found");
    }
    let rel = pathname.slice("/lunar".length).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    let file = path.resolve(dist, rel);
    if (file !== dist && !file.startsWith(dist + path.sep)) {
      response.writeHead(403);
      return response.end();
    }
    try {
      let body = await readFile(file);
      response.writeHead(200, {
        "content-type": typeOf(file),
        "access-control-allow-origin": "*",
        "cache-control": "no-store",
      });
      response.end(body);
    } catch {
      response.writeHead(404, { "content-type": "text/plain", "access-control-allow-origin": "*" });
      response.end("not found");
    }
  });
  await new Promise((resolve) => kitServer.listen(8811, "127.0.0.1", resolve));
  await new Promise((resolve) => mirrorServer.listen(8812, "127.0.0.1", resolve));
  const browser = await chromium.launch({ channel: "chrome" });
  const errors = [];
  async function waitForAppFrame(page) {
    for (let i = 0; i < 100; i++) {
      let frame = page.frames().find((candidate) => /lunar-shell=1/.test(candidate.url()));
      if (frame) {
        await frame
          .locator(".hospital.geo:visible, .shell:visible, .app-sidebar:visible, nav:visible")
          .first()
          .waitFor({ timeout: 20000 });
        return frame;
      }
      await page.waitForTimeout(200);
    }
    return null;
  }
  try {
    let page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
    await page.goto("http://localhost:8811/", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => !!document.querySelector("#lunar-frame")?.src.includes("lunar-shell=1"),
      null,
      { timeout: 20000 },
    );
    let app = await waitForAppFrame(page);
    assert(app, "launcher iframe did not navigate to worker shell");
    assert.match(await app.title(), /LUNAR|EpicCare Link|Geography Notes/);
    let controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
    assert(controlled, "service worker controls the launcher");
    console.log("kit e2e: launcher + service worker mirror OK");

    await page.goto("http://localhost:8811/index.svg", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => !!document.querySelector("#lunar-frame")?.src.includes("lunar-shell=1"),
      null,
      { timeout: 20000 },
    );
    let svgApp = await waitForAppFrame(page);
    assert(svgApp, "SVG wrapper iframe did not navigate to worker shell");
    console.log("kit e2e: SVG wrapper + service worker mirror OK");

    await page.goto("http://localhost:8811/math.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => document.querySelector("iframe")?.src.includes("index.svg"),
      null,
      { timeout: 10000 },
    );
    let nested = await waitForAppFrame(page);
    assert(nested, "math.html -> index.svg did not reach the worker shell");
    console.log("kit e2e: math.html iframe shell OK");

    await page.goto("http://localhost:8812/lunar/proxies/", { waitUntil: "domcontentloaded" });
    await page.locator("h1").waitFor();
    assert.match(await page.locator("h1").innerText(), /Study links & mirrors/);
    let rows = await page.locator(".row").count();
    assert(rows >= 20, "study link hub rendered links: " + rows);
    await page.getByLabel("Target URL for study links").fill("https://example.org/");
    await page.getByRole("button", { name: "Generate study links" }).click();
    await page.getByText(/Study links .*https:\/\/example\.org\//).waitFor();
    let rowsAfter = await page.locator(".row").count();
    assert(rowsAfter > rows, "dynamic study links generated");
    console.log("kit e2e: /proxies/ hub OK (" + rowsAfter + " links)");
    await page.close();
    assert.deepEqual(errors, [], "browser page errors: " + errors.join("; "));
  } finally {
    await browser.close();
    kitServer.close();
    mirrorServer.close();
    await rm(kitDir, { recursive: true, force: true });
  }
} else {
  console.log("dist/index.html missing: skipped browser kit test (run npm run build first)");
}

console.log("Passed mirror tests");
