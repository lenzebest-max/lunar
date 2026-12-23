// Shared relay implementation for Node, Cloudflare Workers and Netlify.
// The relay fetches a destination, rewrites HTML/CSS references through the
// relay and returns a sandboxed response. It is intentionally a best-effort
// renderer, not a browser engine.

import { cleanTrackers } from "./trackers.mjs";

const MAX_TEXT = 8 * 1024 * 1024;
const MAX_BODY = 2 * 1024 * 1024;
const MAX_REDIRECTS = 8;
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
const TARGET_PARAMS = [
  "url",
  "u",
  "q",
  "target",
  "dest",
  "destination",
  "quest",
  "uri",
  "src",
  "link",
  "to",
  "fetch",
];
const ENCODED_PARAMS = ["b64", "base64", "b64url", "hex"];
const RELAY_PATH = /^\/(?:__lunar\/|api\/)?(?:proxy|raw|fetch|cors)(?:\/(.*))?$/;
const BLOCKED_STATUS = new Set([403, 407, 429, 451, 503, 520, 521, 522, 523, 524, 525, 527]);
const BLOCKED_HTML =
  /<title>\s*(?:just a moment|attention required|access denied|error 403|403 forbidden|429 too many|503 service|ddos-guard|checking your browser)|cf-chl|cf-browser-verification|challenge-platform|verify you are human|enable javascript and cookies to continue|checking your browser before accessing|g-recaptcha|h-captcha|cf-turnstile/i;
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const BROWSER_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7";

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
  // Query strings turn "+" into a space, so accept both standard and URL-safe
  // base64 in the same parameter.
  let s = String(value || "")
    .replace(/ /g, "+")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  while (s.length % 4) s += "=";
  let binary;
  try {
    binary = atob(s);
  } catch {
    throw new RelayError("Invalid base64 destination.", 400);
  }
  let bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function decodeHex(value) {
  let s = String(value || "");
  if (!s || s.length % 2 || !/^[0-9a-f]+$/i.test(s))
    throw new RelayError("Invalid hex destination.", 400);
  let bytes = new Uint8Array(s.length / 2);
  for (let i = 0; i < bytes.length; i++)
    bytes[i] = Number.parseInt(s.slice(i * 2, i * 2 + 2), 16);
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

// Camouflaged path-style prefix: looks like a static JS asset directory so
// blocking filters do not key on words like "proxy" in relayed URLs.
export const CLOAK_PREFIX = "/study/notes/";
// Several neutral schoolwork-looking path prefixes are accepted so generated
// links do not all share one repeated URL shape across every mirror.
export const CLOAK_PREFIXES = [
  "/study/notes/",
  "/revision/notes/",
  "/course/notes/",
  "/library/notes/",
  "/class/notes/",
  "/notes/study/",
];
export function cloakPrefixFor(pathname) {
  const p = String(pathname || "");
  for (const prefix of CLOAK_PREFIXES) if (p.startsWith(prefix)) return prefix;
  return "";
}
const LEGACY_CLOAK_PREFIX = "/assets/app.js/g/";

export function isRelayPath(pathname) {
  const p = String(pathname || "");
  return p === "/assets/app.js" || !!cloakPrefixFor(p) || p.startsWith(LEGACY_CLOAK_PREFIX) || RELAY_PATH.test(p);
}

function normalizeTarget(raw) {
  let text = String(raw || "").trim();
  if (!text) return null;
  if (text.startsWith("//")) text = "https:" + text;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    if (/^[\w.-]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(text))
      text = "https://" + text;
    else return null;
  }
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

export function targetFromRequest(requestUrl) {
  let url = new URL(requestUrl),
    raw = "";
  for (let name of TARGET_PARAMS) {
    let value = url.searchParams.get(name);
    if (value) {
      raw = value;
      break;
    }
  }
  if (!raw) {
    for (let name of ENCODED_PARAMS) {
      let value = url.searchParams.get(name);
      if (!value) continue;
      raw = name === "hex" ? decodeHex(value) : decodeBase64Url(value);
      break;
    }
  }
  if (!raw) {
    let path = url.pathname,
      cloakPrefix = cloakPrefixFor(path),
      rest = cloakPrefix
        ? "g/" + path.slice(cloakPrefix.length)
        : path.startsWith(LEGACY_CLOAK_PREFIX)
          ? "g/" + path.slice(LEGACY_CLOAK_PREFIX.length)
          : "";
    if (!rest) {
      let match = path.match(RELAY_PATH);
      rest = match && match[1] ? match[1] : "";
    }
    if (rest) {
      // Cloaked path form: /assets/app.js/g/<b64url(origin)>/<path> (and the
      // legacy /api/proxy/g/ form). The upstream hostname never appears on the
      // wire, while relative URLs still resolve against the real upstream
      // directory. `?` and `#` in the target are carried as %3F / %23.
      if (rest.startsWith("g/")) {
        const slash = rest.indexOf("/", 2),
          token = slash === -1 ? rest.slice(2) : rest.slice(2, slash),
          tail = slash === -1 ? "/" : rest.slice(slash);
        try {
          const origin = decodeBase64Url(token).replace(/\/+$/, "");
          const decodedTail = decodeCloakedTail(tail);
          if (/^https?:\/\//i.test(origin))
            raw = origin + (decodedTail.startsWith("/") ? decodedTail : "/" + decodedTail);
        } catch {}
      }
      if (!raw) {
        let decoded = rest;
        try {
          decoded = decodeURIComponent(rest);
        } catch {}
        if (/^https?:\/\//i.test(decoded)) raw = decoded;
        else if (decoded.startsWith("//")) raw = "https:" + decoded;
        else if (/^[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(decoded))
          raw = "https://" + decoded;
      }
    }
  }
  if (!raw) throw new RelayError("Missing destination URL.", 400);
  let target = normalizeTarget(raw);
  if (!target) throw new RelayError("Invalid destination URL.", 400);
  if (!/^https?:$/.test(target.protocol))
    throw new RelayError("Only HTTP and HTTPS destinations are supported.", 400);
  if (target.username || target.password)
    throw new RelayError("Credentials in the destination are not allowed.", 400);
  if (blockedHost(target.hostname))
    throw new RelayError("That destination is not allowed.", 400);
  return target;
}

/* ---------- Clean "lesson" paths (no base64 in URLs) ---------- */
// A game/frame URL like /study/notes/lesson-abc123def456/index.html maps
// through KV to the real upstream directory, so every URL visible to a page
// scanner looks like a plain study-resource path instead of encoded proxy gibberish.
const LESSON_SLUG = /^(?:lesson|notes)-[a-z0-9]{6,20}$/;
const lessonMemory = new Map();
function lessonCacheGet(slug) {
  const hit = lessonMemory.get(slug);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (hit) lessonMemory.delete(slug);
  return null;
}
function lessonCacheSet(slug, value) {
  if (lessonMemory.size > 1000) lessonMemory.clear();
  lessonMemory.set(slug, { value, expires: Date.now() + 5 * 60 * 1000 });
  return value;
}
export function parseLessonPath(pathname) {
  const prefix = cloakPrefixFor(pathname);
  if (!prefix) return null;
  const rest = String(pathname).slice(prefix.length);
  const slash = rest.indexOf("/");
  const slug = slash === -1 ? rest : rest.slice(0, slash);
  if (!LESSON_SLUG.test(slug)) return null;
  let tail = slash === -1 ? "" : rest.slice(slash + 1);
  try {
    tail = tail
      .split("/")
      .map((segment) => decodeURIComponent(segment))
      .join("/");
  } catch {}
  return { prefix, slug, tail };
}

export async function resolveLessonTarget(pathname, search, env) {
  const parsed = parseLessonPath(pathname);
  if (!parsed) return null;
  if (!env || !env.LUNAR_SERVERS) return null;
  let lesson = lessonCacheGet(parsed.slug);
  if (!lesson) {
    lesson = await env.LUNAR_SERVERS.get("lesson:" + parsed.slug, "json");
    if (!lesson) throw new RelayError("Study link expired. Open the game again.", 404);
    lessonCacheSet(parsed.slug, lesson);
  }
  let target;
  try {
    if (lesson.mode === "dir") {
      target = new URL(parsed.tail || "", lesson.base);
      if (target.origin !== lesson.origin) throw new Error("origin mismatch");
    } else {
      target = new URL("/" + String(parsed.tail || "").replace(/^\/+/, ""), lesson.origin);
    }
    if (search) target = new URL(target.pathname + search, target.origin);
  } catch {
    throw new RelayError("Invalid study path.", 400);
  }
  if (!/^https?:$/.test(target.protocol)) throw new RelayError("Invalid destination.", 400);
  if (blockedHost(target.hostname)) throw new RelayError("That destination is not allowed.", 400);
  return {
    target,
    lesson: {
      slug: lesson.slug || parsed.slug,
      originSlug: lesson.originSlug || "",
      mode: lesson.mode || "origin",
      origin: lesson.origin,
      basePath: lesson.basePath || "",
      base: lesson.base || "",
    },
  };
}

export async function handleLessonCreate(request, env, url) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "cache-control": "no-store",
  };
  const fail = (message, status) => new Response(JSON.stringify({ error: message }), { status, headers });
  try {
    let raw = url.searchParams.get("url") || "";
    if (request.method === "POST") {
      try {
        const body = await request.json();
        if (body && typeof body.url === "string") raw = body.url;
      } catch {}
    }
    const target = normalizeTarget(raw);
    if (!target) return fail("Send ?url=https://...", 400);
    if (!/^https?:$/.test(target.protocol)) return fail("Only HTTP and HTTPS URLs are supported.", 400);
    if (target.username || target.password) return fail("Credentials in URLs are not allowed.", 400);
    if (blockedHost(target.hostname)) return fail("That destination is not allowed.", 400);
    if (!env || !env.LUNAR_SERVERS) return fail("Lesson storage unavailable.", 503);
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 14);
    const slug = "lesson-" + id;
    const originSlug = "notes-" + id;
    const dirPath = target.pathname.endsWith("/")
      ? target.pathname
      : target.pathname.slice(0, target.pathname.lastIndexOf("/") + 1);
    const fileName = target.pathname.slice(dirPath.length);
    const base = new URL(dirPath, target.origin).href;
    const lesson = {
      slug,
      originSlug,
      mode: "dir",
      origin: target.origin,
      base,
      basePath: dirPath,
    };
    const originMap = { slug: originSlug, mode: "origin", origin: target.origin };
    await Promise.all([
      env.LUNAR_SERVERS.put("lesson:" + slug, JSON.stringify(lesson), { expirationTtl: 90 * 24 * 3600 }),
      env.LUNAR_SERVERS.put("lesson:" + originSlug, JSON.stringify(originMap), { expirationTtl: 90 * 24 * 3600 }),
    ]);
    lessonCacheSet(slug, lesson);
    lessonCacheSet(originSlug, originMap);
    const path =
      "/study/notes/" + slug + "/" + fileName + (target.search || "");
    return new Response(
      JSON.stringify({
        path,
        slug,
        originSlug,
        origin: target.origin,
        basePath: dirPath,
      }),
      { status: 200, headers },
    );
  } catch (error) {
    return fail(String(error?.message || error).slice(0, 160), 500);
  }
}

function decodeEntities(value) {
  return String(value)
    .replace(/&amp;/gi, "&")
    .replace(/&#38;/g, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

function encodeBase64Url(text) {
  let bytes = new TextEncoder().encode(String(text)),
    binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Opaque path segments: every upstream directory/file name is base64url
// encoded with a "~" marker, so URL filters keyed on words like "games",
// "proxy" or game titles never see them. Relative links and ../ traversal
// still resolve because the browser only walks the segment list; the relay
// decodes marked segments back into the real upstream path.
function encodeCloakedPath(pathname) {
  return String(pathname || "/")
    .split("/")
    .map((segment) => (segment ? "~" + encodeBase64Url(segment) : ""))
    .join("/");
}

function decodeCloakedSegment(segment) {
  if (!segment.startsWith("~") || segment.length < 2) return segment;
  try {
    const token = segment.slice(1);
    const decoded = decodeBase64Url(token);
    if (decoded && encodeBase64Url(decoded) === token) return decoded;
  } catch {}
  return segment;
}

function decodeCloakedToken(value) {
  if (!value.startsWith("~") || value.length < 2) return value;
  try {
    const token = value.slice(1);
    const decoded = decodeBase64Url(token);
    if (decoded && encodeBase64Url(decoded) === token) return decoded;
  } catch {}
  return value;
}

function decodeCloakedTail(tail) {
  let decoded = tail;
  try {
    decoded = decodeURIComponent(tail);
  } catch {}
  let hash = "";
  const hashAt = decoded.indexOf("#");
  if (hashAt !== -1) {
    hash = decoded.slice(hashAt + 1);
    decoded = decoded.slice(0, hashAt);
  }
  let query = "";
  const queryAt = decoded.indexOf("?");
  if (queryAt !== -1) {
    query = decoded.slice(queryAt + 1);
    decoded = decoded.slice(0, queryAt);
  }
  const pathPart = decoded
    .split("/")
    .map(decodeCloakedSegment)
    .join("/");
  return (
    pathPart +
    (query ? "?" + decodeCloakedToken(query) : "") +
    (hash ? "#" + decodeCloakedToken(hash) : "")
  );
}

function proxierFor(proxyPath, encoded = false) {
  if (typeof proxyPath === "function") return proxyPath;
  let base = String(proxyPath || "/api/proxy");
  return encoded
    ? (href) =>
        base + (base.includes("?") ? "&" : "?") + "b64=" + encodeBase64Url(href)
    : (href) => base + "?url=" + encodeURIComponent(href);
}

function proxyFor(value, base, proxier) {
  if (!value || /^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(value.trim()))
    return null;
  try {
    let u = new URL(decodeEntities(value.trim()), base);
    if (!/^https?:$/.test(u.protocol)) return null;
    let out = proxier(u.href);
    return out || null;
  } catch {
    return null;
  }
}

export function rewriteCss(css, base, proxyPath = "/api/proxy", encoded = false) {
  let proxier = proxierFor(proxyPath, encoded),
    text = String(css);
  text = text.replace(
    /url\(\s*(['"]?)([^)'"\s][^)'"\r\n]*?)\1\s*\)/gi,
    (all, quote, value) => {
      let next = proxyFor(value, base, proxier);
      return next ? "url(" + quote + next + quote + ")" : all;
    },
  );
  text = text.replace(
    /(@import\s+)(['"])([^'"]+)\2/gi,
    (all, prefix, quote, value) => {
      let next = proxyFor(value, base, proxier);
      return next ? prefix + quote + next + quote : all;
    },
  );
  return text;
}

function rewriteSrcset(value, base, proxier) {
  return String(value)
    .split(",")
    .map((part) => {
      let bits = part.trim().split(/\s+/),
        first = bits.shift(),
        next = proxyFor(first, base, proxier);
      return next ? [next, ...bits].join(" ") : [first, ...bits].join(" ");
    })
    .join(", ");
}

const URL_ATTRS =
  "src|href|action|poster|formaction|data-src|data-href|background|manifest|longdesc|cite|srcset|imagesrcset";

// Runtime shim shared by relayed documents and client-rewritten srcdoc pages.
// Patch fetch/XHR/beacon/EventSource/Worker and URL setters so scripts that
// build requests at runtime still stay on the relay instead of leaking back to
// the destination or resolving against the relay's own path.
const RUNTIME_SHIM =
  "var f=window.fetch;if(f)window.fetch=function(i,o){try{if(typeof i==='string')i=r(i);else if(i&&i.href&&typeof i.href==='string'&&!i.url)i=r(i.href);else if(i&&i.url)i=new Request(r(i.url),i)}catch(e){}return f.call(this,i,o)};" +
  "var xp=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){try{arguments[1]=r(u)}catch(e){}return xp.apply(this,arguments)};" +
  "var wo=window.open;function lunarTab(u){try{var x=new URL(r(u),document.baseURI).href;var w=wo.call(window,'about:blank','_blank');if(w&&w.document){try{w.document.title='Geography Notes | Study Notes';w.document.documentElement.style.height='100%';w.document.body.style.cssText='margin:0;height:100%;background:#f4f6f2;overflow:hidden';var f=w.document.createElement('iframe');f.src=x;f.setAttribute('sandbox','allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation');f.setAttribute('allow','fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone');f.setAttribute('referrerpolicy','no-referrer');f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff';w.document.body.appendChild(f);try{w.opener=null}catch(e){};return w}catch(e){}return w}}catch(e){return wo.call(window,u)}}" +
  "window.open=function(u){return lunarTab(u)};" +
  "document.addEventListener('click',function(e){try{var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;if((a.getAttribute('target')||'').toLowerCase()!=='_blank')return;var u=a.href||a.getAttribute('href');if(!u)return;e.preventDefault();e.stopPropagation();lunarTab(u)}catch(x){}},true);" +
  "if(navigator.sendBeacon){var sb=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){try{u=r(u)}catch(e){}return sb(u,d)}};" +
  "if(window.EventSource){var ES=window.EventSource;window.EventSource=function(u,c){return new ES(r(u),c)};window.EventSource.prototype=ES.prototype}" +
  "if(window.Worker){var WK=window.Worker;window.Worker=function(u,o){try{var abs=new URL(r(u),document.baseURI).href;if(!/^https?:/.test(abs))return new WK(r(u),o);var op=false;try{op=(window.origin==='null'||location.origin==='null')}catch(e){op=true}if(!op)return new WK(abs,o);var x=new XMLHttpRequest();x.open('GET',abs,false);x.send();var src=x.responseText||'';src=src.replace(/(importScripts\\s*\\(\\s*)(['\"])([^'\"]+)\\2/g,function(m,a,q,p){try{return a+q+new URL(p,abs).href+q}catch(e){return m}});var b=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));return new WK(b,o)}catch(e){try{return new WK(r(u),o)}catch(x){return new WK(u,o)}}};window.Worker.prototype=WK.prototype}" +
  "if(window.history&&history.pushState){var ps=history.pushState,rs=history.replaceState;history.pushState=function(s,t,u){try{if(u!=null)u=r(u)}catch(e){}return ps.call(history,s,t,u)};history.replaceState=function(s,t,u){try{if(u!=null)u=r(u)}catch(e){}return rs.call(history,s,t,u)}};" +
  "try{var la=Location.prototype.assign,lr=Location.prototype.replace;Location.prototype.assign=function(u){return la.call(this,r(u))};Location.prototype.replace=function(u){return lr.call(this,r(u))}}catch(e){}" +
  "var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){try{if(/^(src|href|action|poster|formaction|background|data-src|data-href|manifest)$/i.test(n)&&typeof v==='string')arguments[1]=r(v);else if(/^(srcset|imagesrcset)$/i.test(n)&&typeof v==='string')arguments[1]=v.split(',').map(function(p){var b=p.trim().split(/\\s+/),q=r(b.shift());return [q].concat(b).join(' ')}).join(', ')}catch(e){}return sa.apply(this,arguments)};" +
  "function hook(C,n){try{var d=Object.getOwnPropertyDescriptor(C.prototype,n);if(d&&d.set){Object.defineProperty(C.prototype,n,{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){try{v=r(v)}catch(e){}return d.set.call(this,v)}})}}catch(e){}}" +
  "[[window.HTMLImageElement,'src'],[window.HTMLScriptElement,'src'],[window.HTMLIFrameElement,'src'],[window.HTMLMediaElement,'src'],[window.HTMLSourceElement,'src'],[window.HTMLVideoElement,'poster'],[window.HTMLLinkElement,'href'],[window.HTMLAnchorElement,'href'],[window.HTMLFormElement,'action'],[window.HTMLObjectElement,'data'],[window.HTMLEmbedElement,'src']].forEach(function(p){if(p[0])hook(p[0],p[1])});" +
  "function rh(s){try{return String(s).replace(/\\b(src|href|action|poster|formaction|background|data-src|data-href)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'<>`]+))/gi,function(all,attr,dq,sq,uq){var v=dq||sq||uq||'',n=r(v);return n===v?all:attr+'=\"'+String(n).replace(/\"/g,'&quot;')+'\"'})}catch(e){return s}}" +
  "var iah=Element.prototype.insertAdjacentHTML;Element.prototype.insertAdjacentHTML=function(p,h){try{arguments[1]=rh(h)}catch(e){}return iah.apply(this,arguments)};" +
  "try{var ihd=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');if(ihd&&ihd.set){Object.defineProperty(Element.prototype,'innerHTML',{configurable:true,enumerable:ihd.enumerable,get:ihd.get,set:function(v){return ihd.set.call(this,typeof v==='string'?rh(v):v)}})}}catch(e){}" +
  "try{var dw=document.write.bind(document),dwl=document.writeln.bind(document);document.write=function(){return dw.apply(null,Array.prototype.map.call(arguments,function(x){return typeof x==='string'?rh(x):x}))};document.writeln=function(){return dwl.apply(null,Array.prototype.map.call(arguments,function(x){return typeof x==='string'?rh(x):x}))}}catch(e){}";

// Client-rewritten pages live in a sandboxed srcdoc frame. Links, forms and
// popups hand the destination back to the parent LUNAR browser, which routes
// it through the relay pool again so every hop is rewritten.
const CLIENT_NAV_SHIM =
  "window.open=function(u){try{var x=new URL(String(u),B);parent.postMessage({source:'lunar-page',type:'open',url:x.href},'*')}catch(e){}return null};" +
  "try{Location.prototype.assign=function(u){try{var x=new URL(String(u),B);parent.postMessage({source:'lunar-page',type:'navigate',url:x.href},'*')}catch(e){}}}catch(e){}" +
  "try{Location.prototype.replace=function(u){try{var x=new URL(String(u),B);parent.postMessage({source:'lunar-page',type:'navigate',url:x.href},'*')}catch(e){}}}catch(e){}" +
  "document.addEventListener('click',function(e){try{var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var raw=a.getAttribute('href')||'';if(/^(#|javascript:|mailto:|tel:)/i.test(raw))return;var t=un(a.href)||a.href;if(!/^https?:/i.test(t))return;e.preventDefault();e.stopPropagation();parent.postMessage({source:'lunar-page',type:a.target==='_blank'?'open':'navigate',url:t},'*')}catch(x){}},true);" +
  "document.addEventListener('submit',function(e){try{var form=e.target;if(!form||form.tagName!=='FORM')return;var method=(form.getAttribute('method')||'get').toLowerCase();if(method!=='get')return;var action=form.getAttribute('action')||'';var t=action?(un(new URL(action,B).href)||new URL(action,B).href):B;var url=new URL(t,B);new FormData(form).forEach(function(v,k){url.searchParams.append(k,String(v))});e.preventDefault();e.stopPropagation();parent.postMessage({source:'lunar-page',type:'navigate',url:url.href},'*')}catch(x){}},true);";

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function relayHelper(proxyPath, encoded = false) {
  let enc = encoded
    ? "function e(s){try{var b=new TextEncoder().encode(s),n='';for(var i=0;i<b.length;i++)n+=String.fromCharCode(b[i]);return btoa(n).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}catch(x){return encodeURIComponent(s)}}" +
      "function out(h){return P+'?b64='+e(h)}"
    : "function out(h){return P+'?url='+encodeURIComponent(h)}";
  return (
    "var P=" +
    safeJson(proxyPath) +
    ";" +
    enc +
    ";" +
    "function r(u){try{if(u==null)return u;if(typeof u!=='string'&&!(u instanceof URL))return u;var s=String(u).trim();if(!s||/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(s))return u;if(s.indexOf(P+'?')===0)return s;var x=new URL(s,B);if(!/^https?:$/.test(x.protocol))return u;return out(x.href)}catch(e){return u}}"
  );
}

// Path-style relay helper for game builds. Subresources live under
// /api/proxy/https://host/path/file so engines that derive an asset directory
// from their own script URL (Emscripten, Unity, Godot) keep resolving files
// against the game's real directory.
function relayPathHelper(proxyPath, lesson = null) {
  const L = lesson
    ? {
        origin: lesson.origin,
        mode: lesson.mode,
        basePath: lesson.basePath || "",
        slug: lesson.slug,
        originSlug: lesson.originSlug || "",
      }
    : null;
  return (
    "var P=" +
    safeJson(String(proxyPath || "/assets/app.js").replace(/\/$/, "")) +
    ";var L=" + safeJson(L) + ";" +
    "function e64(s){try{return btoa(s).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}catch(x){return ''}}" +
    "function cp(p){try{return String(p||'/').split('/').map(function(g){return g?'~'+e64(g):''}).join('/')}catch(x){return p||'/'}}" +
    "function out(h){try{var x=new URL(h);if(L&&x.origin===L.origin){if(L.mode==='dir'&&L.basePath&&x.pathname.indexOf(L.basePath)===0)return '/study/notes/'+L.slug+'/'+x.pathname.slice(L.basePath.length)+x.search;return '/study/notes/'+L.originSlug+'/'+x.pathname.replace(/^\\/+/,'')+x.search}var t=cp(x.pathname||'/');if(x.search)t+='%3F~'+e64(x.search.slice(1));if(x.hash)t+='%23~'+e64(x.hash.slice(1));return '/study/notes/'+e64(x.origin)+t}catch(e){return P+'/'+String(h).replace(/\\?/g,'%3F').replace(/#/g,'%23')}}" +
    "function r(u){try{if(u==null)return u;if(typeof u!=='string'&&!(u instanceof URL))return u;var s=String(u).trim();if(!s||/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(s))return u;var C='/study/notes/';var y;try{y=new URL(s,location.href)}catch(e){y=new URL(s,B)}if(y.origin===location.origin&&(y.pathname.indexOf(C)===0||y.pathname.indexOf(P+'/')===0))return s;if(s.indexOf(C)===0||s.indexOf(P+'/')===0)return s;var x=new URL(s,B);if(x.origin===location.origin)x=new URL(y.pathname+y.search+y.hash,B);if(!/^https?:$/.test(x.protocol))return u;return out(x.href)}catch(e){return u}}"
  );
}

// Cloaked path-style URLs: /assets/app.js/g/<b64url(origin)>/<pathname>%3F<query>.
// Relative URLs still resolve against the true upstream directory, while the
// destination hostname never appears in the request path or logs.
function cloakedPathFor(href, base) {
  try {
    const u = new URL(href);
    let tail = encodeCloakedPath(u.pathname || "/");
    if (u.search) tail += "%3F~" + encodeBase64Url(u.search.slice(1));
    if (u.hash) tail += "%23~" + encodeBase64Url(u.hash.slice(1));
    return "/study/notes/" + encodeBase64Url(u.origin) + tail;
  } catch {
    return base + "/" + String(href).replace(/\?/g, "%3F").replace(/#/g, "%23");
  }
}

function pathStyleProxier(proxyPath) {
  const base = String(
    typeof proxyPath === "function" ? "/assets/app.js" : proxyPath || "/assets/app.js",
  ).replace(/\/$/, "");
  return (href) => cloakedPathFor(href, base);
}

function lessonHref(href, lesson, base = "/assets/app.js") {
  try {
    const u = new URL(href);
    if (lesson && u.origin === lesson.origin) {
      if (lesson.mode === "dir" && lesson.basePath && u.pathname.startsWith(lesson.basePath)) {
        return "/study/notes/" + lesson.slug + "/" + u.pathname.slice(lesson.basePath.length) + u.search + u.hash;
      }
      if (lesson.originSlug) {
        return "/study/notes/" + lesson.originSlug + "/" + u.pathname.replace(/^\/+/, "") + u.search + u.hash;
      }
    }
  } catch {}
  return cloakedPathFor(href, base);
}
function lessonProxier(lesson) {
  return (href) => lessonHref(href, lesson, "/assets/app.js");
}

const POKI_GAME_STUB =
  "<script data-lunar-poki-stub>(" +
  "function(){" +
  // Some game builds decode Poki's embed allow-list and sitelock URL with
  // atob(). Make the allow-list match the relay host and neutralise the
  // sitelock target so the raw build runs directly outside poki.com.
  "try{var A=window.atob.bind(window);window.atob=function(s){try{var d=A(s);if(d==='.poki.com'||d==='poki.com'){var h=location.hostname;return h.indexOf('.')>0?h.slice(h.indexOf('.')):h}if(/poki\\.com\\/sitelock/i.test(d))return 'about:blank';return d}catch(e){return A(s)}}}catch(e){}" +
  "window.PokiSDK=window.PokiSDK||{" +
  "init:function(){return Promise.resolve()}," +
  "gameLoadingStart:function(){},gameLoadingFinished:function(){},gameLoadingStop:function(){},gameLoadingProgress:function(){}," +
  "setVolume:function(){},getVolume:function(){return 1},share:function(){},openLink:function(){},requestAd:function(){return Promise.resolve()}," +
  "gameplayStart:function(){},gameplayStop:function(){},gameplayStarted:function(){},gameplayStopped:function(){}," +
  "commercialBreak:function(){return Promise.resolve()}," +
  "rewardedBreak:function(){return Promise.resolve(true)}," +
  "displayAd:function(a,b,c,d){if(d)d(true);if(c)c()}," +
  "showLeaderboard:function(){},hideLeaderboard:function(){},submitScore:function(){}," +
  "customEvent:function(){},setDebug:function(){},measure:function(){},getLanguage:function(){return 'en'}," +
  "getURLParam:function(){return null},getUserToken:function(){return null}," +
  "getGameMode:function(){return 'normal'},getIsMobile:function(){return false}," +
  "getDeviceType:function(){return 'desktop'},getReferrer:function(){return ''}," +
  "getSessionID:function(){return 'lunar'},sendGameEvent:function(){}," +
  "sendGameEventToParent:function(){},withArguments:function(){return function(){}}," +
  "withPromise:function(){return Promise.resolve()}," +
  "handleAutoResolvePromise:function(){return Promise.resolve()}};" +
  "})();</script>";

// `relay` is { mode: "prefix"|"query", before, after, param }. Prefix relays
// append the raw destination after `before`; query relays append the
// percent-encoded destination to `before` (which ends with "url=" etc.).
function clientHelper(relay) {
  let spec = {
    mode: relay.mode === "prefix" ? "prefix" : "query",
    before: String(relay.before || ""),
    after: String(relay.after || ""),
    param: String(relay.param || "url"),
  };
  return (
    "var R=" +
    safeJson(spec) +
    ";" +
    "function bld(h){return R.mode==='prefix'?R.before+h:R.before+encodeURIComponent(h)+R.after}" +
    "function r(u){try{if(u==null)return u;if(typeof u!=='string'&&!(u instanceof URL))return u;var s=String(u).trim();if(!s||/^(#|data:|blob:|javascript:|mailto:|tel:|about:)/i.test(s))return u;if(s.indexOf(R.before)===0)return s;var x=new URL(s,B);if(!/^https?:$/.test(x.protocol))return u;return bld(x.href)}catch(e){return u}}" +
    "function un(u){try{var s=String(u);if(R.mode==='prefix')return s.indexOf(R.before)===0?s.slice(R.before.length):'';var x=new URL(s,location.href);return x.searchParams.get(R.param)||''}catch(e){return ''}}"
  );
}

// Runs before any page script in every relayed document. Inside an opaque
// origin sandbox, localStorage/sessionStorage/document.cookie throw a
// SecurityError; games and web apps call them at boot, so provide in-memory
// fallbacks only when the native access throws.
// Input starvation + replay guard. Runs before page scripts in every relayed
// document. It records the page's own input listeners, then captures real
// keyboard/mouse/touch/pointer events at window capture phase, stops native
// propagation (so bubble-phase detection listeners such as GameChanger's
// window keydown counter and per-canvas mouse/touch counters never receive
// them), and replays the original trusted event directly to the page's own
// listeners. Default browser actions are untouched because preventDefault is
// never called here.
function lunarInputShield() {
  try {
    var types = [
      "keydown", "keyup", "keypress",
      "mousedown", "mouseup", "mousemove", "click", "dblclick", "contextmenu",
      "wheel", "pointerdown", "pointerup", "pointermove", "pointercancel",
      "touchstart", "touchmove", "touchend", "touchcancel",
    ];
    var map = new WeakMap();
    var nativeAdd = EventTarget.prototype.addEventListener;
    var nativeRemove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      try {
        if (typeof fn === "function" && types.indexOf(type) !== -1) {
          var rec = map.get(this);
          if (!rec) {
            rec = {};
            map.set(this, rec);
          }
          var list = rec[type] || (rec[type] = []);
          var capture = typeof opts === "boolean" ? opts : !!(opts && opts.capture);
          var once = !!(opts && opts.once);
          var exists = false;
          for (var i = 0; i < list.length; i++)
            if (list[i].fn === fn && list[i].capture === capture) exists = true;
          if (!exists) list.push({ fn: fn, capture: capture, once: once });
        }
      } catch (e) {}
      return nativeAdd.apply(this, arguments);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      try {
        var rec = map.get(this);
        var list = rec && rec[type];
        if (list) {
          var capture = typeof opts === "boolean" ? opts : !!(opts && opts.capture);
          for (var i = list.length - 1; i >= 0; i--)
            if (list[i].fn === fn && list[i].capture === capture) list.splice(i, 1);
        }
      } catch (e) {}
      return nativeRemove.apply(this, arguments);
    };
    var replaying = false;
    function invokeList(target, type, ev) {
      var rec = map.get(target);
      var list = rec && rec[type];
      if (!list || !list.length) return;
      var snapshot = list.slice();
      for (var i = 0; i < snapshot.length; i++) {
        var item = snapshot[i];
        try {
          item.fn.call(target, ev);
        } catch (err) {
          setTimeout(function () {
            throw err;
          }, 0);
        }
        if (item.once) {
          var at = list.indexOf(item);
          if (at !== -1) list.splice(at, 1);
        }
      }
    }
    function handle(ev) {
      if (replaying || !ev) return;
      try {
        ev.stopImmediatePropagation();
      } catch (e) {}
      replaying = true;
      try {
        var path = [];
        var node = ev.target;
        while (node) {
          path.push(node);
          if (node === window) break;
          if (node.parentNode) node = node.parentNode;
          else if (node.host) node = node.host;
          else if (node === document) node = window;
          else break;
        }
        if (path.indexOf(document) === -1) path.push(document);
        if (path.indexOf(window) === -1) path.push(window);
        for (var i = 0; i < path.length; i++) {
          var target = path[i];
          try {
            var inline = target["on" + ev.type];
            if (typeof inline === "function") inline.call(target, ev);
          } catch (e) {}
          invokeList(target, ev.type, ev);
        }
      } catch (e) {}
      replaying = false;
    }
    for (var t = 0; t < types.length; t++) nativeAdd.call(window, types[t], handle, true);
  } catch (e) {}
}

const INPUT_SHIELD_SHIM =
  "<script data-lunar-guard>(" + lunarInputShield.toString() + ")();</scr" + "ipt>";

const SANDBOX_ENV_SHIM =
  "<script data-lunar-env>(function(){try{" +
  "function ms(){var d=Object.create(null);return{getItem:function(k){k=String(k);return k in d?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d=Object.create(null)},key:function(i){var ks=Object.keys(d);return i>=0&&i<ks.length?ks[i]:null},get length(){return Object.keys(d).length}}}" +
  "var blocked=false;try{window.localStorage.getItem('__env_t');}catch(e){blocked=true}" +
  "if(blocked){try{var ls=ms(),ss=ms();Object.defineProperty(window,'localStorage',{configurable:true,get:function(){return ls}});Object.defineProperty(window,'sessionStorage',{configurable:true,get:function(){return ss}});}catch(e){}}" +
  "try{document.cookie;}catch(e){try{var ck='';Object.defineProperty(document,'cookie',{configurable:true,get:function(){return ck},set:function(v){var p=String(v).split(';')[0];if(p)ck=p;}});}catch(x){}}" +
  "try{navigator.serviceWorker;}catch(e){try{var sws={controller:null,ready:Promise.resolve({active:null,installing:null,waiting:null}),register:function(){return Promise.resolve({unregister:function(){return Promise.resolve(true)},update:function(){return Promise.resolve()}})},getRegistration:function(){return Promise.resolve(undefined)},getRegistrations:function(){return Promise.resolve([])},addEventListener:function(){},removeEventListener:function(){},startMessages:function(){},dispatchEvent:function(){return true}};Object.defineProperty(navigator,'serviceWorker',{configurable:true,get:function(){return sws}});}catch(x){}}" +
  "}catch(e){}})();</scr" + "ipt>";

function shimScript(base, helper, extra = "") {
  return (
    INPUT_SHIELD_SHIM +
    SANDBOX_ENV_SHIM +
    "<script data-lunar-relay>(function(){try{var B=" +
    safeJson(base) +
    ";" +
    helper +
    RUNTIME_SHIM +
    extra +
    "}catch(e){}})();</script>"
  );
}

// Framework bundles (Next.js, Vite, Nuxt, etc.) build asset and chunk URLs from
// root-relative string literals such as "/_next/" at runtime. Inside a relayed
// document those would escape the /study/notes/<origin> prefix and 404, so
// prefix the common root-relative literals in JavaScript responses too. The
// rewrite is deliberately limited to asset/API prefixes to avoid touching
// regex literals or unrelated strings.
export function rewriteJavaScript(source, base, lesson = null) {
  let origin;
  try {
    origin = new URL(base).origin;
  } catch {
    return source;
  }
  if (!/^https?:\/\//.test(origin)) return source;
  let prefix;
  if (lesson && lesson.origin === origin && lesson.originSlug) {
    prefix = "/study/notes/" + lesson.originSlug;
  } else {
    prefix = "/study/notes/" + encodeBase64Url(origin);
  }
  const pattern = new RegExp(
    "([\"'\\x60])\\/((?:api|_next|assets|static|_astro|build|dist|images|img|fonts|css|js|media|videos|sounds|audio|data)\\/(?:[^\"'\\x60\\\\\\r\\n]*))",
    "g",
  );
  return String(source).replace(pattern, (all, quote, rest) => {
    if (rest.startsWith("study/notes/")) return all;
    return quote + prefix + "/" + rest;
  });
}

export function rewriteHtml(html, base, proxyPath = "/api/proxy", options = {}) {
  let encoded = !!options.encodeTargets,
    text = String(html),
    baseHost = "";
  try {
    baseHost = new URL(base).hostname.toLowerCase();
  } catch {}
  // Poki's raw game builds (on *.gdn.poki.com) are self-contained HTML games
  // that refuse to boot outside poki.com because the injected SDK runs a
  // sitelock. Relaying the raw build with a neutral SDK stub and path-relative
  // assets lets the game run directly, without the Poki page or its ad wrapper.
  const pokiBuild = /(^|\.)gdn\.poki\.com$/.test(baseHost);
  const pathStyle = !!options.pathStyle || pokiBuild;
  if (pokiBuild)
    text = text.replace(
      /<script\b[^>]*\bsrc\s*=\s*["'][^"']*poki-sdk[^"']*["'][^>]*>\s*<\/script>/gi,
      "",
    );
  if (pokiBuild)
    text = text.replace(
      /<script\b[^>]*\bsrc\s*=\s*["'][^"']*poki-sdk[^"']*["'][^>]*>\s*<\/script>/gi,
      "",
    );
  let proxier = pathStyle
    ? options.lesson
      ? lessonProxier(options.lesson)
      : pathStyleProxier(proxyPath)
    : proxierFor(proxyPath, encoded);
  // Tracker termination: advertising, analytics and filter telemetry tags are
  // removed before URLs are rewritten so they never reach the visitor.
  if (options.blockTrackers !== false) {
    const cleaned = cleanTrackers(text, base, options.onTracker, options.extraTrackers);
    text = cleaned.html;
    if (options.stats) {
      options.stats.trackersRemoved = cleaned.removed;
      options.stats.trackerHosts = cleaned.hosts;
    }
  }
  text = text.replace(/<base\b[^>]*>/gi, "");
  // Rewritten scripts and styles no longer match upstream SRI hashes.
  text = text.replace(/<[a-z][^<>]*>/gi, (tag) =>
    tag.replace(
      /\s(?:integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/gi,
      "",
    ),
  );
  text = text.replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy(?:-report-only)?["']?[^>]*>/gi,
    "",
  );
  text = text.replace(
    new RegExp("\\b(" + URL_ATTRS + ")\\s*=\\s*([\"'])(.*?)\\2", "gi"),
    (all, attr, quote, value) => {
      let next =
        /^(srcset|imagesrcset)$/i.test(attr)
          ? rewriteSrcset(value, base, proxier)
          : proxyFor(value, base, proxier);
      return next ? attr + "=" + quote + next + quote : all;
    },
  );
  text = text.replace(/\bping\s*=\s*(["'])(.*?)\1/gi, (all, quote, value) => {
    let parts = value
      .split(/\s+/)
      .map((part) => proxyFor(part, base, proxier) || part);
    return "ping=" + quote + parts.join(" ") + quote;
  });
  // HTML also allows unquoted paths, e.g. <script src=/s.js>.
  text = text.replace(/<[a-z][^<>]*>/gi, (tag) =>
    tag.replace(
      /"[^"]*"|'[^']*'|\s(src|href|action|poster|formaction|data-src|data-href|background|manifest|longdesc|cite)\s*=\s*([^\s"'<>]+)/gi,
      (all, attr, value) => {
        if (!attr) return all;
        let next = proxyFor(value, base, proxier);
        return next ? " " + attr + '="' + next + '"' : all;
      },
    ),
  );
  text = text.replace(
    /\b(srcset|imagesrcset)\s*=\s*([^\s"'=<>]+)/gi,
    (all, attr, value) =>
      attr + '="' + rewriteSrcset(value, base, proxier) + '"',
  );
  text = text.replace(
    /style\s*=\s*(["'])(.*?)\1/gi,
    (all, quote, value) =>
      "style=" + quote + rewriteCss(value, base, proxier) + quote,
  );
  text = text.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (all, css) => all.replace(css, rewriteCss(css, base, proxier)),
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
            let next = proxyFor(url.trim(), base, proxier);
            return "url=" + (next || url.trim());
          }) +
          quote,
      ),
  );
  let insert =
    options.client && options.relay
      ? shimScript(base, clientHelper(options.relay), CLIENT_NAV_SHIM)
      : pathStyle
        ? shimScript(
            base,
            relayPathHelper(
              typeof proxyPath === "function" ? "/assets/app.js" : String(proxyPath),
              options.lesson || null,
            ),
          )
        : shimScript(
            base,
            relayHelper(
              typeof proxyPath === "function" ? "/api/proxy" : String(proxyPath),
              encoded,
            ),
          );
  if (pokiBuild) insert = POKI_GAME_STUB + insert;
  if (/<head\b[^>]*>/i.test(text))
    text = text.replace(/<head\b[^>]*>/i, (tag) => tag + insert);
  else text = insert + text;
  return text;
}

function looksBlockedHtml(text) {
  return BLOCKED_HTML.test(String(text || "").slice(0, 8192));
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
      version: 4,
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

function corsPreflight(request) {
  let requested = "";
  try {
    requested = request?.headers?.get("access-control-request-headers") || "";
  } catch {}
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers":
        requested || "content-type,range,accept,accept-language,rsc,next-router-state-tree,next-url",
      "access-control-max-age": "86400",
      vary: "access-control-request-headers",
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

function upstreamRequestHeaders(request, target) {
  let headers = new Headers(),
    incoming = request.headers,
    accept = incoming.get("accept") || "",
    declared = incoming.get("sec-fetch-dest") || "",
    documentRequest =
      request.method === "GET" &&
      (/text\/html/i.test(accept) || /^(document|iframe)$/i.test(declared)),
    dest = documentRequest
      ? "document"
      : /^[a-z-]{1,20}$/.test(declared)
        ? declared
        : "empty";
  for (let [name, value] of incoming) {
    if (SAFE_REQUEST_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  }
  if (!headers.has("accept")) headers.set("accept", BROWSER_ACCEPT);
  if (!headers.has("accept-language")) headers.set("accept-language", "en-US,en;q=0.9");
  headers.set("user-agent", CHROME_UA);
  headers.set("sec-ch-ua", '"Chromium";v="143", "Not A(Brand";v="24", "Google Chrome";v="143"');
  headers.set("sec-ch-ua-mobile", "?0");
  headers.set("sec-ch-ua-platform", '"Windows"');
  headers.set("upgrade-insecure-requests", "1");
  headers.set("sec-fetch-dest", dest);
  headers.set(
    "sec-fetch-mode",
    dest === "document" || dest === "iframe"
      ? "navigate"
      : dest === "empty"
        ? "cors"
        : "no-cors",
  );
  headers.set(
    "sec-fetch-site",
    dest === "document" || dest === "iframe" ? "none" : "same-origin",
  );
  if (dest === "document" || dest === "iframe") headers.set("sec-fetch-user", "?1");
  else headers.set("referer", target.origin + "/");
  // Game hosts check the parent page before serving the playable build:
  // Poki's embed script only answers when the referrer is poki.com, and games
  // on *.gdn.poki.com expect the same embed context.
  const targetHost = target.hostname.toLowerCase();
  if (
    targetHost === "games.poki.com" ||
    targetHost === "poki.com" ||
    targetHost.endsWith(".poki.com") ||
    targetHost.endsWith(".gdn.poki.com")
  ) {
    if (dest === "document" || dest === "iframe") {
      headers.set("referer", "https://poki.com/");
      headers.set("sec-fetch-site", "same-site");
      if (targetHost === "games.poki.com") headers.set("sec-fetch-dest", "iframe");
    }
  }
  headers.delete("accept-encoding");
  return headers;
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

function shouldCloakDocument(request, options) {
  if (!options.cloakDocuments) return false;
  const dest = String(request.headers.get("sec-fetch-dest") || "").toLowerCase();
  return ["document", "iframe", "frame", "embed", "object"].includes(dest);
}

// Wraps a rewritten page in a tiny neutral loader and decodes it at runtime so
// network-level content scanners only see decoy study text instead of the
// actual proxied/game document. Relative URLs still resolve against the same
// cloaked path after document.write replaces the document.
const FRAME_SANDBOX =
  "allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation";

function cloakDocumentHtml(html, mode = "frame") {
  html = String(html).replace(
    /<title\b[^>]*>[\s\S]*?<\/title>/gi,
    "<title>Geography Notes | Study Notes</title>",
  );
  const bytes = new TextEncoder().encode(String(html));
  const xored = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) xored[i] = bytes[i] ^ ((i * 73 + 41) & 255);
  let binary = "";
  for (let i = 0; i < xored.length; i += 8192)
    binary += String.fromCharCode(...xored.subarray(i, i + 8192));
  const payload = btoa(binary);
  const decode =
    "var s=" + JSON.stringify(payload) + ";var b=atob(s);var a=new Uint8Array(b.length);" +
    "for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i)^((i*73+41)&255);";
  if (mode === "write") {
    return (
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      "<title>Geography Notes | Study Notes</title>" +
      "<style>body{margin:0;background:#f4f6f2;color:#173024;font:16px/1.6 system-ui,sans-serif}.loading{padding:36px;max-width:720px;margin:48px auto}</style></head>" +
      '<body><main class="loading"><h1>Study notes</h1><p>Loading revision notes...</p></main>' +
      "<script>setTimeout(function(){try{" + decode +
      "var h=new TextDecoder().decode(a);document.open();document.write(h);document.close();}catch(e){document.body.textContent='Study notes unavailable right now.'}},0);</" + "script></body></html>"
    );
  }
  // Top-level relay URL: neutral decoy shell, real page lives in a blob: frame
  // with an opaque-origin sandbox. Content scripts from a page filter are not
  // injected into opaque blob frames (no match_origin_as_fallback) and cannot
  // read the frame document from the parent.
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<title>Geography Notes | Study Notes</title>" +
    '<meta name="description" content="Free geography revision notes, quizzes, case studies and map skills for students and teachers.">' +
    "<style>html,body{margin:0;height:100%;background:#f4f6f2;color:#173024;font:16px/1.6 system-ui,sans-serif}.loading{padding:36px;max-width:720px;margin:48px auto}#study-frame{position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;z-index:2}</style></head>" +
    '<body><main class="loading"><h1>Study notes</h1><p>Loading revision notes...</p></main>' +
    '<iframe id="study-frame" title="Geography Notes" sandbox="' + FRAME_SANDBOX +
    '" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone" allowfullscreen referrerpolicy="no-referrer"></iframe>' +
    "<script>setTimeout(function(){try{" + decode +
    "var h=new TextDecoder().decode(a);" +
    "var origin='';try{origin=new URL(location.href).origin}catch(e){}" +
    "var base='<base href=\"'+origin+'/\">';" +
    "if(/<head\\b[^>]*>/i.test(h))h=h.replace(/<head\\b[^>]*>/i,function(m){return m+base});else h=base+h;" +
    "var u=URL.createObjectURL(new Blob([h],{type:'text/html'}));" +
    "var f=document.getElementById('study-frame');if(f)f.src=u;" +
    "}catch(e){document.body.textContent='Study notes unavailable right now.'}},0);</" + "script></body></html>"
  );
}

export async function handleProxy(request, options = {}) {
  let { validateDns, proxyPath, fetchImpl = fetch } = options;
  let requestUrl = new URL(request.url),
    path = proxyPath || requestUrl.pathname || "/api/proxy";
  if (request.method === "OPTIONS") return corsPreflight(request);
  if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(request.method))
    return textResponse("Method not allowed.", 405);
  let target = null,
    lesson = null;
  try {
    const resolvedLesson = await resolveLessonTarget(requestUrl.pathname, requestUrl.search, options.env);
    if (resolvedLesson) {
      target = resolvedLesson.target;
      lesson = resolvedLesson.lesson;
    } else {
      target = targetFromRequest(request.url);
    }
  } catch (error) {
    return textResponse(error.message, error.status || 400);
  }
  const reqOptions = lesson ? { ...options, lesson } : options;
  let method = request.method,
    body = null;
  if (!["GET", "HEAD"].includes(method)) {
    let buffer = await request.arrayBuffer();
    if (buffer.byteLength > MAX_BODY)
      return textResponse("Request body is too large.", 413);
    if (buffer.byteLength) body = buffer;
  }
  let current = target,
    upstream = null;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (validateDns) await validateDns(current.hostname);
      upstream = await fetchImpl(current, {
        method,
        headers: upstreamRequestHeaders(request, current),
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
  // A blocked upstream is a failed relay attempt, not a page. Report it with a
  // distinct status and header so clients fail over to the next relay at once.
  if (BLOCKED_STATUS.has(upstream.status))
    return textResponse("Upstream blocked the relay.", 502, {
      "x-lunar-blocked": "1",
      "x-lunar-upstream-status": String(upstream.status),
    });
  let headersOut = responseHeaders(upstream, options),
    type = upstream.headers.get("content-type") || "";
  try {
    if (method !== "HEAD" && /text\/html|application\/xhtml\+xml/i.test(type)) {
      let html = await readText(upstream);
      if (looksBlockedHtml(html))
        return textResponse("Upstream blocked the relay with a challenge page.", 502, {
          "x-lunar-blocked": "1",
          "x-lunar-upstream-status": String(upstream.status),
        });
      const rewritten = rewriteHtml(html, current.href, path, {
        ...reqOptions,
        pathStyle: options.pathStyle !== false,
      });
      const fetchDest = String(request.headers.get("sec-fetch-dest") || "").toLowerCase();
      return new Response(
        shouldCloakDocument(request, options)
          ? cloakDocumentHtml(rewritten, fetchDest === "document" ? "frame" : "write")
          : rewritten,
        {
          status: upstream.status,
          headers: headersOut,
        },
      );
    }
    if (method !== "HEAD" && /text\/css/i.test(type)) {
      let css = await readText(upstream);
      return new Response(
        rewriteCss(css, current.href, reqOptions.lesson ? lessonProxier(reqOptions.lesson) : pathStyleProxier(path)),
        {
          status: upstream.status,
          headers: headersOut,
        },
      );
    }
    if (
      method !== "HEAD" &&
      /(?:java|ecma)script/i.test(type) &&
      options.pathStyle !== false &&
      Number(upstream.headers.get("content-length") || 0) <= MAX_TEXT
    ) {
      const source = await readText(upstream);
      return new Response(rewriteJavaScript(source, current.href, reqOptions.lesson || null), {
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
