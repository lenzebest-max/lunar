#!/usr/bin/env node
// Live probe of free, keyless proxy services. Services die and come back, so
// re-run `npm run probe:relays` and paste the working lines into Proxy Forge.
// The built-in pool in net.mjs is the set that passed this probe on 2026-12-14.
import { pathToFileURL } from "node:url";

const TARGET = "https://example.com/";

// kind: rewrite = rewrites HTML through its own origin; raw = returns the
// destination body untouched; reader = text view; translate = Google's
// top-level page proxy; json = destination wrapped in a JSON field.
export const SERVICES = [
  {
    id: "lunar-worker",
    name: "Lunar Cloudflare",
    kind: "rewrite",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?url={url}",
  },
  {
    id: "lunar-worker-u",
    name: "Lunar Cloudflare · u",
    kind: "rewrite",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?u={url}",
  },
  {
    id: "lunar-worker-q",
    name: "Lunar Cloudflare · q",
    kind: "rewrite",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?q={url}",
  },
  {
    id: "lunar-worker-b64",
    name: "Lunar Cloudflare · b64",
    kind: "rewrite",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?b64={b64}",
  },
  {
    id: "lunar-worker-hex",
    name: "Lunar Cloudflare · hex",
    kind: "rewrite",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?hex={hex}",
  },
  {
    id: "cors-dev",
    name: "cors.dev",
    kind: "raw",
    base: "https://proxy.cors.dev/?url={url}",
  },
  {
    id: "allorigins-raw",
    name: "AllOrigins Raw",
    kind: "raw",
    base: "https://api.allorigins.win/raw?url={url}",
  },
  {
    id: "reef-proxy",
    name: "Reef Proxy",
    kind: "raw",
    base: "https://reef-proxy.onrender.com/get?url={url}",
  },
  {
    id: "jina-reader",
    name: "Jina Reader",
    kind: "reader",
    base: "https://r.jina.ai/{raw}",
  },
  {
    id: "urltomarkdown",
    name: "URL to Markdown",
    kind: "reader",
    base: "https://urltomarkdown.herokuapp.com/?url={url}",
  },
  {
    id: "google-translate",
    name: "Google Translate",
    kind: "translate",
    base: "https://translate.google.com/translate?sl=auto&tl=en&u={url}",
  },
  {
    id: "allorigins-get",
    name: "AllOrigins JSON",
    kind: "json",
    json: "contents",
    base: "https://api.allorigins.win/get?url={url}",
  },
  {
    id: "codetabs",
    name: "CodeTabs",
    kind: "raw",
    base: "https://api.codetabs.com/v1/proxy?quest={url}",
  },
  {
    id: "corsproxy-io",
    name: "corsproxy.io",
    kind: "raw",
    base: "https://corsproxy.io/?url={url}",
  },
  {
    id: "isomorphic-git",
    name: "isomorphic-git",
    kind: "raw",
    base: "https://cors.isomorphic-git.org/{raw}",
  },
  {
    id: "cors-eu-org",
    name: "cors.eu.org",
    kind: "raw",
    base: "https://cors.eu.org/{raw}",
  },
  {
    id: "api-cors-lol",
    name: "api.cors.lol",
    kind: "raw",
    base: "https://api.cors.lol/?url={url}",
  },
  {
    id: "cors-lol",
    name: "cors.lol",
    kind: "raw",
    base: "https://cors.lol/?url={url}",
  },
  {
    id: "test-cors-workers-dev",
    name: "test.cors.workers.dev",
    kind: "raw",
    base: "https://test.cors.workers.dev/?url={url}",
  },
  {
    id: "thingproxy",
    name: "ThingProxy",
    kind: "raw",
    base: "https://thingproxy.freeboard.io/fetch/{raw}",
  },
  {
    id: "cors-anywhere",
    name: "CORS Anywhere demo",
    kind: "raw",
    base: "https://cors-anywhere.herokuapp.com/{raw}",
  },
  {
    id: "cors-x2u",
    name: "cors.x2u.in",
    kind: "raw",
    base: "https://cors.x2u.in/?url={url}",
  },
  {
    id: "corsproxy-org",
    name: "corsproxy.org",
    kind: "raw",
    base: "https://corsproxy.org/?url={url}",
  },
  {
    id: "yacdn",
    name: "yacdn",
    kind: "raw",
    base: "https://yacdn.org/proxy/{raw}",
  },
  {
    id: "jsonp-afeld",
    name: "JSONProxy",
    kind: "raw",
    base: "https://jsonp.afeld.me/?url={url}",
  },
  {
    id: "whateverorigin",
    name: "Whatever Origin",
    kind: "raw",
    base: "https://whateverorigin.org/get?url={url}",
  },
  {
    id: "corsfix",
    name: "Corsfix",
    kind: "raw",
    base: "https://proxy.corsfix.com/?url={url}",
  },
  {
    id: "corsproxy-garmeeh",
    name: "corsproxy.garmeeh",
    kind: "raw",
    base: "https://corsproxy.garmeeh.workers.dev/?url={url}",
  },
  {
    id: "cors-deno-dev",
    name: "cors.deno.dev",
    kind: "raw",
    base: "https://cors.deno.dev/{raw}",
  },
  {
    id: "cors-zme-ink",
    name: "cors.zme.ink",
    kind: "raw",
    base: "https://cors.zme.ink/?url={url}",
  },
  {
    id: "htmldriven",
    name: "HTMLDriven",
    kind: "raw",
    base: "https://cors-proxy.htmldriven.com/?url={url}",
  },
  {
    id: "proxy-cors-sh",
    name: "proxy.cors.sh",
    kind: "raw",
    base: "https://proxy.cors.sh/{raw}",
  },
  {
    id: "textise",
    name: "Textise",
    kind: "reader",
    base: "https://www.textise.net/showText.aspx?strURL={url}",
  },
  {
    id: "translatetheweb",
    name: "Microsoft Translate the Web",
    kind: "translate",
    base: "https://www.translatetheweb.com/?from=&to=en&a={url}",
  },
  {
    id: "twelveft",
    name: "12ft",
    kind: "reader",
    base: "https://12ft.io/proxy?q={url}",
  },
  {
    id: "md-dhr-wtf",
    name: "Markdowner",
    kind: "reader",
    base: "https://md.dhr.wtf/?url={url}",
  },
  {
    id: "killcors",
    name: "killcors",
    kind: "raw",
    base: "https://proxy.killcors.com/?url={url}",
  },
  {
    id: "urlreq",
    name: "urlreq",
    kind: "raw",
    base: "https://urlreq.appspot.com/req?method=GET&url={url}",
  },
];

function base64url(text) {
  return Buffer.from(text)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function buildServiceUrl(base, target) {
  return String(base)
    .replaceAll("{url}", encodeURIComponent(target))
    .replaceAll("{raw}", target)
    .replaceAll("{b64}", base64url(target))
    .replaceAll(
      "{hex}",
      [...new TextEncoder().encode(target)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join(""),
    );
}

async function probe(service, timeout = 9000) {
  let controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout),
    started = performance.now();
  try {
    let response = await fetch(buildServiceUrl(service.base, TARGET), {
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: { accept: "text/html,application/json,text/plain,*/*" },
    });
    let ms = Math.round(performance.now() - started);
    let text = await response.text();
    if (service.json) {
      let body = JSON.parse(text),
        inner = String(body[service.json] || "");
      return {
        ok: response.ok && /Example Domain/i.test(inner),
        status: response.status,
        ms,
        bytes: inner.length,
        note: "",
      };
    }
    let ok =
      response.ok && /Example Domain|documentation examples/i.test(text);
    let rewritten = ok
      ? /\/api\/proxy\?url=|translate\.goog|_x_tr_/.test(text)
      : false;
    return {
      ok,
      status: response.status,
      ms,
      bytes: text.length,
      note: rewritten ? "rewritten" : "",
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      ms: Math.round(performance.now() - started),
      bytes: 0,
      note: error.name === "AbortError" ? "timeout" : String(error.cause?.code || error.message || "").slice(0, 40),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function mapLimit(items, limit, fn) {
  let out = new Array(items.length),
    next = 0;
  async function worker() {
    while (next < items.length) {
      let index = next++;
      out[index] = await fn(items[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return out;
}

async function main() {
  let results = await mapLimit(SERVICES, 8, async (service) => ({
    service,
    result: await probe(service),
  }));
  for (let { service, result } of results) {
    let label = result.ok ? "OK  " : "FAIL";
    console.log(
      `${label} ${String(result.status || "---").padEnd(3)} ${String(result.ms).padStart(5)}ms ${service.kind.padEnd(9)} ${service.name}${result.note ? " · " + result.note : ""}`,
    );
  }
  let working = results.filter((item) => item.result.ok);
  console.log(
    `\n${working.length}/${results.length} services returned the destination.`,
  );
  if (working.length) {
    console.log("\nWorking base lines (paste into Proxy Forge → Advanced):");
    for (let { service } of working) console.log(service.base);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
