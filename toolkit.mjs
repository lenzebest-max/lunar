// Shared definitions for LUNAR's filter, monitoring and network tools.
// Everything here is plain data or small pure helpers so the same code can be
// used in the browser and checked from Node tests.

export const MONITORS = [
  {
    vendor: "GoGuardian",
    products: ["Admin", "Teacher", "Beacon"],
    ids: ["haldlgldplgnggkjaafhelgiaglafanh", "ameoojhfjdklnicndallfogggjnifbok"],
    domains: ["goguardian.com", "api.goguardian.com", "services.goguardian.com"],
    notes:
      "Extension IDs are unique per district. The ID above is the common build; check chrome://extensions for the enrolled pair. Teacher and Admin also see activity from the district console even if the extension is removed from a BYOD device.",
  },
  {
    vendor: "ContentKeeper",
    products: ["Filter", "Authenticator"],
    ids: ["jdogphakondfdmcanpapfahkdomaicfa", "odoanpnonilogofggaohhkdkdgbhdljp"],
    domains: ["contentkeeper.com", "ckec.com", "contentkeeper.net"],
    notes:
      "ContentKeeper commonly runs as an on-prem or cloud secure web gateway (SSL inspection + DNS) in addition to the Chrome extension, so removing the extension alone does not lift the network policy.",
  },
  {
    vendor: "Lightspeed Systems",
    products: ["Filter", "Classroom", "Signal", "Alert"],
    ids: [
      "ehnniokiiebpinnfegpkdlcamgdcaaje",
      "oabgjilkcpjhblbghejemfighgjhecjl",
      "deognlgdmdbhpkjgickmfaiilpjpbcna",
      "emglnaklbigobcipgljkhlhffnhgfeme",
      "adkcpkpghahmbopkjchobieckeoaoeem",
      "kkbmdgjggcdajckdlbngdjonpchpaiea",
    ],
    domains: ["lightspeedsystems.com", "lsrelay-extensions-production.s3.amazonaws.com"],
    notes:
      "Lightspeed pairs an extension with a system-level agent on Windows/macOS and a relay on ChromeOS. Classroom visibility comes from the teacher console.",
  },
  {
    vendor: "Securly",
    products: ["Filter", "Classroom"],
    ids: [
      "joflmkccibkooplaeoinecjbmdebglab",
      "iheobagjkfklnlikgihanlhcddjoihkg",
      "ckecmkbnoanpgplccmnoikfmpcdladkc",
      "jfbecfmiegcjddenjhlbhlikcbfmnafd",
    ],
    domains: ["securly.com", "api.securly.com"],
    notes:
      "Securly's extension uses a persistent service worker. Its DNS filtering also applies to the whole device when configured as the DNS resolver.",
  },
  {
    vendor: "Blocksi",
    products: ["Filter", "Classroom"],
    ids: ["pgmjaihnmedpcdkjcgigocogcbffgkbn", "ghlpmldmjjhmdgmneoaibbegkjjbonbk"],
    domains: ["blocksi.net", "blocksi.com"],
    notes: "Blocksi is usually force-installed by policy on managed Chromebooks.",
  },
  {
    vendor: "Hapara",
    products: ["Highlights", "Focus"],
    ids: ["kbohafcopfpigkjdimdcdgenlhkmhbnc"],
    domains: ["hapara.com"],
    notes: "Hapara Highlights shows open tabs to teachers while the class is active.",
  },
  {
    vendor: "Cisco Umbrella",
    products: ["Roaming Client", "Chromebook Extension"],
    ids: ["jcdhmojfecjfmbdpchihbeilohgnbdci"],
    domains: ["umbrella.com", "opendns.com", "api.opendns.com"],
    notes: "Umbrella resolves DNS through its own network, independent of the browser extension.",
  },
  {
    vendor: "FortiGuard",
    products: ["Web Filter"],
    ids: ["igbgpehnbmhgdgjbhkkpedommgmfbeao"],
    domains: ["fortiguard.com", "fortinet.com"],
    notes: "Filtering is done at the gateway; the extension only adds identity and category hints.",
  },
  {
    vendor: "iBoss",
    products: ["Filter", "Classroom"],
    ids: ["kmffehbidlalibfeklaefnckpidbodff"],
    domains: ["iboss.com", "ibosscloud.com"],
    notes: "iBoss is a cloud secure web gateway with extension and agent components.",
  },
  {
    vendor: "LanSchool",
    products: ["Classroom"],
    ids: ["baleiojnjpgeojohhhfbichcodgljmnj", "honjcnefekfnompampcpmcdadibmjhlk"],
    domains: ["lanschool.com", "lenovosoftware.com"],
    notes: "LanSchool shows thumbnails of student screens and can limit browsing.",
  },
  {
    vendor: "Linewize",
    products: ["Filter", "Classroom"],
    ids: ["ddfbkhpmcdbciejenfcolaaiebnjcbfc"],
    domains: ["linewize.com", "linewize.net"],
    notes: "Linewize can run as an extension or as a network appliance.",
  },
  {
    vendor: "Bark",
    products: ["Monitoring"],
    ids: ["jcocgejjjlnfddlhpbecfapicaajdibb"],
    domains: ["bark.us", "api.bark.us"],
    notes: "Bark watches for alert keywords and may run on personal devices too.",
  },
  {
    vendor: "Impero",
    products: ["Classroom", "Backdrop"],
    ids: ["jjpmjccpemllnmgiaojaocgnakpmfgjg"],
    domains: ["imperosoftware.com", "impero.com"],
    notes: "Impero Backdrop is a safeguarding tool; activity is reported to administrators.",
  },
  {
    vendor: "Mobile Guardian",
    products: ["MDM", "Filter"],
    ids: ["fgmafhdohjkdhfaacgbgclmfgkgokgmb"],
    domains: ["mobileguardian.com"],
    notes: "Device management profiles can remove or reinstall extensions automatically.",
  },
  {
    vendor: "Gopher Buddy",
    products: ["Classroom"],
    ids: ["cgbbbjmgdpnifijconhamggjehlamcif"],
    domains: ["gopherbuddy.com"],
    notes: "Gopher Buddy reports the active user and session on shared Chromebooks.",
  },
  {
    vendor: "NetRef",
    products: ["Classroom"],
    ids: ["khfdeghnhlpdfeenmdofgcbilkngngcp"],
    domains: ["netref.com"],
    notes: "NetRef controls and monitors classroom devices through an agent and extension.",
  },
  {
    vendor: "Smoothwall",
    products: ["Filter"],
    ids: ["jbldkhfglmgeihlcaeliadhipokhocnm"],
    domains: ["smoothwall.com"],
    notes: "Smoothwall is normally deployed as a network filter rather than browser-only.",
  },
];

export const MONITOR_IDS = new Map();
for (const m of MONITORS) {
  for (const id of m.ids) MONITOR_IDS.set(id, m);
}

// Managed-browser policy hints that cannot be changed by a page.
export const POLICY_PAGES = [
  { label: "Chrome extensions", url: "chrome://extensions", note: "Toggle or remove the monitoring extension on an unmanaged device." },
  { label: "Chrome policies", url: "chrome://policy", note: "Shows force-installed extensions and URL blocklists pushed by the district." },
  { label: "Edge extensions", url: "edge://extensions", note: "Same list for Microsoft Edge." },
  { label: "Chrome inspect (service workers)", url: "chrome://inspect/#service-workers", note: "Stop an extension's background service worker until the next restart." },
  { label: "IndexedDB internals", url: "chrome://indexeddb-internals", note: "Some extensions keep their session here; force stop from this page when available." },
  { label: "Chrome task manager", url: "chrome://task-manager", note: "End a monitoring extension process without restarting the browser." },
];

export const DNS_PROVIDERS = [
  { id: "cloudflare", label: "Cloudflare", url: "https://cloudflare-dns.com/dns-query?name={name}&type=A", accept: "application/dns-json" },
  { id: "google", label: "Google", url: "https://dns.google/resolve?name={name}&type=A" },
  { id: "quad9", label: "Quad9", url: "https://dns.quad9.net:5053/dns-query?name={name}&type=A", accept: "application/dns-json" },
];

export const EVASION_PROFILES = {
  default: {
    id: "default",
    label: "Standard",
    summary: "Public relays, scope variants and hidden destinations.",
    relay: "any",
  },
  goguardian: {
    id: "goguardian",
    label: "GoGuardian",
    summary:
      "GoGuardian keeps the extension ID per district and checks both the page and the network. Rotate relay hostnames and keep the destination out of the URL bar.",
    tips: [
      "Use the about:blank popup launcher so the address bar keeps the innocuous opener title.",
      "Prefer the study-CDN relay fronts, which answer on a harmless-looking host over HTTPS.",
      "Open long sessions from a second browser profile that has no district policy sync.",
      "Request the relay origin as base64/hex so the destination hostname is absent from the network log.",
    ],
    relay: "front",
  },
  contentkeeper: {
    id: "contentkeeper",
    label: "ContentKeeper",
    summary:
      "ContentKeeper usually terminates TLS at the gateway and follows the SNI/Host of the outer connection. Pick relay hosts your allowlist does not categorise.",
    tips: [
      "Use the Cloudflare Worker relay on workers.dev first; it is blocked less often than hobby hosts.",
      "Switch between URL, short, base64 and hex endpoint aliases to avoid URL-shape rules.",
      "Try a Google Translate URL wrapper for read-only pages when the relay hostname is blocked.",
      "If HTTPS is intercepted, use the generated decoy launcher uploaded to a host you control rather than a raw relay link.",
    ],
    relay: "worker",
  },
  strict: {
    id: "strict",
    label: "Strict allowlist",
    summary:
      "When only a small set of domains load, the cloaked launcher on an allowed static host is the reliable route.",
    tips: [
      "Generate a mirror kit in Proxy Forge and upload it to a static host that is already allowed.",
      "Use the study decoy profile or a custom profile matching a site the allowlist permits.",
      "The launcher pulls the real app from the mirror list, so the allowlist only sees the decoy host.",
    ],
    relay: "front",
  },
};

/* ---------- URL obfuscation helpers ---------- */

export function toBase64(value) {
  if (typeof btoa === "function") return btoa(unescape(encodeURIComponent(value)));
  return Buffer.from(String(value), "utf8").toString("base64");
}

export function toBase64Url(value) {
  return toBase64(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function redirectorVariants(target) {
  let url;
  try {
    url = new URL(target);
  } catch {
    return [];
  }
  if (!/^https?:$/.test(url.protocol)) return [];
  const href = url.href,
    enc = encodeURIComponent(href),
    html = `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${href.replaceAll('"', "%22")}"><title>Loading</title><a href="${href.replaceAll('"', "%22")}">Continue</a>`;
  return [
    { id: "plain", label: "Direct address", kind: "link", value: href },
    { id: "encoded", label: "Percent-encoded", kind: "link", value: href.split("").map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("") },
    { id: "base64", label: "Base64 redirector (data: URL)", kind: "link", value: "data:text/html;base64," + toBase64(html) },
    {
      id: "translate",
      label: "Google Translate wrapper",
      kind: "link",
      value: "https://translate.google.com/translate?sl=auto&tl=en&u=" + enc,
    },
    {
      id: "wayback",
      label: "Wayback snapshot",
      kind: "link",
      value: "https://web.archive.org/web/2/" + href,
    },
    {
      id: "google",
      label: "Google redirect link",
      kind: "link",
      value: "https://www.google.com/url?q=" + enc,
    },
  ];
}

// Builds an about:blank-style launcher. The new tab keeps a neutral title and
// URL while an iframe loads the proxied destination. Saved as an HTML file it
// can also be hosted on any static host.
export function buildBlankLauncher({ destination, title = "Study notes", icon = "", cloak = true } = {}) {
  const safeTitle = String(title).replace(/[<>"&]/g, "");
  const safeIcon = String(icon || "").replace(/"/g, "&quot;");
  const dest = JSON.stringify(String(destination || "about:blank"));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${safeTitle}</title>
${safeIcon ? `<link rel="icon" href="${safeIcon}">` : ""}
<style>html,body{margin:0;height:100%;background:#ffffff;overflow:hidden}iframe{border:0;width:100%;height:100%}</style>
</head>
<body>
<script>
(function () {
  var target = ${dest};
  function mount(doc) {
    var frame = doc.createElement("iframe");
    ${cloak ? `frame.title = ${JSON.stringify(safeTitle)};` : ""}
    frame.setAttribute("allow", "fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.src = target;
    doc.body.appendChild(frame);
  }
  // Inside a page opened by LUNAR we can also rewrite the tab title.
  try { document.title = ${JSON.stringify(safeTitle)}; } catch (e) {}
  function openInBlank() {
    var tab = window.open("about:blank", "_blank");
    if (!tab) { mount(document); return; }
    try {
      tab.document.title = ${JSON.stringify(safeTitle)};
      ${safeIcon ? `var link = tab.document.createElement("link"); link.rel = "icon"; link.href = ${JSON.stringify(safeIcon)}; tab.document.head.appendChild(link);` : ""}
      tab.document.documentElement.style.height = "100%";
      tab.document.body.style.cssText = "margin:0;height:100%;background:#0b0c10;overflow:hidden";
      mount(tab.document);
    } catch (e) { mount(document); }
  }
  window.__lunarOpen = openInBlank;
  // Standalone launcher files mount immediately, preferring a clean
  // about:blank tab so the address bar keeps showing about:blank.
  openInBlank();
})();
</script>
</body>
</html>`;
}

export function normalizeHost(value) {
  let text = String(value || "").trim();
  if (!text) return "";
  try {
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = "https://" + text;
    return new URL(text).hostname.toLowerCase();
  } catch {
    return "";
  }
}

// Compares answers from several DoH resolvers to spot DNS filtering. The
// caller supplies a resolver function so this is testable without network.
export async function compareDns(host, resolve) {
  const results = [];
  for (const provider of DNS_PROVIDERS) {
    try {
      const addresses = await resolve(provider, host);
      results.push({ provider: provider.id, label: provider.label, addresses, error: "" });
    } catch (error) {
      results.push({ provider: provider.id, label: provider.label, addresses: [], error: String(error?.message || error) });
    }
  }
  const groups = new Set(results.filter((r) => r.addresses.length).map((r) => r.addresses.slice().sort().join(",")));
  return {
    host,
    results,
    consistent: groups.size <= 1,
    suspicious: results.some((r) => r.addresses.some((ip) => /^(?:0\.0\.0\.0|127\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|::1?$)/.test(ip))),
  };
}
