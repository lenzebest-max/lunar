import { healthResponse, handleProxy, isRelayPath } from "../proxy-fetch.mjs";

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
        Accept: "*/*",
        "Accept-Language": "en-US,en;q=0.8",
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
  const headers = new Headers();
  for (const name of [
    "upgrade",
    "connection",
    "sec-websocket-key",
    "sec-websocket-version",
    "sec-websocket-extensions",
    "sec-websocket-protocol",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("Origin", "https://kahoot.it");
  headers.set("Referer", "https://kahoot.it/");
  headers.set("User-Agent", CHROME_UA);
  try {
    return await fetch(`https://kahoot.it/cometd/${pin}/${token}`, {
      method: "GET",
      headers,
      redirect: "manual",
    });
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
    if (url.pathname === "/api/servers" || url.pathname === "/api/servers/")
      return handleServers(request, env);
    if (url.pathname === "/api/game") return handleGame(request, env);
    if (url.pathname === "/api/kahoot/session") return handleKahootSession(request);
    if (url.pathname === "/api/kahoot/ws") return handleKahootSocket(request);
    if (isRelayPath(url.pathname))
      return handleProxy(request, {
        proxyPath: "/assets/app.js",
        // The Worker runs on its own workers.dev origin, separate from the
        // LUNAR site, so same-origin lets proxied apps run without exposing
        // LUNAR's localStorage.
        allowSameOrigin: true,
      });
    return new Response(
      "LUNAR relay. Use /api/proxy?url=https%3A%2F%2Fexample.com or /api/servers",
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
