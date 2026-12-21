// Mirror-farm generators modelled on the deployment patterns used by
// distributed web proxies: many URL shapes for one static bucket, CDN mirror
// bases, decoy launcher pages, SVG wrappers and a service-worker loader that
// boots LUNAR from the first reachable mirror. Everything here only targets
// infrastructure the operator controls (buckets, mirrors, repos).

export const RELAY_PATHS = [
  "/api/proxy",
  "/proxy",
  "/raw",
  "/fetch",
  "/cors",
  "/__lunar/proxy",
  "/api/raw",
  "/api/fetch",
];

export const RELAY_PARAMS = [
  "url",
  "u",
  "q",
  "target",
  "dest",
  "destination",
  "quest",
  "uri",
  "src",
  "link",
  "to",
  "fetch",
];

export const S3_KEYS = ["index.html", "index.svg", "logo.svg", "math.html"];

const S3_BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const S3_REGION = /^[a-z0-9-]{2,32}$/;
const SEGMENT = /^[A-Za-z0-9._-]{1,120}$/;
const MAX_TEXT = 400;

function cleanText(value, max = MAX_TEXT) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, max);
}

function isHttpUrl(value) {
  try {
    let url = new URL(String(value));
    return (
      /^https?:$/.test(url.protocol) && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function jsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function base64url(text) {
  let bytes = new TextEncoder().encode(String(text)),
    binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hex(text) {
  return [...new TextEncoder().encode(String(text))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function cleanKey(key) {
  return String(key || "")
    .replace(/^\/+/, "")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .map(encodeURIComponent)
    .join("/");
}

// Every S3 endpoint form that resolves to the same object. This is the link
// multiplication trick behind the bucket link lists: one uploaded object
// produces six distinct URLs across virtual-hosted, path-style, regional and
// dual-stack endpoints.
export function s3UrlVariants({ bucket, key = "index.html", region = "us-east-1" } = {}) {
  let name = cleanText(bucket, 80).toLowerCase(),
    reg = cleanText(region, 32).toLowerCase() || "us-east-1",
    object = cleanKey(key);
  if (
    !S3_BUCKET.test(name) ||
    name.includes("..") ||
    /^\d+\.\d+\.\d+\.\d+$/.test(name) ||
    !S3_REGION.test(reg) ||
    !object
  )
    return [];
  return [
    {
      label: "virtual-hosted regional",
      url: `https://${name}.s3.${reg}.amazonaws.com/${object}`,
    },
    {
      label: "path-style regional",
      url: `https://s3.${reg}.amazonaws.com/${name}/${object}`,
    },
    {
      label: "dualstack path-style",
      url: `https://s3.dualstack.${reg}.amazonaws.com/${name}/${object}`,
    },
    {
      label: "virtual-hosted global",
      url: `https://${name}.s3.amazonaws.com/${object}`,
    },
    {
      label: "path-style global",
      url: `https://s3.amazonaws.com/${name}/${object}`,
    },
    {
      label: "virtual-hosted dualstack",
      url: `https://${name}.s3.dualstack.${reg}.amazonaws.com/${object}`,
    },
  ];
}

// CDN mirrors for a GitHub repository path, matching the jsDelivr/jsdmirror/
// raw.githack rotation used by mirror loaders. `file` empty returns base URLs.
export function cdnMirrorVariants({ repo, ref = "main", file = "" } = {}) {
  let parts = cleanText(repo, 160).replace(/^\/+|\/+$/g, "").split("/");
  if (parts.length !== 2 || !SEGMENT.test(parts[0]) || !SEGMENT.test(parts[1]))
    return [];
  let branch = cleanText(ref, 120) || "main";
  if (!SEGMENT.test(branch)) return [];
  let rawFile = String(file || "").replace(/^\/+/, ""),
    object = cleanKey(rawFile);
  if (rawFile && !object) return [];
  let repoPath = parts.join("/"),
    path = object ? "/" + object : "";
  return [
    ["jsDelivr", `https://cdn.jsdelivr.net/gh/${repoPath}@${branch}${path}`],
    ["jsDelivr Fastly", `https://fastly.jsdelivr.net/gh/${repoPath}@${branch}${path}`],
    ["jsDelivr Gcore", `https://gcore.jsdelivr.net/gh/${repoPath}@${branch}${path}`],
    ["jsDelivr TestingCF", `https://testingcf.jsdelivr.net/gh/${repoPath}@${branch}${path}`],
    ["jsDelivr Quantil", `https://quantil.jsdelivr.net/gh/${repoPath}@${branch}${path}`],
    ["jsDelivr OriginFastly", `https://originfastly.jsdelivr.net/gh/${repoPath}@${branch}${path}`],
    ["jsdmirror", `https://cdn.jsdmirror.com/gh/${repoPath}@${branch}${path}`],
    ["jsd onmicrosoft", `https://jsd.onmicrosoft.cn/gh/${repoPath}@${branch}${path}`],
    ["jsd liiiu", `https://jsd.liiiu.cn/gh/${repoPath}@${branch}${path}`],
    ["raw GitHub", `https://raw.githubusercontent.com/${repoPath}/${branch}${path}`],
    ["raw.githack", `https://raw.githack.com/${repoPath}/${branch}${path}`],
    ["rawcdn.githack", `https://rawcdn.githack.com/${repoPath}/${branch}${path}`],
  ].map(([label, url]) => ({ label, url }));
}

export function relayBaseOrigin(value) {
  try {
    let url = new URL(String(value));
    if (!/^https?:$/.test(url.protocol) || url.username || url.password)
      return "";
    return url.origin;
  } catch {
    return "";
  }
}

// Every alias, parameter name, encoding and path-embedded form the relay
// accepts, for one origin and one destination.
export function relayLinkVariants(originValue, target, { limit = 128 } = {}) {
  let origin = relayBaseOrigin(originValue),
    destination = String(target || "").trim();
  if (!origin || !isHttpUrl(destination)) return [];
  let max = Math.max(1, Math.min(4000, Number(limit) || 128)),
    encoded = encodeURIComponent(destination),
    base64 = base64url(destination),
    hexed = hex(destination),
    out = [],
    seen = new Set();
  function push(label, url) {
    if (seen.has(url)) return;
    seen.add(url);
    out.push({ label, url });
  }
  push("canonical", `${origin}/api/proxy?url=${encoded}`);
  for (let path of RELAY_PATHS) {
    for (let param of RELAY_PARAMS)
      push(`${path} · ${param}`, `${origin}${path}?${param}=${encoded}`);
    push(`${path} · b64`, `${origin}${path}?b64=${base64}`);
    push(`${path} · hex`, `${origin}${path}?hex=${hexed}`);
    push(`${path} · path`, `${origin}${path}/${encoded}`);
  }
  return out.slice(0, max);
}

// Neutral study-link variants used by the public hub and Study Links page:
// only clean /study/notes paths and /assets/app.js query forms are exposed.
export function studyLinkVariants(originValue, target, { limit = 128 } = {}) {
  let origin = relayBaseOrigin(originValue),
    destination = String(target || "").trim();
  if (!origin || !isHttpUrl(destination)) return [];
  let max = Math.max(1, Math.min(4000, Number(limit) || 128)),
    u = new URL(destination),
    encoded = encodeURIComponent(destination),
    base64 = base64url(destination),
    hexed = hex(destination),
    tail = (u.pathname || "/")
      .split("/")
      .map((segment) => (segment ? "~" + base64url(segment) : ""))
      .join("/");
  if (u.search) tail += "%3F~" + base64url(u.search.slice(1));
  if (u.hash) tail += "%23~" + base64url(u.hash.slice(1));
  let out = [],
    seen = new Set();
  function push(label, url) {
    if (seen.has(url)) return;
    seen.add(url);
    out.push({ label, url });
  }
  push("study path", `${origin}/study/notes/${base64url(u.origin)}${tail}`);
  push("asset b64", `${origin}/assets/app.js?b64=${base64}`);
  push("asset hex", `${origin}/assets/app.js?hex=${hexed}`);
  push("asset base64", `${origin}/assets/app.js?base64=${base64}`);
  push("asset b64url", `${origin}/assets/app.js?b64url=${base64}`);
  push("asset url", `${origin}/assets/app.js?url=${encoded}`);
  push("asset u", `${origin}/assets/app.js?u=${encoded}`);
  push("asset q", `${origin}/assets/app.js?q=${encoded}`);
  return out.slice(0, max);
}

// Deployment roots (the built Study Notes app) used by the launcher and worker.
export function normalizeMirrorList(input, { max = 64 } = {}) {
  let lines = Array.isArray(input)
      ? input
      : String(input || "").split(/\r?\n|,\s+/),
    out = [],
    seen = new Set();
  for (let line of lines) {
    let text = String(line || "").trim();
    if (!text || text.startsWith("#")) continue;
    try {
      let url = new URL(text);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password)
        continue;
      url.hash = "";
      url.search = "";
      if (!url.pathname.endsWith("/")) url.pathname += "/";
      if (seen.has(url.href)) continue;
      seen.add(url.href);
      out.push(url.href);
      if (out.length >= max) break;
    } catch {}
  }
  return out;
}

function faviconData(letter, accent) {
  let svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="13" fill="${accent}"/>` +
    `<text x="32" y="44" font-family="Arial,Helvetica,sans-serif" font-size="34" font-weight="700" text-anchor="middle" fill="#fff">${escapeHtml(letter)}</text>` +
    `</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

function profile({
  id,
  label,
  letter,
  title,
  description,
  keywords,
  background,
  ink,
  accent,
  heading,
  intro,
  sections,
}) {
  return {
    id,
    label,
    letter,
    title,
    description,
    keywords,
    background,
    ink,
    accent,
    heading,
    intro,
    sections,
    favicon: faviconData(letter, accent),
  };
}

// Decoy shells: school-safe pages shown while the mirror is chosen and left
// in place if every mirror is unreachable. All copy is original.
export const CLOAK_PROFILES = {
  physics: profile({
    id: "physics",
    label: "Physics worksheet",
    letter: "P",
    title: "Motion and Forces Physics Lab Worksheet",
    description:
      "Measure speed and acceleration in a classroom lab, graph position against time and apply the laws of motion to solve force and motion problems.",
    keywords:
      "physics lab, motion, forces, acceleration, laws of motion, speed graphs",
    background: "#f6f5ef",
    ink: "#1f2933",
    accent: "#1d4ed8",
    heading: "Physics Motion Lab",
    intro:
      "Middle and high school worksheet. Measure speed and acceleration in a classroom lab, graph position against time and apply Newton's laws to solve motion problems.",
    sections: [
      {
        heading: "Core kinematics",
        lines: [
          "Average speed: v = d / t, measured in m/s.",
          "Acceleration: a = (v_f - v_i) / t, measured in m/s².",
          "Newton's second law: F_net = m · a, measured in newtons.",
          "Weight: W = m · g, using g ≈ 9.8 m/s².",
        ],
      },
      {
        heading: "Core concepts",
        lines: [
          "The slope of a position-time graph equals velocity; a flat line means the object is at rest.",
          "The slope of a velocity-time graph equals acceleration; the area under it is displacement.",
          "Friction always opposes the direction of sliding motion.",
        ],
      },
      {
        heading: "Practice",
        lines: [
          "A cart travels 12 m in 4 s. Find its average speed.",
          "A 3 kg ball accelerates at 2 m/s². Find the net force on it.",
          "Sketch a velocity-time graph for a car that speeds up, cruises, then brakes.",
        ],
      },
    ],
  }),
  books: profile({
    id: "books",
    label: "Investing books",
    letter: "B",
    title: "BullBooks — Books for Investors & Traders",
    description:
      "Curated books on investing, trading, stocks, and finance. Learn the markets, one book at a time.",
    keywords:
      "bullbooks, investing books, trading books, stock market books, finance books, bull market, bookstore",
    background: "#0e1116",
    ink: "#e6e8eb",
    accent: "#2ec26c",
    heading: "BullBooks",
    intro:
      "Curated books on investing, trading, stocks, and finance. Learn the markets, one book at a time.",
    sections: [
      {
        heading: "New arrivals",
        lines: [
          "The Patient Capital Playbook — a plain-language guide to long-horizon index investing.",
          "Reading the Tape — market structure, order flow, and risk sizing for beginners.",
          "Numbers for Analysts — balance sheets, cash flow, and valuation multiples worked through by hand.",
        ],
      },
      {
        heading: "Reading lists",
        lines: [
          "Start here: five short books on budgeting, compounding, and market history.",
          "Next steps: business quality, moats, and how to read an annual report.",
          "For traders: probability, position sizing, and trading journals.",
        ],
      },
    ],
  }),
  math: profile({
    id: "math",
    label: "Math practice",
    letter: "N",
    title: "Numera | Math practice",
    description:
      "Short, focused math problems with step-by-step solutions. Pick a topic and work at your own pace.",
    keywords: "math practice, algebra, geometry, fractions, statistics, study",
    background: "#fbfaf7",
    ink: "#1f2328",
    accent: "#0f766e",
    heading: "Numera",
    intro:
      "Math practice, one problem at a time. Short, focused problems with step-by-step solutions. Pick a topic and work at your own pace.",
    sections: [
      {
        heading: "Today's problem",
        lines: [
          "Solve for x: 3x + 7 = 22.",
          "Check your work by substituting the value back into the original equation.",
        ],
      },
      {
        heading: "Topics",
        lines: [
          "Fractions — simplify, compare, and convert between forms.",
          "Algebra — linear equations, systems, and factoring.",
          "Geometry — area, volume, angles, and similarity.",
          "Statistics — mean, median, spread, and simple probability.",
        ],
      },
    ],
  }),
  study: profile({
    id: "study",
    label: "Study library",
    letter: "S",
    title: "Educational Resources | Study Library",
    description:
      "Free study resources with subject overviews, illustrated lessons, definitions, formulas, worked examples and practice exercises for students.",
    keywords:
      "study resources, lessons, practice exercises, worked examples, formulas, homework help",
    background: "#f8f7f4",
    ink: "#20242a",
    accent: "#7c3aed",
    heading: "Study Library",
    intro:
      "Free study resources with subject overviews, illustrated lessons, definitions, formulas, worked examples and practice exercises for students.",
    sections: [
      {
        heading: "Subjects",
        lines: [
          "Mathematics — algebra, geometry, statistics, and calculus previews.",
          "Sciences — physics, chemistry, biology, and lab report guides.",
          "Humanities — history outlines, reading guides, and writing frames.",
        ],
      },
      {
        heading: "Reference",
        lines: [
          "Formula sheets, unit conversions, and citation formats.",
          "Practice sets with worked answers for each topic.",
        ],
      },
    ],
  }),
};

export function getCloakProfile(id) {
  return CLOAK_PROFILES[String(id || "").toLowerCase()] || CLOAK_PROFILES.study;
}

export function listCloakProfiles() {
  return Object.values(CLOAK_PROFILES).map(({ id, label, title }) => ({
    id,
    label,
    title,
  }));
}

function pageHead(profileData) {
  return (
    `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${escapeHtml(profileData.title)}</title>` +
    `<meta name="description" content="${escapeHtml(profileData.description)}">` +
    `<meta name="keywords" content="${escapeHtml(profileData.keywords)}">` +
    `<meta name="theme-color" content="${escapeHtml(profileData.background)}">` +
    `<link rel="icon" href="${escapeHtml(profileData.favicon)}">`
  );
}

function frameStyle(background) {
  return (
    `position:absolute;inset:0;display:none;width:100%;height:100%;border:0;background:${background}`
  );
}

function pageStyle(profileData) {
  return (
    `html,body{margin:0;height:100%;overflow:hidden;background:${profileData.background};color:${profileData.ink};font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}` +
    `#lunar-root{position:relative;width:100%;height:100%;overflow:hidden;background:${profileData.background};color:${profileData.ink}}` +
    `#lunar-decoy h2{font-size:17px;margin:22px 0 8px}` +
    `#lunar-decoy ul{margin:0;padding-left:20px}` +
    `#lunar-decoy li{margin:0 0 7px}` +
    `#lunar-status{margin:14px 0 0;font-size:13px;opacity:.65}`
  );
}

function statusLine(profileData) {
  return `<p id="lunar-status" role="status" style="margin:14px 0 0;font-size:13px;opacity:.65">Loading…</p>`;
}

// Runs in both the HTML launcher and the SVG wrapper. Tries the service
// worker first (which serves the app from the mirror list under this origin),
// then falls back to framing the first mirror that answers a no-cors probe.
function mirrorLoaderScript({ mirrors, sw = "sw.js" }) {
  return `(function(){
var M=${jsonForScript(mirrors)};
var SW=${sw ? jsonForScript(String(sw)) : "null"};
var frame=document.getElementById("lunar-frame");
var decoy=document.getElementById("lunar-decoy");
var status=document.getElementById("lunar-status");
function say(t){if(status)status.textContent=t}
function hideDecoy(){if(decoy)decoy.style.display="none"}
function show(src){
  if(!frame)return;
  hideDecoy();
  if(status)status.style.display="none";
  frame.style.display="block";
  frame.src=src;
}
function probe(base){
  return new Promise(function(resolve){
    var done=false,ctrl=window.AbortController?new AbortController():null;
    var timer=setTimeout(function(){if(!done){done=true;try{if(ctrl)ctrl.abort()}catch(e){}resolve(false)}},4500);
    function finish(ok){if(done)return;done=true;clearTimeout(timer);resolve(ok)}
    try{
      fetch(new URL("index.html",base).href,{mode:"no-cors",cache:"no-store",credentials:"omit",signal:ctrl?ctrl.signal:undefined})
        .then(function(){finish(true)},function(){finish(false)});
    }catch(e){finish(false)}
  });
}
async function viaWorker(){
  if(!SW||!("serviceWorker" in navigator)||!window.isSecureContext)return false;
  try{
    var reg=await navigator.serviceWorker.register(SW,{scope:"./"});
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller){
      await new Promise(function(resolve){
        var timer=setTimeout(resolve,3500);
        navigator.serviceWorker.addEventListener("controllerchange",function(){clearTimeout(timer);resolve()},{once:true});
      });
    }
    if(!navigator.serviceWorker.controller)return false;
    var res=await fetch("./index.html?lunar-prime="+Date.now(),{cache:"no-store"});
    if(!res.ok)return false;
    var text=await res.text();
    if(!/<(?:!doctype|html)/i.test(text.slice(0,600)))return false;
    show("./?lunar-shell=1"+(location.hash||""));
    return true;
  }catch(e){return false}
}
async function direct(){
  for(var i=0;i<M.length;i++){
    say("Loading resource…");
    if(await probe(M[i])){show(M[i]+(location.hash||""));return}
  }
  say("Unable to load right now. Check your connection and try again.");
}
(async function(){
  if(SW&&"serviceWorker" in navigator&&navigator.serviceWorker.controller&&/lunar-shell=1/.test(location.search)){
    show(location.href);
    return;
  }
  if(await viaWorker())return;
  await direct();
})();
})();`;
}

export function buildLauncher({ mirrors, profile: profileId = "study", sw = "sw.js" } = {}) {
  let data = getCloakProfile(profileId),
    list = normalizeMirrorList(mirrors),
    loader = mirrorLoaderScript({ mirrors: list, sw });
  return (
    `<!doctype html><html lang="en"><head>${pageHead(data)}<style>${pageStyle(data)}</style></head>` +
    `<body><div id="lunar-root">` +
    `<div id="lunar-decoy" style="position:absolute;inset:0;overflow:auto;box-sizing:border-box;padding:34px 22px 48px">` +
    `<div style="max-width:760px;margin:0 auto">` +
    `<p style="margin:0 0 8px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:${data.accent};font-weight:700">Classroom reference</p>` +
    `<h1 style="margin:0 0 12px;font-size:28px;line-height:1.2">${escapeHtml(data.heading)}</h1>` +
    `<p style="margin:0 0 26px;font-size:15px;line-height:1.6;opacity:.85">${escapeHtml(data.intro)}</p>` +
    data.sections
      .map(
        (section) =>
          `<section><h2>${escapeHtml(section.heading)}</h2><ul>${section.lines
            .map((line) => `<li>${escapeHtml(line)}</li>`)
            .join("")}</ul></section>`,
      )
      .join("") +
    statusLine(data) +
    `</div></div>` +
    `<iframe id="lunar-frame" title="${escapeHtml(data.title)}" allow="fullscreen; autoplay; clipboard-read; clipboard-write; microphone; camera; display-capture; encrypted-media; picture-in-picture; gamepad; screen-wake-lock" style="${frameStyle("#fff")}"></iframe>` +
    `</div><script>${loader}</script></body></html>`
  );
}

export function buildSvgWrapper({ mirrors, profile: profileId = "study", sw = "sw.js" } = {}) {
  let data = getCloakProfile(profileId),
    list = normalizeMirrorList(mirrors),
    loader = mirrorLoaderScript({ mirrors: list, sw }),
    sections = data.sections
      .map(
        (section) =>
          `<h2 style="font-size:17px;margin:22px 0 8px">${escapeHtml(section.heading)}</h2><ul style="margin:0;padding-left:20px">${section.lines
            .map((line) => `<li style="margin:0 0 7px">${escapeHtml(line)}</li>`)
            .join("")}</ul>`,
      )
      .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" style="display:block;width:100vw;height:100vh;background:${data.background}">` +
    `<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:100%;height:100%;margin:0;overflow:hidden;background:${data.background};color:${data.ink};font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif">` +
    `<div id="lunar-decoy" style="position:absolute;inset:0;overflow:auto;box-sizing:border-box;padding:34px 22px 48px">` +
    `<div style="max-width:760px;margin:0 auto">` +
    `<p style="margin:0 0 8px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:${data.accent};font-weight:700">Classroom reference</p>` +
    `<h1 style="margin:0 0 12px;font-size:28px;line-height:1.2">${escapeHtml(data.heading)}</h1>` +
    `<p style="margin:0 0 26px;font-size:15px;line-height:1.6;opacity:.85">${escapeHtml(data.intro)}</p>` +
    sections +
    `<p id="lunar-status" role="status" style="margin:14px 0 0;font-size:13px;opacity:.65">Loading…</p>` +
    `</div></div>` +
    `<iframe id="lunar-frame" title="${escapeHtml(data.title)}" allow="fullscreen; autoplay; clipboard-read; clipboard-write; microphone; camera; display-capture; encrypted-media; picture-in-picture; gamepad; screen-wake-lock" style="${frameStyle("#fff")}"></iframe>` +
    `<script><![CDATA[${loader}]]></script>` +
    `</div></foreignObject></svg>`
  );
}

// Tiny iframe shell: opens the SVG wrapper in a full-viewport frame and passes
// the location hash through.
export function buildIframeWrapper({
  entry = "index.svg",
  title = "Study notes",
} = {}) {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${escapeHtml(title)}</title>` +
    `<style>html,body{margin:0;height:100%;overflow:hidden;background:#0b0f0d}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>` +
    `<body><iframe allow="fullscreen; autoplay; clipboard-read; clipboard-write; microphone; camera; display-capture; encrypted-media; picture-in-picture; gamepad; screen-wake-lock" title="${escapeHtml(title)}"></iframe>` +
    `<script>document.querySelector("iframe").src=${jsonForScript(entry)}+location.hash</script></body></html>`
  );
}

// Service worker that turns any static host serving these files into a mirror
// front: same-origin app requests are fetched from the mirror list (which must
// send CORS headers) and cached. Navigation falls back to the cached shell.
export function buildServiceWorker({ mirrors, version = "1" } = {}) {
  let list = normalizeMirrorList(mirrors);
  return `/* LUNAR mirror loader service worker — generated, do not edit in place. */
const VERSION = ${jsonForScript(String(version))};
const MIRRORS = ${jsonForScript(list)};
const BASE = new URL("./", self.location.href).pathname;
const SHELL = new URL("index.html", new URL(BASE, self.location.origin)).pathname;
const CACHE = "lunar-mirror-" + VERSION + "-" + MIRRORS.length;

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) { event.waitUntil(self.clients.claim()); });

function relPath(pathname) {
  if (!pathname.startsWith(BASE)) return null;
  return pathname.slice(BASE.length);
}

async function shellFromMirrors() {
  for (const base of MIRRORS) {
    try {
      const response = await fetch(new URL("index.html", base).href, {
        cache: "no-store",
        credentials: "omit",
        redirect: "follow",
      });
      if (!response.ok) continue;
      let text = await response.text();
      if (!/<(?:!doctype|html)/i.test(text.slice(0, 600))) continue;
      text = text.replace(/<meta[^>]+name=["']lunar-relay["'][^>]*>/gi, "");
      return text;
    } catch (error) {}
  }
  return null;
}

async function assetFromMirrors(relative) {
  for (const base of MIRRORS) {
    try {
      const response = await fetch(new URL(relative, base).href, {
        cache: "no-store",
        credentials: "omit",
        redirect: "follow",
      });
      if (response.ok) return response;
    } catch (error) {}
  }
  return null;
}

function htmlResponse(text) {
  return new Response(text, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function serve(event, url) {
  const rel = relPath(url.pathname);
  const cache = await caches.open(CACHE);
  const accept = event.request.headers.get("accept") || "";
  const isShell =
    rel === "" ||
    rel === "index.html" ||
    rel.endsWith("/") ||
    event.request.mode === "navigate" ||
    /text\\/html/i.test(accept);
  if (isShell) {
    const cacheKey = new URL(SHELL, self.location.origin).href;
    const fresh = await shellFromMirrors();
    if (fresh) {
      await cache.put(cacheKey, htmlResponse(fresh));
      return htmlResponse(fresh);
    }
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    return new Response(
      "<!doctype html><meta charset=utf-8><title>Unavailable</title><p>LUNAR mirrors are unreachable right now.</p>",
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
  const cacheKey = new URL(url.pathname, self.location.origin).href;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const fresh = await assetFromMirrors(rel + url.search);
  if (!fresh) {
    return new Response("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  const type = fresh.headers.get("content-type") || "application/octet-stream";
  const bytes = await fresh.arrayBuffer();
  const copy = new Response(bytes, { status: 200, headers: { "content-type": type } });
  await cache.put(cacheKey, copy.clone());
  return new Response(bytes, { status: 200, headers: { "content-type": type } });
}

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const rel = relPath(url.pathname);
  if (rel === null) return;
  if (
    rel === "sw.js" ||
    rel === "index.svg" ||
    rel === "logo.svg" ||
    rel === "math.html" ||
    rel === "mirror.json"
  )
    return;
  event.respondWith(serve(event, url));
});

self.addEventListener("message", function (event) {
  const data = event.data || {};
  if (data.type === "lunar-clear") event.waitUntil(caches.delete(CACHE));
});
`;
}

function kitVersion(list) {
  let value = 2166136261;
  for (let ch of list.join("|")) {
    value ^= ch.charCodeAt(0);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0).toString(36);
}

export function buildMirrorKit({
  mirrors,
  profile: profileId = "study",
  sw = true,
} = {}) {
  let list = normalizeMirrorList(mirrors),
    data = getCloakProfile(profileId);
  if (!list.length) return { mirrors: [], profile: data.id, files: {} };
  let files = {
    "index.html": buildLauncher({
      mirrors: list,
      profile: data.id,
      sw: sw ? "sw.js" : null,
    }),
    "index.svg": buildSvgWrapper({
      mirrors: list,
      profile: data.id,
      sw: sw ? "sw.js" : null,
    }),
    "math.html": buildIframeWrapper({ entry: "index.svg", title: data.title }),
  };
  files["logo.svg"] = files["index.svg"];
  if (sw) files["sw.js"] = buildServiceWorker({ mirrors: list, version: kitVersion(list) });
  files["mirror.json"] = JSON.stringify(
    {
      generated: new Date().toISOString(),
      profile: data.id,
      mirrors: list,
      files: Object.keys(files),
    },
    null,
    2,
  );
  return { mirrors: list, profile: data.id, files };
}

// Links produced by uploading a kit to an S3 bucket (or any equivalent host).
export function kitLinks({ bucket, region = "us-east-1", keys = S3_KEYS } = {}) {
  let out = [],
    seen = new Set(),
    maxKeys = Math.max(1, Math.min(24, Array.isArray(keys) ? keys.length : 0));
  for (let key of (keys || []).slice(0, maxKeys)) {
    for (let variant of s3UrlVariants({ bucket, key, region })) {
      if (seen.has(variant.url)) continue;
      seen.add(variant.url);
      out.push({ key, label: variant.label, url: variant.url });
    }
  }
  return out;
}

export function normalizeMirrorConfig(raw = {}) {
  let input = raw && typeof raw === "object" ? raw : {},
    buckets = [];
  for (let item of Array.isArray(input.buckets) ? input.buckets.slice(0, 16) : []) {
    if (!item || typeof item !== "object") continue;
    let bucket = cleanText(item.bucket, 80).toLowerCase(),
      region = cleanText(item.region, 32).toLowerCase() || "us-east-1",
      keys = (Array.isArray(item.keys) ? item.keys : S3_KEYS)
        .map((key) => cleanText(key, 160))
        .filter((key) => s3UrlVariants({ bucket, key, region }).length)
        .slice(0, 24);
    if (!bucket || !keys.length) continue;
    buckets.push({ bucket, region, keys });
  }
  let targets = (Array.isArray(input.targets) ? input.targets : [])
    .map((target) => cleanText(target, 500))
    .filter(isHttpUrl)
    .slice(0, 12);
  let relayLimit = Number(input.relayLimit);
  return {
    site: isHttpUrl(input.site) ? String(input.site) : "",
    mirrors: normalizeMirrorList(input.mirrors),
    relay: relayBaseOrigin(input.relay),
    repo: cleanText(input.repo, 160),
    ref: cleanText(input.ref, 120) || "main",
    buckets,
    cdnFiles: (Array.isArray(input.cdnFiles) ? input.cdnFiles : ["index.html"])
      .map((file) => cleanText(file, 160))
      .filter(Boolean)
      .slice(0, 12),
    targets,
    relayLimit: Number.isFinite(relayLimit)
      ? Math.max(1, Math.min(500, Math.round(relayLimit)))
      : 24,
    profile: getCloakProfile(input.profile).id,
  };
}

export function mirrorHubGroups(configInput) {
  let config = normalizeMirrorConfig(configInput),
    groups = [];
  if (config.mirrors.length)
    groups.push({
      id: "mirrors",
      title: "Site mirrors",
      note: "Deploy the mirror kit to these roots, or keep them as extra static copies of Study Notes.",
      links: config.mirrors.map((url) => ({ label: new URL(url).hostname, url })),
    });
  for (let item of config.buckets) {
    let links = kitLinks({ bucket: item.bucket, region: item.region, keys: item.keys }).map(
      (link) => ({ label: `${link.key} · ${link.label}`, url: link.url }),
    );
    if (links.length)
      groups.push({
        id: "s3-" + item.bucket,
        title: `S3 bucket · ${item.bucket} (${item.region})`,
        note: "Every endpoint resolves to the same uploaded kit object.",
        links,
      });
  }
  if (config.repo && config.cdnFiles.length) {
    let links = [];
    for (let file of config.cdnFiles)
      for (let variant of cdnMirrorVariants({ repo: config.repo, ref: config.ref, file }))
        links.push({ label: `${file} · ${variant.label}`, url: variant.url });
    if (links.length)
      groups.push({
        id: "cdn",
        title: `CDN mirrors · ${config.repo}@${config.ref}`,
        note: "jsDelivr and jsdmirror variants for a committed build folder or asset.",
        links,
      });
  }
  if (config.relay && config.targets.length) {
    let links = [];
    for (let target of config.targets)
      for (let variant of studyLinkVariants(config.relay, target, { limit: config.relayLimit }))
        links.push({ label: `${target} · ${variant.label}`, url: variant.url });
    if (links.length)
      groups.push({
        id: "relay",
        title: "Study links",
        note: "Study link formats for the main study host. Any of these can be pasted into Study Links.",
        links,
      });
  }
  return groups;
}

// Standalone /proxies/ link hub (emitted at build time from mirror.config.json).
export function buildProxiesHubPage(configInput) {
  let config = normalizeMirrorConfig(configInput),
    groups = mirrorHubGroups(config),
    total = groups.reduce((sum, group) => sum + group.links.length, 0),
    data = { relay: config.relay, relayLimit: config.relayLimit, groups };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Study Notes · Study links &amp; mirrors</title>
<meta name="description" content="Study link formats, site mirrors and study host variants.">
<meta name="theme-color" content="#0b0f14">
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#0b0f14;color:#e7ecf2;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
header{padding:30px 22px 18px;max-width:1040px;margin:0 auto}
h1{margin:0 0 6px;font-size:26px;letter-spacing:-.02em}
header p{margin:0;color:#93a1b1;max-width:70ch}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:18px}
.bar input{flex:1 1 280px;min-width:0;background:#121821;color:#e7ecf2;border:1px solid #22303f;border-radius:10px;padding:10px 12px;font:inherit}
button{background:#16202b;color:#e7ecf2;border:1px solid #263545;border-radius:10px;padding:9px 13px;font:inherit;cursor:pointer}
button:hover{border-color:#3b82f6}
button.primary{background:#2563eb;border-color:#2563eb}
button:disabled{opacity:.55;cursor:default}
main{max-width:1040px;margin:0 auto;padding:6px 22px 60px}
.stats{color:#93a1b1;font-size:13px;margin:10px 0 0}
section.group{margin:26px 0 0;border:1px solid #1a2632;border-radius:14px;overflow:hidden;background:#0e141c}
section.group h2{margin:0;font-size:15px;padding:13px 16px;background:#111a24;border-bottom:1px solid #1a2632}
section.group h2 small{font-weight:400;color:#93a1b1;font-size:12px;margin-left:8px}
section.group .note{margin:0;padding:9px 16px 0;color:#7f8fa1;font-size:13px}
.row{display:flex;align-items:center;gap:10px;padding:9px 16px;border-top:1px solid #141e29}
.row:first-of-type{border-top:0}
.row .label{flex:0 0 190px;color:#b8c4d2;font-size:13px;overflow-wrap:anywhere}
.row code{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#93c5fd;font:12.5px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace}
.row .dot{flex:0 0 9px;width:9px;height:9px;border-radius:50%;background:#334155}
.row .dot.ok{background:#22c55e}
.row .dot.fail{background:#ef4444}
.row .dot.busy{background:#f59e0b}
.row button{padding:5px 9px;font-size:12px;border-radius:8px}
footer{max-width:1040px;margin:0 auto;padding:0 22px 50px;color:#6f7f91;font-size:13px}
@media(max-width:640px){.row{flex-wrap:wrap}.row .label{flex-basis:100%}.row code{flex-basis:100%}}
</style>
</head>
<body>
<header>
  <h1>Study Notes · Study links &amp; mirrors</h1>
  <p>Every study link format available: site mirrors, S3 endpoint variants, CDN copies and study host shapes. Generate more below, test reachability, copy, or open.</p>
  <div class="bar">
    <input id="target" aria-label="Target URL for study links" value="https://example.com/" spellcheck="false" placeholder="https://example.com/">
    <button id="generate">Generate study links</button>
    <button id="check">Check links</button>
    <button id="copy" class="primary">Copy all links</button>
  </div>
  <p class="stats" id="stats">${total} links</p>
</header>
<main id="groups"></main>
<footer>
  Generated from <code>mirror.config.json</code> at build time. Reachability checks are liveness probes only, not content checks, and depend on the browser allowing cross-origin requests. These links only point at infrastructure you deploy — do not point them at third-party sites.
</footer>
<script>
(function(){
var DATA=${jsonForScript(data)};
var groups=DATA.groups.slice();
var main=document.getElementById("groups");
var stats=document.getElementById("stats");
function el(tag,attrs,text){var n=document.createElement(tag);if(attrs)for(var k in attrs)n.setAttribute(k,attrs[k]);if(text!=null)n.textContent=text;return n}
function count(){var n=0;for(var g of groups)n+=g.links.length;stats.textContent=n+" links";return n}
function b64url(text){var bytes=new TextEncoder().encode(text),bin="";for(var i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));return btoa(bin).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}
function hex(text){var out="",bytes=new TextEncoder().encode(text);for(var i=0;i<bytes.length;i++)out+=bytes[i].toString(16).padStart(2,"0");return out}
function encodePath(pathname){return String(pathname||"/").split("/").map(function(g){return g?"~"+b64url(g):""}).join("/")}
function makeStudyLinks(origin,target,limit){
  if(!origin)return[];
  var u;try{u=new URL(target)}catch(e){return[]}
  var base=String(origin).replace(/\\/+$/,""),tail=encodePath(u.pathname||"/");
  if(u.search)tail+="%3F~"+b64url(u.search.slice(1));
  if(u.hash)tail+="%23~"+b64url(u.hash.slice(1));
  var enc=encodeURIComponent(u.href),b=b64url(u.href),h=hex(u.href),out=[],seen={};
  function push(label,url){if(seen[url])return;seen[url]=1;out.push({label:label,url:url})}
  push("study path",base+"/study/notes/"+b64url(u.origin)+tail);
  push("asset b64",base+"/assets/app.js?b64="+b);
  push("asset hex",base+"/assets/app.js?hex="+h);
  push("asset base64",base+"/assets/app.js?base64="+b);
  push("asset b64url",base+"/assets/app.js?b64url="+b);
  push("asset url",base+"/assets/app.js?url="+enc);
  push("asset u",base+"/assets/app.js?u="+enc);
  push("asset q",base+"/assets/app.js?q="+enc);
  return out.slice(0,limit||128);
}
function copyText(text){
  if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(text);
  return new Promise(function(resolve,reject){var t=document.createElement("textarea");t.value=text;document.body.appendChild(t);t.select();try{document.execCommand("copy");resolve()}catch(e){reject(e)}t.remove()});
}
function allUrls(){var out=[];for(var g of groups)for(var l of g.links)out.push(l.url);return out}
async function probe(url,dot){
  dot.className="dot busy";
  var ctrl=window.AbortController?new AbortController():null,timer=setTimeout(function(){try{if(ctrl)ctrl.abort()}catch(e){}},7000);
  try{
    var same=false;try{same=new URL(url,location.href).origin===location.origin}catch(e){}
    await fetch(url,{mode:same?"cors":"no-cors",cache:"no-store",credentials:"omit",signal:ctrl?ctrl.signal:undefined});
    dot.className="dot ok";dot.title="reachable";
  }catch(e){dot.className="dot fail";dot.title="blocked or unreachable"}
  finally{clearTimeout(timer)}
}
async function checkAll(){
  var btn=document.getElementById("check");btn.disabled=true;btn.textContent="Checking…";
  var rows=[].slice.call(document.querySelectorAll(".row"));
  var next=0;
  async function worker(){while(next<rows.length){var row=rows[next++];await probe(row.getAttribute("data-url"),row.querySelector(".dot"))}}
  await Promise.all(Array.from({length:8},worker));
  btn.disabled=false;btn.textContent="Check links";
}
function render(){
  main.textContent="";
  for(var g of groups){
    var sec=el("section",{class:"group"});sec.appendChild(el("h2",null,g.title));
    var small=el("small",null,g.links.length+" links");sec.querySelector("h2").appendChild(small);
    if(g.note)sec.appendChild(el("p",{class:"note"},g.note));
    for(var l of g.links){
      var row=el("div",{class:"row","data-url":l.url});
      var dot=el("span",{class:"dot",title:"not checked"});row.appendChild(dot);
      row.appendChild(el("span",{class:"label"},l.label));
      row.appendChild(el("code",{title:l.url},l.url));
      var c=el("button",{type:"button"},"Copy");c.onclick=function(url){return function(){copyText(url).then(function(){c.textContent="Copied";setTimeout(function(){c.textContent="Copy"},1200)})}}(l.url);row.appendChild(c);
      var o=el("button",{type:"button"},"Open");o.onclick=function(url){return function(){window.open(url,"_blank","noopener,noreferrer")}}(l.url);row.appendChild(o);
      sec.appendChild(row);
    }
    main.appendChild(sec);
  }
  count();
}
document.getElementById("copy").onclick=function(){var btn=this;copyText(allUrls().join("\\n")).then(function(){btn.textContent="Copied all";setTimeout(function(){btn.textContent="Copy all links"},1400)},function(){btn.textContent="Clipboard unavailable"})};
document.getElementById("check").onclick=checkAll;
document.getElementById("generate").onclick=function(){
  var input=document.getElementById("target"),target=input.value.trim();
  try{var u=new URL(target);if(!/^https?:$/.test(u.protocol))throw 0}catch(e){stats.textContent="Enter a valid http(s) URL";return}
  if(!DATA.relay){stats.textContent="No study host configured in mirror.config.json";return}
  var links=makeStudyLinks(DATA.relay,target,DATA.relayLimit);
  var id="custom-study-links";
  for(var i=groups.length-1;i>=0;i--)if(groups[i].id===id)groups.splice(i,1);
  groups.push({id:id,title:"Study links · "+target,note:"Generated in the browser for this destination.",links:links});
  render();
};
render();
})();
</script>
</body>
</html>
`;
}
