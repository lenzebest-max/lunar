import { healthResponse, handleProxy, isRelayPath, handleLessonCreate } from "../proxy-fetch.mjs";
import { handleMediaApi } from "../media-api.mjs";

// Deploy with `npx wrangler deploy`. A Worker can serve one hostname or a
// wildcard route such as *.relay.example.com/* (see wrangler.toml).
// Endpoint aliases (/api/proxy, /proxy, /raw, /fetch, /cors, /__lunar/proxy)
// and path-embedded targets (/api/proxy/https%3A%2F%2Fexample.com) all hit
// the same relay so one blocked URL shape does not take the relay down.
//
// The same Worker also hosts the public community server registry at
// /api/servers backed by the LUNAR_SERVERS KV namespace.

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS,DELETE",
  "access-control-allow-headers": "content-type,x-admin-key",
  "cache-control": "no-store",
};

const KINDS = new Set(["relay", "mirror", "room", "game"]);
const MAX_SERVERS = 300;
const DIRECTORY_KEY = "directory:v1";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS },
  });
}

function publicEntry(entry) {
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    url: entry.url,
    region: entry.region,
    description: entry.description,
    tags: entry.tags,
    owner: entry.owner,
    createdAt: entry.createdAt,
  };
}

function cleanText(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

function validPublicUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(url.protocol)) return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|169\.254\.|\[?::1\]?$)/.test(host)
  )
    return false;
  return true;
}

async function readDirectory(env) {
  const data = await env.LUNAR_SERVERS.get(DIRECTORY_KEY, "json");
  return Array.isArray(data?.servers) ? data.servers : [];
}

async function listServers(env) {
  const servers = await readDirectory(env);
  return servers.map(publicEntry).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function registerServer(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  const name = cleanText(body.name, 40);
  const kind = cleanText(body.kind, 10).toLowerCase();
  const url = cleanText(body.url, 300);
  const region = cleanText(body.region, 24) || "Global";
  const description = cleanText(body.description, 180);
  const owner = cleanText(body.owner, 40);
  const tags = Array.isArray(body.tags)
    ? body.tags.map((t) => cleanText(t, 20)).filter(Boolean).slice(0, 6)
    : [];
  if (name.length < 2) return json({ error: "Name must be at least 2 characters." }, 400);
  if (!KINDS.has(kind)) return json({ error: "Kind must be relay, mirror, room or game." }, 400);
  if (!validPublicUrl(url)) return json({ error: "URL must be a public http(s) address." }, 400);
  if (!description) return json({ error: "Add a short description." }, 400);

  // Coarse per-IP rate limit: 12 registrations per hour.
  const ip = request.headers.get("cf-connecting-ip") || "local";
  const hour = new Date().toISOString().slice(0, 13);
  const rateKey = `rate:${ip}:${hour}`;
  const used = Number((await env.LUNAR_SERVERS.get(rateKey)) || 0);
  if (used >= 12) return json({ error: "Too many registrations from this address. Try again next hour." }, 429);

  const servers = await readDirectory(env);
  if (servers.length >= MAX_SERVERS)
    return json({ error: "The public directory is full right now." }, 503);
  const normalized = url.replace(/\/+$/, "").toLowerCase();
  if (servers.some((s) => String(s.url).replace(/\/+$/, "").toLowerCase() === normalized))
    return json({ error: "That server is already listed." }, 409);

  const id = [...crypto.getRandomValues(new Uint8Array(6))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const entry = {
    id,
    name,
    kind,
    url,
    region,
    description,
    tags,
    owner,
    createdAt: new Date().toISOString(),
  };
  servers.push(entry);
  await env.LUNAR_SERVERS.put(DIRECTORY_KEY, JSON.stringify({ servers }));
  await env.LUNAR_SERVERS.put(rateKey, String(used + 1), { expirationTtl: 7200 });
  return json({ server: publicEntry(entry) }, 201);
}

async function handleServers(request, env) {
  if (!env?.LUNAR_SERVERS) return json({ error: "Registry is not configured." }, 503);
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method === "GET") return json({ servers: await listServers(env) });
  if (request.method === "POST") return registerServer(request, env);
  if (request.method === "DELETE") {
    const adminKey = request.headers.get("x-admin-key");
    if (!env.REGISTRY_ADMIN || adminKey !== env.REGISTRY_ADMIN)
      return json({ error: "Registration removal needs the registry admin key." }, 403);
    const id = url.searchParams.get("id") || "";
    if (!/^[a-f0-9]{12}$/.test(id)) return json({ error: "Unknown server id." }, 400);
    const servers = await readDirectory(env);
    const next = servers.filter((s) => s.id !== id);
    await env.LUNAR_SERVERS.put(DIRECTORY_KEY, JSON.stringify({ servers: next }));
    return json({ deleted: id, removed: servers.length - next.length });
  }
  return json({ error: "Method not allowed." }, 405);
}

/* ---------- Direct game resolver (/api/game) ---------- */

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

function pokiEmbedFromState(html) {
  const match = html.match(/window\.INITIAL_STATE\s*=\s*JSON\.parse\("((?:\\.|[^"\\])*)"\)/);
  if (!match) return null;
  let state;
  try {
    state = JSON.parse(JSON.parse('"' + match[1] + '"'));
  } catch {
    return null;
  }
  const queries = state?.api?.queries || {};
  for (const [key, value] of Object.entries(queries)) {
    if (!key.startsWith("getGame({") || !value?.data) continue;
    const data = value.data;
    let content = data.file?.content || data.mobile_file?.content || data.content || "";
    if (content.startsWith("//")) content = "https:" + content;
    if (/^https?:\/\//.test(content)) return content;
  }
  return null;
}

function decodeGameUri(raw) {
  let text = String(raw || "");
  try {
    text = JSON.parse('"' + text.replace(/"/g, '\\"') + '"');
  } catch {
    text = text.replace(/\\u0026/gi, "&").replace(/\\\//g, "/");
  }
  return text.replace(/\\u0026/gi, "&").replace(/\\\//g, "/");
}

async function resolveGameBuild(embedUrl, env) {
  let embed;
  try {
    embed = new URL(embedUrl);
  } catch {
    throw new Error("Invalid embed URL.");
  }
  if (embed.protocol !== "https:" || embed.hostname !== "games.poki.com")
    throw new Error("Unsupported game embed host.");
  const cacheKey = "gamebuild:" + embed.href;
  try {
    const cached = await env?.LUNAR_SERVERS?.get(cacheKey, "json");
    if (cached?.direct) return cached;
  } catch {}
  const response = await fetch(embed.href, {
    headers: {
      "User-Agent": CHROME_UA,
      Referer: "https://poki.com/",
      "Sec-Fetch-Dest": "iframe",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "same-site",
      Accept: "text/html,application/xhtml+xml,*/*",
      "Accept-Language": "en-US,en;q=0.9",
    },
    redirect: "follow",
    cf: { cacheTtl: 0, cacheEverything: false },
  });
  if (!response.ok) throw new Error("Game embed answered HTTP " + response.status);
  const html = await response.text();
  const match = html.match(/"gameUri"\s*:\s*"((?:\\.|[^"\\])+)"/);
  if (!match) throw new Error("Game build URL was not found in the embed.");
  const direct = decodeGameUri(match[1]);
  let target;
  try {
    target = new URL(direct);
  } catch {
    throw new Error("Game build URL was invalid.");
  }
  if (
    target.protocol !== "https:" ||
    !(target.hostname.endsWith(".gdn.poki.com") || target.hostname.endsWith(".poki.com"))
  )
    throw new Error("Game build host is not allowed.");
  const result = { direct: target.href, embed: embed.href, resolvedAt: Date.now() };
  try {
    await env?.LUNAR_SERVERS?.put(cacheKey, JSON.stringify(result), { expirationTtl: 86400 });
  } catch {}
  return result;
}

async function handleGame(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const params = new URL(request.url).searchParams;
  let embed = params.get("embed") || "";
  if (!embed && params.get("e")) {
    try {
      let s = String(params.get("e")).replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      const binary = atob(s);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      embed = new TextDecoder().decode(bytes);
    } catch {
      return json({ error: "Invalid encoded game reference." }, 400);
    }
  }
  try {
    if (!embed && params.get("slug")) {
      const slug = String(params.get("slug")).toLowerCase();
      if (!/^[a-z0-9-]{1,80}$/.test(slug)) return json({ error: "Invalid game slug." }, 400);
      const page = await fetch("https://poki.com/en/g/" + slug, {
        headers: { "User-Agent": CHROME_UA, "Accept-Language": "en-US,en;q=0.9", Accept: "text/html,*/*" },
        cf: { cacheTtl: 0, cacheEverything: false },
      });
      if (!page.ok) return json({ error: "Game page answered HTTP " + page.status }, 502);
      embed = pokiEmbedFromState(await page.text()) || "";
    }
    if (!embed) return json({ error: "Missing embed or slug parameter." }, 400);
    const resolved = await resolveGameBuild(embed, env);
    return json({ type: "poki", direct: resolved.direct, embed: resolved.embed });
  } catch (error) {
    return json({ error: String(error?.message || error) }, 502);
  }
}

/* ---------- Kahoot lobby bots (/api/kahoot/session + /api/kahoot/ws) ---------- */

async function handleKahootSession(request) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const pin = new URL(request.url).searchParams.get("pin") || "";
  if (!/^\d{4,10}$/.test(pin)) return json({ error: "Enter a valid numeric Kahoot PIN." }, 400);
  try {
    const response = await fetch(`https://kahoot.it/reserve/session/${pin}/?${Date.now()}`, {
      headers: {
        "User-Agent": CHROME_UA,
        Origin: "https://kahoot.it",
        Referer: "https://kahoot.it/",
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.8",
        "Cache-Control": "no-cache",
        Pragma: "no-cache",
      },
      cf: { cacheTtl: 0, cacheEverything: false },
    });
    const headerToken = response.headers.get("x-kahoot-session-token");
    if (!headerToken)
      return json(
        { error: "That PIN is not live right now (no session token). Check the PIN on the host screen." },
        404,
      );
    const body = await response.json().catch(() => ({}));
    if (!body.challenge) return json({ error: "Kahoot did not return a session challenge." }, 502);
    return json({
      pin,
      headerToken,
      challenge: body.challenge,
      settings: body.game_options || {},
    });
  } catch (error) {
    return json({ error: "Could not reach Kahoot: " + String(error?.message || error) }, 502);
  }
}

async function handleKahootSocket(request) {
  const url = new URL(request.url);
  const pin = url.searchParams.get("pin") || "";
  const token = url.searchParams.get("token") || "";
  if (!/^\d{4,10}$/.test(pin) || !token || token.length > 800 || /[\u0000-\u001f]/.test(token))
    return json({ error: "Invalid socket parameters." }, 400);
  const upgrade = request.headers.get("Upgrade");
  if (!upgrade || upgrade.toLowerCase() !== "websocket")
    return json({ error: "Expected a WebSocket upgrade." }, 426);
  if (typeof WebSocketPair === "undefined")
    return json({ error: "WebSocket proxying is unavailable in this runtime." }, 503);
  try {
    // The token is a URL path segment; special characters (+ / =) must be
    // percent-encoded or Kahoot rejects the socket route.
    const upstreamUrl = `https://kahoot.it/cometd/${encodeURIComponent(pin)}/${encodeURIComponent(token)}`;
    const controller = new AbortController();
    const connectTimer = setTimeout(() => controller.abort(), 9000);
    let upstreamResponse;
    try {
      upstreamResponse = await fetch(upstreamUrl, {
        headers: {
          Upgrade: "websocket",
          Origin: "https://kahoot.it",
          Referer: "https://kahoot.it/",
          "User-Agent": CHROME_UA,
          "Accept-Language": "en-US,en;q=0.8",
        },
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(connectTimer);
    }
    const upstream = upstreamResponse.webSocket;
    if (upstreamResponse.status !== 101 || !upstream) {
      return json(
        { error: "Kahoot rejected the socket handshake (" + upstreamResponse.status + ")." },
        502,
      );
    }
    upstream.accept();
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    let closed = false;
    const closeBoth = (code = 1000, reason = "") => {
      if (closed) return;
      closed = true;
      try {
        server.close(code, reason);
      } catch {}
      try {
        upstream.close(code, reason);
      } catch {}
    };
    const socketText = (data) => {
      if (typeof data === "string") return data;
      if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
      if (ArrayBuffer.isView(data))
        return new TextDecoder().decode(
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        );
      return String(data);
    };
    upstream.addEventListener("message", (event) => {
      try {
        server.send(socketText(event.data));
      } catch {
        closeBoth(1011, "Client send failed");
      }
    });
    upstream.addEventListener("close", (event) =>
      closeBoth(event.code || 1000, event.reason || ""),
    );
    upstream.addEventListener("error", () => closeBoth(1011, "Kahoot socket error"));
    server.addEventListener("message", (event) => {
      try {
        upstream.send(socketText(event.data));
      } catch {
        closeBoth(1011, "Kahoot send failed");
      }
    });
    server.addEventListener("close", (event) =>
      closeBoth(event.code || 1000, event.reason || ""),
    );
    server.addEventListener("error", () => closeBoth(1011, "Client socket error"));
    return new Response(null, { status: 101, webSocket: client });
  } catch (error) {
    return json({ error: "Kahoot socket failed: " + String(error?.message || error) }, 502);
  }
}

/* ---------- Streamed Eaglercraft 26.3 build (/api/eagler/26.3) ---------- */

const EAGLER_BUILDS = {
  "26.3": {
    upstream: "https://cdn.eaglercraft.net/objects/dl/26.3/eaglercraft-26.3.html",
    referer: "https://eaglercraft.com/",
  },
};

async function handleEagler(request) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Method not allowed." }, 405);
  const parts = new URL(request.url).pathname.split("/").filter(Boolean);
  const version = parts[2] || new URL(request.url).searchParams.get("version") || "26.3";
  const item = EAGLER_BUILDS[version];
  if (!item) return json({ error: "Unknown Eaglercraft version." }, 404);
  const headers = new Headers();
  headers.set("User-Agent", CHROME_UA);
  headers.set("Referer", item.referer);
  headers.set("Accept", "text/html,application/xhtml+xml,*/*");
  const range = request.headers.get("Range");
  if (range) headers.set("Range", range);
  try {
    const upstream = await fetch(item.upstream, {
      method: request.method,
      headers,
      redirect: "follow",
      cf: { cacheTtl: 3600, cacheEverything: true },
    });
    if (!upstream.ok && upstream.status !== 206)
      return json({ error: "Eaglercraft build answered HTTP " + upstream.status }, 502);
    const out = new Headers();
    for (const name of ["content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
      const value = upstream.headers.get(name);
      if (value) out.set(name, value);
    }
    out.set("content-type", "text/html; charset=utf-8");
    out.set("access-control-allow-origin", "*");
    out.set("cache-control", "public, max-age=3600");
    return new Response(request.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers: out,
    });
  } catch (error) {
    return json({ error: "Eaglercraft build failed: " + String(error?.message || error) }, 502);
  }
}

/* ---------- Chat accounts + synced channels (/api/chat/*) ---------- */

const CHAT_CHANNELS = new Set([
  "announcements",
  "forums",
  "general",
  "games",
  "design",
  "music",
  "proxies",
  "help",
]);
const CHAT_MAX_MESSAGES = 200;
const CHAT_SESSION_TTL = 60 * 60 * 24 * 30;
const CHAT_META_KEY = "chat:meta:v1";
const CHAT_ROLE_RANK = { owner: 4, admin: 3, moderator: 2, member: 1 };

function defaultChatServers() {
  return [
    {
      id: "study-hub",
      name: "Study Hub",
      owner: "system",
      createdAt: 0,
      locked: true,
      channels: [
        { id: "announcements", name: "announcements", category: "Information", topic: "Study hub news and updates", locked: true },
        { id: "forums", name: "forums", category: "Information", topic: "Long-form ideas, guides and walkthroughs" },
        { id: "general", name: "general", category: "Community", topic: "Hang out and talk about anything" },
        { id: "games", name: "breaks", category: "Community", topic: "Share study breaks and activities" },
        { id: "design", name: "design", category: "Creative", topic: "Themes, winter art and UI ideas" },
        { id: "music", name: "music", category: "Creative", topic: "Now playing, playlists and live radio" },
        { id: "proxies", name: "links", category: "Help & Tech", topic: "Free study links, status and troubleshooting" },
        { id: "help", name: "help", category: "Help & Tech", topic: "Ask questions about study tools" },
      ],
    },
  ];
}

async function ensureChatMeta(env) {
  let meta = await env.LUNAR_SERVERS.get(CHAT_META_KEY, "json");
  let changed = false;
  if (!meta || typeof meta !== "object") {
    meta = {};
    changed = true;
  }
  if (!Array.isArray(meta.servers) || !meta.servers.length) {
    meta.servers = defaultChatServers();
    changed = true;
  }
  if (!meta.roles || typeof meta.roles !== "object") {
    meta.roles = {};
    changed = true;
  }
  if (!meta.members || typeof meta.members !== "object") {
    meta.members = {};
    changed = true;
  }
  return { meta, changed };
}

async function saveChatMeta(env, meta) {
  await env.LUNAR_SERVERS.put(CHAT_META_KEY, JSON.stringify(meta));
}

function chatRole(meta, name) {
  const role = meta.roles[String(name || "").toLowerCase()];
  return role && CHAT_ROLE_RANK[role] ? role : "member";
}

function ensureChatMember(meta, name) {
  const key = String(name || "").toLowerCase();
  if (!key) return false;
  const existing = meta.members[key];
  const next = {
    name: existing?.name || name,
    joinedAt: existing?.joinedAt || Date.now(),
    lastSeen: Date.now(),
  };
  const changed = !existing || existing.name !== next.name;
  meta.members[key] = next;
  return changed;
}

function claimChatOwner(meta, name) {
  const hasOwner = Object.values(meta.roles).some(
    (role) => role === "owner" || role === "admin",
  );
  if (hasOwner) return false;
  meta.roles[String(name || "").toLowerCase()] = "owner";
  return true;
}

function chatChannelInfo(meta, channelId) {
  for (const server of meta.servers) {
    const channel = (server.channels || []).find((item) => item.id === channelId);
    if (channel) return { server, channel };
  }
  return null;
}

function chatServerState(meta, name) {
  return {
    servers: meta.servers,
    roles: meta.roles,
    members: Object.values(meta.members),
    role: chatRole(meta, name),
  };
}

function chatChannelSlug(value) {
  return cleanText(value, 40)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary);
}
function base64ToBytes(text) {
  const binary = atob(String(text || ""));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
function bytesToB64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomHex(bytes = 8) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
function safeEqual(a, b) {
  const left = String(a || ""),
    right = String(b || "");
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}
async function chatHashPassword(password, salt) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 50000, salt },
    material,
    256,
  );
  return bytesToBase64(bits);
}
function validChatName(value) {
  const name = cleanText(value, 24);
  return /^[\p{L}\p{N} _.-]{2,24}$/u.test(name) ? name : "";
}
function chatUserKey(name) {
  return "chat:user:" + name.toLowerCase();
}
async function createChatSession(env, name) {
  const token = bytesToB64Url(crypto.getRandomValues(new Uint8Array(32)));
  await env.LUNAR_SERVERS.put(
    "chat:sess:" + token,
    JSON.stringify({ name, createdAt: Date.now() }),
    { expirationTtl: CHAT_SESSION_TTL },
  );
  return token;
}
async function readChatSession(env, token) {
  if (!token || typeof token !== "string" || token.length > 200) return null;
  const data = await env.LUNAR_SERVERS.get("chat:sess:" + token, "json");
  if (!data?.name) return null;
  return { name: String(data.name), token };
}
async function readChatMessages(env, channel) {
  const list = await env.LUNAR_SERVERS.get("chat:msgs:" + channel, "json");
  return Array.isArray(list) ? list : [];
}
async function writeChatMessages(env, channel, messages) {
  await env.LUNAR_SERVERS.put(
    "chat:msgs:" + channel,
    JSON.stringify(messages.slice(-CHAT_MAX_MESSAGES)),
  );
}

async function handleChat(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/(?:chat|account)\/?/, "");
  if (route === "health")
    return json({ ok: true, chat: true, accounts: !!env?.LUNAR_SERVERS });
  if (!env?.LUNAR_SERVERS)
    return json({ error: "Chat storage is not configured." }, 503);

  let body = {};
  if (request.method === "POST") {
    try {
      body = await request.json();
    } catch {
      return json({ error: "Send a JSON body." }, 400);
    }
  }
  const token = body.token || url.searchParams.get("token") || "";

  if (route === "register") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const name = validChatName(body.name);
    if (!name)
      return json(
        { error: "Username must be 2-24 characters (letters, numbers, spaces, _ . -)." },
        400,
      );
    const password = String(body.password || "");
    if (password.length < 4 || password.length > 128)
      return json({ error: "Password must be 4-128 characters." }, 400);
    const key = chatUserKey(name);
    if (await env.LUNAR_SERVERS.get(key))
      return json({ error: "That username is already taken." }, 409);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await chatHashPassword(password, salt);
    const user = {
      name,
      salt: bytesToBase64(salt),
      hash,
      createdAt: Date.now(),
    };
    await env.LUNAR_SERVERS.put(key, JSON.stringify(user));
    try {
      const { meta } = await ensureChatMeta(env);
      ensureChatMember(meta, name);
      await saveChatMeta(env, meta);
    } catch {}
    const session = await createChatSession(env, name);
    return json({ token: session, name }, 201);
  }

  if (route === "login") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const name = validChatName(body.name);
    const password = String(body.password || "");
    if (!name || !password)
      return json({ error: "Enter your username and password." }, 400);
    const user = await env.LUNAR_SERVERS.get(chatUserKey(name), "json");
    if (!user?.hash || !user?.salt)
      return json({ error: "Incorrect username or password." }, 401);
    const hash = await chatHashPassword(password, base64ToBytes(user.salt));
    if (!safeEqual(hash, user.hash))
      return json({ error: "Incorrect username or password." }, 401);
    const session = await createChatSession(env, user.name || name);
    return json({ token: session, name: user.name || name });
  }

  if (route === "logout") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    if (token) await env.LUNAR_SERVERS.delete("chat:sess:" + token);
    return json({ ok: true });
  }

  if (route === "me") {
    const session = await readChatSession(env, token);
    if (!session) return json({ error: "Not signed in." }, 401);
    const { meta, changed } = await ensureChatMeta(env);
    const memberChanged = ensureChatMember(meta, session.name);
    if (changed || memberChanged) await saveChatMeta(env, meta);
    return json({ name: session.name, role: chatRole(meta, session.name) });
  }

  if (route === "servers") {
    const session = await readChatSession(env, token);
    if (!session) return json({ error: "Sign in to use Study Chat." }, 401);
    const { meta, changed } = await ensureChatMeta(env);
    let dirty = changed;
    if (ensureChatMember(meta, session.name)) dirty = true;
    if (request.method === "GET") {
      if (dirty) await saveChatMeta(env, meta);
      return json(chatServerState(meta, session.name));
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const me = session.name,
      myRole = chatRole(meta, me),
      myRank = CHAT_ROLE_RANK[myRole] || 1,
      action = String(body.action || "");
    if (action === "create-server") {
      const name = cleanText(body.name, 40).trim();
      if (name.length < 2) return json({ error: "Server name must be at least 2 characters." }, 400);
      const server = {
        id: "s-" + randomHex(5),
        name,
        owner: me,
        createdAt: Date.now(),
        channels: [
          {
            id: "c-" + randomHex(6),
            name: "general",
            category: "Text",
            topic: "Server chat",
            createdBy: me,
            createdAt: Date.now(),
          },
        ],
      };
      meta.servers.push(server);
      await saveChatMeta(env, meta);
      return json({ ...chatServerState(meta, me), server, channel: server.channels[0] });
    }
    if (action === "create-channel") {
      const server = meta.servers.find((item) => item.id === String(body.serverId || ""));
      if (!server) return json({ error: "Server not found." }, 404);
      const name = chatChannelSlug(body.name);
      if (!/^[a-z0-9_-]{2,24}$/.test(name))
        return json({ error: "Channel name must be 2-24 letters, numbers, - or _." }, 400);
      if ((server.channels || []).some((item) => item.name.toLowerCase() === name))
        return json({ error: "That channel already exists in this server." }, 409);
      const channel = {
        id: "c-" + randomHex(6),
        name,
        category: cleanText(body.category, 24) || "Text",
        topic: cleanText(body.topic, 120) || "New channel",
        createdBy: me,
        createdAt: Date.now(),
      };
      server.channels = Array.isArray(server.channels) ? server.channels : [];
      server.channels.push(channel);
      await saveChatMeta(env, meta);
      return json({ ...chatServerState(meta, me), server, channel });
    }
    if (action === "delete-channel") {
      const server = meta.servers.find((item) => item.id === String(body.serverId || ""));
      const channel = server?.channels?.find((item) => item.id === String(body.channelId || ""));
      if (!server || !channel) return json({ error: "Channel not found." }, 404);
      const allowed =
        myRank >= 2 || server.owner === me || channel.createdBy === me;
      if (!allowed) return json({ error: "Only moderators or the server owner can delete channels." }, 403);
      if (channel.locked || server.channels.length <= 1)
        return json({ error: "That channel cannot be deleted." }, 400);
      server.channels = server.channels.filter((item) => item.id !== channel.id);
      await env.LUNAR_SERVERS.delete("chat:msgs:" + channel.id);
      await saveChatMeta(env, meta);
      return json(chatServerState(meta, me));
    }
    if (action === "delete-server") {
      const server = meta.servers.find((item) => item.id === String(body.serverId || ""));
      if (!server) return json({ error: "Server not found." }, 404);
      if (server.locked || server.id === "study-hub")
        return json({ error: "The main Study Hub server cannot be deleted." }, 400);
      const allowed = myRank >= 3 || server.owner === me;
      if (!allowed) return json({ error: "Only admins or the server owner can delete servers." }, 403);
      for (const channel of server.channels || [])
        await env.LUNAR_SERVERS.delete("chat:msgs:" + channel.id);
      meta.servers = meta.servers.filter((item) => item.id !== server.id);
      await saveChatMeta(env, meta);
      return json(chatServerState(meta, me));
    }
    if (action === "set-role") {
      if (myRank < 3) return json({ error: "Only admins or the owner can change roles." }, 403);
      const target = validChatName(body.name);
      const nextRole = String(body.role || "").toLowerCase();
      if (!target || !["member", "moderator", "admin"].includes(nextRole))
        return json({ error: "Choose a valid role." }, 400);
      if (target.toLowerCase() === me.toLowerCase())
        return json({ error: "You cannot change your own role." }, 400);
      if (nextRole === "admin" && myRank < 4)
        return json({ error: "Only the owner can assign admin." }, 403);
      const existingRole = chatRole(meta, target);
      if (existingRole === "owner") return json({ error: "The owner role cannot be changed." }, 403);
      const targetKey = target.toLowerCase();
      const known =
        meta.members[targetKey] || (await env.LUNAR_SERVERS.get(chatUserKey(target)));
      if (!known) return json({ error: "That member does not exist." }, 404);
      if (nextRole === "member") delete meta.roles[targetKey];
      else meta.roles[targetKey] = nextRole;
      await saveChatMeta(env, meta);
      return json(chatServerState(meta, me));
    }
    return json({ error: "Unknown server action." }, 400);
  }

  if (route === "profile") {
    const session = await readChatSession(env, token);
    if (!session) return json({ error: "Sign in to sync your LUNAR account." }, 401);
    const prefsKey = "account:prefs:" + session.name.toLowerCase();
    if (request.method === "GET") {
      const saved = await env.LUNAR_SERVERS.get(prefsKey, "json");
      return json({ name: session.name, prefs: saved?.prefs || null, updatedAt: saved?.updatedAt || 0 });
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const prefs = body.prefs;
    if (!prefs || typeof prefs !== "object" || Array.isArray(prefs))
      return json({ error: "Send a preferences object." }, 400);
    let serialized;
    try {
      serialized = JSON.stringify(prefs);
    } catch {
      return json({ error: "Preferences could not be encoded." }, 400);
    }
    if (serialized.length > 1_500_000)
      return json({ error: "Preferences are too large to sync. Remove a large wallpaper or logo." }, 413);
    const updatedAt = Date.now();
    await env.LUNAR_SERVERS.put(prefsKey, JSON.stringify({ prefs, updatedAt }));
    return json({ ok: true, updatedAt });
  }

  if (route === "messages") {
    const session = await readChatSession(env, token);
    if (!session) return json({ error: "Sign in to use Study Chat." }, 401);
    const { meta: chatMeta, changed: metaChanged } = await ensureChatMeta(env);
    if (metaChanged) await saveChatMeta(env, chatMeta);
    if (request.method === "GET") {
      const channel = String(url.searchParams.get("channel") || "general");
      if (!chatChannelInfo(chatMeta, channel)) return json({ error: "Unknown channel." }, 400);
      return json({ channel, messages: await readChatMessages(env, channel) });
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const action = String(body.action || "send");
    const channel = String(body.channel || "general");
    const channelInfo = chatChannelInfo(chatMeta, channel);
    if (!channelInfo) return json({ error: "Unknown channel." }, 400);
    let messages = await readChatMessages(env, channel);

    if (action === "send") {
      const text = cleanText(body.text, 2000).trim();
      if (!text) return json({ error: "Message cannot be empty." }, 400);
      // Coarse per-account flood guard: 15 messages per 15 seconds.
      const limitKey = "chat:rate:" + session.name.toLowerCase();
      const windowData = await env.LUNAR_SERVERS.get(limitKey, "json");
      const now = Date.now();
      const recent = Array.isArray(windowData?.times)
        ? windowData.times.filter((t) => now - t < 15000)
        : [];
      if (recent.length >= 15)
        return json({ error: "You are sending messages too fast. Slow down a little." }, 429);
      recent.push(now);
      await env.LUNAR_SERVERS.put(
        limitKey,
        JSON.stringify({ times: recent }),
        { expirationTtl: 60 },
      );
      const message = {
        id: now.toString(36) + randomHex(4),
        author: session.name,
        text,
        time: now,
      };
      if (body.replyTo && typeof body.replyTo === "object") {
        message.replyTo = {
          id: cleanText(body.replyTo.id, 60),
          author: cleanText(body.replyTo.author, 32),
          text: cleanText(body.replyTo.text, 120),
        };
      }
      messages.push(message);
      await writeChatMessages(env, channel, messages);
      return json({ message }, 201);
    }

    if (action === "react") {
      const id = cleanText(body.id, 80);
      const emoji = cleanText(body.emoji, 12);
      if (!id || !emoji) return json({ error: "Missing reaction target." }, 400);
      const target = messages.find((m) => m.id === id);
      if (!target) return json({ error: "Message not found." }, 404);
      const reactions = { ...(target.reactions || {}) };
      const audience = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
      const index = audience.indexOf(session.name);
      if (index === -1) audience.push(session.name);
      else audience.splice(index, 1);
      if (audience.length) reactions[emoji] = audience;
      else delete reactions[emoji];
      target.reactions = reactions;
      await writeChatMessages(env, channel, messages);
      return json({ message: target });
    }

    if (action === "delete") {
      const id = cleanText(body.id, 80);
      const target = messages.find((m) => m.id === id);
      if (!target) return json({ error: "Message not found." }, 404);
      const role = chatRole(chatMeta, session.name);
      const rank = CHAT_ROLE_RANK[role] || 1;
      const canModerate =
        rank >= 2 || channelInfo.server.owner === session.name;
      if (target.author !== session.name && !canModerate)
        return json({ error: "You can only delete your own messages." }, 403);
      messages = messages.filter((m) => m.id !== id);
      await writeChatMessages(env, channel, messages);
      return json({ ok: true });
    }

    return json({ error: "Unknown chat action." }, 400);
  }

  return json({ error: "Not found." }, 404);
}

/* ---------- Owner key + server-issued access keys (/api/keys/*) ---------- */

const KEY_TIERS = {
  T: {
    label: "Tester",
    perks: ["Tester badge", "Early access tools", "Extended relay diagnostics"],
  },
  B: {
    label: "Builder",
    perks: ["Everything in Tester", "Mirror kit batch export", "Unlimited saved host pool"],
  },
  O: {
    label: "Operator",
    perks: ["Everything in Builder", "Community server moderation tools", "Key batch generator"],
  },
};
const OWNER_KEY_HASH_KEY = "owner:keyhash";
const OWNER_SESSION_KEY = "owner:session";

async function sha256HexText(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function normalizeAccessKey(value) {
  return String(value || "").trim().replace(/\s+/g, "").toUpperCase();
}

async function readOwnerSession(env, token) {
  if (!token || typeof token !== "string" || token.length > 300) return null;
  const saved = await env.LUNAR_SERVERS.get(OWNER_SESSION_KEY, "json");
  if (!saved?.tokenHash) return null;
  const hash = await sha256HexText(token);
  return safeEqual(hash, saved.tokenHash) ? saved : null;
}

function keyExpiry(days, now = Date.now()) {
  const cleanDays = Math.max(1, Math.min(3650, Math.floor(Number(days) || 30)));
  return { days: cleanDays, expiresAt: now + cleanDays * 86400000 };
}

async function handleKeys(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (!env?.LUNAR_SERVERS) return json({ error: "Key storage is not configured." }, 503);
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/keys\/?/, "");
  let body = {};
  if (request.method === "POST") {
    try {
      body = await request.json();
    } catch {
      return json({ error: "Send a JSON body." }, 400);
    }
  }
  const token = body.token || url.searchParams.get("token") || "";

  if (route === "verify") {
    const key = normalizeAccessKey(body.key || url.searchParams.get("key"));
    if (!key) return json({ valid: false, reason: "Enter an access key." }, 400);
    const saved = await env.LUNAR_SERVERS.get("issued:key:" + key, "json");
    if (!saved || !KEY_TIERS[saved.tier]) {
      return json({ valid: false, reason: "Unknown or revoked access key." });
    }
    const now = Date.now();
    if (!Number.isFinite(saved.expiresAt) || saved.expiresAt <= now) {
      return json({ valid: false, reason: "This key has expired.", tier: saved.tier, expiresAt: saved.expiresAt });
    }
    const tier = KEY_TIERS[saved.tier];
    return json({
      valid: true,
      key,
      tier: saved.tier,
      tierLabel: tier.label,
      perks: tier.perks,
      expiresAt: saved.expiresAt,
      daysLeft: Math.max(0, Math.ceil((saved.expiresAt - now) / 86400000)),
    });
  }

  if (route === "owner") {
    const owner = await readOwnerSession(env, token);
    if (!owner) return json({ error: "Owner key not redeemed." }, 401);
    return json({ owner: true, name: owner.name || "Owner" });
  }

  if (route === "redeem") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const key = normalizeAccessKey(body.key);
    if (!key) return json({ error: "Enter the owner key." }, 400);
    const ownerHash = await env.LUNAR_SERVERS.get(OWNER_KEY_HASH_KEY);
    const submittedHash = await sha256HexText(key);
    if (!ownerHash || !safeEqual(submittedHash, String(ownerHash).trim().toLowerCase())) {
      return json({ error: "That owner key is not valid." }, 403);
    }
    const chatSession = body.accountToken ? await readChatSession(env, body.accountToken) : null;
    const name = chatSession?.name || "";
    const ownerToken = bytesToB64Url(crypto.getRandomValues(new Uint8Array(32)));
    await env.LUNAR_SERVERS.put(
      OWNER_SESSION_KEY,
      JSON.stringify({
        tokenHash: await sha256HexText(ownerToken),
        name,
        createdAt: Date.now(),
      }),
    );
    if (name) {
      const { meta } = await ensureChatMeta(env);
      for (const [memberKey, role] of Object.entries(meta.roles)) {
        if (role === "owner") delete meta.roles[memberKey];
      }
      meta.roles[name.toLowerCase()] = "owner";
      ensureChatMember(meta, name);
      await saveChatMeta(env, meta);
    }
    return json({
      ownerToken,
      name: name || "Owner",
      message: "Owner key redeemed. Key generation unlocked.",
    });
  }

  if (route === "generate") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const owner = await readOwnerSession(env, token);
    if (!owner) return json({ error: "Redeem the owner key first. Only the owner can generate keys." }, 403);
    const tierId = String(body.tier || "T").toUpperCase();
    if (!KEY_TIERS[tierId]) return json({ error: "Unknown tier." }, 400);
    const { days, expiresAt } = keyExpiry(body.days);
    const count = Math.max(1, Math.min(50, Math.floor(Number(body.count) || 1)));
    const keys = [];
    const now = Date.now();
    for (let i = 0; i < count; i++) {
      const raw = randomHex(12).toUpperCase();
      const key = `STUDY-${tierId}-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20, 24)}`;
      await env.LUNAR_SERVERS.put(
        "issued:key:" + key,
        JSON.stringify({
          tier: tierId,
          label: KEY_TIERS[tierId].label,
          days,
          createdAt: now,
          expiresAt,
          issuedBy: owner.name || "owner",
        }),
      );
      keys.push(key);
    }
    return json({ keys, tier: tierId, tierLabel: KEY_TIERS[tierId].label, days, expiresAt });
  }

  return json({ error: "Not found." }, 404);
}

/* ---------- Temporary image host for the AI assistant (/api/ai/*) ---------- */

async function handleAI(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  if (url.pathname === "/api/ai/image" || url.pathname.startsWith("/api/ai/image/")) {
    const id = url.pathname.split("/").filter(Boolean).pop();
    if (!/^[a-f0-9]{8,40}$/.test(id || "")) return json({ error: "Invalid image id." }, 400);
    if (!env?.LUNAR_SERVERS) return json({ error: "Image storage unavailable." }, 503);
    const data = await env.LUNAR_SERVERS.get("ai:img:" + id, "json");
    if (!data?.data || !data?.type) return json({ error: "Image expired." }, 404);
    return new Response(base64ToBytes(data.data), {
      headers: {
        "content-type": data.type,
        "cache-control": "public, max-age=1800",
        "access-control-allow-origin": "*",
      },
    });
  }
  if (url.pathname === "/api/ai/chat") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Send a JSON body." }, 400);
    }
    const prompt = cleanText(body.prompt, 8000);
    if (!prompt) return json({ error: "Enter a message." }, 400);
    const imageUrls = Array.isArray(body.imageUrls)
      ? body.imageUrls
          .filter((value) => /^https:\/\//i.test(String(value || "")))
          .slice(0, 4)
      : [];
    const providers = [
      {
        name: "Free AI",
        url: "https://api.apiaifree.com/v1/chat/completions",
        model: "free-ai",
        vision: true,
      },
      {
        name: "Free AI 2",
        url: "https://api.apillmfree.com/v1/chat/completions",
        model: "free-ai",
        vision: true,
      },
      {
        name: "Free LLM",
        url: "https://flm.stonech.at/v1/chat/completions",
        model: "auto",
        vision: false,
      },
      {
        name: "Free AI 3",
        url: "https://www.grexlabs.in/api/v1/chat/completions",
        model: "auto:free",
        vision: false,
      },
    ];
    for (const item of providers) {
      if (imageUrls.length && !item.vision) continue;
      const content = imageUrls.length
        ? [
            { type: "text", text: prompt },
            ...imageUrls.map((src) => ({ type: "image_url", image_url: { url: src } })),
          ]
        : prompt;
      try {
        const response = await fetch(item.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
            "user-agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
          },
          body: JSON.stringify({
            model: item.model,
            messages: [{ role: "user", content }],
          }),
          signal: AbortSignal.timeout(35000),
        });
        if (!response.ok) continue;
        const data = await response.json().catch(() => ({}));
        let text = data?.choices?.[0]?.message?.content;
        if (Array.isArray(text))
          text = text.map((part) => part?.text || "").join("");
        text = cleanText(text, 12000);
        if (text) return json({ text, provider: item.name });
      } catch {}
    }
    return json({ error: "Free AI is busy right now. Try again in a second." }, 502);
  }
  if (url.pathname === "/api/ai/upload") {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    if (!env?.LUNAR_SERVERS) return json({ error: "Image storage unavailable." }, 503);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Send a JSON body." }, 400);
    }
    const match = String(body.dataUrl || "").match(
      /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i,
    );
    if (!match) return json({ error: "Upload a PNG, JPG, WEBP or GIF image." }, 400);
    let base64 = match[2].replace(/\s+/g, "");
    if (base64.length > 6_000_000) return json({ error: "Image is too large (max ~4.5 MB)." }, 413);
    const id = randomHex(12);
    const type = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
    await env.LUNAR_SERVERS.put(
      "ai:img:" + id,
      JSON.stringify({ type, data: base64, createdAt: Date.now() }),
      { expirationTtl: 3600 },
    );
    return json({ id, url: url.origin + "/api/ai/image/" + id, expiresIn: 3600 }, 201);
  }
  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request, env) {
    let url = new URL(request.url);
    if (url.pathname === "/__lunar/health") return healthResponse();
    if (
      url.pathname === "/api/eagler" ||
      url.pathname.startsWith("/api/eagler/") ||
      url.pathname === "/assets/offline" ||
      url.pathname.startsWith("/assets/offline/")
    )
      return handleEagler(request);
    if (url.pathname === "/api/media" || url.pathname.startsWith("/api/media/"))
      return handleMediaApi(request, env, url);
    if (url.pathname === "/api/lesson")
      return handleLessonCreate(request, env, url);
    if (url.pathname === "/api/servers" || url.pathname === "/api/servers/")
      return handleServers(request, env);
    if (url.pathname === "/api/ai" || url.pathname.startsWith("/api/ai/"))
      return handleAI(request, env);
    if (url.pathname === "/api/game") return handleGame(request, env);
    if (
      url.pathname === "/api/chat/health" ||
      url.pathname.startsWith("/api/chat/") ||
      url.pathname.startsWith("/api/account/")
    )
      return handleChat(request, env);
    if (url.pathname === "/api/kahoot/session") return handleKahootSession(request);
    if (url.pathname === "/api/kahoot/ws") return handleKahootSocket(request);
    if (url.pathname.startsWith("/api/keys/")) return handleKeys(request, env);
    if (isRelayPath(url.pathname))
      return handleProxy(request, {
        proxyPath: "/assets/app.js",
        // Always serve proxied documents inside an opaque-origin sandbox.
        // Same-origin proxied frames would let page filter extensions read
        // and hook their DOM/canvas, so allowSameOrigin stays off.
        allowSameOrigin: false,
        cloakDocuments: true,
        env,
      });
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Geography Notes | Study Resources</title>
<style>body{margin:0;font:16px/1.6 system-ui,sans-serif;background:#f4f6f2;color:#173024}
header{padding:18px 28px;background:#fff;border-bottom:1px solid #e1e8e1;font-weight:700}
main{max-width:720px;margin:60px auto;padding:0 24px}h1{letter-spacing:-.5px}
input{width:100%;padding:12px 14px;border:1px solid #c9d9cc;border-radius:10px;font:inherit}</style></head>
<body><header>Geography Notes</header><main><h1>Study guides, quizzes and map skills</h1>
<p>Free geography revision notes for students and teachers.</p>
<input placeholder="Search topics, capitals, rivers, case studies..." aria-label="Search"></main></body></html>`,
        {
          status: 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
          },
        },
      );
    }
    return new Response(
      "Not found.",
      {
        status: 404,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      },
    );
  },
};
