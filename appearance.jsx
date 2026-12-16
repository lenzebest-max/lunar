import { h } from "preact";
import { useState, useEffect, useRef } from "preact/hooks";
import "./appearance.css";

export const appearanceDefaults = {
  lightColors: "Classic",
  lightMotion: "Twinkle",
  lightGlow: 85,
  lightSpacing: 46,
  lightDrop: 22,
  sidebarWidth: 224,
  homeWidth: 700,
  homeGap: 24,
  wallpaperDim: 0,
  wallpaperBlur: 0,
  titleSpacing: 16,
  hideMark: false,
  hideTitle: false,
  reduceMotion: false,
  themeCSS: "",
  cssEnabled: false,
};
export const appearanceControls = {
  lightColors: [
    "Classic",
    "Candlelight",
    "Ice",
    "Candy cane",
    "Aurora",
    "Accent",
  ],
  lightMotion: ["Twinkle", "Wave", "Steady"],
  lightGlow: [15, 100],
  lightSpacing: [28, 85],
  lightDrop: [5, 42],
  sidebarWidth: [196, 300],
  homeWidth: [420, 960],
  homeGap: [8, 48],
  titleSpacing: [0, 35],
  wallpaperDim: [0, 85],
  wallpaperBlur: [0, 30],
  hideMark: true,
  hideTitle: true,
  reduceMotion: true,
};
export const appearanceLabels = {
  lightColors: "Bulb colors",
  lightMotion: "Light animation",
  lightGlow: "Brightness",
  lightSpacing: "Bulb spacing",
  lightDrop: "Wire drape",
  sidebarWidth: "Sidebar width",
  homeWidth: "Search area width",
  homeGap: "Home spacing",
  titleSpacing: "Letter spacing",
  wallpaperDim: "Darken wallpaper",
  wallpaperBlur: "Wallpaper blur",
  hideMark: "Hide logo",
  hideTitle: "Hide greeting",
  reduceMotion: "Reduce motion",
};
const palettes = {
  Classic: ["#ff525f", "#ffcc57", "#48e9af", "#78baff", "#ff99cd", "#ffe197"],
  Candlelight: ["#ffbd61", "#fff2c8", "#ffd78c"],
  Ice: ["#d6fbff", "#74baff", "#e8f4ff"],
  "Candy cane": ["#ff425b", "#fff6de"],
  Aurora: ["#96f4ff", "#c58eff", "#5dffba"],
};
export function Garland({ p }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const spans = Math.max(1, Math.round(width / 300)),
    length = width / spans;
  const count = Math.max(3, Math.round(length / p.lightSpacing));
  const colors = palettes[p.lightColors] || [p.accent];
  const drop = p.lightDrop;
  return (
    <div
      ref={ref}
      class="garland"
      aria-hidden="true"
      style={{ opacity: p.lightGlow / 100 }}
    >
      <svg width="100%" height={drop + 34}>
        {Array.from({ length: spans }, (_, i) => (
          <path
            key={i}
            d={`M${i * length} 1 q${length / 2} ${drop * 2} ${length} 0`}
            stroke="#455853"
            strokeWidth="1.8"
            fill="none"
          />
        ))}
      </svg>
      {Array.from({ length: spans * count }, (_, i) => {
        const t = ((i % count) + 0.5) / count;
        return (
          <span
            key={i}
            style={{
              left: ((i + 0.5) * length) / count + "px",
              top: 4 * t * (1 - t) * drop + "px",
              transform:
                "rotate(" + ((t - 0.5) * 24 + Math.sin(i * 7) * 9) + "deg)",
              color: colors[i % colors.length],
              "--phase":
                -(p.lightMotion === "Wave" ? i * 0.18 : (i * 1.739) % 4) + "s",
              "--pulse":
                p.lightMotion === "Steady" || p.reduceMotion
                  ? "none"
                  : "bulb-pulse",
            }}
          />
        );
      })}
    </div>
  );
}
const samples = {
  Glacier: `.shell {
  --accent: #7ef4ee !important;
  background: radial-gradient(ellipse at top, #18415c, #060b17);
}
.app-sidebar { background: #061a29e8; }
.start-brand { color: #bcffff; }
.start-content .search { border: 1px solid #7ef4ee; }`,
  Rose: `.shell {
  --accent: #ffbbca !important;
  background: linear-gradient(125deg, #260f24, #100d18);
}
.app-sidebar { background: #1b101c; }
.start-brand { color: #ffbbca; font-family: Georgia; }
.quick button { color: #ffbbca; }`,
  Mono: `.shell { filter: grayscale(1) !important; }
.shell button, .shell input, .shell .search {
  border-radius: 4px !important;
}
.start-brand { font-family: monospace; }`,
};
function issue(css) {
  if (css.length > 50000) return "Keep the stylesheet under 50,000 characters.";
  if (/@import|url\s*\(|image-set\s*\(|@font-face/i.test(css))
    return "Use local styles only. Add images with the wallpaper or logo controls.";
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    if (css.trim() && !sheet.cssRules.length)
      return "No CSS rules found. Check your selectors and braces.";
  } catch {
    return "Couldn’t read this stylesheet.";
  }
  return "";
}
export function useThemeCSS(p, update) {
  useEffect(() => {
    function recover(e) {
      if (e.ctrlKey && e.shiftKey && e.code === "Period") {
        e.preventDefault();
        update({ cssEnabled: false });
      }
    }
    window.addEventListener("keydown", recover, true);
    return () => window.removeEventListener("keydown", recover, true);
  }, []);
  useEffect(() => {
    if (
      !p.cssEnabled ||
      !p.themeCSS ||
      issue(p.themeCSS) ||
      new URLSearchParams(location.search).has("safe-theme")
    )
      return;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(p.themeCSS);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== sheet,
      );
    };
  }, [p.cssEnabled, p.themeCSS]);
}
export function CodeStudio({ p, update, download, draft: unsaved, setDraft: edit }) {
  const draft = unsaved ?? (p.themeCSS || samples.Glacier);
  const [fileError, report] = useState("");
  const error = issue(draft);
  const safe = new URLSearchParams(location.search).has("safe-theme");
  const preview = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
  <style>body{margin:0;font:13px system-ui;color:white}.shell{min-height:280px;display:flex;background:${p.background};--accent:${p.accent}}
  .app-sidebar{background:#0a0e16;padding:18px 12px;line-height:3}.start-content{margin:auto;text-align:center;width:65%}
  .start-brand{font-size:22px;letter-spacing:4px;font-weight:bold}.search{background:#121824;border-radius:24px;margin:22px 0;padding:12px;text-align:left}
  button{border:0;background:#ffffff14;color:var(--accent);border-radius:12px;padding:10px;margin:2px}
  ${error ? "" : draft.replaceAll("<", "\\3c ")} </style>
  <div class="shell website-mode"><div class="app-sidebar">Lunar<br>Home<br>Games<br>Apps</div><div class="start-content"><div class="start-brand">LUNAR</div><div class="search">Search the web</div><div class="quick"><button>Music</button><button>Notes</button></div></div></div>`;
  function apply() {
    if (!error) update({ themeCSS: draft, cssEnabled: !!draft.trim() });
  }
  return (
    <div class="code-studio">
      <div class="row wrap">
        {Object.keys(samples).map((name) => (
          <button
            onClick={() => {
              report("");
              edit(samples[name]);
            }}
          >
            {name}
          </button>
        ))}
        <button onClick={() => edit(p.themeCSS)}>Revert draft</button>
      </div>
      <div class="studio-panes">
        <textarea
          aria-label="Theme CSS"
          spellcheck={false}
          value={draft}
          onInput={(e) => {
            report("");
            edit(e.target.value);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
        />
        <iframe sandbox="" title="Theme preview" srcDoc={preview} />
      </div>
      <small role="status">
        {fileError ||
          error ||
          (safe
            ? "Safe mode is on. Remove ?safe-theme from the address to enable styles."
            : p.cssEnabled && draft === p.themeCSS
              ? "Applied to Lunar"
              : "Preview only. Press Ctrl + Enter to apply.")}
      </small>
      <div class="row wrap">
        <button class="primary" disabled={!!error} onClick={apply}>
          Apply CSS
        </button>
        <button onClick={() => update({ cssEnabled: false })}>
          Disable CSS
        </button>
        <button onClick={() => download(draft, "lunar-theme.css")}>
          Export CSS
        </button>
        <label class="css-import">
          Import CSS
          <input
            type="file"
            accept=".css,text/css"
            onChange={async (e) => {
              const f = e.target.files[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > 50000)
                return report("Choose a CSS file under 50 KB.");
              try {
                edit(await f.text());
                report("");
              } catch {
                report("Couldn’t read the file.");
              }
            }}
          />
        </label>
      </div>
      <small>
        Style .shell, .app-sidebar, .start-brand, .search, .quick, .desk-center
        or .desk-window. The preview shows a sample home screen. Only apply CSS
        you trust.
      </small>
      <small>
        Press Ctrl + Shift + . to turn off custom CSS, or{" "}
        <a href="?safe-theme">open in safe mode</a>.
      </small>
    </div>
  );
}
