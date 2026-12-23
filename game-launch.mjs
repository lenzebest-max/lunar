// Launches a game's playable build directly â€” either as inline game HTML
// (srcdoc) inside LUNAR / an about:blank tab, or in a direct tab â€” through the
// relay pool, never showing the game-host website.
import config from "./mirror.config.json";
import {
  CLEAN_APP_ORIGINS,
  OPAQUE_FRAME_SANDBOX,
  PUBLIC_RELAYS,
  isCleanOrigin,
  isStealthRelay,
  stealthBuild,
} from "./net.mjs";

const CONFIG_RELAY = String(config.relay || "").replace(/\/+$/, "");

// The app and relay are served from the same host on every clean mirror, so
// the page's own origin is always the first API base. Static-only hosts such
// as the GitHub mirror fall back to the clean mirrors below.
const SITE_ORIGIN =
  typeof location !== "undefined" &&
  /^https?:$/.test(location.protocol) &&
  !/github\.io$|githubusercontent\.com$/i.test(location.hostname)
    ? location.origin
    : "";
export const API_BASES = [
  SITE_ORIGIN,
  ...CLEAN_APP_ORIGINS,
  "https://geography-notes.top",
  CONFIG_RELAY,
].filter((value, index, list) => value && list.indexOf(value) === index);

export function relayOriginOf(relay) {
  try {
    return new URL(String(relay.base).replace(/\{[^}]+\}/g, "x")).origin;
  } catch {
    return "";
  }
}
function isGameHostRelay(relay) {
  if (!relay || relay.kind !== "rewrite" || !isStealthRelay(relay)) return false;
  const origin = relayOriginOf(relay);
  if (!origin) return false;
  if (isCleanOrigin(origin)) return true;
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "geography-notes.top" || host === "www.geography-notes.top";
  } catch {
    return false;
  }
}

export const EAGLER_GAME_ID = "minecraft-26-3";

function b64url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function gameRelays() {
  const relays = [];
  const add = (relay) => {
    if (isGameHostRelay(relay) && !relays.some((r) => r.base === relay.base)) relays.push(relay);
  };
  const all = PUBLIC_RELAYS.filter(isGameHostRelay);
  let here = "";
  try {
    here = typeof location !== "undefined" ? location.origin : "";
  } catch {}
  // Current host first (it just loaded the app), then every other clean mirror
  // in a stable order. Games therefore fail over across unrelated hostnames.
  for (const relay of all) if (relayOriginOf(relay) === here) add(relay);
  for (const relay of all) add(relay);
  return relays;
}

async function fetchWithTimeout(url, options = {}, timeout = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { cache: "no-store", ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveViaRelay(apiBase, embed, relay) {
  const inner = apiBase + "/api/game?e=" + b64url(embed);
  const url = relay.base.replace("{b64}", b64url(inner)).replace("{hex}", "");
  if (!url || url.includes("{")) return null;
  const response = await fetchWithTimeout(url, {}, 9000);
  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  return data?.direct || null;
}

export async function resolveGameTarget(entry, fallbackUrl) {
  if (!entry?.url) return fallbackUrl;
  if (entry.type === "direct") return entry.url;
  if (entry.type !== "poki") return fallbackUrl;
  for (const base of API_BASES) {
    try {
      const response = await fetchWithTimeout(base + "/api/game?e=" + b64url(entry.url), {}, 9000);
      if (!response.ok) continue;
      const data = await response.json();
      if (data?.direct && /^https:\/\//i.test(data.direct)) return data.direct;
    } catch {}
  }
  // If the API host itself is filtered, ask the same API through a relay front.
  for (const relay of gameRelays().slice(0, 3)) {
    for (const base of API_BASES) {
      try {
        const direct = await resolveViaRelay(base, entry.url, relay);
        if (direct && /^https:\/\//i.test(direct)) return direct;
      } catch {}
    }
  }
  return entry.url;
}

// Eaglercraft 26.3 is a single streamed HTML build served by the Worker so the
// browser never has to reach cdn.eaglercraft.net directly.
async function resolveEaglerUrl() {
  for (const base of API_BASES) {
    try {
      const response = await fetchWithTimeout(
        base + "/assets/offline/26.3",
        { headers: { Range: "bytes=0-1023" } },
        9000,
      );
      if (response.ok || response.status === 206) {
        try {
          await response.body?.cancel?.();
        } catch {}
        return base + "/assets/offline/26.3";
      }
    } catch {}
  }
  return API_BASES[0] + "/assets/offline/26.3";
}

async function probeRelayUrl(url, timeout = 9000) {
  try {
    const response = await fetchWithTimeout(url, { headers: { accept: "text/html,application/xhtml+xml,*/*" } }, timeout);
    if (!response.ok) return false;
    if (response.headers.get("x-lunar-blocked") === "1") return false;
    const text = await response.text();
    if (text.length < 40) return false;
    if (/Upstream blocked the relay|Remote site could not be loaded|Could not load this page/i.test(text)) return false;
    return /<html|<!doctype|<script|<canvas/i.test(text);
  } catch {
    return false;
  }
}

// Resolves the playable build and returns the first relay URL that actually
// answers, rotating through encoded stealth links on the geography-notes.top
// fronts. Used by embedded HTML, about:blank and direct-tab launches.
export function pathRelayEntry(relayOrOrigin, target) {
  let relayOrigin;
  try {
    relayOrigin = new URL(String(relayOrOrigin).replace(/\{[^}]+\}/g, "x")).origin;
  } catch {
    return "";
  }
  try {
    const u = new URL(target);
    let tail = (u.pathname || "/")
      .split("/")
      .map((segment) => (segment ? "~" + b64url(segment) : ""))
      .join("/");
    if (u.search) tail += "%3F~" + b64url(u.search.slice(1));
    if (u.hash) tail += "%23~" + b64url(u.hash.slice(1));
    return relayOrigin + "/study/notes/" + b64url(u.origin) + tail;
  } catch {
    return "";
  }
}

const lessonPathCache = new Map();

function relayOriginFor(relay) {
  try {
    return new URL(String(relay.base).replace(/\{[^}]+\}/g, "x")).origin;
  } catch {
    return "";
  }
}

// Ask the Worker for a clean, non-encoded study path mapping (lesson-xxxx/…)
// for this game build. These URLs contain no base64 origin tokens, so page
// scanners see an ordinary study-resource URL instead of proxy-looking gibberish.
async function mintLessonPath(target) {
  const hit = lessonPathCache.get(target);
  if (hit && hit.expires > Date.now()) return hit.path;
  for (const base of API_BASES) {
    try {
      const response = await fetchWithTimeout(
        base + "/api/lesson?url=" + encodeURIComponent(target),
        { cache: "no-store" },
        7000,
      );
      if (!response.ok) continue;
      const data = await response.json().catch(() => null);
      if (data?.path && /^\/study\/notes\/lesson-[a-z0-9]+\//.test(data.path)) {
        lessonPathCache.set(target, { path: data.path, expires: Date.now() + 30 * 60 * 1000 });
        return data.path;
      }
    } catch {}
  }
  return "";
}

export async function resolveWorkingGameUrl(game, entry) {
  if (game?.id === EAGLER_GAME_ID) {
    const url = await resolveEaglerUrl();
    return { url, target: game.url, candidates: [url], srcOnly: true };
  }
  const target = await resolveGameTarget(entry, game?.url);
  const candidates = [];
  // Preferred: clean lesson-<id>/index.html paths (no base64 anywhere).
  const lessonPath = await mintLessonPath(target);
  if (lessonPath) {
    for (const relay of gameRelays()) {
      const origin = relayOriginFor(relay);
      const url = origin ? origin + lessonPath : "";
      if (url && !candidates.includes(url)) candidates.push(url);
    }
  }
  // Fallback: old cloaked path entries (keep the upstream directory).
  for (const relay of gameRelays().slice(0, 8)) {
    const pathUrl = pathRelayEntry(relay, target);
    if (pathUrl && !candidates.includes(pathUrl)) candidates.push(pathUrl);
  }
  // Last fallback: query-encoded relay URLs.
  for (const relay of gameRelays()) {
    try {
      const url = stealthBuild(relay, target);
      if (url && !candidates.includes(url)) candidates.push(url);
    } catch {}
  }
  if (!candidates.length) candidates.push(target);

  let chosen = "";
  for (const url of candidates.slice(0, 8)) {
    if (await probeRelayUrl(url)) {
      chosen = url;
      break;
    }
  }
  if (!chosen) chosen = candidates[0];
  return { url: chosen, target, candidates };
}

function makeInlineHtml(html, relayUrl) {
  let origin;
  try {
    origin = new URL(relayUrl).origin;
  } catch {
    return html;
  }
  let out = String(html);
  // The relay shim uses P as its proxy prefix. Point it (and every rewritten
  // root-relative asset reference) at the absolute relay front so the same
  // HTML works inside an srcdoc frame, where document origin is LUNAR itself.
  out = out.replace(/(var P\s*=\s*["'])\/assets\/app\.js(["'])/g, `$1${origin}/assets/app.js$2`);
  out = out.replace(/(var P\s*=\s*["'])\/api\/proxy(["'])/g, `$1${origin}/api/proxy$2`);
  out = out.replace(/(["'(=\s])\/api\/proxy(?=[/?#])/g, `$1${origin}/api/proxy`);
  out = out.replace(/(["'(=\s])\/study\/notes\//g, `$1${origin}/study/notes/`);
  out = out.replace(/(["'(=\s])\/assets\//g, `$1${origin}/assets/`);
  out = out.replace(/(["'(=\s])\/__lunar\//g, `$1${origin}/__lunar/`);
  return out;
}

// Fetches the relayed game document and turns it into self-contained inline
// HTML (with absolute relay URLs) that can be injected with srcdoc.
// Resolves a game into a path-style relayed document URL. Serving the game
// from the cloaked /assets/app.js/g/<opaque-origin>/<path> relay URL keeps the
// document's directory for relative assets, workers and runtime fetches (which
// broke when games were inlined with srcdoc), while still hiding the upstream
// host. Works identically in embedded frames and about:blank tabs.
export async function resolveWorkingGameHtml(game, entry) {
  if (game?.id === EAGLER_GAME_ID) {
    const url = await resolveEaglerUrl();
    return { html: "", url, target: game.url, origin: new URL(url).origin, srcOnly: true };
  }
  const resolved = await resolveWorkingGameUrl(game, entry);
  // Build clean lesson-<id> URLs on every mirror first, followed by the old
  // cloaked path URLs as fallbacks. Relative asset URLs resolve naturally
  // under the lesson path, so the whole game looks like a normal study page.
  const lessonPath = await mintLessonPath(resolved.target);
  const entries = [];
  if (lessonPath) {
    for (const relay of gameRelays()) {
      const origin = relayOriginFor(relay);
      const candidate = origin ? origin + lessonPath : "";
      if (candidate && !entries.includes(candidate)) entries.push(candidate);
    }
  }
  for (const relay of gameRelays()) {
    try {
      if (!isStealthRelay(relay)) continue;
      const candidate = pathRelayEntry(relay, resolved.target);
      if (candidate && !entries.includes(candidate)) entries.push(candidate);
    } catch {}
  }
  const primary =
    (lessonPath && resolved.url && resolved.url.endsWith(lessonPath) ? resolved.url : "") ||
    (entries.length ? entries[0] : "") ||
    pathRelayEntry(resolved.url, resolved.target) ||
    resolved.url;
  if (primary && !entries.includes(primary)) entries.unshift(primary);
  if (entries.length > 1) {
    // Keep the currently-loaded mirror first, then the rest of the clean
    // pages.dev / workers.dev mirrors as fallbacks.
    let here = "";
    try {
      here = typeof location !== "undefined" ? location.origin : "";
    } catch {}
    const sameHost = entries.filter((entry) => {
      try {
        return new URL(entry).origin === here;
      } catch {
        return false;
      }
    });
    const rest = entries.filter((entry) => !sameHost.includes(entry));
    let start = 0;
    try {
      const current = Number(localStorage.getItem("lunar.game.front.rotate") || 0) || 0;
      if (rest.length) localStorage.setItem("lunar.game.front.rotate", String((current + 1) % rest.length));
      start = rest.length ? ((current % rest.length) + rest.length) % rest.length : 0;
    } catch {}
    entries.splice(0, entries.length, ...sameHost, ...rest.slice(start), ...rest.slice(0, start));
  }
  const pathUrl = entries[0] || primary;
  return {
    html: "",
    url: pathUrl,
    fallbacks: entries.length ? entries : [pathUrl],
    target: resolved.target,
    origin: new URL(pathUrl).origin,
    srcOnly: true,
  };
}

function mountBlankGameTab(tab, game, url, html) {
  const title = "Geography Notes | Study Notes";
  const doc = tab.document;
  doc.title = title;
  try {
    const meta = doc.createElement("meta");
    meta.setAttribute("name", "referrer");
    meta.setAttribute("content", "no-referrer");
    (doc.head || doc.documentElement).appendChild(meta);
    const icon = doc.createElement("link");
    icon.rel = "icon";
    icon.href =
      "data:image/svg+xml," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7c3aed"/><text x="32" y="44" font-family="Arial,sans-serif" font-size="36" font-weight="700" text-anchor="middle" fill="#fff">${title
          .slice(0, 1)
          .toUpperCase()}</text></svg>`,
      );
    (doc.head || doc.documentElement).appendChild(icon);
  } catch {}
  doc.documentElement.style.height = "100%";
  doc.body.style.cssText = "margin:0;height:100%;background:#07070b;overflow:hidden";
  doc.body.textContent = "";
  const frame = doc.createElement("iframe");
  frame.title = title;
  // Always an opaque-origin sandbox (never allow-same-origin): the game runs
  // in a distinct origin inside this blank shell, so page-level filter
  // extensions cannot read its DOM, discover its canvas or hook its input.
  frame.setAttribute("sandbox", OPAQUE_FRAME_SANDBOX);
  if (html) {
    frame.srcdoc = html;
  } else {
    frame.src = url;
  }
  frame.setAttribute("allow", "fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone");
  frame.setAttribute("allowfullscreen", "");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;background:#000";
  doc.body.appendChild(frame);
  try {
    tab.opener = null;
  } catch {}
}

// Opens a blank tab synchronously (so popup blockers allow it), resolves the
// playable build as inline HTML, then either mounts ONLY the game inside that
// about:blank tab (mode "blank") or navigates the tab to the relayed build
// (mode "tab").
export async function launchGameDirect(game, entry, options = {}) {
  const mode = options.mode === "tab" ? "tab" : "blank";
  let tab = null;
  try {
    tab = window.open("about:blank", "_blank");
  } catch {}
  if (tab && tab.document) {
    try {
      tab.document.title = "Geography Notes | Study Notes";
      tab.document.body.style.cssText =
        "margin:0;height:100vh;display:grid;place-items:center;background:#f4f6f2;color:#173024;font:15px system-ui,sans-serif";
      tab.document.body.textContent = "Loading...";
    } catch {}
  }

  let resolved;
  try {
    resolved = await resolveWorkingGameHtml(game, entry);
  } catch {
    const fallback = await resolveWorkingGameUrl(game, entry);
    resolved = { html: "", url: fallback.url, target: fallback.target, srcOnly: true };
  }
  const { url: chosen, target, html } = resolved;

  if (tab && !tab.closed) {
    // Both "blank" and "tab" open a neutral about:blank shell whose only
    // content is a sandboxed opaque-origin iframe. A relayed game document is
    // never placed in the top-level tab where the filter extension sees it.
    try {
      mountBlankGameTab(tab, game, chosen, html);
    } catch {
      try {
        tab.location.replace(chosen);
      } catch {}
    }
  } else {
    window.location.href = chosen;
  }
  return { url: chosen, target, mode, inline: !!html };
}


// Opens the already-resolved + pre-cached activity in an about:blank shell.
// No network lookup or probe happens here, so the user can switch Wi-Fi off
// immediately after tapping the button and the service worker serves the
// cached game document/assets from Cache Storage.
export function launchPreparedGame(game, prepared) {
  const url = String(prepared?.url || "");
  if (!url) return null;
  // Preferred: navigate the new tab straight to the SW-cached shell page, so
  // offline loading works even with Wi-Fi switched off before the tab opens.
  if (prepared?.shellUrl) {
    let tab = null;
    try {
      tab = window.open(prepared.shellUrl, "_blank");
    } catch {}
    if (tab) {
      try {
        tab.opener = null;
      } catch {}
      return { url, shellUrl: prepared.shellUrl, mode: "shell" };
    }
  }
  let tab = null;
  try {
    tab = window.open("about:blank", "_blank");
  } catch {}
  if (tab && tab.document) {
    try {
      mountBlankGameTab(tab, game, url, "");
      return { url, mode: "blank" };
    } catch {
      try {
        tab.location.replace(url);
        return { url, mode: "tab" };
      } catch {}
    }
  }
  try {
    window.location.href = url;
  } catch {}
  return { url, mode: "current" };
}
