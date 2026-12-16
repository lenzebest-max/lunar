// User add-ons: cosmetics (global CSS) and widgets/features (sandboxed HTML
// documents). Stored locally; submissions go through GitHub issues for review.
export const ADDON_STORE = "lunar.addons.v1";

export const ADDON_TYPES = {
  cosmetic: { id: "cosmetic", label: "Cosmetic (CSS theme)" },
  widget: { id: "widget", label: "Widget (HTML + CSS + JS)" },
  feature: { id: "feature", label: "Feature (mini app)" },
};

export const ADDON_TEMPLATES = {
  cosmetic: {
    name: "Aurora Accent",
    type: "cosmetic",
    description: "A soft aurora gradient accent + glowing panels for LUNAR.",
    code: `/* Cosmetic add-on: plain CSS applied to the whole LUNAR site */
:root {
  --accent: #8ef0ff !important;
}
.side-link.active {
  background: linear-gradient(90deg, #58f0ff44, #b06bff22) !important;
  box-shadow: inset 2px 0 0 #58f0ff !important;
}
.widget, .result-card, .server-card {
  border-color: #58f0ff55 !important;
  box-shadow: 0 0 28px #58f0ff14;
}
.moon {
  filter: drop-shadow(0 0 26px #58f0ffaa) !important;
}`,
  },
  widget: {
    name: "Quick Notes Widget",
    type: "widget",
    description: "A tiny sticky-note widget you can put on the home page.",
    code: `<!-- Widget add-on: full HTML document, runs in a sandboxed iframe -->
<style>
  body { margin:0; padding:14px; font:14px/1.45 system-ui, sans-serif; background:#0f1420; color:#eaf6ff; }
  textarea { width:100%; min-height:110px; resize:vertical; border-radius:10px; border:1px solid #ffffff26;
    background:#161d2c; color:#fff; padding:10px; font:inherit; box-sizing:border-box; }
  h3 { margin:0 0 8px; font-size:14px; color:#8ef0ff; }
  small { color:#93a4b8; }
</style>
<h3>📝 Quick notes</h3>
<textarea id="note" placeholder="Type a quick note…"></textarea>
<small id="saved">Saved in this browser</small>
<script>
  const note = document.getElementById('note');
  const saved = document.getElementById('saved');
  try { note.value = localStorage.getItem('lunar.addon.quicknote') || ''; } catch (e) {}
  let timer;
  note.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem('lunar.addon.quicknote', note.value); saved.textContent = 'Saved ' + new Date().toLocaleTimeString(); } catch (e) {}
    }, 250);
  });
</script>`,
  },
  feature: {
    name: "Focus Timer Mini",
    type: "feature",
    description: "A small custom feature app with its own timer and controls.",
    code: `<!-- Feature add-on: build your own mini app in HTML, CSS and JS -->
<style>
  body { margin:0; padding:16px; font:14px/1.5 system-ui, sans-serif; background:#0c1220; color:#f2f7ff; text-align:center; }
  h3 { margin:0 0 10px; color:#ffd166; }
  #time { font-size:34px; font-weight:700; letter-spacing:2px; margin:6px 0 12px; }
  button { padding:9px 14px; border-radius:10px; border:0; background:#5865f2; color:#fff; font-weight:600; cursor:pointer; margin:0 4px; }
</style>
<h3>Focus Timer Mini</h3>
<div id="time">05:00</div>
<button id="start">Start</button>
<button id="reset">Reset</button>
<script>
  let left = 300, id = null;
  const el = document.getElementById('time'), btn = document.getElementById('start');
  function paint() { el.textContent = String(Math.floor(left / 60)).padStart(2,'0') + ':' + String(left % 60).padStart(2,'0'); }
  btn.onclick = () => {
    if (id) { clearInterval(id); id = null; btn.textContent = 'Start'; return; }
    btn.textContent = 'Pause';
    id = setInterval(() => { left--; if (left <= 0) { left = 0; clearInterval(id); id = null; btn.textContent = 'Start'; } paint(); }, 1000);
  };
  document.getElementById('reset').onclick = () => { clearInterval(id); id = null; left = 300; btn.textContent = 'Start'; paint(); };
</script>`,
  },
};

export function loadAddons() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ADDON_STORE) || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((a) => a && typeof a === "object" && typeof a.id === "string" && typeof a.name === "string")
      : [];
  } catch {
    return [];
  }
}

export function emitAddons(list) {
  try {
    window.dispatchEvent(new CustomEvent("lunar-addons-change", { detail: list }));
  } catch {}
}

export function saveAddons(list) {
  try {
    localStorage.setItem(ADDON_STORE, JSON.stringify(list));
  } catch {}
  applyAddons(list);
  emitAddons(list);
}

export function applyAddons(list = loadAddons()) {
  if (typeof document === "undefined") return;
  document.querySelectorAll("style[data-lunar-addon]").forEach((node) => node.remove());
  for (const addon of list) {
    if (!addon.enabled || addon.type !== "cosmetic") continue;
    const style = document.createElement("style");
    style.setAttribute("data-lunar-addon", addon.id);
    style.textContent = String(addon.code || "");
    document.head.appendChild(style);
  }
}

export function buildWidgetDoc(addon) {
  const code = String(addon.code || "");
  if (/<html[\s>]/i.test(code) || /<!doctype/i.test(code)) return code;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;min-height:100%}body{font-family:system-ui,sans-serif}</style></head><body>${code}</body></html>`;
}

export function buildCosmeticPreview(addon) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;padding:20px;font:14px/1.5 system-ui,sans-serif;background:#080b12;color:#fff}
    .preview-shell{max-width:420px;margin:auto;display:grid;gap:12px}
    .card{padding:16px;border-radius:18px;border:1px solid #ffffff26;background:#ffffff0d}
    .primary{padding:10px 16px;border-radius:12px;border:0;background:#fff;color:#10121a;font-weight:700}
    h2{margin:0;letter-spacing:.2em}
  </style><style>${String(addon.code || "")}</style></head><body><div class="preview-shell">
    <div class="card"><h2>LUNAR</h2><p>Sample card — your CSS is applied live to this preview and to the whole site when enabled.</p><button class="primary">Sample button</button></div>
    <div class="card"><b>Search bar</b><p>Accent, borders, backgrounds, animations — style anything in LUNAR.</p></div>
  </div></body></html>`;
}

export function addonToJson(addon) {
  return JSON.stringify(
    { name: addon.name, type: addon.type, description: addon.description || "", code: addon.code || "", author: addon.author || "LUNAR user" },
    null,
    2,
  );
}

export function addonFromJson(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || typeof data.code !== "string" || !ADDON_TYPES[data.type])
    throw new Error("Not a valid LUNAR add-on JSON file.");
  return {
    name: String(data.name || "Untitled add-on").slice(0, 60),
    type: data.type,
    description: String(data.description || "").slice(0, 220),
    code: data.code.slice(0, 60000),
    author: String(data.author || "LUNAR user").slice(0, 40),
  };
}

export function reviewIssueUrl(addon) {
  const title = "Add-on submission: " + addon.name;
  const body = [
    "## Add-on submission",
    "",
    "**Name:** " + addon.name,
    "**Type:** " + (ADDON_TYPES[addon.type]?.label || addon.type),
    "**Author:** " + (addon.author || "LUNAR user"),
    "**Description:** " + (addon.description || "—"),
    "",
    "### Code",
    "```" + (addon.type === "cosmetic" ? "css" : "html") + "",
    addon.code || "",
    "```",
    "",
    "Submitted from LUNAR Add-on Studio. If it is good enough, a maintainer can review and add it to the built-in library.",
  ].join("\n");
  return (
    "https://github.com/lenzebest-max/lunar/issues/new?" +
    new URLSearchParams({ title, body, labels: "addon" }).toString()
  );
}
