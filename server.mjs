// Self-hosted LUNAR relay and static server.
// Run `npm run build` first, then `npm start` (or `node server.mjs`).
import http from "node:http";
import path from "node:path";
import { readFile, stat } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import {
  healthResponse,
  handleProxy,
  isPrivateIp,
  isRelayPath,
  RelayError,
} from "./proxy-fetch.mjs";

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = path.resolve(process.env.LUNAR_ROOT || "dist");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

async function validateDns(host) {
  if (isPrivateIp(host)) throw new RelayError("Blocked destination.", 400);
  let addresses = await lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((item) => isPrivateIp(item.address)))
    throw new RelayError("Blocked destination.", 400);
}

async function readBody(request) {
  let chunks = [];
  for await (let chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function toRequest(request) {
  let url = new URL(request.url, "http://" + (request.headers.host || "localhost")),
    headers = new Headers();
  for (let [name, value] of Object.entries(request.headers)) {
    if (value != null) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  let body =
    ["GET", "HEAD"].includes(request.method) || !request.headers["content-length"]
      ? undefined
      : await readBody(request);
  return new Request(url, {
    method: request.method,
    headers,
    body: body?.length ? body : undefined,
  });
}

async function send(response, result) {
  let headers = Object.fromEntries(result.headers.entries());
  response.writeHead(result.status, headers);
  if (!result.body || result.status === 204 || result.status === 304) {
    response.end();
    return;
  }
  response.end(Buffer.from(await result.arrayBuffer()));
}

function text(response, status, message) {
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "access-control-allow-origin": "*",
    "cache-control": "no-store",
  });
  response.end(message);
}

async function serveStatic(request, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://x").pathname);
  } catch {
    return text(response, 400, "Bad request.");
  }
  let target = path.resolve(ROOT, "." + pathname);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep))
    return text(response, 403, "Forbidden.");
  let info = null;
  try {
    info = await stat(target);
  } catch {}
  if (!info || info.isDirectory()) {
    target = path.join(target, "index.html");
    try {
      info = await stat(target);
    } catch {}
  }
  if (!info || !info.isFile()) {
    if (!path.extname(pathname)) {
      target = path.join(ROOT, "index.html");
      try {
        info = await stat(target);
      } catch {}
    }
    if (!info || !info.isFile()) return text(response, 404, "Not found.");
  }
  let type = TYPES[path.extname(target).toLowerCase()] || "application/octet-stream";
  if (type.startsWith("text/html")) {
    let html = await readFile(target, "utf8");
    // Tell the client where its relay lives without a boot-time request.
    html = html.replace(
      /<head[^>]*>/i,
      (tag) =>
        tag +
        '<meta name="lunar-relay" content="/api/proxy?url={url}" />',
    );
    response.writeHead(200, {
      "content-type": type,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    });
    response.end(html);
    return;
  }
  response.writeHead(200, {
    "content-type": type,
    "content-length": info.size,
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  response.end(await readFile(target));
}

const server = http.createServer(async (request, response) => {
  let pathname = "/";
  try {
    pathname = new URL(request.url, "http://x").pathname;
  } catch {}
  try {
    if (pathname === "/__lunar/health") return await send(response, healthResponse());
    if (isRelayPath(pathname))
      return await send(
        response,
        await handleProxy(await toRequest(request), {
          validateDns,
          proxyPath: "/api/proxy",
        }),
      );
    if (!["GET", "HEAD"].includes(request.method))
      return text(response, 405, "Method not allowed.");
    return await serveStatic(request, response);
  } catch (error) {
    console.error(pathname, error);
    if (!response.headersSent) text(response, 500, "Relay error.");
    else response.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log("LUNAR relay listening on http://" + HOST + ":" + PORT);
  console.log("Serving " + ROOT);
});
