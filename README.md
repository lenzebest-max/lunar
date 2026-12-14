# LUNAR

[Open LUNAR](https://lenzebest-max.github.io/lunar/) · [Status](https://lenzebest-max.github.io/lunar/status.html) · [Administration](https://github.com/lenzebest-max/lunar/actions)

![Desktop home](docs/home.jpg)

[Mobile](docs/mobile.jpg) · [Library](docs/games.jpg) · [Game player](docs/play.jpg)

## Run and verify

Use Node 24, npm and Chrome. Run `npm ci`, then `npm run dev`. For a production preview run `npm run build` and `npx vite preview`. Tests start their own preview after a build.

- `npm test` checks the desktop and mobile home, bookmark creation and reload, calculator, settings, keyboard navigation, search destinations, favorites, puzzle startup, a two-player win, notes and private mode. It saves screenshots in shots. External launches are intercepted for URL assertions.
- `npm run extended` exercises additional apps, arcade canvases, tabs, sharing and status. It prints provider responses for human inspection.
- `npm run access` scans seven views with axe WCAG 2.0 and 2.1 A/AA tags. This does not replace manual checks.
- To target production, set LIVE to the full Pages URL including its trailing slash. `node providers.mjs` opens external providers separately. They may request human verification.
- `node catalog.mjs` checks locally compiled games, writes catalog.json and review.json and refreshes covers by taking browser screenshots. The repository contains a working compiled release.

## Operations

GitHub identity and repository permissions control administrative changes. All workflow logs, inputs and issue threads must be treated as public.

1. [Administration](https://github.com/lenzebest-max/lunar/actions/workflows/admin.yml) accepts an announcement, default season and comma-separated game IDs. Use Run workflow on main. Supply the entire desired configuration each time. Empty fields clear previous values. The job commits public/config.json and triggers Pages. Hidden IDs affect discovery only. Remove a game's files from Git to withdraw direct access. The smoke tests expect bridges and three to be present. Update the fixtures before withdrawing them.
2. [Deployments](https://github.com/lenzebest-max/lunar/actions/workflows/pages.yml) build and test main, then publish dist via GitHub Pages. Restore a prior release by reverting the unwanted commits and pushing to main. Check the live site after deployment.
3. [Health and backup](https://github.com/lenzebest-max/lunar/actions/workflows/health.yml) checks the live deployment daily and saves a Git archive and screenshots for 14 days after success. Inspect failures in Actions. The status page checks configuration, HTML, catalog and one WebAssembly file from your browser. Backups exclude browser data and cloud records.
4. [Catalog](https://github.com/lenzebest-max/lunar/actions/workflows/catalog.yml) builds weekly candidates from [the approved source](https://github.com/skeeto/tatham-puzzles), checks the permission grant, compiles with Emscripten, validates metadata and WebAssembly, loads the games and captures their canvases. Download the review artifact to a separate directory. Compare version.txt, LICENCE, the upstream source diff, review.json, new titles and removals. Only promote reviewed files in public/play, public/covers and public/catalog.json via a tested commit. Preserve the [MIT notice](public/play/LICENCE). Automation never deploys upstream code without a review. Empty review.json means no detected failures among parsed candidates. It cannot certify copyright ownership or every gameplay path.
5. [Issues](https://github.com/lenzebest-max/lunar/issues) handle requests and abuse reports. Use GitHub moderation, close resolved reports and remove sensitive material. No automatic redirects or server proxy are provided. Shared URLs encode a visible destination, an alias and an optional client-side expiry. Anyone can change these values. Avoid sharing sensitive destinations.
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

## Credits

LUNAR's five original games accompany 40 puzzles by Simon Tatham and contributors. See [puzzle license](public/play/LICENCE), [compiled revision](public/play/version.txt) and [dependency notices](public/credits.txt). The earlier Noct portal inspired the entertainment sections. No Noct source or user database was imported.

