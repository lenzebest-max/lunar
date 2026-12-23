// Client-side proxy engine. A relay is a URL template containing {url},
// {raw}, {b64} or {hex}. The active relay is used synchronously for external
// launches; the browser view and Forge use the same pool. Kinds:
//   rewrite   - HTML/CSS rewriting relay, framed directly
//   reader    - text/markdown reader, framed directly
//   cors      - raw CORS relay, rendered through client-side rewriting
//   translate - top-level Google Translate proxy (frames itself out of iframes)

import { rewriteHtml } from "./proxy-fetch.mjs";

const STORE = "lunar.proxy.v3";

/* Clean app + relay hosts. Every one of these serves the full LUNAR app and
   the same-origin relay/API, so links can rotate across unrelated domains
   (pages.dev, workers.dev) instead of depending on one hostname. Keep the
   names neutral and study-related; never add a hostname containing words
   like proxy, relay, unblocked, games or lunar. */
export const CLEAN_APP_HOSTS = [
  "map-notes-pages.pages.dev",
  "geography-revision-notes.pages.dev",
  "study-guides-portal.pages.dev",
  "world-geography-hub.pages.dev",
  "class-notes-library.pages.dev",
  "revision-resources.pages.dev",
  "history-study-guides.pages.dev",
  "social-studies-notes.pages.dev",
  "geography-atlas-online.pages.dev",
  "homework-help-notes.pages.dev",
  "study-notes-daily.pages.dev",
  "study-atlas-notes.pages.dev",
  "geography-study-guide.pages.dev",
  "class-revision-hub.pages.dev",
  "map-work-help.pages.dev",
  "world-atlas-learning.pages.dev",
  "homework-notes-hub.pages.dev",
  "exam-revision-notes.pages.dev",
  "daily-study-guides.pages.dev",
  "school-notes-portal.pages.dev",
  "study-notes-portal.wisp-server-workers.workers.dev",
  "study-guides-pages.wisp-server-workers.workers.dev",
  "geography-revision-hub.wisp-server-workers.workers.dev",
  "map-skills-notes.wisp-server-workers.workers.dev",
  "world-geography-guides.wisp-server-workers.workers.dev",
  "study-resources-portal.wisp-server-workers.workers.dev",
  "class-notes-desk.wisp-server-workers.workers.dev",
  "revision-notes-online.wisp-server-workers.workers.dev",
  "geography-atlas-study.wisp-server-workers.workers.dev",
  "homework-study-guides.wisp-server-workers.workers.dev",
  "social-studies-notes-w.wisp-server-workers.workers.dev",
  "history-revision-hub.wisp-server-workers.workers.dev",
];
export const CLEAN_APP_ORIGINS = CLEAN_APP_HOSTS.map((host) => "https://" + host);

/* Hosts that answer the relay with url/u/q/b64/hex encodings. The front hosts
   look like static study-site assets and chain through a second relay service
   server-side, so the browser only ever contacts an innocuous study hostname.
   Requests to these hosts always carry an obfuscated target (base64url or hex,
   chosen at random) so the destination never appears in plaintext. */
const RELAY_HOSTS = new Set([
  ...CLEAN_APP_HOSTS,
  "geography-notes.top",
  "www.geography-notes.top",
  "study-notes-portal.wisp-server-workers.workers.dev",
  "notes-hub-4x.geography-notes.top",
  "study-desk-9k.geography-notes.top",
  "geo-library-2m.geography-notes.top",
  "study-hub-7k.geography-notes.top",
  "notes-desk-3x.geography-notes.top",
  "geo-notes-8m.geography-notes.top",
  "class-notes-5x.geography-notes.top",
  "study-lab-4x.geography-notes.top",
  "notes-pad-6k.geography-notes.top",
  "geo-guide-2m.geography-notes.top",
  "class-hub-9x.geography-notes.top",
  "revision-desk-7k.geography-notes.top",
  "notes-hub-8k.geography-notes.top",
  "study-desk-4x.geography-notes.top",
  "geo-library-7m.geography-notes.top",
  "study-hub-5k.geography-notes.top",
  "notes-desk-9x.geography-notes.top",
  "geo-notes-3m.geography-notes.top",
  "class-notes-8x.geography-notes.top",
  "study-lab-6x.geography-notes.top",
  "notes-pad-2k.geography-notes.top",
  "geo-guide-9m.geography-notes.top",
  "class-hub-4x.geography-notes.top",
  "revision-desk-2k.geography-notes.top",
  "notes-hub-7m.geography-notes.top",
  "study-desk-3k.geography-notes.top",
  "geo-library-4x.geography-notes.top",
  "study-hub-2m.geography-notes.top",
  "notes-desk-6k.geography-notes.top",
  "geo-notes-5x.geography-notes.top",
  "class-notes-2m.geography-notes.top",
  "study-lab-9k.geography-notes.top",
  "relay.geography-notes.top",
  "api.geography-notes.top",
  "lunar-relay.wisp-server-workers.workers.dev",
  "suxlkhwjwyiv.wisp-server-workers.workers.dev",
  "rkdwsnnavuop.wisp-server-workers.workers.dev",
]);
/* Two-hop fronts: browser -> outer front -> inner raw relay -> destination. */
const CHAIN_HOSTS = new Set([
  ...CLEAN_APP_HOSTS,
  "geography-notes.top",
  "www.geography-notes.top",
  "study-notes-portal.wisp-server-workers.workers.dev",
  "notes-hub-4x.geography-notes.top",
  "study-desk-9k.geography-notes.top",
  "geo-library-2m.geography-notes.top",
  "study-hub-7k.geography-notes.top",
  "notes-desk-3x.geography-notes.top",
  "geo-notes-8m.geography-notes.top",
  "class-notes-5x.geography-notes.top",
  "study-lab-4x.geography-notes.top",
  "notes-pad-6k.geography-notes.top",
  "geo-guide-2m.geography-notes.top",
  "class-hub-9x.geography-notes.top",
  "revision-desk-7k.geography-notes.top",
  "notes-hub-8k.geography-notes.top",
  "study-desk-4x.geography-notes.top",
  "geo-library-7m.geography-notes.top",
  "study-hub-5k.geography-notes.top",
  "notes-desk-9x.geography-notes.top",
  "geo-notes-3m.geography-notes.top",
  "class-notes-8x.geography-notes.top",
  "study-lab-6x.geography-notes.top",
  "notes-pad-2k.geography-notes.top",
  "geo-guide-9m.geography-notes.top",
  "class-hub-4x.geography-notes.top",
  "revision-desk-2k.geography-notes.top",
  "notes-hub-7m.geography-notes.top",
  "study-desk-3k.geography-notes.top",
  "geo-library-4x.geography-notes.top",
  "study-hub-2m.geography-notes.top",
  "notes-desk-6k.geography-notes.top",
  "geo-notes-5x.geography-notes.top",
  "class-notes-2m.geography-notes.top",
  "study-lab-9k.geography-notes.top",
]);

// Study hosts shown in the app and link generator: only neutral
// geography-notes.top fronts, the root domain and the portal Worker. Internal
// fallbacks (relay/api hosts, CORS readers, direct workers) stay hidden.
export function isStealthRelay(relay) {
  if (!relay || typeof relay.base !== "string" || !relay.base) return false;
  const masked = relay.base.replace(/\{[^}]+\}/g, "x");
  if (
    /(^|[./_-])(relay|relays|proxy|proxies|cors|allorigins|codetabs|jina)([./_-]|$)/i.test(
      masked,
    )
  )
    return false;
  const userCustom =
    relay.self || /^(c-|farm-|community-)/.test(String(relay.id || ""));
  if (userCustom) return true;
  if (relay.kind && relay.kind !== "rewrite") return false;
  try {
    const host = new URL(masked).hostname.toLowerCase();
    if (CLEAN_APP_HOSTS.includes(host)) return true;
    if (host === "geography-notes.top" || host === "www.geography-notes.top") return true;
    return (
      host.endsWith(".geography-notes.top") && !/^(relay|api|proxy)\./i.test(host)
    );
  } catch {
    return false;
  }
}

// The working provider is the same clean root site the app is served from
// (or the root when viewed from a mirror). Old relay subdomains stay internal
// fallbacks only and are never shown or generated.
export function isPrimaryRelay(relay) {
  return !!relay && (
    relay.id === "root-notes" ||
    relay.id === "alt-notes" ||
    /^mirror-/.test(String(relay.id || "")) ||
    relay.cleanHost === true
  );
}

export function isCleanOrigin(origin) {
  try {
    return CLEAN_APP_HOSTS.includes(new URL(origin).hostname.toLowerCase());
  } catch {
    return false;
  }
}

export const PRIMARY_STUDY_ORIGIN = "https://geography-notes.top";

// Only relays verified to respond are built in. The first three are our
// double-hop fronts on geography-notes.top; the rest are fallbacks.
export const PUBLIC_RELAYS = [
  {
    id: "front-notes",
    name: "Lunar CDN Â· Notes",
    base: "https://notes-hub-4x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "root-notes",
    name: "Lunar CDN - Home",
    base: "https://geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "alt-notes",
    name: "Lunar CDN - Portal",
    base: "https://study-notes-portal.wisp-server-workers.workers.dev/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-study",
    name: "Lunar CDN Â· Desk",
    base: "https://study-desk-9k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-geo",
    name: "Lunar CDN Â· Geo",
    base: "https://geo-library-2m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-study7k",
    name: "Lunar CDN - Hub",
    base: "https://study-hub-7k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-notes3x",
    name: "Lunar CDN - Notes 3",
    base: "https://notes-desk-3x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-geo8m",
    name: "Lunar CDN - Geo 8",
    base: "https://geo-notes-8m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-class5x",
    name: "Lunar CDN - Class",
    base: "https://class-notes-5x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-lab4x",
    name: "Lunar CDN - Lab",
    base: "https://study-lab-4x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-pad6k",
    name: "Lunar CDN - Pad",
    base: "https://notes-pad-6k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-guide2m",
    name: "Lunar CDN - Guide",
    base: "https://geo-guide-2m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-hub9x",
    name: "Lunar CDN - Class Hub",
    base: "https://class-hub-9x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-revision7k",
    name: "Lunar CDN - Revision",
    base: "https://revision-desk-7k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-hub8k",
    name: "Lunar CDN - Hub 8",
    base: "https://notes-hub-8k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-desk4x",
    name: "Lunar CDN - Desk 4",
    base: "https://study-desk-4x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-lib7m",
    name: "Lunar CDN - Library",
    base: "https://geo-library-7m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-hub5k",
    name: "Lunar CDN - Hub 5",
    base: "https://study-hub-5k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-desk9x",
    name: "Lunar CDN - Desk 9",
    base: "https://notes-desk-9x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-notes3m",
    name: "Lunar CDN - Notes 3M",
    base: "https://geo-notes-3m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-class8x",
    name: "Lunar CDN - Class 8",
    base: "https://class-notes-8x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-lab6x",
    name: "Lunar CDN - Lab 6",
    base: "https://study-lab-6x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-pad2k",
    name: "Lunar CDN - Pad 2",
    base: "https://notes-pad-2k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-guide9m",
    name: "Lunar CDN - Guide 9",
    base: "https://geo-guide-9m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-class4x",
    name: "Lunar CDN - Class 4",
    base: "https://class-hub-4x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-revision2k",
    name: "Lunar CDN - Revision 2",
    base: "https://revision-desk-2k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-hub7m",
    name: "Lunar CDN - Hub 7",
    base: "https://notes-hub-7m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-desk3k",
    name: "Lunar CDN - Desk 3",
    base: "https://study-desk-3k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-lib4x",
    name: "Lunar CDN - Library 4",
    base: "https://geo-library-4x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-hub2m",
    name: "Lunar CDN - Hub 2",
    base: "https://study-hub-2m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-desk6k",
    name: "Lunar CDN - Desk 6",
    base: "https://notes-desk-6k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-notes5x",
    name: "Lunar CDN - Notes 5",
    base: "https://geo-notes-5x.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-class2m",
    name: "Lunar CDN - Class 2",
    base: "https://class-notes-2m.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-lab9k",
    name: "Lunar CDN - Lab 9",
    base: "https://study-lab-9k.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "front-study7k-hex",
    name: "Lunar CDN - Hub Hex",
    base: "https://study-hub-7k.geography-notes.top/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "front-notes3x-hex",
    name: "Lunar CDN - Notes 3 Hex",
    base: "https://notes-desk-3x.geography-notes.top/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "front-geo8m-hex",
    name: "Lunar CDN - Geo 8 Hex",
    base: "https://geo-notes-8m.geography-notes.top/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "front-class5x-hex",
    name: "Lunar CDN - Class Hex",
    base: "https://class-notes-5x.geography-notes.top/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "front-notes-hex",
    name: "Lunar CDN - Notes Hex",
    base: "https://notes-hub-4x.geography-notes.top/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "front-study-hex",
    name: "Lunar CDN - Desk Hex",
    base: "https://study-desk-9k.geography-notes.top/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "relay-geo",
    name: "Lunar CDN - Backup",
    base: "https://relay.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "relay-geo-hex",
    name: "Lunar CDN - Backup Hex",
    base: "https://relay.geography-notes.top/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "api-geo",
    name: "Lunar CDN - Backup 2",
    base: "https://api.geography-notes.top/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-b64",
    name: "Lunar CDN - Cloud Â· Shield",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-hex",
    name: "Lunar CDN - Cloud Â· Hex",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "suxlkhwjwyiv-b64",
    name: "Lunar CDN - Cloud 2 Â· Shield",
    base: "https://suxlkhwjwyiv.wisp-server-workers.workers.dev/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "suxlkhwjwyiv-hex",
    name: "Lunar CDN - Cloud 2 Â· Hex",
    base: "https://suxlkhwjwyiv.wisp-server-workers.workers.dev/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "rkdwsnnavuop-b64",
    name: "Lunar CDN - Cloud 3 Â· Shield",
    base: "https://rkdwsnnavuop.wisp-server-workers.workers.dev/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "rkdwsnnavuop-hex",
    name: "Lunar CDN - Cloud 3 Â· Hex",
    base: "https://rkdwsnnavuop.wisp-server-workers.workers.dev/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker",
    name: "Lunar CDN - Cloud",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/assets/app.js?url={url}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-u",
    name: "Lunar CDN - Cloud Â· Short",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/assets/app.js?u={url}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-q",
    name: "Lunar CDN - Cloud Â· Query",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/assets/app.js?q={url}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-b64",
    name: "Lunar CDN - Cloud Â· Base64",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/assets/app.js?b64={b64}",
    kind: "rewrite",
  },
  {
    id: "lunar-worker-hex",
    name: "Lunar CDN - Cloud Â· Hex",
    base: "https://lunar-relay.wisp-server-workers.workers.dev/assets/app.js?hex={hex}",
    kind: "rewrite",
  },
  {
    id: "cors-dev",
    name: "cors.dev",
    base: "https://proxy.cors.dev/{raw}",
    kind: "cors",
  },
  {
    id: "reef-proxy",
    name: "CodeTabs App",
    base: "https://www.codetabs.app/v1/proxy?quest={url}",
    kind: "cors",
  },
  {
    id: "allorigins-raw",
    name: "AllOrigins Dev",
    base: "https://allorigins.dev/raw/{raw}",
    kind: "cors",
  },
  {
    id: "cors-eu-org",
    name: "cors.eu.org",
    base: "https://cors.eu.org/{raw}",
    kind: "cors",
  },
  {
    id: "jina-reader",
    name: "Jina Reader",
    base: "https://r.jina.ai/{raw}",
    kind: "reader",
  },
  {
    id: "urltomarkdown",
    name: "URL to Markdown",
    base: "https://urltomarkdown.herokuapp.com/?url={url}",
    kind: "reader",
  },
  {
    id: "google-translate",
    name: "Google Translate",
    base: "https://translate.google.com/translate?sl=auto&tl=en&u={url}",
    kind: "translate",
  },
];

/* Clean mirror hosts: each is a complete copy of the site + same-origin relay
   on its own hostname. They are preferred by default so one blocked hostname
   never takes down games, tabs or generated links. */
const MIRROR_LABELS = [
  "Atlas", "Revision", "Guides", "World", "Class", "Library",
  "History", "Social", "Online", "Homework", "Daily",
  "Atlas 2", "Guides 2", "Revision 2", "Maps", "World 2", "Homework 2",
  "Exam", "Daily 2", "School", "Portal", "Pages",
  "Hub", "Skills", "Resources", "Desk", "Notes", "Study", "Study 2", "Social 2", "History 2", "Cloud",
];
CLEAN_APP_HOSTS.forEach((host, index) => {
  const relay = {
    id: "mirror-" + host.split(".")[0],
    name: "Lunar CDN - " + (MIRROR_LABELS[index] || "Mirror " + (index + 1)),
    base: "https://" + host + "/assets/app.js?b64={b64}",
    kind: "rewrite",
    cleanHost: true,
  };
  if (!PUBLIC_RELAYS.some((item) => item.base === relay.base)) PUBLIC_RELAYS.push(relay);
});

const DEAD_LEGACY_HOSTS = [
  "api.codetabs.com",
  "corsproxy.io",
  "cors.lol",
  "api.cors.lol",
  "cors.isomorphic-git.org",
  "test.cors.workers.dev",
  "cors.x2u.in",
  "corsproxy.org",
  "corsfix.com",
  "cors.sh",
  "thingproxy.freeboard.io",
  "whateverorigin.org",
  "12ft.io",
  "translatetheweb.com",
];

let active = null,
  ghost = true,
  savedRelays = [],
  initialized = false;
let listeners = new Set();

function readStore() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "{}");
  } catch {
    return {};
  }
}

function writeStore(next) {
  try {
    localStorage.setItem(STORE, JSON.stringify(next));
  } catch {}
}

function notify() {
  for (let fn of listeners) {
    try {
      fn(status());
    } catch {}
  }
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function status() {
  return {
    ghost,
    active: active ? { ...active } : null,
    relays: savedRelays.map((relay) => ({ ...relay })),
  };
}

function count(value) {
  let number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function recentFailure(relay) {
  return !!(
    relay &&
    relay.lastFail &&
    (!relay.lastOk || relay.lastFail > relay.lastOk)
  );
}

// A relay's score combines observed success rate with measured latency.
// Failures lower the score, recent failures lower it further, and relays that
// have never been tested sit in the middle so they can still be tried.
export function relayScore(relay) {
  let ok = count(relay?.okCount),
    fail = count(relay?.failCount),
    total = ok + fail,
    success = (ok + 1) / (total + 2),
    latency = count(relay?.avgMs) || 6000,
    speed = Math.max(0, 1 - Math.min(latency, 10000) / 10000),
    penalty = recentFailure(relay) ? 0.6 : 1,
    freshness = count(relay?.lastOk)
      ? Math.max(
          0.85,
          1 - (Date.now() - relay.lastOk) / (1000 * 60 * 60 * 24 * 30),
        )
      : 1,
    score = (success * 0.68 * penalty + speed * 0.32) * freshness;
  return +score.toFixed(4);
}

export function rankRelays(relays) {
  return (relays || [])
    .filter((relay) => relay && relay.base)
    .map((relay) => ({ ...relay, score: relayScore(relay) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      let aMs = count(a.avgMs) || Infinity,
        bMs = count(b.avgMs) || Infinity;
      if (aMs !== bMs) return aMs - bMs;
      if (count(b.lastOk) !== count(a.lastOk))
        return count(b.lastOk) - count(a.lastOk);
      return 0;
    });
}

function addProbe(relay, result) {
  let ok = !!result?.ok,
    ms = count(result?.ms);
  if (ok) {
    relay.okCount = count(relay.okCount) + 1;
    if (ms) relay.avgMs = relay.avgMs
      ? Math.round(relay.avgMs * 0.55 + ms * 0.45)
      : Math.round(ms);
    relay.lastOk = Date.now();
  } else {
    relay.failCount = count(relay.failCount) + 1;
    relay.lastFail = Date.now();
    if (ms && relay.avgMs) relay.avgMs = Math.round(relay.avgMs * 0.8 + ms * 0.2);
  }
  relay.lastCheck = Date.now();
  relay.score = relayScore(relay);
  return relay;
}

function normalizeRelay(relay, existing) {
  if (!relay || !relay.base) return null;
  let base = String(relay.base);
  try {
    const probe = new URL(base.replace(/\{[^}]+\}/g, "x"));
    const host = probe.hostname;
    if (
      (host === "geography-notes.top" ||
        host.endsWith(".geography-notes.top") ||
        host.includes("lunar-relay")) &&
      probe.pathname === "/api/proxy"
    )
      base = base.replace("/api/proxy", "/assets/app.js");
  } catch {}
  let clean = {
    id: relay.id || "c-" + hash(base),
    name: relay.name || "Relay",
    base,
    kind: relay.kind || "rewrite",
    custom: relay.custom ?? existing?.custom ?? true,
    json: relay.json ?? existing?.json,
    okCount: count(relay.okCount ?? existing?.okCount),
    failCount: count(relay.failCount ?? existing?.failCount),
    avgMs: count(relay.avgMs ?? existing?.avgMs),
    lastOk: count(relay.lastOk ?? existing?.lastOk),
    lastFail: count(relay.lastFail ?? existing?.lastFail),
    lastCheck: count(relay.lastCheck ?? existing?.lastCheck),
  };
  if (relay.fresh) addProbe(clean, { ok: true, ms: relay.ms });
  clean.score = relayScore(clean);
  return clean;
}

function persist() {
  writeStore({
    ghost,
    relays: savedRelays,
    active: active?.id,
  });
}

function activate(relay) {
  if (!relay) return null;
  active = savedRelays.find((item) => item.id === relay.id) || relay;
  persist();
  notify();
  return active;
}

export function selfRelay() {
  return {
    id: "self",
    name: "LUNAR - Local",
    base: location.origin + "/assets/app.js?url={url}",
    kind: "rewrite",
    self: true,
  };
}

function metaRelay() {
  if (typeof document === "undefined") return null;
  let meta = document.querySelector('meta[name="lunar-relay"]');
  if (!meta || !meta.content) return null;
  return relayFromBase(meta.content, "LUNAR - Local");
}

export function defaultRelays() {
  let out = metaRelay() ? [selfRelay()] : [];
  return out.concat(
    PUBLIC_RELAYS.filter((relay) => isStealthRelay(relay) && isPrimaryRelay(relay)).map(
      (relay) => ({ ...relay }),
    ),
  );
}

export function defaultBaseLines() {
  return defaultRelays().map((relay) => relay.base);
}

function validUrl(value) {
  try {
    let url = new URL(String(value));
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password)
      return url.href;
  } catch {}
  return "";
}

function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
}

function b64url(text) {
  let bytes = new TextEncoder().encode(text),
    binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hex(text) {
  return [...new TextEncoder().encode(text)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function joinQuery(base, query) {
  let separator = base.includes("?")
    ? base.endsWith("?") || base.endsWith("&")
      ? ""
      : "&"
    : "?";
  return base + separator + query;
}

export function relayFromBase(base, name) {
  let raw = String(base || "").trim();
  if (!raw || raw.startsWith("#")) return null;
  if (raw.startsWith("/")) {
    if (typeof location === "undefined") return null;
    raw = location.origin + raw;
  }
  if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw;
  try {
    let url = new URL(raw);
    if (!url.hostname) return null;
    let template = raw;
    if (!/\{(url|raw|b64|hex)\}/.test(template)) {
      if (url.pathname === "/" || !url.pathname)
        url.pathname = "/assets/app.js";
      template = joinQuery(url.href, "url={url}");
    }
    return {
      id: "c-" + hash(template),
      name: name || url.hostname,
      base: template,
      kind: "rewrite",
      custom: true,
    };
  } catch {
    return null;
  }
}

export function parseBases(text) {
  let seen = new Set(),
    out = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    let relay = relayFromBase(line);
    if (relay && !seen.has(relay.base)) {
      seen.add(relay.base);
      out.push(relay);
    }
  }
  return out;
}

export function farmRelays({
  base,
  prefix = "r",
  count = 24,
  padding = 2,
  token = false,
}) {
  let host = String(base || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");
  if (!host || !host.includes(".")) return [];
  let total = Math.max(1, Math.min(2000, Number(count) || 1)),
    pad = Math.max(1, Math.min(6, Number(padding) || 1)),
    out = [];
  for (let i = 1; i <= total; i++) {
    let label = token
      ? prefix +
        "-" +
        [...crypto.getRandomValues(new Uint8Array(4))]
          .map((x) => x.toString(16).padStart(2, "0"))
          .join("")
      : prefix + String(i).padStart(pad, "0");
    let template = "https://" + label + "." + host + "/assets/app.js?url={url}";
    out.push({
      id: "farm-" + hash(template),
      name: label + "." + host,
      base: template,
      kind: "rewrite",
      custom: true,
      farm: true,
    });
  }
  return out;
}

export function buildVariant(relay, target, variant = "enc") {
  let base = relay.base,
    values = {
      enc: encodeURIComponent(target),
      raw: target,
      double: encodeURIComponent(encodeURIComponent(target)),
      b64: b64url(target),
      hex: hex(target),
    },
    value = values[variant] || values.enc;
  if (base.includes("{url}")) return base.replaceAll("{url}", value);
  if (base.includes("{raw}")) return base.replaceAll("{raw}", value);
  if (base.includes("{b64}")) return base.replaceAll("{b64}", value);
  if (base.includes("{hex}")) return base.replaceAll("{hex}", value);
  if (variant === "b64") return joinQuery(base, "b64=" + values.b64);
  if (variant === "hex") return joinQuery(base, "hex=" + values.hex);
  return joinQuery(base, "url=" + value);
}

export function build(relay, target) {
  let base = relay.base,
    variant =
      relay.encode ||
      (base.includes("{raw}")
        ? "raw"
        : base.includes("{b64}")
          ? "b64"
          : base.includes("{hex}")
            ? "hex"
            : "enc");
  return buildVariant(relay, target, variant);
}

/* Build a relay URL with the destination obfuscated whenever the relay host
   supports it (own relays and any template already using {b64}/{hex}). */
export function stealthBuild(relay, target) {
  if (!relay) return target;
  let base = String(relay.base || ""),
    variant = Math.random() < 0.5 ? "b64" : "hex";
  if ((/\{(b64|hex)\}/.test(base) || /\{(raw|url)\}/.test(base)) && RELAY_HOSTS.has(relayHost(relay))) {
    let next = base;
    if (/\?(?:url|u|q)=\{(?:url|raw)\}/.test(next) || /\{(raw|url)\}/.test(next)) {
      next = next
        .replace(/\?(?:url|u|q)=\{(?:url|raw)\}/, "?" + variant + "={" + variant + "}")
        .replace(/\{(?:url|raw)\}/g, "{" + variant + "}");
    } else if (/\{(b64|hex)\}/.test(next)) {
      next = next
        .replace(/\?(?:b64|hex)=/, "?" + variant + "=")
        .replace(/\{(?:b64|hex)\}/g, "{" + variant + "}");
    }
    if (!/\{(b64|hex)\}/.test(next))
      next = joinQuery(next, variant + "={" + variant + "}");
    return build({ ...relay, base: next }, target);
  }
  return build(relay, target);
}

export function candidateTemplates(relay) {
  let base = relay.base;
  if (/\{(url|raw|b64|hex)\}/.test(base)) return [base];
  let clean = base.replace(/\/+$/, ""),
    out = [
      joinQuery(base, "url={url}"),
      joinQuery(base, "u={url}"),
      joinQuery(base, "q={url}"),
      clean + "/assets/app.js?url={url}",
      clean + "/raw?url={url}",
      clean + "/fetch?url={url}",
      clean + "/{raw}",
    ];
  // Self-hosted relays also accept encoded and hex query parameters.
  if (relay.kind === "rewrite" || relay.custom || relay.self)
    out.push(joinQuery(base, "b64={b64}"), joinQuery(base, "hex={hex}"));
  return out;
}

export function variantsFor(template) {
  if (String(template).includes("{b64}")) return ["b64"];
  if (String(template).includes("{hex}")) return ["hex"];
  if (String(template).includes("{raw}")) return ["raw"];
  return ["enc"];
}

// Verified working links on the clean root domain only. Each format reaches
// the same relay endpoint through a normal-looking study path or app asset URL.
export function rootStudyLinkVariants(originValue, target, limit = 64) {
  let origin = String(originValue || PRIMARY_STUDY_ORIGIN).replace(/\/+$/, ""),
    u;
  try {
    u = new URL(target);
  } catch {
    return [];
  }
  if (!/^https?:$/.test(u.protocol)) return [];
  let originToken = b64url(u.origin),
    encodedTail = (u.pathname || "/")
      .split("/")
      .map((segment) => (segment ? "~" + b64url(segment) : ""))
      .join("/"),
    plainTail = u.pathname || "/";
  if (u.search) {
    let q = "%3F~" + b64url(u.search.slice(1));
    encodedTail += q;
    plainTail += q;
  }
  if (u.hash) {
    let h = "%23~" + b64url(u.hash.slice(1));
    encodedTail += h;
    plainTail += h;
  }
  let b64 = b64url(u.href),
    hx = hex(u.href),
    encoded = encodeURIComponent(u.href),
    max = Math.max(1, Math.min(256, Number(limit) || 64)),
    out = [],
    seen = new Set();
  const pathPrefixes = [
    "/study/notes/",
    "/revision/notes/",
    "/course/notes/",
    "/library/notes/",
    "/class/notes/",
    "/notes/study/",
  ];
  for (let tag = 0; out.length < max && tag < 32; tag++) {
    let q = tag ? "?v=" + tag : "",
      a = tag ? "&v=" + tag : "",
      forms = [];
    for (const prefix of pathPrefixes) {
      forms.push(`${origin}${prefix}${originToken}${encodedTail}${q}`);
      forms.push(`${origin}${prefix}${originToken}${plainTail}${q}`);
    }
    forms.push(
      `${origin}/assets/app.js?b64=${b64}${a}`,
      `${origin}/assets/app.js?hex=${hx}${a}`,
    );
    for (let url of forms) {
      if (seen.has(url)) continue;
      seen.add(url);
      out.push(url);
      if (out.length >= max) break;
    }
  }
  return out;
}

export function forgeCandidates({ relays, target, limit = 2000 }) {
  const max = Math.max(1, Math.min(10000, Number(limit) || 2000));
  const seen = new Set();
  const groups = [];
  const push = (group, item) => {
    if (!item.url || seen.has(item.url)) return;
    seen.add(item.url);
    group.push({ index: 0, target, ...item });
  };
  const relabel = (list, relay) => {
    const origin = (() => {
      try {
        return new URL(String(relay.base).replace(/\{[^}]+\}/g, "x")).origin;
      } catch {
        return "";
      }
    })();
    if (!origin) return false;
    const group = [];
    for (const url of rootStudyLinkVariants(origin, target, 64)) {
      push(group, {
        relay: relay.name || "Lunar CDN - Home",
        relayId: relay.id,
        base: relay.base,
        kind: "rewrite",
        variant: "clean link",
        url,
      });
    }
    if (group.length) groups.push(group);
    return true;
  };
  for (const relay of relays || []) {
    if (!relay || !relay.base) continue;
    if (isPrimaryRelay(relay) && isStealthRelay(relay)) {
      relabel([], relay);
      continue;
    }
    const group = [];
    for (const template of candidateTemplates(relay)) {
      const shaped = { ...relay, base: template };
      for (const variant of variantsFor(template)) {
        let url = buildVariant(shaped, target, variant);
        try {
          const host = new URL(String(template).replace(/\{[^}]+\}/g, "x")).hostname;
          if (isCleanOrigin("https://" + host) && relay.kind === "rewrite")
            url = cloakedRelayUrl(relay, target) || url;
        } catch {}
        push(group, {
          relay: relay.name,
          relayId: relay.id,
          base: template,
          kind: relay.kind || "rewrite",
          json: relay.json,
          variant,
          url,
        });
      }
    }
    if (group.length) groups.push(group);
  }
  // Round-robin across hosts so the first verified links span as many
  // different hostnames as possible instead of exhausting one host first.
  const out = [];
  for (let depth = 0; out.length < max; depth++) {
    let advanced = false;
    for (const group of groups) {
      if (depth >= group.length) continue;
      const item = group[depth];
      item.index = out.length + 1;
      out.push(item);
      advanced = true;
      if (out.length >= max) break;
    }
    if (!advanced) break;
  }
  return out;
}

export function expectedText(target) {
  if (/example\.com/i.test(target))
    return ["Example Domain", "documentation examples"];
  if (typeof location !== "undefined" && target.includes(location.hostname))
    return ["LUNAR"];
  return [];
}

// Challenge and block pages often arrive with HTTP 200 from public relays, so
// status alone is not enough to tell a working proxy from a filtered one.
export function looksBlocked(text) {
  return /<title>\s*(?:just a moment|attention required|access denied|error 403|403 forbidden|429 too many|503 service|checking your browser)|cf-chl|cf-browser-verification|challenge-platform|verify you are human|enable javascript and cookies to continue/i.test(
    String(text || "").slice(0, 8192),
  );
}

export async function probeCandidate(candidate, options = {}) {
  let { timeout = 8000, expect = expectedText(candidate.target || "") } = options,
    started = performance.now(),
    controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout);
  try {
    let response = await fetch(candidate.url, {
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: { accept: "text/html,application/json,text/plain,*/*" },
    });
    let ms = Math.round(performance.now() - started);
    if (!response.ok) return { ok: false, status: response.status, ms };
    if (candidate.json) {
      let data = await response.json(),
        text = String(data[candidate.json] || "");
      return { ok: text.length > 0, status: response.status, ms, bytes: text.length };
    }
    let text = await response.text(),
      wants = Array.isArray(expect) ? expect : expect ? [expect] : [],
      matched = wants.some((want) => text.includes(want)),
      // Cloaked relay documents decode their real page at runtime, so the
      // expected words live inside the encoded payload. The neutral wrapper
      // is only emitted after the upstream fetch succeeded.
      cloaked =
        /<title>\s*Geography Notes \| Study Notes\s*<\/title>/i.test(text) &&
        /atob\s*\(/.test(text) &&
        text.length > 400;
    if (looksBlocked(text) && !matched && !cloaked)
      return { ok: false, status: response.status, ms, bytes: text.length, blocked: true };
    let ok = wants.length
      ? matched || cloaked
      : cloaked ||
        (text.length > 200 && !/^\s*<!doctype html[^>]*>\s*<title>\s*(error|403|404)/i.test(text));
    return { ok, status: response.status, ms, bytes: text.length, cloaked };
  } catch (error) {
    return {
      ok: false,
      ms: Math.round(performance.now() - started),
      error: error.name === "AbortError" ? "timeout" : String(error.message || error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function isIframeRelay(relay) {
  return !!relay && (relay.kind === "rewrite" || relay.kind === "reader");
}

function isRawRelay(relay) {
  return !!relay && relay.kind === "cors";
}

function relayHost(relay) {
  try {
    return new URL(relay.base).hostname;
  } catch {
    return "";
  }
}

// Raw CORS relays return the destination body untouched. Split their template
// into a builder and an unwrapper so the same relay can serve the document and
// every asset it references.
export function relaySpec(base) {
  let text = String(base || ""),
    token = text.match(/\{(raw|url)\}/);
  if (!token) return null;
  let before = text.slice(0, token.index),
    after = text.slice(token.index + token[0].length);
  if (token[1] === "raw")
    return { mode: "prefix", before, after, param: "" };
  let param = before.match(/[?&]([A-Za-z0-9_]+)=$/);
  return { mode: "query", before, after, param: param ? param[1] : "url" };
}

function relayUrlFromSpec(spec, href) {
  return spec.mode === "prefix"
    ? spec.before + href + spec.after
    : spec.before + encodeURIComponent(href) + spec.after;
}

// Rewrite raw relay HTML for a sandboxed srcdoc frame in the app browser.
function customTrackerHosts() {
  try {
    return String(localStorage.getItem("lunar.trackers.custom") || "")
      .split(/[\s,]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function renderThroughRelay(relay, html, target) {
  let spec = relay ? relaySpec(relay.base) : null;
  if (!spec) return "";
  return rewriteHtml(
    html,
    target,
    (href) => relayUrlFromSpec(spec, href),
    {
      client: true,
      relay: spec,
      extraTrackers: customTrackerHosts(),
      onTracker: () => {
        try {
          const next = Number(sessionStorage.getItem("lunar.trackers.blocked") || 0) + 1;
          sessionStorage.setItem("lunar.trackers.blocked", String(next));
        } catch {}
      },
    },
  );
}

async function fetchRawPage(relay, target, timeout = 6000) {
  let spec = relaySpec(relay.base),
    started = performance.now(),
    controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout);
  if (!spec)
    return { ok: false, probe: { ok: false, error: "unsupported relay template" } };
  try {
    let response = await fetch(build(relay, target), {
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    let ms = Math.round(performance.now() - started);
    if (!response.ok)
      return { ok: false, probe: { ok: false, status: response.status, ms } };
    let text = await response.text();
    if (text.length < 80 || looksBlocked(text))
      return {
        ok: false,
        probe: {
          ok: false,
          status: response.status,
          ms,
          bytes: text.length,
          blocked: true,
        },
      };
    return {
      ok: true,
      html: renderThroughRelay(relay, text, target),
      probe: { ok: true, status: response.status, ms, bytes: text.length },
    };
  } catch (error) {
    return {
      ok: false,
      probe: {
        ok: false,
        ms: Math.round(performance.now() - started),
        error: error.name === "AbortError" ? "timeout" : String(error.message || error),
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function initNet() {
  if (initialized) return active;
  initialized = true;
  let saved = readStore();
  /* Proxy routing is permanently on â€” all pages, games and external links go
     through the relay pool. A stored "ghost: false" is ignored. */
  ghost = true;
  savedRelays = Array.isArray(saved.relays)
    ? saved.relays
        .filter(
          (relay) =>
            relay &&
            relay.base &&
            !DEAD_LEGACY_HOSTS.some((host) => relay.base.includes(host)),
        )
        .map((relay) => normalizeRelay(relay))
        .filter(Boolean)
    : [];
  // Existing browser profiles keep their saved pool, so merge in any built-in
  // provider added since the pool was first created.
  if (savedRelays.length) {
    let knownBases = new Set(savedRelays.map((relay) => relay.base)),
      missing = PUBLIC_RELAYS.filter((relay) => !knownBases.has(relay.base))
        .map((relay) => normalizeRelay(relay))
        .filter(Boolean);
    if (missing.length) savedRelays = rankRelays([...savedRelays, ...missing]);
  }
  savedRelays = rankRelays(savedRelays);
  let chosen = savedRelays.find((relay) => relay.id === saved.active),
    best = savedRelays[0],
    cleanBest = savedRelays.find((relay) => isStealthRelay(relay));
  // Keep an explicit choice unless it recently failed and a healthier relay is
  // available. This makes the pool self-healing without fighting the user.
  if (chosen && best && recentFailure(chosen) && best.score > chosen.score)
    chosen = best;
  // Always use the clean root provider (or the portal backup) by default.
  // Old saved subdomain choices are migrated automatically.
  let savedActive = savedRelays.find((relay) => relay.id === saved.active),
    rootRelay = savedRelays.find((relay) => relay.id === "root-notes" && isStealthRelay(relay)),
    portalRelay = savedRelays.find((relay) => relay.id === "alt-notes" && isStealthRelay(relay)),
    hereRelay = savedRelays.find(
      (relay) =>
        isStealthRelay(relay) &&
        isPrimaryRelay(relay) &&
        typeof location !== "undefined" &&
        relayHost(relay) === location.hostname.toLowerCase(),
    );
  if (!savedActive || !isPrimaryRelay(savedActive)) chosen = hereRelay || rootRelay || portalRelay || chosen;
  if (chosen && !isStealthRelay(chosen) && cleanBest) chosen = cleanBest;
  if (!chosen) chosen = hereRelay || rootRelay || portalRelay || cleanBest || best;
  if (chosen) active = chosen;
  // A self-hosted deployment announces its relay with a meta tag. This avoids
  // a boot-time network request (and avoids probing public relays on load).
  if (!active) active = metaRelay();
  // Static hosting has no meta tag. Seed the free built-in relays so Ghost
  // mode works on the very first visit without visiting Proxy Forge or
  // entering any API key.
  if (!active && !savedRelays.length) {
    savedRelays = rankRelays(
      PUBLIC_RELAYS.map((relay) => normalizeRelay(relay)).filter(Boolean),
    );
    active =
      savedRelays.find(
        (relay) =>
          isStealthRelay(relay) &&
          typeof location !== "undefined" &&
          relayHost(relay) === location.hostname.toLowerCase(),
      ) ||
      savedRelays.find((relay) => relay.id === "root-notes" && isStealthRelay(relay)) ||
      savedRelays.find((relay) => relay.id === "alt-notes" && isStealthRelay(relay)) ||
      savedRelays.find((relay) => isStealthRelay(relay)) ||
      savedRelays[0] ||
      null;
    persist();
  }
  notify();
  return active;
}

export function setGhost() {
  ghost = true;
  let saved = readStore();
  writeStore({ ...saved, ghost: true, relays: savedRelays, active: active?.id });
  notify();
}

export function ghostOn() {
  return ghost;
}

export function activeRelay() {
  return active;
}

/* Best rewriting relay for framing full pages (games, proxied browser).
   Always returns one when any built-in or saved rewrite relay exists, even if
   the active pool entry is a raw CORS/reader relay. */
export function rewriteRelay() {
  let ranked = rankRelays(
    savedRelays.filter(
      (relay) => relay && relay.kind === "rewrite" && isStealthRelay(relay),
    ),
  );
  let chain = ranked
    .filter((relay) => CHAIN_HOSTS.has(relayHost(relay)))
    .sort(
      (a, b) =>
        Number(!isPrimaryRelay(a)) - Number(!isPrimaryRelay(b)) ||
        (a.id === "root-notes" ? -1 : 0) - (b.id === "root-notes" ? -1 : 0),
    );
  if (
    active &&
    active.kind === "rewrite" &&
    !recentFailure(active) &&
    CHAIN_HOSTS.has(relayHost(active))
  ) {
    let chosen = ranked.find((relay) => relay.id === active.id);
    if (chosen) return chosen;
  }
  /* Always prefer a double-hop front when one is available. */
  if (chain.length) return chain[0];
  if (active && active.kind === "rewrite" && !recentFailure(active)) {
    let chosen = ranked.find((relay) => relay.id === active.id);
    if (chosen) return chosen;
  }
  return (
    ranked[0] ||
    (active && active.kind === "rewrite" && isStealthRelay(active) ? active : null) ||
    normalizeRelay(PUBLIC_RELAYS[0])
  );
}

export function setPool(relays, activeId) {
  let seen = new Set(),
    clean = [];
  for (let relay of relays || []) {
    if (!relay || !relay.base || seen.has(relay.base)) continue;
    seen.add(relay.base);
    let existing = savedRelays.find((item) => item.base === relay.base),
      next = normalizeRelay(relay, existing);
    if (next) clean.push(next);
  }
  savedRelays = rankRelays(clean);
  active =
    savedRelays.find((relay) => relay.id === activeId) ||
    savedRelays[0] ||
    null;
  persist();
  notify();
  return active;
}

// Upsert one verified relay and make it the single active proxy without
// throwing away the rest of the saved fallback pool.
export function activateRelay(relay) {
  if (!relay || !relay.base) return null;
  let existing = savedRelays.find((item) => item.base === relay.base),
    next = normalizeRelay(relay, existing);
  if (!next) return null;
  savedRelays = rankRelays([
    ...savedRelays.filter((item) => item.base !== next.base),
    next,
  ]);
  active =
    savedRelays.find((item) => item.id === next.id) || savedRelays[0] || null;
  persist();
  notify();
  return active;
}

export function clearPool() {
  savedRelays = [];
  active = null;
  let saved = readStore();
  writeStore({ ...saved, relays: [], active: null });
  notify();
}

// Feed a real probe result back into the saved pool. Called by the Browser,
// Forge and JSON helper so ranking reflects what actually works over time.
export function recordProbe(relay, result) {
  let item = savedRelays.find(
    (candidate) =>
      (relay?.id && candidate.id === relay.id) ||
      (relay?.base && candidate.base === relay.base),
  );
  if (!item) return null;
  addProbe(item, result || {});
  savedRelays = rankRelays(savedRelays);
  if (active) {
    active =
      savedRelays.find((candidate) => candidate.id === active.id) || active;
    let best = savedRelays[0];
    if (best && best.id !== active.id && recentFailure(active))
      active = best;
  }
  persist();
  notify();
  return item;
}

/* Open a URL in a new tab that starts as about:blank. The tab's document
   embeds the proxied destination in a full-viewport frame, so the address bar
   and tab URL stay "about:blank" and only the current relay origin is ever
   contacted. */
export const OPAQUE_FRAME_SANDBOX =
  "allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation";

export function proxiedTabDocument(destination) {
  let safe = String(destination).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="referrer" content="no-referrer">' +
    "<title>Geography Notes | Study Notes</title>" +
    "<style>html,body{margin:0;height:100%;background:#f4f6f2;overflow:hidden}" +
    "iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff}</style></head><body>" +
    '<iframe sandbox="' + OPAQUE_FRAME_SANDBOX + '" src="' + safe + '" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone" referrerpolicy="no-referrer"></iframe>' +
    "</body></html>"
  );
}

// Game-style cloaked path URL on our relay fronts: keeps relative URLs and
// workers working while the destination host never appears on the wire.
function cloakedRelayUrl(relay, target) {
  try {
    if (!relay || !isStealthRelay(relay) || (relay.kind && relay.kind !== "rewrite")) return "";
    const base = new URL(String(relay.base).replace(/\{[^}]+\}/g, "x"));
    if (!/^https?:$/.test(base.protocol)) return "";
    const u = new URL(target);
    let tail = (u.pathname || "/")
      .split("/")
      .map((segment) => (segment ? "~" + b64url(segment) : ""))
      .join("/");
    if (u.search) tail += "%3F~" + b64url(u.search.slice(1));
    if (u.hash) tail += "%23~" + b64url(u.hash.slice(1));
    return base.origin + "/study/notes/" + b64url(u.origin) + tail;
  } catch {
    return "";
  }
}

let tabRotate = 0;
function nextTabRotation(total) {
  if (!total) return 0;
  try {
    const current = Number(localStorage.getItem("lunar.front.rotate") || tabRotate) || 0;
    localStorage.setItem("lunar.front.rotate", String((current + 1) % total));
    tabRotate = (current + 1) % total;
    return ((current % total) + total) % total;
  } catch {
    const current = tabRotate++;
    return current % total;
  }
}

function proxyTabCandidates(target) {
  let ranked = rankRelays(savedRelays.filter((relay) => relay && relay.kind === "rewrite"));
  let chosen = rewriteRelay();
  let list = [];
  const add = (url) => {
    if (url && !list.includes(url)) list.push(url);
  };
  // Collect one cloaked URL per relay origin, then rotate the starting host on
  // every new tab so blocked tabs do not take down every other tab/page.
  const origins = [];
  const seenOrigins = new Set();
  const collect = (relay) => {
    if (!relay) return;
    const url = cloakedRelayUrl(relay, target);
    if (!url) return;
    try {
      const origin = new URL(url).origin;
      if (seenOrigins.has(origin)) return;
      seenOrigins.add(origin);
      origins.push({ relay, origin });
    } catch {}
  };
  collect(chosen);
  for (const relay of ranked) collect(relay);
  for (const relay of PUBLIC_RELAYS) collect(relay);
  if (origins.length) {
    // Every new tab starts on a different clean hostname (pages.dev / workers.dev
    // mirrors, then the root domain). If the chosen host is blocked on this
    // network the page's liveness check immediately rotates to the next one.
    let here = "";
    try {
      here = typeof location !== "undefined" ? location.origin : "";
    } catch {}
    const mirror = origins.filter((item) => isCleanOrigin(item.origin));
    const others = origins.filter((item) => !isCleanOrigin(item.origin));
    const start = mirror.length ? nextTabRotation(mirror.length) : 0;
    const hereFirst = mirror.filter((item) => item.origin === here);
    const rest = mirror.filter((item) => item.origin !== here);
    const restStart = rest.length ? (start % rest.length) : 0;
    const ordered = [
      ...hereFirst,
      ...rest.slice(restStart),
      ...rest.slice(0, restStart),
      ...others,
    ];
    for (const item of ordered) add(cloakedRelayUrl(item.relay, target));
  }
  // Keep a stealth query fallback in case path-style is temporarily blocked.
  if (chosen) add(stealthBuild(chosen, target));
  return list;
}

export function openProxiedTab(url) {
  let target = validUrl(url);
  if (!target) return;
  let urls = proxyTabCandidates(target);
  if (!urls.length) return;
  let destination = urls[0];

  let opened = null;
  try {
    opened = window.open("about:blank", "_blank");
  } catch {}
  if (opened && typeof opened === "object" && opened.document) {
    try {
      /* Use DOM APIs (not document.write) so the tab keeps its about:blank
         URL in the address bar. It only ever embeds the proxied destination. */
      const doc = opened.document;
      doc.title = "Geography Notes | Study Notes";
      doc.documentElement.style.height = "100%";
      doc.body.style.cssText = "margin:0;height:100%;background:#0b0c10;overflow:hidden";
      const frame = doc.createElement("iframe");
      let index = 0;
      let switching = false;
      frame.src = urls[0];
      // Opaque-origin sandbox: the game/page runs in its own origin, so
      // page-level content scripts cannot read its DOM or canvases.
      frame.setAttribute("sandbox", OPAQUE_FRAME_SANDBOX);
      frame.setAttribute(
        "allow",
        "fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone",
      );
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.style.cssText =
        "position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff";
      const nextRelay = () => {
        if (switching || urls.length < 2) return;
        switching = true;
        index = (index + 1) % urls.length;
        try {
          frame.src = urls[index];
        } catch {}
        setTimeout(() => {
          switching = false;
        }, 1800);
      };
      frame.addEventListener?.("error", nextRelay);
      doc.body.appendChild(frame);
      // Rotate fronts if the first host is blocked or offline on this network.
      const timer = setInterval(() => {
        if (opened.closed) {
          clearInterval(timer);
          return;
        }
        if (switching || doc.visibilityState !== "visible") return;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        fetch(frame.src, {
          method: "GET",
          headers: { Range: "bytes=0-64" },
          cache: "no-store",
          signal: controller.signal,
        })
          .then((response) => {
            try {
              response.body?.cancel?.();
            } catch {}
            clearTimeout(timeout);
            if (!response.ok && response.status !== 206) nextRelay();
          })
          .catch(() => {
            clearTimeout(timeout);
            nextRelay();
          });
      }, 4000);
      try {
        opened.opener = null;
      } catch {}
      return;
    } catch {}
  }
  // Popup blocked or fake window object: fall back to a relay anchor click.
  if (typeof document !== "undefined") {
    let link = document.createElement("a");
    link.href = destination;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

export function open(url) {
  openProxiedTab(url);
}

// Load a page for the in-app browser. Rewriting relays and the reader are
// framed directly; raw CORS relays are fetched, rewritten client-side and
// rendered through srcdoc. Every failure demotes that relay and immediately
// tries the next provider, so one blocked host or URL shape cannot stop the
// navigation. A network-level failure also skips the rest of that hostname.
export async function proxiedPage(url) {
  let target = validUrl(url);
  if (!target || !ghost)
    return { mode: "url", url: target || url, relay: null, direct: true };
  let ranked = rankRelays(savedRelays).filter(isStealthRelay),
    order = [],
    seen = new Set();
  if (!ranked.length) ranked = rankRelays(savedRelays);
  function add(relay) {
    if (!relay || !relay.base || seen.has(relay.id)) return;
    seen.add(relay.id);
    order.push(relay);
  }
  if (active && isIframeRelay(active))
    add(ranked.find((relay) => relay.id === active.id) || active);
  for (let relay of ranked) if (relay.kind === "rewrite") add(relay);
  for (let relay of ranked) if (isRawRelay(relay)) add(relay);
  for (let relay of ranked) if (relay.kind === "reader") add(relay);
  let deadHosts = new Set();
  for (let relay of order.slice(0, 16)) {
    if (deadHosts.has(relayHost(relay))) continue;
    if (isRawRelay(relay)) {
      let outcome = await fetchRawPage(relay, target);
      recordProbe(relay, outcome.probe);
      if (outcome.ok) {
        activate(relay);
        return {
          mode: "srcdoc",
          html: outcome.html,
          relay: { id: relay.id, name: relay.name, kind: relay.kind },
          target,
          ms: outcome.probe.ms,
        };
      }
      if (outcome.probe.error) deadHosts.add(relayHost(relay));
      continue;
    }
    const relayUrls = [
      cloakedRelayUrl(relay, target),
      stealthBuild(relay, target),
    ].filter((value, index, list) => value && list.indexOf(value) === index);
    let worked = false;
    for (const relayUrl of relayUrls) {
      let candidate = {
        url: relayUrl,
        target,
        relay: relay.name,
        relayId: relay.id,
      };
      let result = await probeCandidate(candidate, { timeout: 4500 });
      recordProbe(relay, result);
      if (result.ok) {
        activate(relay);
        return {
          mode: "url",
          url: candidate.url,
          relay: { id: relay.id, name: relay.name, kind: relay.kind },
          target,
          ms: result.ms,
        };
      }
      if (result.error) continue;
    }
    if (!worked) deadHosts.add(relayHost(relay));
  }
  /* Every relay failed. Stay proxied and keep quietly retrying instead of
     showing a dead error page that forces a manual refresh. */
  return {
    mode: "srcdoc",
    html:
      '<!doctype html><meta charset="utf-8"><title>Geography Notes | Study Notes</title>' +
      '<body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#f4f6f2;color:#173024;font:15px system-ui,sans-serif">' +
      '<div style="max-width:460px;padding:24px;text-align:center"><h2 style="margin:0 0 8px">Geography Notes</h2>' +
      '<p style="margin:0;color:#5b6c62;line-height:1.5">Loading revision notesâ€¦</p></div>' +
      '<script>setTimeout(function(){try{parent.postMessage({source:"lunar-retry",url:' +
      JSON.stringify(target) +
      '},"*")}catch(e){}},1800)</script></body>',
    relay: null,
    target,
    failed: true,
  };
}

export async function fetchJson(url, options = {}) {
  let target = validUrl(url);
  if (!target) throw Error("Invalid URL");
  if (ghost) {
    let ranked = rankRelays(savedRelays).filter(isStealthRelay),
      order = active && isStealthRelay(active)
        ? [active, ...ranked.filter((relay) => relay.id !== active.id)]
        : ranked;
    if (!order.length) order = rankRelays(savedRelays);
      candidates = order
        .filter(
          (relay) =>
            relay &&
            relay.base &&
            relay.kind !== "reader" &&
            relay.kind !== "translate" &&
            !relay.json,
        )
        .slice(0, 12);
    for (let relay of candidates) {
      let started = performance.now(),
        timeout = AbortSignal.timeout(3500),
        signal =
          options.signal && AbortSignal.any
            ? AbortSignal.any([options.signal, timeout])
            : options.signal || timeout;
      try {
        let response = await fetch(build(relay, target), {
            ...options,
            signal,
          }),
          ms = Math.round(performance.now() - started);
        if (!response.ok) {
          recordProbe(relay, { ok: false, status: response.status, ms });
          continue;
        }
        let data = await response.json();
        recordProbe(relay, { ok: true, status: response.status, ms });
        if (active?.id !== relay.id) activate(relay);
        if (relay.json && data && typeof data[relay.json] === "string") {
          try {
            return JSON.parse(data[relay.json]);
          } catch {
            return data[relay.json];
          }
        }
        return data;
      } catch {
        recordProbe(relay, {
          ok: false,
          ms: Math.round(performance.now() - started),
        });
      }
    }
  }
  let response = await fetch(target, options);
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}

// One-click, keyless relay discovery: probe the built-in free relays in
// parallel, save every healthy one and activate the fastest. Works from any
// hosting provider, including static GitHub Pages.
export async function discoverFreeRelays(target = "https://example.com/", options = {}) {
  let destination = validUrl(target) || "https://example.com/",
    timeout = Math.max(1500, Math.min(20000, Number(options.timeout) || 6000)),
    seenBases = new Set(),
    relays = [];
  for (let source of defaultRelays()) {
    // Raw CORS relays are rendered client-side and Google Translate refuses
    // framing, so discovery only probes relays that can take a frame URL.
    if (!isIframeRelay(source)) continue;
    let relay = normalizeRelay(
      source,
      savedRelays.find((item) => item.base === source.base),
    );
    if (!relay || seenBases.has(relay.base)) continue;
    seenBases.add(relay.base);
    relays.push(relay);
  }
  let candidates = forgeCandidates({
    relays,
    target: destination,
    limit: Math.max(1, Math.min(200, relays.length * 2)),
  });
  let results = await Promise.all(
    candidates.map(async (candidate) => {
      let result = await probeCandidate(candidate, { timeout });
      return { ...candidate, ...result, state: result.ok ? "ok" : "fail" };
    }),
  );
  let byBase = new Map(relays.map((relay) => [relay.base, relay])),
    pool = [],
    seen = new Set();
  for (let result of results) {
    if (!result.ok || !result.base || seen.has(result.base)) continue;
    seen.add(result.base);
    let base =
      byBase.get(result.base) || {
        name: result.relay,
        base: result.base,
        kind: result.kind,
        json: result.json,
      };
    pool.push({
      ...base,
      name: base.name || result.relay,
      ms: result.ms || 0,
      fresh: true,
    });
  }
  let extras = savedRelays.filter(
      (relay) => !seenBases.has(relay.base) && !pool.some((item) => item.base === relay.base),
    ),
    chosen = pool.length ? setPool([...pool, ...extras]) : null;
  return { active: chosen, relays: status().relays, results, candidates };
}

export function isProxied(url) {
  return typeof url === "string" && /\/api\/proxy\?/.test(url);
}
