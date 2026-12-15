# Relay, Ghost mode and Proxy Forge

LUNAR includes a small relay that fetches a destination, rewrites its HTML,
CSS and asset references through the relay and returns a sandboxed response.
Ghost mode uses that relay for outbound links. The Proxy Forge generates and
tests relay endpoint variants and saves the working pool in this browser.

This is not a VPN and it is not a replacement for the browser's network stack.
A relay changes the origin that requests the destination. It cannot uninstall a
browser extension, an endpoint agent or a DNS filter already running on the
device. No relay design can guarantee that a destination, network or filter
will never block a request. Use relays you own or are allowed to use.

## Quick start: self-hosted

```sh
npm ci
npm run build
npm start
# http://localhost:8787
```

`server.mjs` serves `dist` and exposes every alias to the relay core:

- `GET /api/proxy?url=https%3A%2F%2Fexample.com` (also `/proxy`, `/raw`,
  `/fetch`, `/cors`, `/__lunar/proxy`, with or without the `/api/` prefix)
- `GET /api/proxy?u=...`, `?q=...`, `?target=...`, `?dest=...`, `?quest=...`,
  `?uri=...`, `?src=...`, `?link=...`, `?to=...`, `?fetch=...`
- `GET /api/proxy?b64=...`, `?base64=...`, `?b64url=...`, `?hex=...`
- `GET /api/proxy/https%3A%2F%2Fexample.com%2Fpath` (path-embedded target)
- `GET /__lunar/health`

Bare hosts such as `?url=example.com` default to HTTPS. It injects
`<meta name="lunar-relay" content="/api/proxy?url={url}">` into the built
`index.html`. The client sees that meta tag and selects the same-origin relay
without making a boot-time request.

For a LAN or remote host, set `HOST` and `PORT`, and put HTTPS in front of it
(Caddy, Nginx, a tunnel or a platform such as Render). Open the deployed URL,
not `localhost`, from other devices.

```sh
PORT=8787 HOST=0.0.0.0 node server.mjs
```

## Cloudflare Worker

`worker/index.mjs` reuses the same relay core. It can serve one hostname or a
wildcard hostname. Any relay alias path (`/api/proxy`, `/proxy`, `/raw`,
`/fetch`, `/cors`, `/__lunar/proxy`) plus a query target or path-embedded target
is handled by the same code, and rewritten links always point at `/api/proxy`.

```sh
npx wrangler deploy
```

1. Add a proxied DNS record for `relay.example.com` and, for a farm, a wildcard
   `*.relay.example.com` record.
2. Uncomment and edit the `routes` block in `wrangler.toml`.
3. Deploy with Wrangler.
4. Open LUNAR, go to Settings → Proxy Forge, paste
   `https://relay.example.com/api/proxy?url={url}`, test it and use it.

A Worker has no Node DNS lookup. The shared core blocks private IP literals and
localhost names before fetching; Cloudflare also blocks requests to its own
private ranges. Do not add a DNS resolver to a public Worker.

## Wildcard farm

One Worker can answer every subdomain when DNS and routes use a wildcard:

```toml
routes = [
  { pattern = "relay.example.com/*", zone_name = "example.com" },
  { pattern = "*.relay.example.com/*", zone_name = "example.com" }
]
```

Then, in Proxy Forge → Wildcard farm, enter `relay.example.com`, choose a
prefix and count, and press Add farm hosts. The Forge produces lines such as:

```
https://r01.relay.example.com/api/proxy?url={url}
https://r02.relay.example.com/api/proxy?url={url}
```

Each hostname reaches the same Worker, but the destination sees a different
hostname. Wildcard routes and custom hostnames depend on your Cloudflare plan
and DNS setup. If a wildcard route is not available, create several Worker
routes or several Workers instead. Test the generated hosts before relying on
them.

## Netlify

`netlify.toml` builds `dist` and bundles `netlify/functions/proxy.mjs`. The
function serves `/api/proxy`, `/api/raw`, `/api/fetch` and their path-embedded
forms. Netlify serves the static client and the function from the same origin,
but it does not inject the relay meta tag into the static HTML. Add
`/api/proxy?url={url}` as a relay base in Proxy Forge once, or add the meta tag
to the deployed `index.html` yourself.

## Render, Docker and a VPS

- `render.yaml` describes a Render web service using `node server.mjs`.
- `Dockerfile` builds the client and starts the relay on port 8787.
- A plain VPS needs Node 24, `npm ci`, `npm run build`, a process manager and
  HTTPS in front of port 8787.

Do not expose an open relay without rate limiting. Put it behind Cloudflare,
Nginx limits or your platform's WAF, and monitor bandwidth and abuse reports.

## Built-in free providers

`net.mjs` ships only relay bases that passed a live probe on 2026-12-14. The
list is intentionally re-checkable:

```sh
npm run probe:relays
```

`relay-probe.mjs` tests 38 known keyless services against `https://example.com/`
with a 9-second timeout and prints OK/FAIL plus ready-to-paste base lines.
Public relays die and come back; when the probe finds a new one, paste its base
into Proxy Forge → Advanced or add it to `PUBLIC_RELAYS` in `net.mjs`.
Across runs on 2026-12-14, 8 to 13 of 38 answered depending on rate limits
(five Worker encodings, cors.dev, Reef Proxy, Jina Reader, URL to Markdown and
Google Translate every run; AllOrigins raw and cors.eu.org intermittently).
CodeTabs is shut down; corsproxy.io, cors.lol, api.cors.lol, Corsfix and
test.cors.workers.dev require keys or rate-limit shared instances;
isomorphic-git and ThingProxy are gone; yandex, 12ft and Markdowner block this
network.

| Provider | Kind | Template / base | Notes |
| --- | --- | --- | --- |
| Lunar Cloudflare | rewrite | `https://lunar-relay.wisp-server-workers.workers.dev/api/proxy?url={url}` (also `?u=`, `?q=`, `?b64=`, `?hex=`) | Primary; rewrites HTML/CSS, path aliases, sandbox opts into same-origin |
| cors.dev | raw | `https://proxy.cors.dev/?url={url}` | Keyless GET/HEAD, 600 req/min per IP, 6 MiB, CORS `*` or reflected origin |
| Reef Proxy | raw | `https://reef-proxy.onrender.com/get?url={url}` | Keyless raw body, Render cold starts possible |
| AllOrigins | raw | `https://api.allorigins.win/raw?url={url}` | Intermittent; kept after Reef |
| cors.eu.org | raw | `https://cors.eu.org/{raw}` | Prefix-style raw body, CORS `*`, intermittently Cloudflare rate-limited |
| Jina Reader | reader | `https://r.jina.ai/{raw}` | Markdown text view, keyless free tier |
| URL to Markdown | reader | `https://urltomarkdown.herokuapp.com/?url={url}` | Markdown text view, `access-control-allow-origin: *` |
| Google Translate | translate | `https://translate.google.com/translate?sl=auto&tl=en&u={url}` | Redirects to `*.translate.goog`; new tabs only, `frame-ancestors` blocks iframes |

## Using Ghost mode and the Forge

- The shield button in the header (Settings → Network on small screens) toggles
  Ghost mode. The state is stored locally.
- On static hosting (GitHub Pages), the built-in keyless pool is seeded and
  `lunar-worker` is active on the first visit, so Ghost mode works immediately.
  Dead legacy hosts saved by older versions are filtered out on load, and
  built-in providers added since a profile saved its pool are merged in.
- **Proxied browser fallback chain.** `proxiedPage()` in `net.mjs` builds an
  attempt order: the active iframe-capable relay first, then every rewriting
  relay ranked by score (all five Worker encodings are separate entries, so a
  filter that blocks `?url=` still lets `?u=`, `?q=`, `?b64=` and `?hex=`
  through), then raw CORS relays, then reader relays. A failed probe records a
  failure, demotes that relay and moves on. An HTTP block on one Worker variant
  does not skip the other encodings; a network-level error (DNS, connection
  refused, timeout) skips the rest of that hostname. The first success becomes
  active. If everything fails, the page opens directly with a note.
- **Raw relay rendering.** Raw CORS relays cannot rewrite HTML themselves. For
  those, LUNAR fetches the document in the browser, runs `rewriteHtml` on the
  response with the relay's own URL builder (prefix or `?url=` style) and renders
  the result through `srcdoc` in a sandboxed frame without `allow-same-origin`.
  Assets, CSS, scripts, `srcset`, `ping`, dynamic `fetch`/XHR/beacon/EventSource
  and DOM URL setters stay on that raw relay. Link clicks, GET form submits,
  `window.open`, `location.assign/replace` are intercepted in the frame and
  posted to the parent, which calls `proxiedPage()` again for the real target.
- **Reader fallback.** Jina Reader and URL to Markdown return text/markdown with
  permissive CORS and no frame restriction; they are the last iframe fallback
  for pages that refuse the rewriting relays.
- **Google Translate fallback.** `open()` routes external links/new tabs through
  the active rewriting relay. If the saved pool has no rewriting relay at all,
  it falls back to a reader or the Google Translate template. Google's
  `*.translate.goog` response sends `frame-ancestors *.translate.goog`, so it is
  never used inside the LUNAR iframe.
- **Generate** in Proxy Forge probes the rewrite and reader relays one at a
  time with a progress bar, shows one verified proxy link, activates it for
  Ghost mode, and rotates to the next working proxy on each press. Raw relays
  and Google Translate are skipped by the generator because a raw relay cannot
  render a new tab by itself and Google refuses cross-origin framing.
- **Generate & test / saved pool.** Relay entries are ranked by measured latency
  and success history (successes, failures, recent failures); saving a pool
  activates the fastest healthy entry and "Recheck saved pool" re-probes it.
  Health checks and failed requests demote broken relays automatically.
- **Settings → Proxy Forge** holds relay base lines. A base may contain
  `{url}`, `{raw}`, `{b64}` or `{hex}`. Without a token, the Forge tries common
  paths such as `/api/proxy?url={url}`, `/raw?url={url}`, `/fetch?url={url}` and
  `/{raw}`.
- Working relays can be copied or exported as `lunar-relays.json`.
- External games and the game "New tab" action force the active proxy and open
  the destination directly in a new tab, with an anchor-click fallback if a
  popup blocker rejects `window.open`.
- `npm run test:proxy` verifies the relay core, aliases, cloaking headers,
  blocked-upstream detection, client-side rewriting and the self-hosted server.

## Mirrors, link farm and `/proxies/`

The static site also ships `mirrors.mjs` / `make-kit.mjs`: a mirror kit
generator (decoy launcher, SVG wrapper, service-worker mirror loader, iframe
shell), S3 endpoint link multiplication, CDN mirror variants and a `/proxies/`
link hub generated from `mirror.config.json` at build time. `npm run kit`
writes the kit and `links.txt`; Proxy Forge has the same tools under
**Mirror kit**. See [MIRRORS.md](MIRRORS.md) for exact deploy commands, decoy
profiles and config fields.

## Relay API and limits

The relay accepts `GET`, `HEAD`, `POST`, `PUT`, `PATCH` and `DELETE`, forwards a
small safe request header set, follows up to eight redirects and returns CORS
headers.

Outbound request cloaking (applies to Node, Worker and Netlify):

- Sends a current desktop Chrome `User-Agent`, `Accept` (browser default when
  the client did not send one), `Accept-Language`, `Sec-CH-UA`, `Sec-CH-UA-Mobile`,
  `Sec-CH-UA-Platform`, `Upgrade-Insecure-Requests` and `Sec-Fetch-*` headers.
- HTML document fetches are sent as top-level navigations (`Sec-Fetch-Dest:
  document`, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Site: none`,
  `Sec-Fetch-User: ?1`), even when the request reached the relay inside an
  iframe. Subresources keep their own destination type and get a same-origin
  `Referer` on the destination's origin.
- Cookies, `Authorization`, `Origin`, `Referer` from the client and
  `Accept-Encoding` are never forwarded; the runtime negotiates compression.

HTML and CSS rewriting:

- Rewrites `src`, `href`, `action`, `poster`, `formaction`, `data-src`,
  `data-href`, `background`, `manifest`, `longdesc`, `cite`, quoted and
  unquoted; `srcset`/`imagesrcset`; space-separated `ping`; inline `style`
  `url()`/`@import`; `<style>` blocks; meta refresh URLs.
- Removes `<base>`, CSP meta tags (`content-security-policy` and
  `-report-only`), and upstream `integrity`/`crossorigin` attributes because
  rewritten resources no longer match original hashes.
- Injects a runtime shim that keeps `fetch`, `XMLHttpRequest`, `sendBeacon`,
  `EventSource`, `Worker`, `history.pushState/replaceState`,
  `Location.prototype.assign/replace`, `setAttribute`, URL property setters
  (`src`, `href`, `action`, `poster`, `data`), `innerHTML`, `insertAdjacentHTML`
  and `document.write/writeln` on the relay.
- Client-rendered (`srcdoc`) pages use a second shim layer for link clicks, GET
  forms, `window.open` and location navigation; those post a `lunar-page`
  message to the parent LUNAR window, which verifies `event.source` is the
  active frame before routing the destination through `proxiedPage()`.
- Upstream `403`, `407`, `429`, `451` and `503` responses, and HTML challenge
  pages (`Just a moment…`, `cf-chl`, `challenge-platform`, `g-recaptcha`,
  `h-captcha`, `cf-turnstile`, `verify you are human`, etc.) are converted to
  `502` with `x-lunar-blocked: 1` and `x-lunar-upstream-status: <code>` so the
  client fails over instead of displaying the block page.

Limits and behaviour:

- HTTP and HTTPS only; credentials in destinations are rejected.
- Localhost, private IPv4/IPv6 ranges and private DNS answers are blocked. DNS
  is rechecked on every redirect hop on Node. Private-IP literals and localhost
  names are blocked in the Worker as well.
- Text responses are capped at 8 MiB and request bodies at 2 MiB.
- Responses carry `Content-Security-Policy: sandbox ...` and render in an
  opaque origin. The Worker opts into `allow-same-origin
  allow-popups-to-escape-sandbox` because it runs on a separate origin from the
  LUNAR site. Client-rendered `srcdoc` pages never get `allow-same-origin`.
- The relay is a renderer, not a browser. JavaScript-heavy sites, CAPTCHAs,
  streaming players, WebSockets and bot checks often break. `frame-ancestors`
  on a destination's own response does not apply because the relay returns its
  own headers, but script-level frame busting still can.
- Free public relays are best-effort and rate-limited. A relay you control is
  the reliable path.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| External links open directly | Ghost mode is on, and a rewriting relay is in the pool. Run `npm run probe:relays` to see what still answers. |
| Every relay fails | Check connectivity, then `npm run probe:relays`; paste working bases into Proxy Forge → Advanced. |
| Forge probes all fail | The relay must answer with CORS headers; open its `/__lunar/health` and `/api/proxy?url=...` in a tab. Google Translate is expected to fail the Forge probe because it refuses cross-origin fetch/framing. |
| 400 Blocked destination | The target or a redirect resolves to localhost or a private address. |
| 502 with `x-lunar-blocked: 1` | The destination refused the relay or served a challenge; LUNAR moves to the next relay/variant. If every relay is blocked, the destination blocks those egress networks. |
| Page loads without styling | The destination builds URLs in JavaScript or blocks the relay; try another site or the direct address. |
| Raw-relay page shows stale or broken layout | The page needs features the `srcdoc` sandbox cannot provide (cookies, storage, service workers, POST forms); try a rewriting relay. |
| Worker route 404 | DNS is not proxied, the route pattern is wrong, or the plan does not include wildcard routes. |

## Expectations

Routing traffic through a relay does not guarantee access, anonymity or
compliance. Destinations can block the relay's IP or hostname, and a local
filter can block every relay host at once. School and employer policies, local
law and the destination's terms still apply. Keep logs free of credentials,
restrict who can use the relay, and remove it if it is abused.
