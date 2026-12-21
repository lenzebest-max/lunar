import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import {
  PUBLIC_RELAYS,
  build,
  buildVariant,
  farmRelays,
  forgeCandidates,
  parseBases,
  rankRelays,
  relayFromBase,
  relayScore,
  relaySpec,
  renderThroughRelay,
} from "./net.mjs";
import {
  handleProxy,
  isRelayPath,
  rewriteCss,
  rewriteHtml,
  targetFromRequest,
} from "./proxy-fetch.mjs";
import { buildServiceUrl } from "./relay-probe.mjs";

function base64url(value) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// Relay templates and variant generation
assert.equal(
  relayFromBase("relay.example.com").base,
  "https://relay.example.com/assets/app.js?url={url}",
);
assert.equal(
  relayFromBase("https://relay.example.com/custom?q={url}").base,
  "https://relay.example.com/custom?q={url}",
);
assert.equal(relayFromBase(""), null);
assert.equal(relayFromBase("# comment"), null);
assert.equal(
  parseBases(
    "https://a.test/api/proxy?url={url}\nhttps://a.test/api/proxy?url={url}\nhttps://b.test/{raw}",
  ).length,
  2,
);

let target = "https://example.com/a path?x=1&y=2";
assert.equal(
  build({ base: "https://r.test/api/proxy?url={url}" }, target),
  "https://r.test/api/proxy?url=" + encodeURIComponent(target),
);
assert.equal(
  build({ base: "https://r.test/{raw}" }, target),
  "https://r.test/" + target,
);
assert.equal(
  buildVariant({ base: "https://r.test/?b64={b64}" }, target, "b64"),
  "https://r.test/?b64=" + base64url(target),
);
assert.equal(
  buildVariant({ base: "https://r.test/?hex={hex}" }, target, "hex"),
  "https://r.test/?hex=" + Buffer.from(target).toString("hex"),
);

let farm = farmRelays({
  base: "relay.example.com",
  prefix: "r",
  count: 5,
  padding: 3,
});
assert.equal(farm.length, 5);
assert.equal(farm[0].base, "https://r001.relay.example.com/assets/app.js?url={url}");
assert.equal(farm[4].base, "https://r005.relay.example.com/assets/app.js?url={url}");
assert.equal(farmRelays({ base: "not a host" }).length, 0);
assert.equal(new Set(farmRelays({ base: "relay.example.com", count: 8, token: true }).map((relay) => relay.base)).size, 8);

let relays = parseBases(
  "https://r1.test/api/proxy?url={url}\nhttps://r2.test/{raw}\nhttps://r3.test/",
);
let candidates = forgeCandidates({
  relays,
  target: "https://example.com/page",
  limit: 100,
});
assert(candidates.length >= 3);
assert.equal(
  new Set(candidates.map((item) => item.url)).size,
  candidates.length,
);
assert(candidates.every((item) => item.base && item.relay && item.variant));
assert(
  candidates.some(
    (item) =>
      item.variant === "enc" &&
      item.url.includes("https%3A%2F%2Fexample.com%2Fpage"),
  ),
);
assert(candidates.some((item) => item.variant === "raw"));
assert(forgeCandidates({ relays, target: "https://example.com/", limit: 2 }).length === 2);

// Pool ranking prefers reliable, fast relays and demotes failures
let now = Date.now();
let ranked = rankRelays([
  { name: "slow", base: "https://slow.test/{url}", okCount: 1, avgMs: 4000, lastOk: now },
  { name: "fast", base: "https://fast.test/{url}", okCount: 5, avgMs: 120, lastOk: now },
  { name: "broken", base: "https://broken.test/{url}", failCount: 4, avgMs: 8000, lastFail: now },
  { name: "fresh", base: "https://fresh.test/{url}", okCount: 1, avgMs: 200, lastOk: now },
]);
assert.equal(ranked[0].name, "fast");
assert.equal(ranked[ranked.length - 1].name, "broken");
assert(relayScore({ okCount: 5, avgMs: 100, lastOk: now }) > relayScore({ failCount: 5, avgMs: 100, lastFail: now }));
assert(relayScore({ okCount: 5, avgMs: 100, lastOk: now }) > relayScore({ okCount: 5, avgMs: 4000, lastOk: now }));

// Destination parsing and rewriting
assert.equal(
  targetFromRequest(
    "https://relay.test/api/proxy?url=" + encodeURIComponent("https://example.com/x"),
  ).href,
  "https://example.com/x",
);
assert.equal(
  targetFromRequest(
    "https://relay.test/api/proxy?b64=" + base64url("https://example.com/b64"),
  ).href,
  "https://example.com/b64",
);
assert.equal(
  targetFromRequest(
    "https://relay.test/api/proxy?hex=" + Buffer.from("https://example.com/hex").toString("hex"),
  ).href,
  "https://example.com/hex",
);
for (let bad of [
  "http://127.0.0.1/",
  "http://localhost/",
  "http://169.254.169.254/",
  "http://[::1]/",
  "http://[::ffff:127.0.0.1]/",
  "http://0x7f000001/",
  "ftp://example.com/",
  "https://user:pass@example.com/",
]) {
  assert.throws(() => targetFromRequest("https://relay.test/api/proxy?url=" + encodeURIComponent(bad)));
}
assert.throws(() => targetFromRequest("https://relay.test/api/proxy"));

// Endpoint aliases, extra parameter names and path-embedded destinations.
assert.equal(
  targetFromRequest(
    "https://relay.test/api/proxy?u=" + encodeURIComponent("https://example.com/u"),
  ).href,
  "https://example.com/u",
);
assert.equal(
  targetFromRequest(
    "https://relay.test/raw?target=" + encodeURIComponent("https://example.com/t"),
  ).href,
  "https://example.com/t",
);
assert.equal(
  targetFromRequest(
    "https://relay.test/api/proxy/" +
      encodeURIComponent("https://example.com/embedded?x=1"),
  ).href,
  "https://example.com/embedded?x=1",
);
assert.equal(
  targetFromRequest("https://relay.test/proxy/example.com/path").href,
  "https://example.com/path",
);
assert.equal(
  targetFromRequest("https://relay.test/api/proxy?url=example.com").href,
  "https://example.com/",
);
assert.equal(
  targetFromRequest(
    "https://relay.test/api/proxy?base64=" +
      Buffer.from("https://example.com/std").toString("base64"),
  ).href,
  "https://example.com/std",
);
for (let path of ["/api/proxy", "/api/proxy/https%3A%2F%2Fexample.com", "/raw", "/raw/x", "/fetch/x", "/proxy/x", "/cors/x", "/__lunar/proxy/x"])
  assert(isRelayPath(path), "relay path alias " + path);
for (let path of ["/", "/apiproxy", "/api/proxyx", "/rawx", "/status.html"])
  assert(!isRelayPath(path), "not a relay path " + path);
for (let bad of [
  "https://relay.test/api/proxy?url=" + encodeURIComponent("http://10.0.0.5/"),
  "https://relay.test/api/proxy/https%3A%2F%2F127.0.0.1%2F",
  "https://relay.test/api/proxy?hex=zz",
  "https://relay.test/api/proxy?b64=***",
])
  assert.throws(() => targetFromRequest(bad));

// Built-in pool starts with the double-hop study front and carries the
// Worker plus the verified free providers.
assert.equal(PUBLIC_RELAYS[0].id, "front-notes");
assert(PUBLIC_RELAYS.some((relay) => relay.id === "lunar-worker"));
for (let id of ["cors-dev", "allorigins-raw", "cors-eu-org", "reef-proxy", "jina-reader", "urltomarkdown", "google-translate"])
  assert(PUBLIC_RELAYS.some((relay) => relay.id === id), "missing relay " + id);
assert.equal(
  build(
    parseBases("https://translate.google.com/translate?sl=auto&tl=en&u={url}")[0],
    "https://example.com/a b",
  ),
  "https://translate.google.com/translate?sl=auto&tl=en&u=https%3A%2F%2Fexample.com%2Fa%20b",
);
assert.equal(
  buildServiceUrl("https://r.jina.ai/{raw}", "https://example.com/a?x=1"),
  "https://r.jina.ai/https://example.com/a?x=1",
);

let compact = rewriteHtml('<script src=/s.js></script><a title="use href=/help">Help</a>', "https://example.com/");
assert(compact.includes('src="/api/proxy?url=https%3A%2F%2Fexample.com%2Fs.js"'));
assert(compact.includes('title="use href=/help"'));

let sri = rewriteHtml(
  '<script src="/s.js" integrity="sha384-abc" crossorigin="anonymous"></script>',
  "https://example.com/",
);
assert(!sri.includes("integrity="));
assert(!sri.includes("crossorigin="));
assert(sri.includes("/api/proxy?url=https%3A%2F%2Fexample.com%2Fs.js"));

let html = rewriteHtml(
  '<html><head><base href="https://evil.test/"></head><body><a href="/next">n</a><img src="https://cdn.test/a.png" srcset="https://cdn.test/a.png 1x, /b.png 2x"><div style="background:url(https://cdn.test/bg.png)"></div></body></html>',
  "https://example.com/start",
  "/api/proxy",
);
assert(html.includes('data-lunar-relay'));
assert(!html.includes("<base"));
assert(html.includes("/api/proxy?url=https%3A%2F%2Fexample.com%2Fnext"));
assert(html.includes("/api/proxy?url=https%3A%2F%2Fcdn.test%2Fa.png"));
assert(html.includes("/api/proxy?url=https%3A%2F%2Fexample.com%2Fb.png"));
assert(html.includes("/api/proxy?url=https%3A%2F%2Fcdn.test%2Fbg.png"));

let css = rewriteCss(
  '@import "https://cdn.test/x.css"; a{background:url(/img/a.png)}',
  "https://example.com/dir/page",
  "/api/proxy",
);
assert(css.includes("/api/proxy?url=https%3A%2F%2Fcdn.test%2Fx.css"));
assert(css.includes("/api/proxy?url=https%3A%2F%2Fexample.com%2Fimg%2Fa.png"));

// Additional URL surfaces and the expanded runtime shim.
let rich = rewriteHtml(
  '<html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head><body background="/bg.png"><a href="/x" ping="/p1 /p2">x</a><link rel="manifest" href="/m.json"><img imagesrcset="/a.png 1x, /b.png 2x" src="/a.png"></body></html>',
  "https://example.com/",
  "/api/proxy",
);
assert(!/content-security-policy/i.test(rich));
assert(rich.includes('background="/api/proxy?url=https%3A%2F%2Fexample.com%2Fbg.png"'));
assert(
  rich.includes(
    'ping="/api/proxy?url=https%3A%2F%2Fexample.com%2Fp1 /api/proxy?url=https%3A%2F%2Fexample.com%2Fp2"',
  ),
);
assert(rich.includes("?url=https%3A%2F%2Fexample.com%2Fm.json"));
assert(rich.includes("?url=https%3A%2F%2Fexample.com%2Fa.png"));
assert(rich.includes("sendBeacon"));
assert(rich.includes("EventSource"));
assert(rich.includes("setAttribute"));
assert(rich.includes("HTMLImageElement"));
assert(rich.includes("insertAdjacentHTML"));

// Raw CORS relays are rewritten client-side for a sandboxed srcdoc frame.
assert.deepEqual(relaySpec("https://api.allorigins.win/raw?url={url}"), {
  mode: "query",
  before: "https://api.allorigins.win/raw?url=",
  after: "",
  param: "url",
});
assert.deepEqual(relaySpec("https://proxy.cors.dev/{raw}"), {
  mode: "prefix",
  before: "https://proxy.cors.dev/",
  after: "",
  param: "",
});
let rawRendered = renderThroughRelay(
  { base: "https://api.allorigins.win/raw?url={url}", kind: "cors" },
  '<html><head><title>Hi</title></head><body><a href="/next">Next</a><img src="/a.png"><script src="/s.js"></script></body></html>',
  "https://example.com/dir/page",
);
assert(rawRendered.includes("lunar-page"));
assert(
  rawRendered.includes(
    "https://api.allorigins.win/raw?url=https%3A%2F%2Fexample.com%2Fnext",
  ),
);
assert(
  rawRendered.includes(
    "https://api.allorigins.win/raw?url=https%3A%2F%2Fexample.com%2Fa.png",
  ),
);
assert(
  rawRendered.includes(
    "https://api.allorigins.win/raw?url=https%3A%2F%2Fexample.com%2Fs.js",
  ),
);
let prefixRendered = renderThroughRelay(
  { base: "https://proxy.cors.dev/{raw}", kind: "cors" },
  '<img src="/a.png">',
  "https://example.com/dir/page",
);
assert(prefixRendered.includes("https://proxy.cors.dev/https://example.com/a.png"));

let upstream = async () =>
  new Response(
    '<html><head><title>Example Domain</title></head><body><a href="/next">Next</a></body></html>',
    { status: 200, headers: { "content-type": "text/html; charset=utf-8" } },
  );
let request = new Request(
  "https://relay.test/assets/app.js?url=" +
    encodeURIComponent("https://example.com/page"),
);
let response = await handleProxy(request, {
  proxyPath: "/assets/app.js",
  fetchImpl: upstream,
});
let body = await response.text();
assert.equal(response.status, 200);
assert.equal(response.headers.get("access-control-allow-origin"), "*");
assert(response.headers.get("content-security-policy").includes("sandbox"));
assert(body.includes("data-lunar-relay"));
assert(
  /\/study\/notes\/[A-Za-z0-9_-]+\/~[A-Za-z0-9_-]+/.test(body),
  "server relay rewrites pages to camouflaged cloaked path-style URLs so modules and workers resolve relative URLs without exposing the host",
);
assert(!response.headers.get("content-security-policy").includes("allow-same-origin"));

let sameOrigin = await handleProxy(request, {
  proxyPath: "/api/proxy",
  fetchImpl: upstream,
  allowSameOrigin: true,
});
assert(
  sameOrigin.headers
    .get("content-security-policy")
    .includes("allow-same-origin"),
  "cross-origin Worker relay can opt into same-origin scripts",
);

let blocked = await handleProxy(
  new Request(
    "https://relay.test/api/proxy?url=" +
      encodeURIComponent("http://127.0.0.1/"),
  ),
  { proxyPath: "/api/proxy", fetchImpl: upstream },
);
assert.equal(blocked.status, 400);

let preflight = await handleProxy(
  new Request("https://relay.test/api/proxy", { method: "OPTIONS" }),
  { proxyPath: "/api/proxy", fetchImpl: upstream },
);
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

// Outbound requests look like a top-level Chrome document, drop cookies and
// never claim identity encoding.
let seenHeaders = null,
  capture = async (url, init) => {
    seenHeaders = new Headers(init.headers);
    return new Response(
      "<html><head><title>Example Domain</title></head><body>ok</body></html>",
      { status: 200, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  };
let cloaked = await handleProxy(
  new Request(
    "https://relay.test/api/proxy?url=" + encodeURIComponent("https://example.com/page"),
    {
      headers: {
        accept: "text/html",
        "accept-language": "fr-FR,fr;q=0.9",
        cookie: "session=secret",
        "sec-fetch-dest": "iframe",
      },
    },
  ),
  { proxyPath: "/api/proxy", fetchImpl: capture },
);
assert.equal(cloaked.status, 200);
assert.match(seenHeaders.get("user-agent"), /Chrome\/143/);
assert.equal(seenHeaders.get("sec-ch-ua-platform"), '"Windows"');
assert.equal(seenHeaders.get("sec-fetch-dest"), "document");
assert.equal(seenHeaders.get("sec-fetch-mode"), "navigate");
assert.equal(seenHeaders.get("sec-fetch-site"), "none");
assert.equal(seenHeaders.get("sec-fetch-user"), "?1");
assert.equal(seenHeaders.get("accept-language"), "fr-FR,fr;q=0.9");
assert.equal(seenHeaders.get("cookie"), null);
assert.equal(seenHeaders.get("accept-encoding"), null);

// Blocked and challenge responses become failover signals for the client.
let blockedResponse = await handleProxy(request, {
  proxyPath: "/api/proxy",
  fetchImpl: async () =>
    new Response("Forbidden", { status: 403, headers: { "content-type": "text/html" } }),
});
assert.equal(blockedResponse.status, 502);
assert.equal(blockedResponse.headers.get("x-lunar-blocked"), "1");
assert.equal(blockedResponse.headers.get("x-lunar-upstream-status"), "403");
let challenge = await handleProxy(request, {
  proxyPath: "/api/proxy",
  fetchImpl: async () =>
    new Response(
      "<html><head><title>Just a moment...</title></head><body>cf-chl challenge-platform</body></html>",
      { status: 200, headers: { "content-type": "text/html" } },
    ),
});
assert.equal(challenge.status, 502);
assert.equal(challenge.headers.get("x-lunar-blocked"), "1");
let embeddedResponse = await handleProxy(
  new Request(
    "https://relay.test/api/proxy/" +
      encodeURIComponent("https://example.com/embedded"),
  ),
  { proxyPath: "/api/proxy", fetchImpl: upstream },
);
assert.equal(embeddedResponse.status, 200);
assert((await embeddedResponse.text()).includes("data-lunar-relay"));

// The built server: static HTML advertises the relay, health responds and
// private destinations are rejected.
if (existsSync("dist/index.html")) {
  let port = 8799,
    child = spawn(process.execPath, ["server.mjs"], {
      env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
      stdio: ["ignore", "pipe", "pipe"],
    }),
    output = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (output += data));
  try {
    for (let i = 0; i < 60 && !output.includes("listening"); i++) await sleep(100);
    assert(output.includes("listening"), "server did not start: " + output);
    let index = await fetch("http://127.0.0.1:" + port + "/");
    assert.equal(index.status, 200);
    assert((await index.text()).includes('name="lunar-relay"'));
    let health = await fetch("http://127.0.0.1:" + port + "/__lunar/health");
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ok, true);
    let denied = await fetch(
      "http://127.0.0.1:" +
        port +
        "/api/proxy?url=" +
        encodeURIComponent("http://127.0.0.1/"),
    );
    assert.equal(denied.status, 400);
  } finally {
    child.kill();
  }
}

console.log("Passed proxy tests");
