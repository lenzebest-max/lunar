# Mirror kit, link farm and `/proxies/`

LUNAR can be fronted the way the big public proxy networks distribute their
links: a decoy static page on many endpoints, an SVG wrapper, a service worker
that boots the real app from a rotating mirror list, bucket link variants, and a
`/proxies/` link hub. Everything here deploys LUNAR on infrastructure you own
(static hosts, S3/R2 buckets, CDN mirrors of your own repo). It does not point
at or depend on third-party proxy hosts.

## What gets generated

`mirrors.mjs` is the single source. `npm run kit` (CLI) and Proxy Forge →
Mirror kit (browser) both use it.

| File | Role |
| --- | --- |
| `index.html` | Decoy launcher page. Registers `sw.js`, primes the shell through the worker, and falls back to framing the first mirror that answers a `no-cors` probe. |
| `index.svg` | Same loader inside an SVG `foreignObject` wrapper. Works as a direct URL, as an `<img>`-looking `.svg` link, and inside `math.html`. |
| `logo.svg` | Identical wrapper so `<bucket>/logo.svg` links also boot the app. |
| `math.html` | Full-viewport iframe shell that loads `index.svg` + `location.hash`. |
| `sw.js` | Service worker that serves the LUNAR app from the mirror list under the kit's own origin, caches assets, and falls back to the cached shell when mirrors are down. |
| `mirror.json` | Manifest: profile, mirror list, generated timestamp, file names. |
| `links.txt` | Written by the CLI when `--bucket` is passed: every S3 endpoint URL for the kit keys. |
| `cdn-links.txt` | Written by the CLI when `--repo` is passed: jsDelivr/jsdmirror/raw.githack URLs for each key. |

Decoy profiles (`CLOAK_PROFILES` in `mirrors.mjs`): `physics` (Motion and Forces
Physics Lab Worksheet), `books` (BullBooks), `math` (Numera), `study` (Study
Library). Each has its own title, description, keywords, favicon, colours and
original worksheet-style body, shown until the iframe takes over and left in
place if every mirror is unreachable.

## CLI

```sh
# default: kit/ folder, mirrors from mirror.config.json, profile study
npm run kit

# specific bucket + region + decoy profile
node make-kit.mjs --bucket lunar-kit --region us-east-1 --profile books

# extra mirrors + different output folder, no service worker (direct iframe only)
node make-kit.mjs --mirrors https://a.example/,https://b.example/ --out kit-b --no-sw

# also print CDN variants if the kit or a built copy is committed to GitHub
node make-kit.mjs --bucket lunar-kit --repo owner/repo --ref main
```

`--bucket` must be a valid S3 bucket name. The CLI prints the exact upload
commands and a ready-to-paste `mirror.config.json` bucket entry.

## Deploying the kit to S3

Only use a bucket you own and control. Exact steps:

1. Generate the kit with your bucket name:

   ```sh
   node make-kit.mjs --bucket my-lunar-kit --region us-east-1 --profile physics
   ```

2. Make the bucket publicly readable for static website/object GET access (or
   put CloudFront in front of it), enable static website hosting if you want
   `/` to resolve to `index.html`, and upload the files with the right
   content types. The service worker **must** be served as JavaScript.

   ```sh
   aws s3 cp kit/index.html s3://my-lunar-kit/index.html --content-type text/html --acl public-read
   aws s3 cp kit/math.html  s3://my-lunar-kit/math.html  --content-type text/html --acl public-read
   aws s3 cp kit/index.svg  s3://my-lunar-kit/index.svg  --content-type image/svg+xml --acl public-read
   aws s3 cp kit/logo.svg   s3://my-lunar-kit/logo.svg   --content-type image/svg+xml --acl public-read
   aws s3 cp kit/sw.js      s3://my-lunar-kit/sw.js      --content-type application/javascript --acl public-read
   ```

3. Open any of the six endpoint forms for the bucket (all serve the same
   object; `links.txt` has the full list). Example with the bucket
   `my-lunar-kit` in `us-east-1`:
   `https://my-lunar-kit.s3.us-east-1.amazonaws.com/index.html`,
   `https://s3.amazonaws.com/my-lunar-kit/index.svg`,
   `https://s3.dualstack.us-east-1.amazonaws.com/my-lunar-kit/index.html`.
4. The launcher registers `./sw.js` with scope `./`, asks the worker for the
   shell (fetched from the mirror list), then shows the app in an iframe. If
   service workers are unavailable or the worker fails, the launcher probes the
   mirror list directly and frames the first reachable mirror.
5. A mirror base must send `Access-Control-Allow-Origin` because the worker
   fetches it cross-origin: GitHub Pages (`Access-Control-Allow-Origin: *`),
   jsDelivr and Cloudflare Pages do. For a self-hosted mirror, add the header.

Serving via Cloudflare R2, Netlify, Vercel, a VPS or any static host works the
same way: upload the kit files, serve `sw.js` as `application/javascript`, and
keep the mirror list pointed at CORS-enabled LUNAR app roots. Service workers
need HTTPS (or localhost).

## Mirror list

Mirrors are the roots of a built LUNAR app (the directory containing
`index.html` and `assets/`). Default: `https://lenzebest-max.github.io/lunar/`.
Add every deployment you create (S3 bucket root, Cloudflare Pages project,
Netlify site, alias hostname). The worker and the launcher try them in order:
first one that returns an HTML shell wins; assets are cached in Cache Storage
per kit version. The service worker deliberately ignores `sw.js`, `index.svg`,
`logo.svg`, `math.html` and `mirror.json` so the kit files themselves stay
reachable after the worker takes control.

## Link lists and `mirror.config.json`

`mirror.config.json` at the repo root feeds the generated `/proxies/` page
(emitted at build time by the Vite plugin in `vite.config.mjs`, and served by
`npm run dev`). Fields:

```json
{
  "site": "https://lenzebest-max.github.io/lunar/",
  "mirrors": ["https://lenzebest-max.github.io/lunar/"],
  "relay": "https://lunar-relay.wisp-server-workers.workers.dev",
  "repo": "lenzebest-max/lunar",
  "ref": "main",
  "buckets": [
    {
      "bucket": "my-lunar-kit",
      "region": "us-east-1",
      "keys": ["index.html", "index.svg", "logo.svg", "math.html"]
    }
  ],
  "cdnFiles": [],
  "targets": ["https://example.com/", "https://en.wikipedia.org/wiki/Main_Page"],
  "relayLimit": 24,
  "profile": "study"
}
```

- `buckets` expands to every S3 endpoint form per key (virtual-hosted,
  path-style, regional, global, dual-stack), matching the shape of the bucket
  link lists: one bucket with four keys yields 24 links.
- `cdnFiles` expands to jsDelivr, Fastly/Gcore/TestingCF/Quantil/OriginFastly
  jsDelivr nodes, jsdmirror, jsd.onmicrosoft.cn, jsd.liiiu.cn,
  raw.githubusercontent.com, raw.githack.com and rawcdn.githack.com for the
  repo/ref/files you list. Empty by default because LUNAR's repo holds source,
  not the built `dist`; list files only if you commit/deploy a built copy.
- `relay` + `targets` generate alias × parameter × encoding × path-embedded
  links for the relay origin (`relayLimit` caps per target; the `/proxies/`
  page can also generate links for any URL typed into its input).
- `mirrors` are listed as site links.

On `/proxies/`: Copy / Open on every row, **Check links** (bounded 8-way
`no-cors` liveness probe; reachable vs blocked/unreachable, not a content
check), **Copy all links**, and **Generate relay links** for a custom target.
`targets` are capped at 12, buckets at 16, keys at 24, mirror list at 64.

## Proxy Forge UI

Settings → Proxy Forge → **Mirror kit · link farm & stealth wrapper** exposes
the same generators: mirror bases, decoy profile, S3 bucket/region, repo/ref;
**Generate mirror links** fills the link list; **Download index.html /
index.svg / sw.js / math.html / mirror.json** saves individual kit files.
The CLI is faster for bulk work and also prints upload commands.

## Tests

`npm run test:mirrors` runs `mirrors.test.mjs`:

- S3 endpoint variants, CDN mirror variants, relay link variants (every
  generated relay URL is parsed back through `targetFromRequest`), normalisation
  and escaping.
- Launcher, SVG wrapper, service worker syntax, kit assembly, CLI output.
- Real Chrome end-to-end when `dist/` exists: generated kit served on one
  origin, CORS-enabled mirror on another; verifies the service-worker loader
  boots LUNAR through `index.html`, directly through `index.svg`, and nested
  through `math.html`, plus the `/proxies/` hub and dynamic link generation.

## What this does not do

It does not deploy to buckets or domains for you, and it does not use other
people's hostnames. It also cannot stop a filter that blocks every mirror
hostname and the relay at once. Use domains and buckets you control.
