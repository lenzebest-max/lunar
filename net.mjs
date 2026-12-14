// Client-side proxy engine. A relay is a URL template containing {url},
// {raw}, {b64} or {hex}. The active relay is used synchronously for external
// launches; the browser view and Forge use the same pool.

const STORE = "lunar.proxy.v1";

// Only relays verified to respond are built in. Every entry is free and
// keyless. The Lunar Worker variants cover URL, short query, base64 and hex
// encodings; Jina Reader is a readable text fallback for stubborn pages.
export const PUBLIC_RELAYS = [
  {
    id: "lunar-worker",
    name: "Lunar Cloudflare",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?url={url}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-u",
    name: "Lunar Cloudflare · Short",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?u={url}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-q",
    name: "Lunar Cloudflare · Query",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?q={url}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-b64",
    name: "Lunar Cloudflare · Base64",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-hex",
    name: "Lunar Cloudflare · Hex",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "jina-reader",
    name: "Jina Reader",
    base: "https://r.jina.ai/{raw}",
    kind: "reader",
  },
  {
    id: "reef-proxy",
    name: "Reef Proxy",
    base: "https://reef-proxy.onrender.com/get?url={url}",
    kind: "cors",
  },
];

const DEAD_LEGACY_HOSTS = [
  "api.allorigins.win",
  "api.codetabs.com",
  "corsproxy.io",
  "cors.isomorphic-git.org",
  "cors.eu.org",
  "api.cors.lol",
  "whateverorigin.org",
];

let active = null,
  ghost = true,
  savedRelays = [],
  initialized = false;
let listeners = new Set();

function readStore() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "{}");
  } catch {
    return {};
  }
}

function writeStore(next) {
  try {
    localStorage.setItem(STORE, JSON.stringify(next));
  } catch {}
}

function notify() {
  for (let fn of listeners) {
    try {
      fn(status());
    } catch {}
  }
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function status() {
  return {
    ghost,
    active: active ? { ...active } : null,
    relays: savedRelays.map((relay) => ({ ...relay })),
  };
}

function count(value) {
  let number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function recentFailure(relay) {
  return !!(
    relay &&
    relay.lastFail &&
    (!relay.lastOk || relay.lastFail > relay.lastOk)
  );
}

// A relay's score combines observed success rate with measured latency.
// Failures lower the score, recent failures lower it further, and relays that
// have never been tested sit in the middle so they can still be tried.
export function relayScore(relay) {
  let ok = count(relay?.okCount),
    fail = count(relay?.failCount),
    total = ok + fail,
    success = (ok + 1) / (total + 2),
    latency = count(relay?.avgMs) || 6000,
    speed = Math.max(0, 1 - Math.min(latency, 10000) / 10000),
    penalty = recentFailure(relay) ? 0.6 : 1,
    freshness = count(relay?.lastOk)
      ? Math.max(
          0.85,
          1 - (Date.now() - relay.lastOk) / (1000 * 60 * 60 * 24 * 30),
        )
      : 1,
    score = (success * 0.68 * penalty + speed * 0.32) * freshness;
  return +score.toFixed(4);
}

export function rankRelays(relays) {
  return (relays || [])
    .filter((relay) => relay && relay.base)
    .map((relay) => ({ ...relay, score: relayScore(relay) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      let aMs = count(a.avgMs) || Infinity,
        bMs = count(b.avgMs) || Infinity;
      if (aMs !== bMs) return aMs - bMs;
      if (count(b.lastOk) !== count(a.lastOk))
        return count(b.lastOk) - count(a.lastOk);
      return 0;
    });
}

function addProbe(relay, result) {
  let ok = !!result?.ok,
    ms = count(result?.ms);
  if (ok) {
    relay.okCount = count(relay.okCount) + 1;
    if (ms) relay.avgMs = relay.avgMs
      ? Math.round(relay.avgMs * 0.55 + ms * 0.45)
      : Math.round(ms);
    relay.lastOk = Date.now();
  } else {
    relay.failCount = count(relay.failCount) + 1;
    relay.lastFail = Date.now();
    if (ms && relay.avgMs) relay.avgMs = Math.round(relay.avgMs * 0.8 + ms * 0.2);
  }
  relay.lastCheck = Date.now();
  relay.score = relayScore(relay);
  return relay;
}

function normalizeRelay(relay, existing) {
  if (!relay || !relay.base) return null;
  let clean = {
    id: relay.id || "c-" + hash(relay.base),
    name: relay.name || "Relay",
    base: relay.base,
    kind: relay.kind || "rewrite",
    custom: relay.custom ?? existing?.custom ?? true,
    json: relay.json ?? existing?.json,
    okCount: count(relay.okCount ?? existing?.okCount),
    failCount: count(relay.failCount ?? existing?.failCount),
    avgMs: count(relay.avgMs ?? existing?.avgMs),
    lastOk: count(relay.lastOk ?? existing?.lastOk),
    lastFail: count(relay.lastFail ?? existing?.lastFail),
    lastCheck: count(relay.lastCheck ?? existing?.lastCheck),
  };
  if (relay.fresh) addProbe(clean, { ok: true, ms: relay.ms });
  clean.score = relayScore(clean);
  return clean;
}

function persist() {
  writeStore({
    ghost,
    relays: savedRelays,
    active: active?.id,
  });
}

function activate(relay) {
  if (!relay) return null;
  active = savedRelays.find((item) => item.id === relay.id) || relay;
  persist();
  notify();
  return active;
}

export function selfRelay() {
  return {
    id: "self",
    name: "Lunar relay",
    base: location.origin + "/api/proxy?url={url}",
    kind: "rewrite",
    self: true,
  };
}

function metaRelay() {
  if (typeof document === "undefined") return null;
  let meta = document.querySelector('meta[name="lunar-relay"]');
  if (!meta || !meta.content) return null;
  return relayFromBase(meta.content, "Lunar relay");
}

export function defaultRelays() {
  let out = metaRelay() ? [selfRelay()] : [];
  return out.concat(PUBLIC_RELAYS.map((relay) => ({ ...relay })));
}

export function defaultBaseLines() {
  return defaultRelays().map((relay) => relay.base);
}

function validUrl(value) {
  try {
    let url = new URL(String(value));
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password)
      return url.href;
  } catch {}
  return "";
}

function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
}

function b64url(text) {
  let bytes = new TextEncoder().encode(text),
    binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hex(text) {
  return [...new TextEncoder().encode(text)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function joinQuery(base, query) {
  let separator = base.includes("?")
    ? base.endsWith("?") || base.endsWith("&")
      ? ""
      : "&"
    : "?";
  return base + separator + query;
}

export function relayFromBase(base, name) {
  let raw = String(base || "").trim();
  if (!raw || raw.startsWith("#")) return null;
  if (raw.startsWith("/")) {
    if (typeof location === "undefined") return null;
    raw = location.origin + raw;
  }
  if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw;
  try {
    let url = new URL(raw);
    if (!url.hostname) return null;
    let template = raw;
    if (!/\{(url|raw|b64|hex)\}/.test(template)) {
      if (url.pathname === "/" || !url.pathname)
        url.pathname = "/api/proxy";
      template = joinQuery(url.href, "url={url}");
    }
    return {
      id: "c-" + hash(template),
      name: name || url.hostname,
      base: template,
      kind: "rewrite",
      custom: true,
    };
  } catch {
    return null;
  }
}

export function parseBases(text) {
  let seen = new Set(),
    out = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    let relay = relayFromBase(line);
    if (relay && !seen.has(relay.base)) {
      seen.add(relay.base);
      out.push(relay);
    }
  }
  return out;
}

export function farmRelays({
  base,
  prefix = "r",
  count = 24,
  padding = 2,
  token = false,
}) {
  let host = String(base || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");
  if (!host || !host.includes(".")) return [];
  let total = Math.max(1, Math.min(2000, Number(count) || 1)),
    pad = Math.max(1, Math.min(6, Number(padding) || 1)),
    out = [];
  for (let i = 1; i <= total; i++) {
    let label = token
      ? prefix +
        "-" +
        [...crypto.getRandomValues(new Uint8Array(4))]
          .map((x) => x.toString(16).padStart(2, "0"))
          .join("")
      : prefix + String(i).padStart(pad, "0");
    let template = "https://" + label + "." + host + "/api/proxy?url={url}";
    out.push({
      id: "farm-" + hash(template),
      name: label + "." + host,
      base: template,
      kind: "rewrite",
      custom: true,
      farm: true,
    });
  }
  return out;
}

export function buildVariant(relay, target, variant = "enc") {
  let base = relay.base,
    values = {
      enc: encodeURIComponent(target),
      raw: target,
      double: encodeURIComponent(encodeURIComponent(target)),
      b64: b64url(target),
      hex: hex(target),
    },
    value = values[variant] || values.enc;
  if (base.includes("{url}")) return base.replaceAll("{url}", value);
  if (base.includes("{raw}")) return base.replaceAll("{raw}", value);
  if (base.includes("{b64}")) return base.replaceAll("{b64}", value);
  if (base.includes("{hex}")) return base.replaceAll("{hex}", value);
  if (variant === "b64") return joinQuery(base, "b64=" + values.b64);
  if (variant === "hex") return joinQuery(base, "hex=" + values.hex);
  return joinQuery(base, "url=" + value);
}

export function build(relay, target) {
  let base = relay.base,
    variant =
      relay.encode ||
      (base.includes("{raw}")
        ? "raw"
        : base.includes("{b64}")
          ? "b64"
          : base.includes("{hex}")
            ? "hex"
            : "enc");
  return buildVariant(relay, target, variant);
}

export function candidateTemplates(relay) {
  let base = relay.base;
  if (/\{(url|raw|b64|hex)\}/.test(base)) return [base];
  let clean = base.replace(/\/+$/, ""),
    out = [
      joinQuery(base, "url={url}"),
      joinQuery(base, "u={url}"),
      joinQuery(base, "q={url}"),
      clean + "/api/proxy?url={url}",
      clean + "/raw?url={url}",
      clean + "/fetch?url={url}",
      clean + "/{raw}",
    ];
  // Self-hosted relays also accept encoded and hex query parameters.
  if (relay.kind === "rewrite" || relay.custom || relay.self)
    out.push(joinQuery(base, "b64={b64}"), joinQuery(base, "hex={hex}"));
  return out;
}

export function variantsFor(template) {
  if (String(template).includes("{b64}")) return ["b64"];
  if (String(template).includes("{hex}")) return ["hex"];
  if (String(template).includes("{raw}")) return ["raw"];
  return ["enc"];
}

export function forgeCandidates({ relays, target, limit = 2000 }) {
  let out = [],
    seen = new Set(),
    max = Math.max(1, Math.min(10000, Number(limit) || 2000));
  for (let relay of relays || []) {
    if (!relay || !relay.base) continue;
    for (let template of candidateTemplates(relay)) {
      let shaped = { ...relay, base: template };
      for (let variant of variantsFor(template)) {
        let url = buildVariant(shaped, target, variant);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        out.push({
          index: out.length + 1,
          relay: relay.name,
          relayId: relay.id,
          base: template,
          kind: relay.kind || "rewrite",
          json: relay.json,
          variant,
          target,
          url,
        });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}

export function expectedText(target) {
  if (/example\.com/i.test(target)) return "Example Domain";
  if (typeof location !== "undefined" && target.includes(location.hostname))
    return "LUNAR";
  return "";
}

export async function probeCandidate(candidate, options = {}) {
  let { timeout = 8000, expect = expectedText(candidate.target || "") } = options,
    started = performance.now(),
    controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout);
  try {
    let response = await fetch(candidate.url, {
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: { accept: "text/html,application/json,text/plain,*/*" },
    });
    let ms = Math.round(performance.now() - started);
    if (!response.ok) return { ok: false, status: response.status, ms };
    if (candidate.json) {
      let data = await response.json(),
        text = String(data[candidate.json] || "");
      return { ok: text.length > 0, status: response.status, ms, bytes: text.length };
    }
    let text = await response.text(),
      ok = expect
        ? text.includes(expect)
        : text.length > 200 && !/^\s*<!doctype html[^>]*>\s*<title>\s*(error|403|404)/i.test(text);
    return { ok, status: response.status, ms, bytes: text.length };
  } catch (error) {
    return {
      ok: false,
      ms: Math.round(performance.now() - started),
      error: error.name === "AbortError" ? "timeout" : String(error.message || error),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function initNet() {
  if (initialized) return active;
  initialized = true;
  let saved = readStore();
  ghost = saved.ghost !== false;
  savedRelays = Array.isArray(saved.relays)
    ? saved.relays
        .filter(
          (relay) =>
            relay &&
            relay.base &&
            !DEAD_LEGACY_HOSTS.some((host) => relay.base.includes(host)),
        )
        .map((relay) => normalizeRelay(relay))
        .filter(Boolean)
    : [];
  savedRelays = rankRelays(savedRelays);
  let chosen = savedRelays.find((relay) => relay.id === saved.active),
    best = savedRelays[0];
  // Keep an explicit choice unless it recently failed and a healthier relay is
  // available. This makes the pool self-healing without fighting the user.
  if (chosen && best && recentFailure(chosen) && best.score > chosen.score)
    chosen = best;
  if (!chosen) chosen = best;
  if (chosen) active = chosen;
  // A self-hosted deployment announces its relay with a meta tag. This avoids
  // a boot-time network request (and avoids probing public relays on load).
  if (!active) active = metaRelay();
  // Static hosting has no meta tag. Seed the free built-in relays so Ghost
  // mode works on the very first visit without visiting Proxy Forge or
  // entering any API key.
  if (!active && !savedRelays.length) {
    savedRelays = rankRelays(
      PUBLIC_RELAYS.map((relay) => normalizeRelay(relay)).filter(Boolean),
    );
    active =
      savedRelays.find((relay) => relay.id === "lunar-worker") ||
      savedRelays[0] ||
      null;
    persist();
  }
  notify();
  return active;
}

export function setGhost(on) {
  ghost = !!on;
  let saved = readStore();
  writeStore({ ...saved, ghost, relays: savedRelays, active: active?.id });
  notify();
}

export function ghostOn() {
  return ghost;
}

export function activeRelay() {
  return active;
}

export function setPool(relays, activeId) {
  let seen = new Set(),
    clean = [];
  for (let relay of relays || []) {
    if (!relay || !relay.base || seen.has(relay.base)) continue;
    seen.add(relay.base);
    let existing = savedRelays.find((item) => item.base === relay.base),
      next = normalizeRelay(relay, existing);
    if (next) clean.push(next);
  }
  savedRelays = rankRelays(clean);
  active =
    savedRelays.find((relay) => relay.id === activeId) ||
    savedRelays[0] ||
    null;
  persist();
  notify();
  return active;
}

// Upsert one verified relay and make it the single active proxy without
// throwing away the rest of the saved fallback pool.
export function activateRelay(relay) {
  if (!relay || !relay.base) return null;
  let existing = savedRelays.find((item) => item.base === relay.base),
    next = normalizeRelay(relay, existing);
  if (!next) return null;
  savedRelays = rankRelays([
    ...savedRelays.filter((item) => item.base !== next.base),
    next,
  ]);
  active =
    savedRelays.find((item) => item.id === next.id) || savedRelays[0] || null;
  persist();
  notify();
  return active;
}

export function clearPool() {
  savedRelays = [];
  active = null;
  let saved = readStore();
  writeStore({ ...saved, relays: [], active: null });
  notify();
}

// Feed a real probe result back into the saved pool. Called by the Browser,
// Forge and JSON helper so ranking reflects what actually works over time.
export function recordProbe(relay, result) {
  let item = savedRelays.find(
    (candidate) =>
      (relay?.id && candidate.id === relay.id) ||
      (relay?.base && candidate.base === relay.base),
  );
  if (!item) return null;
  addProbe(item, result || {});
  savedRelays = rankRelays(savedRelays);
  if (active) {
    active =
      savedRelays.find((candidate) => candidate.id === active.id) || active;
    let best = savedRelays[0];
    if (best && best.id !== active.id && recentFailure(active))
      active = best;
  }
  persist();
  notify();
  return item;
}

export function open(url, forceProxy = false) {
  let target = validUrl(url);
  if (!target) return;
  let pageRelays = rankRelays(
    savedRelays.filter((relay) => relay.kind !== "cors"),
  );
  let chosen =
    active && active.kind !== "cors"
      ? active
      : pageRelays[0] || null;
  if (chosen && recentFailure(chosen)) {
    let best = pageRelays[0];
    if (best && best.score > chosen.score) chosen = best;
  }
  let destination = (ghost || forceProxy) && chosen ? build(chosen, target) : target;
  // Open the destination directly in a new tab. Avoid the noopener window.open
  // path that can leave an about:blank tab in some embedded browsers, and fall
  // back to a real anchor click if a popup blocker rejects window.open.
  let opened = null;
  try {
    opened = window.open(destination, "_blank");
  } catch {}
  if (opened && typeof opened === "object") {
    try {
      opened.opener = null;
    } catch {}
    return;
  }
  if (opened) return;
  if (typeof document !== "undefined") {
    let link = document.createElement("a");
    link.href = destination;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

export async function proxied(url) {
  let target = validUrl(url);
  if (!target || !ghost) return target || url;
  // Confirm the active relay first, then fall through the ranked pool. A relay
  // that succeeds here is promoted to active; failures lower its score.
  let ranked = rankRelays(savedRelays),
    order = active
      ? [active, ...ranked.filter((relay) => relay.id !== active.id)]
      : ranked,
    candidates = order
      .filter((relay) => relay && relay.base && relay.kind !== "cors")
      .slice(0, 4);
  for (let relay of candidates) {
    let candidate = {
      url: build(relay, target),
      target,
      relay: relay.name,
      relayId: relay.id,
    };
    let result = await probeCandidate(candidate, { timeout: 4500 });
    recordProbe(relay, result);
    if (result.ok) {
      activate(relay);
      return candidate.url;
    }
  }
  return target;
}

export async function fetchJson(url, options = {}) {
  let target = validUrl(url);
  if (!target) throw Error("Invalid URL");
  if (ghost) {
    let ranked = rankRelays(savedRelays),
      order = active
        ? [active, ...ranked.filter((relay) => relay.id !== active.id)]
        : ranked,
      candidates = order
        .filter(
          (relay) =>
            relay && relay.base && relay.kind !== "reader" && !relay.json,
        )
        .slice(0, 8);
    for (let relay of candidates) {
      let started = performance.now(),
        timeout = AbortSignal.timeout(3500),
        signal =
          options.signal && AbortSignal.any
            ? AbortSignal.any([options.signal, timeout])
            : options.signal || timeout;
      try {
        let response = await fetch(build(relay, target), {
            ...options,
            signal,
          }),
          ms = Math.round(performance.now() - started);
        if (!response.ok) {
          recordProbe(relay, { ok: false, status: response.status, ms });
          continue;
        }
        let data = await response.json();
        recordProbe(relay, { ok: true, status: response.status, ms });
        if (active?.id !== relay.id) activate(relay);
        if (relay.json && data && typeof data[relay.json] === "string") {
          try {
            return JSON.parse(data[relay.json]);
          } catch {
            return data[relay.json];
          }
        }
        return data;
      } catch {
        recordProbe(relay, {
          ok: false,
          ms: Math.round(performance.now() - started),
        });
      }
    }
  }
  let response = await fetch(target, options);
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}

// One-click, keyless relay discovery: probe the built-in free relays in
// parallel, save every healthy one and activate the fastest. Works from any
// hosting provider, including static GitHub Pages.
export async function discoverFreeRelays(target = "https://example.com/", options = {}) {
  let destination = validUrl(target) || "https://example.com/",
    timeout = Math.max(1500, Math.min(20000, Number(options.timeout) || 6000)),
    seenBases = new Set(),
    relays = [];
  for (let source of defaultRelays()) {
    if (source.kind === "cors") continue;
    let relay = normalizeRelay(
      source,
      savedRelays.find((item) => item.base === source.base),
    );
    if (!relay || seenBases.has(relay.base)) continue;
    seenBases.add(relay.base);
    relays.push(relay);
  }
  let candidates = forgeCandidates({
    relays,
    target: destination,
    limit: Math.max(1, Math.min(200, relays.length * 2)),
  });
  let results = await Promise.all(
    candidates.map(async (candidate) => {
      let result = await probeCandidate(candidate, { timeout });
      return { ...candidate, ...result, state: result.ok ? "ok" : "fail" };
    }),
  );
  let byBase = new Map(relays.map((relay) => [relay.base, relay])),
    pool = [],
    seen = new Set();
  for (let result of results) {
    if (!result.ok || !result.base || seen.has(result.base)) continue;
    seen.add(result.base);
    let base =
      byBase.get(result.base) || {
        name: result.relay,
        base: result.base,
        kind: result.kind,
        json: result.json,
      };
    pool.push({
      ...base,
      name: base.name || result.relay,
      ms: result.ms || 0,
      fresh: true,
    });
  }
  let extras = savedRelays.filter(
      (relay) => !seenBases.has(relay.base) && !pool.some((item) => item.base === relay.base),
    ),
    chosen = pool.length ? setPool([...pool, ...extras]) : null;
  return { active: chosen, relays: status().relays, results, candidates };
}

export function isProxied(url) {
  return typeof url === "string" && /\/api\/proxy\?/.test(url);
}
