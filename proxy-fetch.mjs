// Shared relay implementation for Node, Cloudflare Workers and Netlify.
// The relay fetches a destination, rewrites HTML/CSS references through
// /api/proxy and returns a sandboxed response. It is intentionally a
// best-effort renderer, not a browser engine.

const MAX_TEXT = 8 * 1024 * 1024;
const MAX_BODY = 2 * 1024 * 1024;
const MAX_REDIRECTS = 6;
const SAFE_REQUEST_HEADERS = new Set([
  "accept",
  "accept-language",
  "content-type",
  "range",
  "if-match",
  "if-none-match",
  "if-modified-since",
  "if-unmodified-since",
  "cache-control",
]);

export class RelayError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function isPrivateIp(value) {
  let ip = String(value || "").replace(/^\[|\]$/g, "").trim();
  if (!ip) return true;
  if (ip.includes(":")) {
    let low = ip.toLowerCase();
    if (low.startsWith("::ffff:")) {
      let tail = low.slice(7);
      if (tail.includes(".")) return isPrivateIp(tail);
      let pair = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (pair) {
        let hi = Number.parseInt(pair[1], 16),
          lo = Number.parseInt(pair[2], 16);
        return isPrivateIp(
          [hi >> 8, hi & 255, lo >> 8, lo & 255].join("."),
        );
      }
      return true;
    }
    if (low.startsWith("::")) return true;
    return (
      low.startsWith("fc") ||
      low.startsWith("fd") ||
      low.startsWith("fe80") ||
      low.startsWith("ff")
    );
  }
  let parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return false;
  let [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || b === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 203 && b === 0)
  );
}

function decodeBase64Url(value) {
  let s = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  let binary = atob(s),
    bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function decodeHex(value) {
  let s = String(value || "");
  if (s.length % 2) throw new RelayError("Invalid hex destination.", 400);
  let bytes = new Uint8Array(s.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    let n = Number.parseInt(s.slice(i * 2, i * 2 + 2), 16);
    if (!Number.isFinite(n)) throw new RelayError("Invalid hex destination.", 400);
    bytes[i] = n;
  }
  return new TextDecoder().decode(bytes);
}

function blockedHost(host) {
  let h = String(host || "").toLowerCase().replace(/\.$/, "");
  return (
    !h ||
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    (!h.includes(".") && !h.includes(":")) ||
    isPrivateIp(h)
  );
}

export function targetFromRequest(requestUrl) {
  let url = new URL(requestUrl),
    raw =
      url.searchParams.get("url") ||
      url.searchParams.get("u") ||
      url.searchParams.get("q");
  if (!raw && url.searchParams.get("b64")) raw = decodeBase64Url(url.searchParams.get("b64"));
  if (!raw && url.searchParams.get("hex")) raw = decodeHex(url.searchParams.get("hex"));
  if (!raw) throw new RelayError("Missing destination URL.", 400);
  let target;
  try {
    target = new URL(raw);
  } catch {
    throw new RelayError("Invalid destination URL.", 400);
  }
  if (!/^https?:$/.test(target.protocol))
    throw new RelayError("Only HTTP and HTTPS destinations are supported.", 400);
  if (target.username || target.password)
    throw new RelayError("Credentials in the destination are not allowed.", 400);
  if (blockedHost(target.hostname))
    throw new RelayError("That destination is not allowed.", 400);
  return target;
}

function decodeEntities(value) {
  return String(value)
    .replace(/&amp;/gi, "&")
    .replace(/&#38;/g, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

function proxyFor(value, base, proxyPath) {
  if (!value || /^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(value.trim()))
    return null;
  try {
    let u = new URL(decodeEntities(value.trim()), base);
    if (!/^https?:$/.test(u.protocol)) return null;
    return proxyPath + "?url=" + encodeURIComponent(u.href);
  } catch {
    return null;
  }
}

export function rewriteCss(css, base, proxyPath = "/api/proxy") {
  let text = String(css);
  text = text.replace(
    /url\(\s*(['"]?)([^)'"\s][^)'"\r\n]*?)\1\s*\)/gi,
    (all, quote, value) => {
      let next = proxyFor(value, base, proxyPath);
      return next ? "url(" + quote + next + quote + ")" : all;
    },
  );
  text = text.replace(
    /(@import\s+)(['"])([^'"]+)\2/gi,
    (all, prefix, quote, value) => {
      let next = proxyFor(value, base, proxyPath);
      return next ? prefix + quote + next + quote : all;
    },
  );
  return text;
}

function rewriteSrcset(value, base, proxyPath) {
  return String(value)
    .split(",")
    .map((part) => {
      let bits = part.trim().split(/\s+/),
        first = bits.shift(),
        next = proxyFor(first, base, proxyPath);
      return next ? [next, ...bits].join(" ") : [first, ...bits].join(" ");
    })
    .join(", ");
}

function shim(base, proxyPath) {
  return (
    "<script data-lunar-relay>(function(){try{" +
    "var B=" +
    JSON.stringify(base) +
    ",P=" +
    JSON.stringify(proxyPath) +
    ";" +
    "function r(u){try{var x=new URL(String(u),B);return /^https?:$/.test(x.protocol)?P+'?url='+encodeURIComponent(x.href):u}catch(e){return u}}" +
    "var f=window.fetch;if(f)window.fetch=function(i,o){try{if(typeof i==='string')i=r(i);else if(i&&i.url)i=new Request(r(i.url),i)}catch(e){}return f.call(this,i,o)};" +
    "var x=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){try{arguments[1]=r(u)}catch(e){}return x.apply(this,arguments)};" +
    "var o=window.open;window.open=function(u){try{u=r(u)}catch(e){}return o.call(window,u)};" +
    "}catch(e){}})();</script>"
  );
}

export function rewriteHtml(html, base, proxyPath = "/api/proxy") {
  let text = String(html);
  text = text.replace(/<base\b[^>]*>/gi, "");
  // Rewritten scripts and styles no longer match upstream SRI hashes.
  text = text.replace(/<[a-z][^<>]*>/gi, (tag) =>
    tag.replace(
      /\s(?:integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/gi,
      "",
    ),
  );
  text = text.replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi,
    "",
  );
  text = text.replace(
    /\b(src|href|action|poster|formaction|data-src|data-href)\s*=\s*(["'])(.*?)\2/gi,
    (all, attr, quote, value) => {
      let next = proxyFor(value, base, proxyPath);
      return next ? attr + "=" + quote + next + quote : all;
    },
  );
  // HTML also allows unquoted paths, e.g. <script src=/s.js>.
  text = text.replace(/<[a-z][^<>]*>/gi, (tag) =>
    tag.replace(
      /"[^"]*"|'[^']*'|\s(src|href|action|poster|formaction|data-src|data-href)\s*=\s*([^\s"'<>]+)/gi,
      (all, attr, value) => {
        if (!attr) return all;
        let next = proxyFor(value, base, proxyPath);
        return next ? " " + attr + '="' + next + '"' : all;
      },
    ),
  );
  text = text.replace(
    /\bsrcset\s*=\s*(["'])(.*?)\1/gi,
    (all, quote, value) =>
      "srcset=" + quote + rewriteSrcset(value, base, proxyPath) + quote,
  );
  text = text.replace(
    /style\s*=\s*(["'])(.*?)\1/gi,
    (all, quote, value) =>
      "style=" + quote + rewriteCss(value, base, proxyPath) + quote,
  );
  text = text.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (all, css) => all.replace(css, rewriteCss(css, base, proxyPath)),
  );
  text = text.replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi,
    (tag) =>
      tag.replace(
        /content\s*=\s*(["'])(.*?)\1/i,
        (all, quote, value) =>
          "content=" +
          quote +
          value.replace(/url\s*=\s*([^;]+)/i, (m, url) => {
            let next = proxyFor(url.trim(), base, proxyPath);
            return "url=" + (next || url.trim());
          }) +
          quote,
      ),
  );
  let insert = shim(base, proxyPath);
  if (/<head\b[^>]*>/i.test(text))
    text = text.replace(/<head\b[^>]*>/i, (tag) => tag + insert);
  else text = insert + text;
  return text;
}

function textResponse(message, status, extra = {}) {
  return new Response(message, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": "no-store",
      ...extra,
    },
  });
}

export function healthResponse() {
  return new Response(
    JSON.stringify({
      ok: true,
      service: "lunar-relay",
      version: 3,
      time: Date.now(),
    }),
    {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "access-control-allow-origin": "*",
        "cache-control": "no-store",
      },
    },
  );
}

function corsPreflight() {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers": "content-type,range,accept,accept-language",
      "access-control-max-age": "86400",
    },
  });
}

async function readText(response) {
  let length = Number(response.headers.get("content-length") || 0);
  if (length > MAX_TEXT) throw new RelayError("Remote response is too large.", 502);
  let text = await response.text();
  if (text.length > MAX_TEXT) throw new RelayError("Remote response is too large.", 502);
  return text;
}

function responseHeaders(upstream, options = {}) {
  let headers = new Headers(),
    type = upstream.headers.get("content-type") || "application/octet-stream";
  for (let name of [
    "content-type",
    "content-range",
    "accept-ranges",
    "last-modified",
    "etag",
  ]) {
    let value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("access-control-allow-origin", "*");
  headers.set(
    "access-control-expose-headers",
    "content-length,content-range,accept-ranges",
  );
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-lunar-relay", "1");
  // Cross-origin relay deployments (such as the Lunar Worker) may opt into
  // allow-same-origin so modern sites can use storage and render scripts.
  // Same-origin deployments keep the opaque-origin sandbox so proxied pages
  // cannot read LUNAR's own storage.
  headers.set(
    "content-security-policy",
    "sandbox allow-scripts allow-forms allow-pointer-lock allow-popups allow-downloads allow-modals" +
      (options.allowSameOrigin
        ? " allow-same-origin allow-popups-to-escape-sandbox"
        : ""),
  );
  return headers;
}

export async function handleProxy(request, options = {}) {
  let { validateDns, proxyPath, fetchImpl = fetch } = options;
  let requestUrl = new URL(request.url),
    path = proxyPath || requestUrl.pathname || "/api/proxy";
  if (request.method === "OPTIONS") return corsPreflight();
  if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(request.method))
    return textResponse("Method not allowed.", 405);
  let target;
  try {
    target = targetFromRequest(request.url);
  } catch (error) {
    return textResponse(error.message, error.status || 400);
  }
  let method = request.method,
    body = null;
  if (!["GET", "HEAD"].includes(method)) {
    let buffer = await request.arrayBuffer();
    if (buffer.byteLength > MAX_BODY)
      return textResponse("Request body is too large.", 413);
    if (buffer.byteLength) body = buffer;
  }
  let headers = new Headers();
  for (let [name, value] of request.headers) {
    if (SAFE_REQUEST_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  }
  headers.set(
    "user-agent",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  );
  headers.set("accept-encoding", "identity");
  let current = target,
    upstream = null;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (validateDns) await validateDns(current.hostname);
      upstream = await fetchImpl(current, {
        method,
        headers,
        body,
        redirect: "manual",
      });
      let status = upstream.status,
        location = upstream.headers.get("location");
      if (![301, 302, 303, 307, 308].includes(status) || !location) break;
      if (hop === MAX_REDIRECTS)
        return textResponse("Too many upstream redirects.", 502);
      current = new URL(location, current);
      if (!/^https?:$/.test(current.protocol) || blockedHost(current.hostname))
        return textResponse("Redirect destination is not allowed.", 400);
      if ([301, 302, 303].includes(status)) {
        method = "GET";
        body = null;
      }
    }
  } catch (error) {
    if (error instanceof RelayError)
      return textResponse(error.message, error.status || 502);
    return textResponse("Remote site could not be loaded.", 502);
  }
  if (!upstream) return textResponse("Remote site could not be loaded.", 502);
  let headersOut = responseHeaders(upstream, options),
    type = upstream.headers.get("content-type") || "";
  try {
    if (method !== "HEAD" && /text\/html|application\/xhtml\+xml/i.test(type)) {
      let html = await readText(upstream);
      return new Response(rewriteHtml(html, current.href, path), {
        status: upstream.status,
        headers: headersOut,
      });
    }
    if (method !== "HEAD" && /text\/css/i.test(type)) {
      let css = await readText(upstream);
      return new Response(rewriteCss(css, current.href, path), {
        status: upstream.status,
        headers: headersOut,
      });
    }
  } catch (error) {
    return textResponse(error.message || "Remote response failed.", 502);
  }
  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: headersOut,
  });
}
