# LUNAR

[Open LUNAR](https://lenzebest-max.github.io/lunar/) · [Status](https://lenzebest-max.github.io/lunar/status.html) · [Administration](https://github.com/lenzebest-max/lunar/actions)

![Desktop home](docs/home.jpg)

[Mobile](docs/mobile.jpg) · [Library](docs/games.jpg) · [Game player](docs/play.jpg)

## Run and verify

Use Node 24, npm and Chrome. Run `npm ci`, then `npm run dev`. For a production preview run `npm run build` and `npx vite preview`. Tests start their own preview after a build.

- `npm test` checks the desktop and mobile home, bookmark creation and reload, calculator, settings, keyboard navigation, search destinations, favorites, puzzle startup, a two-player win, notes, direct game launch, Kahoot bot startup, Proxy Forge candidate generation, the proxied browser and private mode. It saves screenshots in shots. External launches are intercepted for URL assertions.
- `npm run extended` exercises additional apps, arcade canvases, tabs, sharing and status. It prints provider responses for human inspection.
- `npm run access` scans eight views (including Chat) with axe WCAG 2.0 and 2.1 A/AA tags. This does not replace manual checks.
- `npm run test:proxy` checks relay URL parsing, variant generation, private-address blocking, HTML/CSS rewriting, the health endpoint and the self-hosted server. It does not need Chrome.
- `npm run test:mirrors` checks the mirror kit generators, CLI output, and (with a built `dist`) a real Chrome run of the service-worker launcher, SVG wrapper, iframe shell and `/proxies/` hub.
- `npm run probe:relays` re-tests 38 known free proxy services and prints working base lines. `npm run kit` writes a deployable mirror kit to `kit/`.
- To target production, set LIVE to the full Pages URL including its trailing slash. `node providers.mjs` opens external providers separately. They may request human verification.
- `node catalog.mjs` checks locally compiled games, writes catalog.json and review.json and refreshes covers by taking browser screenshots. The repository contains a working compiled release.

## Relay, Ghost mode and Proxy Forge

LUNAR can open outbound links and pages through a relay instead of sending the
tab to the destination host. Ghost mode is on by default, and the free built-in
pool is seeded and active on the first visit, so proxying works without any API
key, signup or setup. If every relay fails it falls back to the direct address,
so the site keeps working. The built-in pool contains every free, keyless
provider that answered a live probe on 2026-12-14: five Lunar Cloudflare Worker
encoding variants (URL, short query, base64 and hex), cors.dev, Reef Proxy,
AllOrigins and cors.eu.org raw CORS relays, Jina Reader, URL to Markdown and
Google Translate. Run `npm run probe:relays` to re-test 38 known free services
and print fresh base lines, since public relays die and return often.

The Proxied browser tries relays in layers and moves to the next provider the
moment one fails, returns a block status, or serves a challenge page. Rewriting
relays (the Worker) frame directly. Raw CORS relays (cors.dev, Reef, AllOrigins,
cors.eu.org) are fetched from LUNAR, their HTML is rewritten client-side with the same URL
shim as the Worker, and the result renders in an opaque-origin `srcdoc` frame;
links, forms and popups in that frame post the real destination back to LUNAR,
which routes it through the pool again. Reader relays (Jina, URL to Markdown)
are the text fallback. Google Translate is available for new-tab launches.
Network-level failures skip the rest of that hostname immediately, while an
HTTP block on one Worker variant still tries the remaining encodings.

The Proxy Forge in Settings generates relay variants, tests them one at a time
with a progress bar, saves the working pool and ranks it by latency and success
history. In Proxy Forge, **Generate** probes the built-in relays until one
answers, shows its link in the proxy bar, activates it for Ghost mode, and
rotates to the next verified proxy on each press. Web games open in a sandboxed player inside Lunar. When a rewriting relay is active, the player uses it by default. Connect directly switches the frame to the host and reloads the game. Some providers restrict embedding. External game cards use real game
artwork downloaded from the source sites (1,511 games) with the genre glyph as
a fallback.

A relay changes where the request comes from. It does not uninstall a browser
extension, an endpoint agent or a DNS filter on the device, and no design can
guarantee that a destination, network or filter will never block a request.
Use relays you own or are allowed to use. See [PROXY.md](PROXY.md) for
deployment, endpoints, limits and wildcard host setup. The live GitHub Pages
build is static, so it uses the hosted keyless relay pool by default; you can
also deploy your own relay from this repository.

Navigation: press **Explore** in the header or **Ctrl+K** anywhere to open the
searchable page palette, and use the labeled dock at the bottom. The default
dock includes Chat, Browser is in the header and palette, and Proxy Forge is
included in the dock and palette.

Chat is a Discord-style local hub with `#general`, `#games`, `#proxies` and
`#help` channels. Messages are saved locally and sync live between open LUNAR
tabs with BroadcastChannel; no account or API key is required. The AI
assistant also works without a key and can optionally use a Gemini key if you
paste one.

LUNAR opens straight to the home screen. There is no startup gate, lock screen or panic/geography interstitial, and leaving the tab never changes the title, icon or page. An optional tab cloak remains in Bypass → Stealth links.

## Mirrors, link farm and /proxies/

LUNAR can be fronted the same way public proxy networks spread their links:
a decoy launcher page (`index.html`), an SVG wrapper (`index.svg`,
`logo.svg`), an iframe shell (`math.html`) and a service worker (`sw.js`) that
loads the real app from a mirror list. `npm run kit` or Proxy Forge → Mirror
kit generates the files; upload them to a static host or S3 bucket you own.
Each S3 object expands to six endpoint URLs, and CDN mirror variants cover
jsDelivr, jsdmirror, jsd.onmicrosoft.cn, jsd.liiiu.cn, raw GitHub and
raw.githack. The built site also serves a standalone `/proxies/` link hub
generated from `mirror.config.json`: site mirrors, S3 endpoint links, CDN
links, relay link variants, per-link Copy/Open and a reachability check. Open
it from Settings → Network → Proxies & mirrors or `/proxies/` on any
deployment. See [MIRRORS.md](MIRRORS.md) for the exact upload commands, decoy
profiles and config fields. Deploy only to buckets and hostnames you control.

## Operations

GitHub identity and repository permissions control administrative changes. All workflow logs, inputs and issue threads must be treated as public.

1. [Administration](https://github.com/lenzebest-max/lunar/actions/workflows/admin.yml) accepts an announcement, default season and comma-separated game IDs. Use Run workflow on main. Supply the entire desired configuration each time. Empty fields clear previous values. The job commits public/config.json and triggers Pages. Hidden IDs affect discovery only. Remove a game's files from Git to withdraw direct access. The smoke tests expect bridges and three to be present. Update the fixtures before withdrawing them.
2. [Deployments](https://github.com/lenzebest-max/lunar/actions/workflows/pages.yml) build and test main, then publish dist via GitHub Pages. Restore a prior release by reverting the unwanted commits and pushing to main. Check the live site after deployment.
3. [Health and backup](https://github.com/lenzebest-max/lunar/actions/workflows/health.yml) checks the live deployment daily and saves a Git archive and screenshots for 14 days after success. Inspect failures in Actions. The status page checks configuration, HTML, catalog and one WebAssembly file from your browser. Backups exclude browser data and cloud records.
4. [Catalog](https://github.com/lenzebest-max/lunar/actions/workflows/catalog.yml) builds weekly candidates from [the approved source](https://github.com/skeeto/tatham-puzzles), checks the permission grant, compiles with Emscripten, validates metadata and WebAssembly, loads the games and captures their canvases. Download the review artifact to a separate directory. Compare version.txt, LICENCE, the upstream source diff, review.json, new titles and removals. Only promote reviewed files in public/play, public/covers and public/catalog.json via a tested commit. Preserve the [MIT notice](public/play/LICENCE). Automation never deploys upstream code without a review. Empty review.json means no detected failures among parsed candidates. It cannot certify copyright ownership or every gameplay path.
5. [Issues](https://github.com/lenzebest-max/lunar/issues) handle requests and abuse reports. Use GitHub moderation, close resolved reports and remove sensitive material. Shared URLs encode a visible destination, an alias and an optional client-side expiry. Anyone can change these values. Avoid sharing sensitive destinations. The optional relay is described in [PROXY.md](PROXY.md); it is not enabled on GitHub Pages.
6. Errors from test sessions appear in Actions. There is no browser telemetry collector. Visitors can report failures manually. GitHub may suspend scheduled workflows on inactive repositories, so check the Actions tab periodically.

## Storage and optional services

The local profile is stored under lunar.v1. Settings provides JSON export and deletion. Favorites imports a JSON array of objects with name, url and optional folder. Search opens external tabs. The workspace stores references and cannot inspect, close or secure external pages. Private sessions avoid writing Lunar preferences and history. This does not erase browser, hosting, network or device records. Other Pages projects under this hostname share its storage origin. Avoid sensitive information.

The live deployment supports guests and encrypted profiles on the current device. Select Sign in, then Create account. Use a unique passphrase of at least ten characters. Each profile uses a random salt, PBKDF2-SHA256 (600,000 iterations) and AES-GCM with a fresh nonce per save. Usernames remain visible in browser storage. Sign out before closing for pending writes to finish. Site storage deletion removes all local profiles, and lost passwords cannot be reset. Local encryption does not defend against a compromised browser or other code on the same origin. Exported JSON is unencrypted. Avoid editing a profile in multiple tabs at once.

Run `node signin.mjs` after building for a disposable browser profile test and live Basket Random and Drive Mad launch checks. 

The cloud adapter is disabled. To enable the unverified optional Supabase adapter, provision a project, apply [schema.sql](schema.sql) once, configure magic-link redirects for your deployment URL, and set the repository Actions variables VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Only the public publishable key is appropriate. Never place service credentials in a client build. Redeploy. Test two separate users for isolation, email return, manual save/restore, avatar size, sign-out and self-deletion before inviting users. Save/restore excludes history and editor contents. Cloud saves replace previous snapshots. Database monitoring and backups must be managed separately by the provider. Prefer a dedicated trusted origin before enabling accounts.

The assistant sends prompts directly to Google using a key supplied in memory by the visitor. It has no bundled credentials. API availability and costs depend on the visitor's account. Music supports local files and an external SomaFM stream. City lookups use Open-Meteo, definitions use Datamuse and translation opens Google Translate. External services have their own privacy terms.

## Game directory

The release lists 45 on-site games plus 1,511 outbound destinations. Choose On Lunar or External to filter them. External launches take the visitor to a third-party page and are subject to its availability, advertising and regional restrictions. The catalog uses public title, author and category facts and original graphics. No game files from Poki or TwoPlayerGames are mirrored.

Run `node directory.mjs` and `node classify.mjs` in sequence to generate a candidate directory from public Poki category pages and its sitemap plus four verified TwoPlayerGames pages. The weekly Catalog workflow includes this step in its review artifact. Check titles, hostnames, categories and links before promoting. Directory membership does not establish that a game will play in every browser.

## Bypass toolkit, game tools, network, community and full music

- **Bypass** (Explore → Bypass) groups the school-filter toolkit. **Filters** runs a DoH comparison across Cloudflare, Google and Quad9, probes the host directly and generates percent-encoded, Base64 redirector, Google Translate, Wayback and Google redirect variants. **Stealth links** builds base64/hex-encoded relay links for every pool relay, a cloaked `about:blank` launcher (`study-notes.html`) and a persistent tab cloak. **Monitoring** scans for known monitoring-extension fingerprints, lists IDs for GoGuardian, ContentKeeper, Lightspeed, Securly, Blocksi, Hapara and others, and provides copyable chrome:// pages and removal steps. **Trackers** explains the built-in tracker termination: `trackers.mjs` strips advertising, analytics, social-pixel and filter-telemetry tags inside `proxy-fetch.mjs` before rewriting and in client-side raw rendering, with custom domains, a privacy sweep and a downloadable hosts list. **GoGuardian · ContentKeeper** profiles switch the active relay and open stealth links. **Tester keys** generates and redeems self-verifying `LUNAR-…` keys; seeded keys live in `public/tester-keys.json` and `?tester=KEY` redeems automatically.
- **Proxy Forge** probes the built-in pool in parallel: **Generate** returns one verified working proxy, and **Generate 12 working proxies** returns at least 12 verified links (fastest first) with Use/Copy/Open for each; the built-in pool now has 12 geography-notes.top fronts plus hex variants and the relay/api hosts.
- **Game tools** runs Kahoot lobby bots directly in the browser: enter the PIN, press Start and every bot requests its session token through the Worker (`/api/kahoot/session`), opens its CometD socket through the Worker WebSocket proxy (`/api/kahoot/ws`), joins, answers each question on a delay and leaves on Stop — nothing to install or run. `public/scripts/kahoot-lobby-bot.mjs` remains as an optional CLI copy. The Blooket tab ships `public/scripts/blooket-cheats.js`, a console panel with Set gold (Gold Quest live sync), Every answer correct, Auto answer and Highlight answers.
- **Games** play their **actual HTML inline** (fetched through the relay with absolute asset URLs and injected via `srcdoc`) both inside LUNAR and in an `about:blank` tab that contains only the game, plus an **Open direct tab** option — all through probed relay fronts on `geography-notes.top` with encoded b64/hex links. The standalone Browser tab is gone; Home is the browser. **Minecraft 26.3** (Eaglercraft) is included and streamed as one self-contained HTML build through the Worker `/api/eagler/26.3` endpoint. `public/direct-games.json` resolves all 1,511 directory entries; the Worker's `/api/game` endpoint turns each Poki embed wrapper into its current signed game build; the relay strips Poki's sitelock SDK, injects a neutral stub and rewrites game assets path-relative so engines find their files. `game-launch.mjs` opens the tab synchronously, probes relays until one answers and navigates straight to the working build. Regenerate the map with `node direct-games.mjs` after refreshing the directory.
- **Network** scans a chosen subnet and port list from the browser, identifies Cast/DIAL/projector ports, opens device panels and casts the current screen through Remote Playback / Cast / AirPlay. Browsers limit HTTPS pages from reaching plain-HTTP LAN devices, so results depend on the device and Private Network Access policy.
- **Home is the browser**: the landing page embeds the proxied browser (address bar, relay badge, history, fullscreen) under the compact LUNAR search and bookmarks. A persistent left sidebar lists every page, with mobile bottom navigation below 1100px.
- **Chat** is a full Discord-style workspace: server rail, categorised channels, member list with presence, markdown (bold/italic/code/blocks), links, @mentions, replies, emoji reactions, message delete, search and a full emoji picker while still saving locally and syncing across tabs.
- **Add-on Studio** (Apps → Add-on Studio) gives users a template-driven editor for **cosmetics** (global CSS themes), **widgets** and **feature** mini-apps (HTML/CSS/JS in sandboxed iframes). Add-ons can be saved, enabled/disabled, exported/imported as JSON, previewed live, and submitted for review via a prefilled GitHub issue; enabled widgets appear on the Home page and enabled cosmetics apply across LUNAR. Built-in templates: Aurora Accent CSS, Quick Notes widget and Focus Timer feature.
- **Themes & easter eggs**: Christmas and Winter themes with animated lights, snow banks, festive moon, Blizzard effect and extra snow; the default December season is Christmas. Easter eggs: type `snow`, `santa`, `party`, `calm` or `lunar`, enter the Konami code (↑↑↓↓←→←→BA) or click the moon five times.
- **Community** is a public server directory. The Cloudflare Worker exposes `/api/servers` (GET list, POST register, DELETE with the `REGISTRY_ADMIN` secret header) backed by the `LUNAR_SERVERS` KV namespace; `wrangler.toml` carries the binding. Built-in seeds live in `public/servers.json` and include the new geography-notes.top fronts and relay hosts.
- **Movies & Music** streams free movies, classic TV, archive films, Creative Commons albums, live concerts and SomaFM radio directly from the Internet Archive and SomaFM — no Spotify or Apple Music account needed. **Music → Full playback** remains optional for visitors who want to connect their own Spotify/Apple accounts.
- **Music → Full playback** adds Spotify via PKCE + the Web Playback SDK (visitor supplies a Client ID; Premium required for full tracks; embed fallback) and Apple Music via MusicKit JS v3 (visitor supplies a developer token; subscription required for full tracks; iTunes search, previews and the official embed as fallbacks).
- **Entertainment → GeForce NOW** hands off to the native client's `geforcenow://` protocol, launches `play.geforcenow.com` or a game deep link through the relay, and downloads Windows/Linux native launcher shortcuts using NVIDIA's documented `--url-route` parameters.

The Worker must be redeployed once for the community registry: `npx wrangler deploy`. Optionally set a moderation key with `npx wrangler secret put REGISTRY_ADMIN`.

### Cloudflare deployment (geography-notes.top)

The site and its relay sub-servers run on Cloudflare in zone `geography-notes.top`:

- Site mirrors (custom domains on `lunar-site`): `geography-notes.top`, `www.geography-notes.top`, `lunar.geography-notes.top`, `app.geography-notes.top`, `play.geography-notes.top`, `games.geography-notes.top`, `home.geography-notes.top`.
- Relay fronts (12 custom domains on the chained front worker): `notes-hub-4x`, `study-desk-9k`, `geo-library-2m`, `study-hub-7k`, `notes-desk-3x`, `geo-notes-8m`, `class-notes-5x`, `study-lab-4x`, `notes-pad-6k`, `geo-guide-2m`, `class-hub-9x`, `revision-desk-7k` under `geography-notes.top`, serving `/assets/app.js?b64=…` and `/api/proxy/…`.
- Worker hosts (custom domains on `lunar-relay`): `relay.geography-notes.top` and `api.geography-notes.top`, plus the original workers.dev hostname. They serve the relay, `/api/game`, `/api/kahoot/session`, `/api/kahoot/ws` and `/api/servers`.

- `npm run deploy:site` builds `dist/` and uploads it to `lunar-site` using `wrangler.site.toml`.
- `npm run deploy:worker` updates `lunar-relay` using `wrangler.toml`.
- The chained front worker is deployed from `chain-worker/` with the same `proxy-fetch.mjs` and `trackers.mjs` as the main relay.
- `mirror.config.json` lists `https://geography-notes.top/` as the primary site and includes both Cloudflare hostnames and GitHub Pages as mirrors.

## Credits

LUNAR's five original games accompany 40 puzzles by Simon Tatham and contributors. See [puzzle license](public/play/LICENCE), [compiled revision](public/play/version.txt) and [dependency notices](public/credits.txt). The earlier Noct portal inspired the entertainment sections. No Noct source or user database was imported.

