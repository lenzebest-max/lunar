// Launches a game's playable build directly in its own tab through the relay
// pool, without the game-host website or an inline LUNAR player frame.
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
  const inner = apiBase + "/api/game?embed=" + encodeURIComponent(embed);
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
      const response = await fetchWithTimeout(base + "/api/game?embed=" + encodeURIComponent(entry.url), {}, 9000);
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

function mountBlankGameTab(tab, game, url) {
  const title = game?.name || "Game";
  const doc = tab.document;
  doc.title = title;
  const meta = doc.createElement("meta");
  meta.setAttribute("name", "referrer");
  meta.setAttribute("content", "no-referrer");
  (doc.head || doc.documentElement).appendChild(meta);
  const icon = doc.createElement("link");
  icon.rel = "icon";
  icon.href =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7c3aed"/><text x="32" y="44" font-family="Arial,sans-serif" font-size="36" font-weight="700" text-anchor="middle" fill="#fff">${encodeURIComponent(
        title.slice(0, 1).toUpperCase(),
      )}</text></svg>`,
    );
  (doc.head || doc.documentElement).appendChild(icon);
  doc.documentElement.style.height = "100%";
  doc.body.style.cssText = "margin:0;height:100%;background:#07070b;overflow:hidden";
  doc.body.textContent = "";
  const frame = doc.createElement("iframe");
  frame.title = title;
  frame.src = url;
  frame.setAttribute("allow", "fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone");
  frame.setAttribute("allowfullscreen", "");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;background:#000";
  doc.body.appendChild(frame);
  try {
    tab.opener = null;
  } catch {}
}

// Resolves the playable build and returns the first relay URL that actually
// answers, rotating through encoded stealth links on the geography-notes.top
// fronts. Used by both the embedded player and the about:blank/direct tabs.
export async function resolveWorkingGameUrl(game, entry) {
  const target = await resolveGameTarget(entry, game?.url);
  const candidates = [];
  for (const relay of gameRelays()) {
    try {
      const url = stealthBuild(relay, target);
      if (url && !candidates.includes(url)) candidates.push(url);
    } catch {}
  }
  if (!candidates.length) candidates.push(target);

  let chosen = "";
  for (const url of candidates.slice(0, 6)) {
    if (await probeRelayUrl(url)) {
      chosen = url;
      break;
    }
  }
  if (!chosen) chosen = candidates[0];
  return { url: chosen, target, candidates };
}

// Opens a blank tab synchronously (so popup blockers allow it), resolves the
// true playable build, probes relays until one answers, then either mounts
// ONLY the game inside that about:blank tab (mode "blank") or navigates the
// tab directly to the working relayed build (mode "tab").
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

  const { url: chosen, target } = await resolveWorkingGameUrl(game, entry);

  if (tab && !tab.closed) {
    if (mode === "blank") {
      try {
        mountBlankGameTab(tab, game, chosen);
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
    // Popup blocked: navigate this tab directly to the working game build.
    window.location.href = chosen;
  }
  return { url: chosen, target, mode };
}
