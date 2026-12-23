// Offline activity pre-cache. Called when a game detail page opens so the
// game's HTML, scripts, WASM, data files, media and images are already in
// Cache Storage before the user opens the activity tab and kills Wi-Fi.
export const GAME_CACHE = "lunar-games-v2";
const MAX_ASSETS = 140;
const MAX_DEPTH = 3;
const CONCURRENCY = 6;

let workerPromise = null;
export function registerGameWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return Promise.resolve(null);
  if (workerPromise) return workerPromise;
  workerPromise = navigator.serviceWorker
    .register("./sw.js")
    .then(() => navigator.serviceWorker.ready)
    .catch(() => null);
  return workerPromise;
}

function isGamePath(pathname) {
  return /^\/(?:study|revision|course|library|class|notes)\/notes\//.test(pathname);
}

function discoverAssetUrls(text, baseUrl, origin) {
  const found = [];
  const seen = new Set();
  const add = (raw) => {
    if (!raw) return;
    let value = String(raw).trim().replace(/^["']|["']$/g, "");
    if (!value || /^(data:|blob:|javascript:|mailto:|tel:|#|about:)/i.test(value)) return;
    let url;
    try {
      url = new URL(value, baseUrl);
    } catch {
      return;
    }
    if (url.origin !== origin) return;
    if (!isGamePath(url.pathname)) return;
    if (seen.has(url.href)) return;
    seen.add(url.href);
    found.push(url.href);
  };
  // HTML attributes and CSS url(...)
  for (const match of text.matchAll(/(?:src|href|poster|data-src|data-href)\s*=\s*["']([^"']+)["']/gi))
    add(match[1]);
  for (const match of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) add(match[1]);
  // Asset-looking string literals inside JS/HTML/CSS (wasm, data, audio, images, chunks)
  for (const match of text.matchAll(
    /["'`]([^"'`<>\s\\]{1,320}?\.(?:js|mjs|css|wasm|data|pck|mem|bin|json|png|jpe?g|webp|gif|svg|ico|mp3|ogg|wav|m4a|mp4|webm|woff2?|ttf|otf|atlas|fnt|xml|txt|glb|gltf|unityweb)(?:\?[^"'`<>\s\\]*)?)["'`]/gi,
  ))
    add(match[1]);
  return found;
}

export async function prewarmGame(rootUrl, onProgress) {
  if (typeof caches === "undefined") return { cached: 0, failed: 0, total: 0 };
  const origin = location.origin;
  let root;
  try {
    root = new URL(rootUrl, location.href).href;
  } catch {
    return { cached: 0, failed: 0, total: 0 };
  }
  // Only cache same-origin lesson/cloak URLs.
  if (new URL(root).origin !== origin) return { cached: 0, failed: 0, total: 0 };

  const worker = await Promise.race([
    registerGameWorker(),
    new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
  ]);
  const cache = await caches.open(GAME_CACHE);
  const queue = [{ url: root, depth: 0 }];
  const queued = new Set([root]);
  let index = 0;
  let ok = 0;
  let failed = 0;

  async function fetchOne(item) {
    if (item.depth > MAX_DEPTH) return [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let response;
    try {
      response = await fetch(item.url, {
        cache: "no-store",
        credentials: "omit",
        signal: controller.signal,
      });
    } catch {
      failed += 1;
      return [];
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      failed += 1;
      return [];
    }
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const pathname = new URL(item.url).pathname.toLowerCase();
    const textual =
      /text|javascript|json|xml|html|css|mpegurl/.test(contentType) ||
      /\.(js|mjs|css|html?|json|xml|txt|svg|atlas|fnt)$/.test(pathname);
    let discovered = [];
    try {
      const copy = response.clone();
      await cache.put(item.url, copy);
      ok += 1;
      if (textual) {
        const text = await response.text();
        discovered = discoverAssetUrls(text, item.url, origin).map((url) => ({
          url,
          depth: item.depth + 1,
        }));
      } else {
        try {
          await response.body?.cancel?.();
        } catch {}
      }
    } catch {
      failed += 1;
    }
    return discovered;
  }

  while (index < queue.length && index < MAX_ASSETS) {
    const batch = queue.slice(index, index + CONCURRENCY);
    index += batch.length;
    const results = await Promise.all(batch.map(fetchOne));
    for (const list of results) {
      for (const item of list) {
        if (queue.length >= MAX_ASSETS) break;
        if (queued.has(item.url)) continue;
        queued.add(item.url);
        queue.push(item);
      }
    }
    onProgress?.({ done: index, total: Math.min(queue.length, MAX_ASSETS), cached: ok, failed });
  }

  // Also cache a small controlled shell page (under the SW scope) that hosts
  // the game in a sandboxed iframe. A real https page controlled by the SW
  // works offline, whereas an about:blank tab's nested iframe would not be
  // intercepted when Wi-Fi is already off.
  let shellUrl = "";
  if (worker) {
    try {
      const shell = new URL(root);
      shell.searchParams.set("__lunar_shell", "1");
      const sandbox =
        "allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation";
      const safeRoot = root.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      const shellHtml =
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
        "<title>Geography Notes | Study Notes</title>" +
        '<meta name="description" content="Free geography revision notes, quizzes, case studies and map skills for students and teachers.">' +
        "<style>html,body{margin:0;height:100%;background:#f4f6f2;color:#173024;font:16px/1.6 system-ui,sans-serif;overflow:hidden}" +
        ".loading{position:absolute;padding:36px;max-width:720px;margin:48px auto;left:0;right:0}" +
        "#study-frame{position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;z-index:2}</style></head>" +
        '<body><main class="loading"><h1>Study notes</h1><p>Loading revision notes...</p></main>' +
        '<iframe id="study-frame" title="Geography Notes" src="' + safeRoot + '" sandbox="' + sandbox +
        '" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone" allowfullscreen referrerpolicy="no-referrer"></iframe>' +
        "</body></html>";
      await cache.put(
        shell.href,
        new Response(shellHtml, { headers: { "content-type": "text/html; charset=utf-8" } }),
      );
      shellUrl = shell.href;
    } catch {}
  }
  return { cached: ok, failed, total: index, shellUrl };
}
