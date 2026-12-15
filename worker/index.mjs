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

export default {
  async fetch(request, env) {
    let url = new URL(request.url);
    if (url.pathname === "/__lunar/health") return healthResponse();
    if (url.pathname === "/api/servers" || url.pathname === "/api/servers/")
      return handleServers(request, env);
    if (isRelayPath(url.pathname))
      return handleProxy(request, {
        proxyPath: "/api/proxy",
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
