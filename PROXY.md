# Relay, Ghost mode and Proxy Forge

LUNAR includes a small relay that fetches a destination, rewrites its HTML,
CSS and asset references through the relay and returns a sandboxed response.
Ghost mode uses that relay for outbound links. The Proxy Forge generates and
tests relay endpoint variants and saves the working pool in this browser.

This is not a VPN and it is not a replacement for the browser's network stack.
A relay changes the origin that requests the destination. It cannot uninstall a
browser extension, an endpoint agent or a DNS filter already running on the
device. A website cannot disable GoGuardian, a school profile, a firewall or a
device policy. Use this only where you have permission to do so.

## Quick start: self-hosted

```sh
npm ci
npm run build
npm start
# http://localhost:8787
```

`server.mjs` serves `dist` and exposes:

- `GET /api/proxy?url=https%3A%2F%2Fexample.com`
- `GET /api/proxy?u=...`, `?q=...`, `?b64=...`, `?hex=...`
- `GET /__lunar/health`

It injects `<meta name="lunar-relay" content="/api/proxy?url={url}">` into the
built `index.html`. The client sees that meta tag and selects the same-origin
relay without making a boot-time request. Ghost mode then routes external links
through it.

For a LAN or remote host, set `HOST` and `PORT`, and put HTTPS in front of it
(Caddy, Nginx, a tunnel or a platform such as Render). Open the deployed URL,
not `localhost`, from other devices.

```sh
PORT=8787 HOST=0.0.0.0 node server.mjs
```

## Cloudflare Worker

`worker/index.mjs` reuses the same relay core. It can serve one hostname or a
wildcard hostname.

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
function is available at `/api/proxy`. Netlify serves the static client and the
function from the same origin, but it does not inject the relay meta tag into
the static HTML. Add `/api/proxy?url={url}` as a relay base in Proxy Forge once,
or add the meta tag to the deployed `index.html` yourself.

## Render, Docker and a VPS

- `render.yaml` describes a Render web service using `node server.mjs`.
- `Dockerfile` builds the client and starts the relay on port 8787.
- A plain VPS needs Node 24, `npm ci`, `npm run build`, a process manager and
  HTTPS in front of port 8787.

Do not expose an open relay without rate limiting. Put it behind Cloudflare,
Nginx limits or your platform's WAF, and monitor bandwidth and abuse reports.

## Using Ghost mode and the Forge

- The shield button in the header (Settings → Network on small screens) toggles
  Ghost mode. The state is stored locally.
- The proxy generator is **free and keyless**: it never requires an API key or
  signup. On static hosting (GitHub Pages), the built-in keyless relays are
  seeded and the primary relay is active on the first visit, so Ghost mode works
  immediately. The built-in list contains only verified working relays: five
  Worker encoding variants (url, u, q, base64, hex), a Jina Reader text
  fallback, and Reef Proxy (`/get?url=`) as a keyless API/data fallback. Raw
  CORS relays are never used for page navigation because they cannot rewrite
  relative assets; HTML pages always use a rewriting relay or the reader.
  Dead public CORS relays were removed and legacy saved entries are filtered
  out automatically.
- **Generate** in Proxy Forge probes candidates one at a time with a progress
  bar and a proxy bar, activates exactly one verified proxy for Ghost mode, and
  rotates to the next working proxy each time you press it again. Failed probes
  are skipped, and the Browser page can also refresh the fastest free relay.
  Health checks and failed requests automatically demote broken relays and fall
  through to the next ranked relay.
- The Cloudflare Worker deployment opts into `allow-same-origin` with
  `allow-popups-to-escape-sandbox` in its content sandbox. Because the Worker
  runs on a separate `workers.dev` origin, proxied pages can run modern scripts
  and storage without accessing LUNAR's own storage. Same-origin Node/Netlify
  deployments keep the opaque sandbox. Upstream SRI `integrity`/`crossorigin`
  attributes are removed during rewriting because rewritten resources no longer
  match their original hashes.
- **Settings → Proxy Forge** holds relay base lines. A base may contain
  `{url}`, `{raw}`, `{b64}` or `{hex}`. Without a token, the Forge tries common
  paths such as `/api/proxy?url={url}`, `/raw?url={url}` and `/{raw}`.
- **Generate & test** creates candidates and probes them with bounded
  concurrency. Nothing is requested until you press a test button.
- Working relays can be saved as the active pool, copied, exported as
  `lunar-relays.json` or opened in the proxied browser.
- External games and the game "New tab" action force the active proxy and open
  the destination directly in a new tab, with an anchor-click fallback if a
  popup blocker rejects `window.open`.
- The pool is ranked by measured latency and saved success history (successes,
  failures and recent failures). Saving a working pool activates the fastest
  healthy relay; **Test saved pool** re-probes the saved list and updates the
  scores. Failed probes during browsing or app requests demote a relay and the
  next healthy relay is selected automatically.
- The browser page loads the active relay in a sandboxed iframe. A relay that
  rewrites HTML works best. Sites that need service workers, strict anti-bot
  checks, WebSockets or cross-origin JavaScript may fail.
- `npm run test:proxy` verifies the core and the self-hosted server.

## Relay API and limits

The relay accepts `GET`, `HEAD`, `POST`, `PUT`, `PATCH` and `DELETE`, forwards a
small safe header set, follows up to six redirects and returns CORS headers.
HTML and CSS are rewritten; `srcset`, inline styles, `<base>`, CSP meta tags and
refresh meta tags are handled. A small script shims `fetch`, `XMLHttpRequest`
and `window.open` inside rewritten documents.

Limits and behaviour:

- HTTP and HTTPS only; credentials in destinations are rejected.
- Localhost, private IPv4/IPv6 ranges and private DNS answers are blocked. DNS
  is rechecked on every redirect hop on Node.
- Text responses are capped at 8 MiB and request bodies at 2 MiB.
- Cookies, `Authorization` and most request headers are not forwarded.
- Responses carry `Content-Security-Policy: sandbox ...` and render in an
  opaque origin. Service workers and same-origin storage are unavailable.
- The relay is a renderer, not a browser. JavaScript-heavy sites, CAPTCHAs,
  streaming players and bot checks often break.
- Public CORS relays in the built-in list are best-effort examples. Several are
  routinely rate-limited or offline. They are not a reliable bypass. A relay
  you control is the reliable path.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| External links open directly | Ghost mode is on, and Proxy Forge shows an active relay. |
| Forge probes all fail | The relay must answer with CORS headers; open its `/__lunar/health` and `/api/proxy?url=...` in a tab. |
| 400 Blocked destination | The target or a redirect resolves to localhost or a private address. |
| Page loads without styling | The destination builds URLs in JavaScript or blocks the relay; try another site or the direct address. |
| 502 or timeout | The destination blocks datacenter IPs, the relay is rate-limited, or the timeout is too low. |
| Worker route 404 | DNS is not proxied, the route pattern is wrong, or the plan does not include wildcard routes. |

## Expectations

Routing traffic through a relay does not guarantee access, anonymity or
compliance. Destinations can block the relay's IP or hostname. School and
employer policies, local law and the destination's terms still apply. Keep
logs free of credentials, restrict who can use the relay, and remove it if it is
abused.
