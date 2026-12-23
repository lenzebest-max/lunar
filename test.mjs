import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import fs from "node:fs";
let url = process.env.LIVE,
  server = url
    ? null
    : await preview({
        configLoader: "native",
        preview: { port: 4198, strictPort: true },
      });
url ||= "http://localhost:4198/";
let browser = await chromium.launch({ channel: "chrome" }),
  p = await browser.newPage({ viewport: { width: 1366, height: 800 } }),
  errors = [];
p.setDefaultTimeout(12000);
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
p.on("console", (m) => {
  if (m.type() !== "error" || process.env.LIVE) return;
  const where = m.location()?.url || "";
  // Console errors raised inside relayed third-party frames are not LUNAR
  // errors; only count messages attributed to the local preview origin.
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(where)) return;
  errors.push(m.text() + " @ " + where);
});
let click = (s) => p.getByText(s, { exact: true }).first().click(),
  nav = async (s) => {
    const side = p.locator(`.app-sidebar .side-link[data-page="${s}"]`).first();
    if (await side.count()) {
      await side.evaluate((el) => el.click());
      return;
    }
    const dock = p.locator('nav button[aria-label="' + s + '"]');
    if (await dock.first().isVisible().catch(() => false)) {
      await dock.first().click();
      return;
    }
    await p.keyboard.press("Control+k");
    await p.getByLabel("Find a page").fill(s);
    await p.locator(".nav-item").first().click();
  },
  shot = async (n) => {
    await p.waitForTimeout(400);
    await p.screenshot({ path: "shots/" + n + ".jpg", quality: 86 });
  };
async function enterSite() {
  await p
    .locator(".hospital.geo:visible, .shell:visible, .app-sidebar:visible, nav:visible, .desk-surface:visible, main:visible")
    .first()
    .waitFor({ timeout: 15000 });
  // Dismiss the study-page landing gate (typing 0 unlocks LUNAR).
  const gate = p.locator(".hospital.geo");
  const input = p.locator('input[aria-label="Search geography topics"]');
  if ((await gate.count()) && (await input.count())) {
    await input.fill("0");
    await gate.waitFor({ state: "detached", timeout: 5000 });
  }
}
try {
  // Isolate browser tests from remote game hosts and relay availability.
  if (!process.env.LIVE)
    await p.context().route(/^https:\/\//, (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: { "Access-Control-Allow-Origin": "*" },
        body:
          '<!doctype html><html><head><title>Example Domain</title></head><body><h1>Example Domain</h1><p>' +
          "Geography study notes and revision practice for the unit test. ".repeat(6) +
          "</p></body></html>",
      }),
    );
  if (!process.env.LIVE)
    await p.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = (url, opts) =>
        /^https:\/\/(one|two)\.example\.test\//.test(url)
          ? Promise.resolve(new Response("<title>Example Domain</title>"))
          : original(url, opts);
    });
  await p.goto(url);
  await enterSite();
  await p.locator(".app-sidebar").waitFor();
  await p.waitForTimeout(1300);
  await shot("home");
  // Ensure website mode is active for the remaining website-focused checks.
  const mode = p.getByRole("switch", { name: "Desktop mode" });
  if ((await mode.getAttribute("aria-checked")) === "true") await mode.click();
  await p
    .locator("main.start-page.browser-home .search, main.home-browser-mode .search")
    .first()
    .waitFor();
  await p.locator(".embedded-browser-toggle").click();
  await p.locator(".home-browser-panel .browser-empty").waitFor();
  assert.equal(
    await p.evaluate(
      () => JSON.parse(localStorage["lunar.proxy.v3"] || "{}").active,
    ),
    "root-notes",
    "clean root study host is active on first visit",
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("mobile");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("Add");
  await p.locator(".modal input").nth(0).fill("Lunar test");
  await p.locator(".modal input").nth(1).fill("https://example.com");
  await click("Save");
  await nav("Apps");
  await click("Calculator");
  await p.locator('input[aria-label="Calculator"]').fill("sqrt(81)+2^3");
  await click("Run");
  await p.getByText("17", { exact: true }).waitFor();
  await nav("Customize");
  await p
    .locator("label")
    .filter({ hasText: /^season/i })
    .locator("select")
    .selectOption("Off");
  await p.reload();
  await enterSite();
  await p.waitForTimeout(1100);
  await p.getByRole("button", { name: "Lunar test" }).waitFor();
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage["lunar.v1"]).season),
    "Off",
  );
  await p.setViewportSize({ width: 1366, height: 800 });
  await p.evaluate(() => {
    window.dest = null;
    window.open = (u) => {
      if (u !== "about:blank") {
        window.dest = u;
        return null;
      }
      // The app cloaks external launches in an about:blank tab and mounts the
      // relayed destination in an iframe; emulate that popup document.
      return {
        document: {
          title: "",
          documentElement: { style: {} },
          body: {
            style: {},
            appendChild(node) {
              window.dest = node.src;
            },
          },
          createElement() {
            return { src: "", style: {}, setAttribute() {} };
          },
        },
      };
    };
  });
  let lastBrowserFrame = "";
  for (let [name, base] of Object.entries({
    DuckDuckGo: "https://duckduckgo.com/?q=",
    Brave: "https://search.brave.com/search?q=",
    Google: "https://www.google.com/search?q=",
    Wikipedia: "https://en.wikipedia.org/wiki/Special:Search?search=",
    YouTube: "https://www.youtube.com/results?search_query=",
    GitHub: "https://github.com/search?q=",
    Bing: "https://www.bing.com/search?q=",
  })) {
    await p.locator(".engine select").selectOption(name);
    for (let q of ["moon phases", "café + tea & #1", "example.org/path"]) {
      let input = p.locator(".search input");
      await input.fill(q);
      await input.press("Enter");
      await p.waitForFunction(
        (old) => {
          const root = window.__lunarShadow || document.querySelector("#root")?.shadowRoot || document;
          const frame = root.querySelector(".browser-frame");
          const src = frame?.getAttribute("src") || frame?.getAttribute("srcdoc") || "";
          return src && src !== old;
        },
        lastBrowserFrame,
        { timeout: 15000 },
      );
      let expected = q.startsWith("example")
          ? "https://" + q
          : base + encodeURIComponent(q),
        opened = await p.evaluate(() => {
          const root = window.__lunarShadow || document.querySelector("#root")?.shadowRoot || document;
          const frame = root.querySelector(".browser-frame");
          return frame?.getAttribute("src") || frame?.getAttribute("srcdoc") || "";
        });
      lastBrowserFrame = opened;
      assert.notEqual(opened, expected, "embedded home browser uses the free relay");
      let unwrapped = await p.evaluate((value) => {
        try {
          let url = new URL(value);
          const encoded = url.searchParams.get("b64");
          if (encoded)
            return new TextDecoder().decode(
              Uint8Array.from(
                atob(
                  encoded
                    .replaceAll("-", "+")
                    .replaceAll("_", "/")
                    .padEnd(Math.ceil(encoded.length / 4) * 4, "="),
                ),
                (c) => c.charCodeAt(0),
              ),
            );
          const hex = url.searchParams.get("hex");
          if (hex)
            return new TextDecoder().decode(
              Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16))),
            );
          if (url.pathname.startsWith("/study/notes/")) {
            let rest = url.pathname.slice("/study/notes/".length),
              slash = rest.indexOf("/"),
              token = slash === -1 ? rest : rest.slice(0, slash),
              tail = slash === -1 ? "/" : rest.slice(slash),
              origin = new TextDecoder().decode(
                Uint8Array.from(
                  atob(
                    token
                      .replaceAll("-", "+")
                      .replaceAll("_", "/")
                      .padEnd(Math.ceil(token.length / 4) * 4, "="),
                  ),
                  (c) => c.charCodeAt(0),
                ),
              );
            const tailCut = tail.search(/%3F|%23/i);
            const tailPath = tailCut === -1 ? tail : tail.slice(0, tailCut);
            const tailSuffix = tailCut === -1 ? "" : tail.slice(tailCut);
            const decodedTail = tailPath
              .split("/")
              .map((segment) => {
                if (!segment.startsWith("~") || segment.length < 2) return segment;
                const token = segment.slice(1);
                try {
                  return new TextDecoder().decode(
                    Uint8Array.from(
                      atob(
                        token
                          .replaceAll("-", "+")
                          .replaceAll("_", "/")
                          .padEnd(Math.ceil(token.length / 4) * 4, "="),
                      ),
                      (c) => c.charCodeAt(0),
                    ),
                  );
                } catch {
                  return segment;
                }
              })
              .join("/");
            let full = origin + decodeURIComponent(decodedTail + tailSuffix);
            const decodePart = (part) => {
              if (!/^~[A-Za-z0-9_-]+$/.test(part)) return part;
              const token = part.slice(1);
              try {
                return new TextDecoder().decode(
                  Uint8Array.from(
                    atob(
                      token
                        .replaceAll("-", "+")
                        .replaceAll("_", "/")
                        .padEnd(Math.ceil(token.length / 4) * 4, "="),
                    ),
                    (c) => c.charCodeAt(0),
                  ),
                );
              } catch {
                return part;
              }
            };
            let hashPart = "";
            const hashAt = full.indexOf("#");
            if (hashAt !== -1) {
              hashPart = decodePart(full.slice(hashAt + 1));
              full = full.slice(0, hashAt);
            }
            let queryPart = "";
            const queryAt = full.indexOf("?");
            if (queryAt !== -1) {
              queryPart = decodePart(full.slice(queryAt + 1));
              full = full.slice(0, queryAt);
            }
            return full + (queryPart ? "?" + queryPart : "") + (hashPart ? "#" + hashPart : "");
          }
          if (url.pathname === "/api/proxy")
            return url.searchParams.get("url") || "";
        } catch {}
        return value;
      }, opened);
      assert.equal(unwrapped, expected);
    }
  }
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+k");
  await p.locator(".nav-palette").waitFor();
  await p.getByLabel("Find a page").fill("chat");
  await p.locator(".nav-item").first().click();
  await p.locator(".chat-shell").waitFor();
  await p.getByLabel("Message #general").fill("hello from test");
  await p.getByLabel("Send message").click();
  await p.getByText("hello from test").waitFor();
  await p
    .locator(".chat-channels button")
    .filter({ hasText: "links" })
    .click();
  await p.locator(".chat-head b").filter({ hasText: "links" }).waitFor();
  await p.reload();
  await enterSite();
  await p.waitForTimeout(1100);
  await nav("Chat");
  await p.getByText("hello from test").waitFor();
  await p.keyboard.press("/");
  await p.locator("section .search input").waitFor();
  await nav("Games");
  await p.locator(".game").first().waitFor();
  await shot("games");
  await p.getByLabel("Find game").fill("Basket Random");
  await p.locator(".game .poster.art img.game-icon").first().waitFor();
  await click("Basket Random");
  await p.getByRole("button", { name: /Favorite$/ }).click();
  await p.locator(".offline-gate").waitFor();
  assert.equal(
    await p.locator(".embedded-game iframe").count(),
    0,
    "external games do not auto-open embedded",
  );
  await p.waitForFunction(
    () => {
      const root = window.__lunarShadow || document.querySelector("#root")?.shadowRoot || document;
      const button = root.querySelector(".offline-gate-btn");
      return button && !button.disabled;
    },
    null,
    { timeout: 30000 },
  );
  const firstPopupPromise = p.context().waitForEvent("page");
  await p.getByRole("button", { name: /Open activity tab/ }).click();
  const firstPopup = await firstPopupPromise;
  await firstPopup.waitForFunction(
    () => {
      const frame = document.querySelector("iframe");
      return !!(frame && frame.getAttribute("src"));
    },
    null,
    { timeout: 25000 },
  );
  assert.equal(new URL(firstPopup.url()).protocol, "about:", "game opens in an about:blank tab");
  assert.equal(await firstPopup.locator("body > iframe").count(), 1, "about:blank tab contains only the game frame");
  await firstPopup.close();
  await shot("play");
  await nav("Favorites");
  await p.getByText("Basket Random").filter({ visible: true }).first().waitFor();
  await p.getByText("Basket Random").filter({ visible: true }).first().click();
  await p.waitForFunction(
    () => {
      const root = window.__lunarShadow || document.querySelector("#root")?.shadowRoot || document;
      const button = root.querySelector(".offline-gate-btn");
      return button && !button.disabled;
    },
    null,
    { timeout: 30000 },
  );
  const tabsBeforeGame = p.context().pages().length;
  const secondPopupPromise = p.context().waitForEvent("page");
  await p.getByRole("button", { name: /Open activity tab/ }).click();
  const secondPopup = await secondPopupPromise;
  await secondPopup.waitForFunction(
    () => {
      const frame = document.querySelector("iframe");
      return !!frame && !!frame.getAttribute("sandbox");
    },
    null,
    { timeout: 25000 },
  );
  assert.equal(new URL(secondPopup.url()).protocol, "about:", "new-tab games stay in an about:blank shell");
  const secondSandbox = await secondPopup.locator("body > iframe").getAttribute("sandbox");
  assert(!/allow-same-origin/.test(secondSandbox || ""), "game frame is opaque-origin sandboxed");
  await secondPopup.close();
  assert.equal(p.context().pages().length, tabsBeforeGame);
  await p.getByRole("button", { name: /Games$/ }).first().click();
  await nav("Games");
  await nav("Apps");
  await click("Notes");
  await p.locator("textarea:visible").fill("hello");
  await nav("Home");
  await nav("Apps");
  await click("Notes");
  assert.equal(await p.locator("textarea:visible").inputValue(), "hello");
  await nav("Proxy");
  await p.getByText("No API key", { exact: true }).waitFor();
  await p
    .getByRole("progressbar", { name: "Link generation progress" })
    .waitFor();
  if (!process.env.LIVE) {
    await p.locator(".forge-advanced summary").click();
    const field = p.getByLabel("Host bases");
    await field.fill(
      "https://one.example.test/?url={url}\nhttps://two.example.test/?url={url}\n" +
        (await field.inputValue()),
    );
    await p.locator(".forge-advanced summary").click();
  }
  await p.getByLabel("Target URL").fill("https://example.com/");
  await p.getByRole("button", { name: "Generate", exact: true }).click();
  await p.locator(".link-result").waitFor({ timeout: 25000 });
  let link1 = await p.getByLabel("Generated link").inputValue();
  const bases = await p.getByLabel("Host bases").inputValue();
  assert(bases.includes(new URL(link1).origin), "uses a configured relay");
  assert.notEqual(new URL(link1).hostname, "example.com");
  await p.getByRole("button", { name: "Generate", exact: true }).click();
  await p.waitForFunction(
    (old) => {
      const root = window.__lunarShadow || document.querySelector("#root")?.shadowRoot || document;
      let input = root.querySelector('input[aria-label="Generated link"]');
      return input && input.value && input.value !== old;
    },
    link1,
    { timeout: 25000 },
  );
  let link2 = await p.getByLabel("Generated link").inputValue();
  assert.notEqual(link2, link1);
  assert.equal(await p.locator(".link-url-bar").count(), 1);
  await p.getByRole("button", { name: /Generate 32 working links/ }).click();
  await p.locator(".link-batch").waitFor({ timeout: 60000 });
  assert((await p.locator(".link-batch .link-url-bar").count()) >= 32, "at least 32 verified links are generated");
  assert.match(
    await p.getByRole("button", { name: /Download links \.txt/ }).getAttribute("title"),
    /plain text/i,
  );
  await p.locator(".forge-advanced summary").click();
  assert.match(
    await p.getByLabel("Host bases").inputValue(),
    /https:\/\/geography-notes\.top\/assets\/app\.js/,
  );
  await click("Open browser");
  await p.locator("main.start-page.browser-home .search").waitFor();
  await p.locator(".home-browser-panel .browser-empty").waitFor();
  await nav("Credits");
  await p.locator(".credits-page").waitFor();
  assert.match(await p.locator(".credits-page").innerText(), /Made by Anon/i);
  if (!process.env.LIVE) assert.deepEqual(errors, []);
  else if (errors.length) console.log("LIVE console notes:", errors.length);
  console.log("Passed", url);
} finally {
  await browser.close();
  server?.httpServer.close();
}
