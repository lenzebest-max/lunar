// Tracker blocklist used by the relay and by the client-side raw renderer.
// Entries are registrable domains; subdomains are matched automatically.

export const TRACKER_GROUPS = {
  "Advertising": [
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "adservice.google.com",
    "amazon-adsystem.com",
    "adnxs.com",
    "adsrvr.org",
    "criteo.com",
    "criteo.net",
    "taboola.com",
    "outbrain.com",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "quantserve.com",
    "scorecardresearch.com",
    "casalemedia.com",
    "bidswitch.net",
    "adroll.com",
    "spotxchange.com",
    "teads.tv",
    "media.net",
  ],
  "Analytics": [
    "google-analytics.com",
    "analytics.google.com",
    "googletagmanager.com",
    "hotjar.com",
    "mixpanel.com",
    "segment.com",
    "segment.io",
    "amplitude.com",
    "fullstory.com",
    "clarity.ms",
    "matomo.cloud",
    "statcounter.com",
    "chartbeat.com",
    "parsely.com",
    "plausible.io",
    "umami.is",
    "posthog.com",
    "heap.io",
    "heapanalytics.com",
    "kissmetrics.com",
    "qualtrics.com",
    "newrelic.com",
    "nr-data.net",
    "sentry.io",
    "bugsnag.com",
    "datadoghq.com",
    "logrocket.com",
  ],
  "Social pixels": [
    "connect.facebook.net",
    "facebook.com/tr",
    "fbcdn.net/tr",
    "static.ads-twitter.com",
    "analytics.tiktok.com",
    "snap.licdn.com",
    "sc-static.net",
    "tr.snapchat.com",
    "pinterest.com/ct",
  ],
  "Filter telemetry": [
    "goguardian.com",
    "api.goguardian.com",
    "contentkeeper.com",
    "securly.com",
    "lightspeedsystems.com",
    "hapara.com",
    "blocksi.net",
    "iboss.com",
    "linewize.com",
    "netsweeper.com",
  ],
};

export const TRACKER_DOMAINS = [
  ...new Set(
    Object.values(TRACKER_GROUPS)
      .flat()
      .map((d) => d.toLowerCase()),
  ),
];

// Entries containing a path are matched against host + pathname.
const PATH_MATCHERS = TRACKER_DOMAINS.filter((d) => d.includes("/")).map(
  (entry) => {
    const slash = entry.indexOf("/");
    return { host: entry.slice(0, slash), path: entry.slice(slash) };
  },
);
const HOST_SET = new Set(
  TRACKER_DOMAINS.filter((d) => !d.includes("/")),
);

function inSet(host, set) {
  if (set.has(host)) return true;
  // Subdomain match, e.g. www.google-analytics.com.
  const parts = host.split(".");
  for (let i = 1; i < parts.length - 1; i++) {
    if (set.has(parts.slice(i).join("."))) return true;
  }
  return false;
}

export function isTrackerHost(hostname, extraHosts) {
  const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
  if (!host) return false;
  if (inSet(host, HOST_SET)) return true;
  if (extraHosts && extraHosts.length) {
    const extras = new Set(
      extraHosts.map((h) => String(h || "").toLowerCase().trim()).filter(Boolean),
    );
    if (inSet(host, extras)) return true;
  }
  return false;
}

export function isTrackerUrl(value, extraHosts) {
  try {
    const u = new URL(value, "https://placeholder.invalid/");
    if (isTrackerHost(u.hostname, extraHosts)) return true;
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();
    return PATH_MATCHERS.some(
      (m) => (host === m.host || host.endsWith("." + m.host)) && path.startsWith(m.path),
    );
  } catch {
    return false;
  }
}

const RESOURCE_TAG =
  /<(script|iframe|img|image|link|embed|object|video|audio|source|track)\b[^>]*>/gi;
const URL_IN_TAG = /\b(?:src|href|data|data-src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;

// Removes resource tags whose URL belongs to the tracker list. Anchor links
// are left alone because they are navigation, not automatic requests.
export function stripTrackerTags(html, base, onBlock, extraHosts) {
  const stats = { removed: 0, hosts: [] };
  const text = String(html || "").replace(RESOURCE_TAG, (tag, name) => {
    const match = tag.match(URL_IN_TAG);
    if (!match) return tag;
    let value = (match[1] ?? match[2] ?? match[3] ?? "")
      .replace(/&amp;/gi, "&")
      .trim();
    if (!value || /^(data:|blob:|javascript:|about:|#)/i.test(value)) return tag;
    let absolute;
    try {
      absolute = new URL(value, base || "https://placeholder.invalid/").href;
    } catch {
      return tag;
    }
    if (!isTrackerUrl(absolute, extraHosts)) return tag;
    stats.removed++;
    try {
      stats.hosts.push(new URL(absolute).hostname);
    } catch {}
    if (typeof onBlock === "function") onBlock(absolute);
    return "";
  });
  return { html: text, ...stats };
}

// Inline scripts that ship tracker identifiers are common but risky to strip
// wholesale (they also contain app code). Only neutralise known standalone
// tracker bootstraps by name.
const INLINE_TRACKER =
  /<script\b(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?(?:googletagmanager|google-analytics\.com\/analytics\.js|fbq\(\s*['"]init['"]|gtag\(\s*['"]config['"]|clarity\.ms\/tag|hotjar\.com\/c\/hotjar-)[\s\S]*?<\/script>/gi;

export function stripInlineTrackers(html, onBlock) {
  const stats = { removed: 0 };
  const text = String(html || "").replace(INLINE_TRACKER, () => {
    stats.removed++;
    if (typeof onBlock === "function") onBlock("inline");
    return "";
  });
  return { html: text, ...stats };
}

export function cleanTrackers(html, base, onBlock, extraHosts) {
  const first = stripTrackerTags(html, base, onBlock, extraHosts);
  const second = stripInlineTrackers(first.html, onBlock);
  return {
    html: second.html,
    removed: first.removed + second.removed,
    hosts: first.hosts,
  };
}
