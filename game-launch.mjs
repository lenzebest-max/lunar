// Launches a game's playable build directly — either as inline game HTML
// (srcdoc) inside LUNAR / an about:blank tab, or in a direct tab — through the
// relay pool, never showing the game-host website.
import config from "./mirror.config.json";
import { PUBLIC_RELAYS, stealthBuild } from "./net.mjs";

const CONFIG_RELAY = String(config.relay || "").replace(/\/+$/, "");

export const API_BASES = [
  "https://relay.geography-notes.top",
  "https://api.geography-notes.top",
  CONFIG_RELAY,
].filter((value, index, list) => value && list.indexOf(value) === index);

const GAME_RELAY_ORDER = [
  "front-lab4x",
  "front-pad6k",
  "front-guide2m",
  "front-hub9x",
  "front-revision7k",
  "front-study7k",
  "front-notes3x",
  "front-geo8m",
  "front-class5x",
  "front-notes",
  "front-study",
  "front-geo",
  "relay-geo",
  "relay-geo-hex",
  "api-geo",
  "lunar-worker-b64",
  "lunar-worker-hex",
];

export const EAGLER_GAME_ID = "minecraft-26-3";

function b64url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function gameRelays() {
  const relays = [];
  for (const id of GAME_RELAY_ORDER) {
    const relay = PUBLIC_RELAYS.find((r) => r.id === id);
    if (relay && relay.kind === "rewrite" && !relays.some((r) => r.base === relay.base)) relays.push(relay);
  }
  for (const relay of PUBLIC_RELAYS) {
    if (relay.kind === "rewrite" && !relays.some((r) => r.base === relay.base)) relays.push(relay);
  }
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
    let tail = u.pathname || "/";
    if (u.search) tail += "%3F" + encodeURIComponent(u.search.slice(1));
    if (u.hash) tail += "%23" + encodeURIComponent(u.hash.slice(1));
    return relayOrigin + "/assets/app.js/g/" + b64url(u.origin) + tail;
  } catch {
    return "";
  }
}

export async function resolveWorkingGameUrl(game, entry) {
  if (game?.id === EAGLER_GAME_ID) {
    const url = await resolveEaglerUrl();
    return { url, target: game.url, candidates: [url], srcOnly: true };
  }
  const target = await resolveGameTarget(entry, game?.url);
  const candidates = [];
  for (const relay of gameRelays()) {
    try {
      const url = stealthBuild(relay, target);
      if (url && !candidates.includes(url)) candidates.push(url);
    } catch {}
  }
  // Path-style entries keep the upstream directory in the frame URL, which
  // engines that resolve assets from location.href (Construct, etc.) need.
  for (const relay of gameRelays().slice(0, 8)) {
    const pathUrl = pathRelayEntry(relay, target);
    if (pathUrl && !candidates.includes(pathUrl)) candidates.push(pathUrl);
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
  out = out.replace(/(["'(=\s])\/assets\//g, `$1${origin}/assets/`);
  out = out.replace(/(["'(=\s])\/__lunar\//g, `$1${origin}/__lunar/`);
  return out;
}

// Fetches the relayed game document and turns it into self-contained inline
// HTML (with absolute relay URLs) that can be injected with srcdoc.
export async function resolveWorkingGameHtml(game, entry) {
  if (game?.id === EAGLER_GAME_ID) {
    const url = await resolveEaglerUrl();
    return { html: "", url, target: game.url, origin: new URL(url).origin, srcOnly: true };
  }
  const resolved = await resolveWorkingGameUrl(game, entry);
  const response = await fetchWithTimeout(
    resolved.url,
    { headers: { accept: "text/html,application/xhtml+xml,*/*" } },
    15000,
  );
  if (!response.ok) throw new Error("Relay answered HTTP " + response.status);
  const raw = await response.text();
  if (!/<html|<!doctype|<script|<canvas/i.test(raw)) throw new Error("Relay did not return game HTML.");
  // Engines that compute worker/runtime paths from location.href (Construct 3,
  // Scirra) fail inside an about:srcdoc frame; serve those as a path-style
  // relayed document in an iframe instead, which still keeps about:blank for
  // the tab and shows only the game.
  const locationDependent =
    /c3runtime|offlineclient\.js|Construct\s*3|scirra/i.test(raw.slice(0, 12000));
  if (locationDependent) {
    const pathUrl =
      pathRelayEntry(resolved.url, resolved.target) || resolved.url;
    return {
      html: "",
      url: pathUrl,
      target: resolved.target,
      origin: new URL(pathUrl).origin,
      srcOnly: true,
    };
  }
  return {
    html: makeInlineHtml(raw, resolved.url),
    url: resolved.url,
    target: resolved.target,
    origin: new URL(resolved.url).origin,
    srcOnly: false,
  };
}

function mountBlankGameTab(tab, game, url, html) {
  const title = game?.name || "Game";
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
  if (html) {
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation",
    );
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
      tab.document.title = "Loading " + (game?.name || "game") + "…";
      tab.document.body.style.cssText =
        "margin:0;height:100vh;display:grid;place-items:center;background:#07070b;color:#f2f2f7;font:15px system-ui,sans-serif";
      tab.document.body.textContent = "Loading " + (game?.name || "game") + "…";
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
    if (mode === "blank") {
      try {
        mountBlankGameTab(tab, game, chosen, html);
      } catch {
        try {
          tab.location.replace(chosen);
        } catch {}
      }
    } else {
      try {
        tab.location.replace(chosen);
      } catch {
        try {
          tab.location.href = chosen;
        } catch {}
      }
    }
  } else {
    window.location.href = chosen;
  }
  return { url: chosen, target, mode, inline: !!html };
}
