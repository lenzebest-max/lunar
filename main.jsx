import {Dashboard,Markets,Entertainment,Cast} from "./lunar-hub";
import FocusShield from "./focus-shield";
import { registerGameWorker } from "./offline-games.mjs";

// Registers the offline game cache service worker once per page load.
try {
  registerGameWorker();
} catch {}
import {Mirror,Links,Requests} from "./workspace-tools";
import { h, render, Fragment, Component } from "preact";
import { useState, useEffect, useRef, useLayoutEffect } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import {
  NotebookPen,
  Calculator,
  Calendar,
  Timer,
  Hourglass,
  Coffee,
  Brush,
  Ruler,
  Languages,
  QrCode,
  FilePen,
  FileSearch,
  Bot,
  FileText,
  Waves,
  House,
  Search,
  Gamepad2,
  LayoutGrid,
  Music,
  Heart,
  SlidersHorizontal,
  Settings,
  ArrowRight,
  ChevronDown,
  Plus,
  Maximize,
  ExternalLink,
  X,
  Link,
  Clock,
  Pin,
  Bookmark,
  Play,
  MessageCircle,
  CodeXml,
  Headphones,
  Film,
  Globe,
  BookOpen,
  Cloud,
  Shield,
  Star,
  Menu,
  Hash,
  Send,
  Smile,
  Wifi,
  Server,
  KeyRound,
} from "lucide";
import { testerFromUrl, verifyTesterKey } from "./tester-keys.mjs";
import { applyAddons, buildWidgetDoc, loadAddons } from "./addons.mjs";
import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import "./mobile-content.css";
import "@fontsource-variable/unbounded/index.css";
import {appearanceDefaults,appearanceLabels,appearanceControls,CodeStudio,Garland,useThemeCSS} from "./appearance";
import { restoreCloudAccount, ensureAnonymousAccount } from "./cloud-account.mjs";
import Hospital from "./hospital";
import {Desk, Frame, useDesk, tools, glyph} from "./desktop";
import { Moon, Sky } from "./sky";
import "./theme.css";
import "./theme-pages.css";
import "./theme-os.css";
import {
  initNet,
  onChange as onNetChange,
  open as networkOpen,
  setGhost,
  status as netStatus,
} from "./net.mjs";
const Profiles = lazy(() => import("./profiles")),
  Apps = lazy(() => import("./app-menu")),
  Games = lazy(() => import("./games")),
  Forge = lazy(() => import("./forge")),
  Chat = lazy(() => import("./chat")),
  AI = lazy(() => import("./ai")),
  Bypass = lazy(() => import("./bypass")),
  GameTools = lazy(() => import("./gaming")),
  Network = lazy(() => import("./network")),
  Servers = lazy(() => import("./servers")),
  Media = lazy(() => import("./media"));
const icons = {
  Home: House,
  Search,
  Games: Gamepad2,
  Apps: LayoutGrid,
  Music,
  Favorites: Heart,
  Customize: SlidersHorizontal,
  Settings,
  ArrowRight,
  ChevronDown,
  Plus,
  Maximize,
  ExternalLink,
  X,
  Link,
  Clock,
  Pin,
  Bookmark,
  YouTube: Play,
  Discord: MessageCircle,
  GitHub: CodeXml,
  Spotify: Headphones,
  Netflix: Film,
  Film,
  "Movies & Music": Film,
  Globe,
  Wikipedia: BookOpen,
  Cloud,
  Shield,
  Star,
  Notes: NotebookPen,
  Calculator,
  Calendar,
  Stopwatch: Timer,
  Timer: Hourglass,
  Pomodoro: Coffee,
  Drawing: Brush,
  Converter: Ruler,
  Dictionary: BookOpen,
  Translation: Languages,
  "QR code": QrCode,
  "Text editor": FilePen,
  "File viewer": FileSearch,
  "AI assistant": Bot,
  AI: Bot,
  Markdown: FileText,
  Ambient: Waves,
  Browser: Globe,
  Proxy: Shield,
  Chat: MessageCircle,
  Hash,
  Send,
  Smile,
  Menu,
  Wifi,
  Server,
  KeyRound,
};
export function I({ n, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      fill="none"
      aria-hidden="true"
    >
      {(icons[n] || Globe).map(([tag, props]) => h(tag, props))}
    </svg>
  );
}
const engines = {
  DuckDuckGo: "https://duckduckgo.com/?q=",
  Brave: "https://search.brave.com/search?q=",
  Google: "https://www.google.com/search?q=",
  Wikipedia: "https://en.wikipedia.org/wiki/Special:Search?search=",
  YouTube: "https://www.youtube.com/results?search_query=",
  GitHub: "https://github.com/search?q=",
  Bing: "https://www.bing.com/search?q=",
};
const defaults = {
  ...appearanceDefaults,
  engine: "DuckDuckGo",
  custom: "",
  bookmarks: ["YouTube", "Discord", "GitHub", "Spotify", "Netflix"].map(
    (name) => ({
      name,
      url: "https://" + name.toLowerCase() + ".com",
      folder: "",
    }),
  ),
  desktop: false,
  dock: [
    "Home",
    "Search",
    "Games",
    "Apps",
    "Chat",
    "Favorites",
    "Customize",
    "Proxy",
  ],
  history: [],
  days: 30,
  favorites: [],
  stats: {},
  season: "Off",
  effect: "Stars",
  accent: "#ffe9a8",
  lights:false, showApps:true, colorful:true, showDate:false,
  wallpaper:"", greeting:"", logo:"", autoHide:false, clockAt:null,
  scene: "Night",
  background: "#17206b",
  font: "Geist Variable",
  scale: 100,
  radius: 22,
  opacity: 90,
  blur: 16,
  speed: 100,
  contrast: 100,
  size: 112,
  date: "Long",
  position: "Bottom",
  layout: "Icons",
  shortcuts: 7,
  shape: "Pill",
  clock: "12 hour",
  views: {},
  ghost: true,
};
// Visitors still on the previous default colours move to the new ones once;
// anyone who picked their own theme keeps it.
function refreshLook(data) {
  if (data.look === 2) return data;
  const old = data.accent === "#aecaff" && data.background === "#090e19";
  return { ...data, look: 2, ...(old ? { colorful: true, accent: defaults.accent, background: defaults.background } : {}) };
}
const BREAK_DAYS = [
  // Local middle-school calendar: breaks and single no-school days.
  { label: "Day Off", start: [2026, 10, 25], end: [2026, 10, 27] },
  { label: "Winter Break", start: [2026, 11, 24], end: [2027, 0, 1] },
  { label: "Day Off", start: [2027, 0, 18], end: [2027, 0, 18] },
  { label: "February Break", start: [2027, 1, 15], end: [2027, 1, 16] },
  { label: "Day Off", start: [2027, 2, 12], end: [2027, 2, 12] },
  { label: "Day Off", start: [2027, 2, 26], end: [2027, 2, 26] },
  { label: "April Break", start: [2027, 3, 12], end: [2027, 3, 16] },
  { label: "Day Off", start: [2027, 4, 31], end: [2027, 4, 31] },
  { label: "Day Off", start: [2027, 5, 18], end: [2027, 5, 18] },
  { label: "Summer Break", start: [2027, 5, 12], end: [2027, 8, 6] },
];
function isBreakDate(date) {
  for (const item of BREAK_DAYS) {
    const start = new Date(item.start[0], item.start[1], item.start[2]);
    const end = new Date(item.end[0], item.end[1], item.end[2]);
    if (date >= start && date <= end) return true;
  }
  return false;
}
function schoolDaysUntil(start, today) {
  let count = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  while (cursor < start) {
    const weekday = cursor.getDay();
    if (weekday !== 0 && weekday !== 6 && !isBreakDate(cursor)) count++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}
function breakWelcomeText(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (const item of BREAK_DAYS) {
    const start = new Date(item.start[0], item.start[1], item.start[2]);
    const end = new Date(item.end[0], item.end[1], item.end[2]);
    if (today >= start && today <= end) {
      const day = Math.floor((today - start) / 86400000) + 1;
      return item.label + " · Day " + day;
    }
    if (today < start) {
      const days = schoolDaysUntil(start, today);
      if (days === 0) return item.label + " starts tomorrow";
      return (days === 1 ? "1 day" : days + " days") + " till " + item.label;
    }
  }
  return "Summer Break";
}
const extras = [
{page:"Dashboard",title:"Dashboard",icon:"Calendar",description:"Weather, calendar, reminders and focus"},
{page:"Entertainment",title:"Entertainment",icon:"Netflix",description:"Cloud gaming, streaming and web apps"},
{page:"Markets",title:"Markets",icon:"Star",description:"Crypto prices and charts"},
  {page:"Bypass",title:"Bypass",icon:"Shield",description:"Filter tools, link helpers and privacy utilities"},
  {page:"Game tools",title:"Game tools",icon:"Gamepad2",description:"Quiz helpers, bots and game utilities"},
  {page:"Network",title:"Network & casting",icon:"Wifi",description:"Scan devices and cast to projectors or SmartBoards"},
  {page:"Community",title:"Community",icon:"Server",description:"Public servers, rooms and shared resources"},
  {page:"Screen mirror",icon:"Maximize",title:"Screen mirror",description:"Preview a screen, window or tab locally"},
  {page:"Site links",icon:"Link",title:"Site links",description:"Copy site addresses"},
  {page:"Feature requests",icon:"Discord",title:"Feature requests",description:"Suggest an idea or review public issues"},
  {page:"Credits",icon:"Heart",title:"Made by Anon",description:"Made by Anon"},
];
const destinations = [
  {
    page: "Home",
    icon: "Home",
    title: "Home",
    description: "Search, bookmarks and quick links",
  },
  {
    page: "Search",
    icon: "Search",
    title: "Search & tabs",
    description: "Web search, open tabs and history",
  },
  {
    page: "Games",
    icon: "Games",
    title: "Games",
    description: "Play free games instantly",
  },
  {
    page: "Apps",
    icon: "Apps",
    title: "Apps",
    description: "Notes, weather, calculator, AI and tools",
  },
  {
    page: "Chat",
    icon: "Chat",
    title: "Chat",
    description: "Chat channels, replies and reactions",
  },
  {
    page: "Proxy",
    icon: "Proxy",
    title: "Link Forge",
    description: "Free link generator, no API key",
  },
  {
    page: "AI",
    icon: "AI",
    title: "Bri",
    description: "Free chat with image uploads",
  },
  {
    page: "Favorites",
    icon: "Favorites",
    title: "Saved",
    description: "Saved links and folders",
  },
  {
    page: "Customize",
    icon: "Customize",
    title: "Customize",
    description: "Themes, wallpaper, layout and clock",
  },
  {
    page: "Music",
    icon: "Music",
    title: "Music",
    description: "Play a local file or SomaFM radio",
  },
  {
    page: "Movies & Music",
    icon: "Film",
    title: "Media",
    description: "Movies, TV, anime, live TV and music",
  },
];
destinations.push(...extras);
const key = "lunar.v1",
  repo = "https://github.com/lenzebest-max/lunar";
export function download(data, name) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function safe(s) {
  try {
    let u = new URL(s);
    if (["http:", "https:"].includes(u.protocol) && !u.username && !u.password)
      return u.href;
  } catch {}
}
function target(q, p) {
  if (/^https?:\/\//i.test(q) || /^[^\s/:]+\.[a-z]{2,}([/:?#]|$)/i.test(q))
    return safe(q.includes("://") ? q : "https://" + q);
  const shortcut = q.match(/^!(w|yt|gh)\s+(.+)$/i);
  if (shortcut)
    return safe(
      engines[
        { w: "Wikipedia", yt: "YouTube", gh: "GitHub" }[
          shortcut[1].toLowerCase()
        ]
      ] + encodeURIComponent(shortcut[2]),
    );
  let t = engines[p.engine] || p.custom;
  return safe(
    t.includes("%s")
      ? t.replace("%s", encodeURIComponent(q))
      : t + encodeURIComponent(q),
  );
}
export function full(el = document.documentElement) {
  (document.fullscreenElement
    ? document.exitFullscreen()
    : el.requestFullscreen()
  ).catch(() => alert("Fullscreen unavailable"));
}
export function external(url, forceProxy = false) {
  if (safe(url)) networkOpen(url, forceProxy);
}
function reorder(a, i, j) {
  let b = [...a];
  b.splice(j, 0, ...b.splice(i, 1));
  return b;
}
function ClockView({ p, update }) {
  let [d, set] = useState(new Date());
  useEffect(() => {
    let id = setInterval(() => set(new Date()), 10000);
    return () => clearInterval(id);
  }, []);
  return (
    <div
      class="clock"
      title="Drag to move · Double-click to reset"
      onDblClick={() => update({ clockAt: null })}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          let x = Math.min(90, Math.max(10, (e.clientX / innerWidth) * 100)),
            y = Math.min(85, Math.max(6, (e.clientY / innerHeight) * 100));
          update({ clockAt: [x, y] });
        }
      }}
      style={
        p.clockAt
          ? {
              position: "fixed",
              left: p.clockAt[0] + "vw",
              top: p.clockAt[1] + "vh",
              transform: "translate(-50%,-50%)",
              border: 0,
              padding: 0,
            }
          : null
      }
    >
      <b>
        {d.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: p.clock === "12 hour",
        })}
      </b>
      <small>
        {p.date === "ISO"
          ? d.toLocaleDateString("sv-SE")
          : d.toLocaleDateString("en-US", {
              weekday: "short",
              month: p.date === "Long" ? "long" : "short",
              day: "numeric",
            })}
      </small>
    </div>
  );
}
function file(e, cb) {
  let f = e.target.files[0];
  if (!f) return;
  if (f.size > 1800000) return alert("Choose an image under 1.8 MB");
  let r = new FileReader();
  r.onload = () => cb(r.result);
  r.readAsDataURL(f);
}

const themes = [
  ["Lunar", "#ffe9a8", "#17206b", "Night", "Stars"],
  ["Lunar classic", "#aecaff", "#090e19", "Winter", "Stars"],
  ["Ink", "#ffffff", "#090909", "Night", "Static"],
            ["Forest","#9affb3","#092619","Night","Particles"],
["Aurora","#78ffe3","#052039","Winter","Aurora"],
["Sunset","#ffacc7","#431324","Solstice","Particles"],
["Cyberpunk","#e8aaff","#190851","Night","Stars"],
["Matrix","#51ff80","#021807","Night","Rain"],
["Polar", "#bceaff", "#071521", "Winter", "Stars"],
          ["Ember", "#ffd7ad", "#211009", "Solstice", "Particles"],
          ["Iris", "#d7caff", "#120f24", "Night", "Aurora"],

  ["Christmas","#a7f3ce","#081d20","Winter","Snow","Christmas"],
  ["Winter","#cfe9ff","#071521","Winter","Blizzard","Winter"],
  ["Christmas Lights","#ffd166","#1a0f08","Winter","Snow","Christmas"],
];
const controls = {
  ...appearanceControls,
  showApps:true, colorful:true, showDate:true,
        season: ["Auto", "Off", "Christmas", "Winter", "Halloween", "New Year", "Summer"],
        effect: [
          "Auto",
          "Stars",
          "Snow",
          "Blizzard",
          "Rain",
          "Particles",
          "Shooting",
          "Constellations",
          "Aurora",
          "Static",
          "Fireworks",
        ],
        lights: true,
        scene: ["Night", "Winter", "Solstice", "Daybreak"],
        background: "color",
        accent: "color",
        font: ["Geist Variable", "Inter Variable", "Georgia", "monospace"],
        scale: [80, 125],
        radius: [0, 40],
        opacity: [40, 100],
        blur: [0, 40],
        speed: [25, 200],
        contrast: [80, 160],
        size: [60, 170],
        greeting: "text",
        shape: ["Pill", "Rounded", "Square"],
        shortcuts: [1, 12],
        layout: ["Icons", "List", "Hidden"],
        clock: ["12 hour", "24 hour"],
        date: ["Long", "Short", "ISO"],
        position: ["Bottom", "Top"],
        autoHide: true,
        wallpaper: "file",
        logo: "file",
};
const groups = {
  Theme: "accent background wallpaper wallpaperDim wallpaperBlur scene effect season speed",
  Lights: "lights lightColors lightMotion lightGlow lightSpacing lightDrop",
  Home: "greeting logo size hideMark hideTitle homeWidth homeGap titleSpacing showApps colorful showDate clock date position autoHide layout shortcuts shape",
  Style: "font scale sidebarWidth radius opacity blur contrast reduceMotion",
  Code: "",
};
function Customize({ p, update }) {
  const [draft, setDraft] = useState(null);
  const [group, choose] = useState("Theme");
  const [original] = useState(() => Object.fromEntries(
    [...Object.keys(controls),"clockAt","cssEnabled","themeCSS"].map(k => [k,p[k]])
  ));
  return (
    <div class="personalize">
      <div class="appearance-tabs">
        {Object.keys(groups).map(name =>
          <button key={name} aria-pressed={group===name} onClick={()=>choose(name)}>{name}</button>
        )}
      </div>
      {group==="Code" && <CodeStudio {...{p,update,download,draft,setDraft}}/>}
      {group==="Lights" && <div class="light-sample"><Garland p={p}/><small>{p.lights?"Holiday lights on":"Preview - Turn on Holiday lights to show them on Home"}</small></div>}
      {group==="Theme" && <>
        <div class="palette">
          {themes.map(([name,accent,background,scene,effect,season="Off"])=>{
            const preset={accent,background,scene,effect,season,lights:season!=="Off"};
            return <button key={name} style={{"--sample":accent,"--base":background}}
              aria-pressed={Object.entries(preset).every(([k,v])=>p[k]===v)}
              onClick={()=>update(preset)}>{name}</button>
          })}
        </div>
        <div class="swatches">
          {["#ffffff","#ff8566","#ffde55","#82ff83","#70dcff","#dcacff","#ffadd0"].map(accent=>
            <button aria-label={"Accent "+accent} aria-pressed={p.accent===accent}
              onClick={()=>update({accent})} style={{background:accent}}/>
          )}
        </div>
      </>}
      {group==="Home" && <small>Drag the clock to move it. Double-click to reset. Drag bookmarks and dock icons to reorder them.</small>}
      <div class="appearance-fields">
      {groups[group].split(" ").filter(Boolean).map(k => {
        const v=controls[k];
        return (
        <label key={k}>
          {{
            ...appearanceLabels, showApps:"Desktop shortcuts", colorful:"Colorful icons", showDate:"Desktop date",
            speed:"Animation speed", scale:"Interface scale", shortcuts:"Bookmark count",
            blur:"Glass blur", opacity:"Window opacity",radius:"Corner radius",size: "Logo size",
            lights: "Holiday lights",
            shape: "Search shape",
            layout: "Bookmarks",
            position: "Dock position",
            autoHide: "Auto-hide dock",
          }[k] || k}{" "}
          {typeof v[0] === "number" && p[k]}
          {Array.isArray(v) ? (
            typeof v[0] === "number" ? (
              <input
                type="range"
                min={v[0]}
                max={v[1]}
                value={p[k]}
                onInput={(e) => update({ [k]: +e.target.value })}
              />
            ) : (
              <select
                value={p[k]}
                onChange={(e) => update({ [k]: e.target.value })}
              >
                {v.map((x) => (
                  <option>{x}</option>
                ))}
              </select>
            )
          ) : v === true ? (
            <input
              type="checkbox"
              checked={p[k]}
              onChange={() => update({ [k]: !p[k] })}
            />
          ) : v === "file" ? (
            <>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => file(e, (s) => update({ [k]: s }))}
              />
              {p[k] && (
                <button onClick={() => update({ [k]: "" })}>Remove</button>
              )}
            </>
          ) : (
            <input
              type={v}
              value={p[k] || ""}
              onInput={(e) => update({ [k]: e.target.value })}
            />
          )}

        </label>
        );
      })}
      </div>
      <div class="row wrap">
        <button onClick={()=>{update(original);setDraft(null);choose("Theme")}}>Undo session changes</button>
        <button onClick={()=>{update(Object.fromEntries(Object.keys(original).map(k=>[k,defaults[k]])));setDraft(null);choose("Theme")}}>Reset appearance</button>
      </div>
    </div>
  );
}
// Never reload the whole site for a failed chunk. Keep the unlocked page in
// place; error boundaries simply retry rendering in the background.
function autoReloadSoon() {
  return false;
}
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      event.preventDefault();
    } catch {}
  });
}
class PageBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
    this.tries = 0;
    this.timer = null;
  }
  componentDidCatch(error) {
    console.error("Unable to open", this.props.name, error);
    this.setState({ failed: true });
    clearTimeout(this.timer);
    this.tries += 1;
    this.timer = setTimeout(() => {
      this.setState({ failed: false });
    }, Math.min(800 + this.tries * 400, 5000));
  }
  componentWillUnmount() {
    clearTimeout(this.timer);
  }
  render({ children }, { failed }) {
    if (!failed) return children;
    return <div class="skeleton" role="status">Loading...</div>;
  }
}


function Main() {
  let [p, set] = useState(() => {
    let data = {
      ...defaults,
      ...JSON.parse(localStorage.getItem(key) || "{}"),
    };
    data.history = data.history.filter(
      (x) => Date.now() - x.time < data.days * 86400000,
    );
    data.dock = (data.dock || defaults.dock).filter((x) => x !== "Settings" && x !== "Browser");
    return refreshLook(data);
  });
  let [account, login] = useState(null),
    [studyGate, setStudyGate] = useState(() => {
      try {
        return sessionStorage.getItem("lunar.unlocked") !== "1";
      } catch {
        return true;
      }
    }),
    prior = useRef(),
    [addons, setAddons] = useState(loadAddons),
    [net, setNet] = useState(() => netStatus()),
    [focusShield, setFocusShield] = useState(false);
  const studyGateRef = useRef(studyGate);
  const focusShieldRef = useRef(focusShield);
  studyGateRef.current = studyGate;
  focusShieldRef.current = focusShield;
  const unlockSite = () => {
    try {
      sessionStorage.setItem("lunar.unlocked", "1");
    } catch {}
    setStudyGate(false);
    try {
      window.dispatchEvent(new Event("lunar-entered"));
    } catch {}
  };
  // Sitting on the decoy study page for three seconds automatically reveals
  // the real app. The light DOM never changes and stays the decoy page.
  useEffect(() => {
    if (!studyGate) return;
    const timer = setTimeout(unlockSite, 3000);
    return () => clearTimeout(timer);
  }, [studyGate]);
  // Monitoring / teacher shield:
  //  - switching window or hiding the tab instantly covers the app with a
  //    Geography Notes lesson page + real Earth Science video;
  //  - Esc Esc (within 650ms) or F9 toggles it manually;
  //  - Esc closes the cover.
  useEffect(() => {
    let lastEsc = 0;
    let blurTimer = 0;
    const show = () => {
      if (!studyGateRef.current && !focusShieldRef.current) setFocusShield(true);
      else if (!studyGateRef.current && focusShieldRef.current) setFocusShield(true);
    };
    const onKey = (e) => {
      if (e.key === "F9") {
        e.preventDefault();
        if (studyGateRef.current) return;
        setFocusShield((value) => !value);
        return;
      }
      if (e.key === "Escape") {
        if (focusShieldRef.current) {
          e.preventDefault();
          setFocusShield(false);
          lastEsc = 0;
          return;
        }
        const now = Date.now();
        if (now - lastEsc < 650) {
          lastEsc = 0;
          show();
        } else {
          lastEsc = now;
        }
      }
    };
    const onBlur = () => {
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!document.hasFocus()) show();
      }, 90);
    };
    const onVisibility = () => {
      if (document.hidden) show();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(blurTimer);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  useEffect(() => {
    applyAddons(addons);
    const onChange = (event) => setAddons(Array.isArray(event.detail) ? event.detail : loadAddons());
    const onStorage = (event) => {
      if (event.key === "lunar.addons.v1") {
        const next = loadAddons();
        applyAddons(next);
        setAddons(next);
      }
    };
    addEventListener("lunar-addons-change", onChange);
    addEventListener("storage", onStorage);
    return () => {
      removeEventListener("lunar-addons-change", onChange);
      removeEventListener("storage", onStorage);
    };
  }, []);
  function enter(a, data) {
    login(a);
    set(refreshLook({...appearanceDefaults,...data}));
    T([]);
    C([]);
    query("");
    F("");
    nav("Home");
  }
  function leave() {
    enter(null, {
      ...defaults,
      ...JSON.parse(localStorage.getItem(key) || "{}"),
    });
  }
  let [priv, privacy] = useState(false),
    [sitePage, go] = useState(
      location.hash.startsWith("#game=")
        ? "Games"
        : location.hash.startsWith("#link=")
          ? "Preview"
          : "Home",
    ),
    [q, query] = useState(""),
    [tabs, T] = useState([]),
    [closed, C] = useState([]),
    [edit, E] = useState(null),
    [qr, Q] = useState(""),
    [folder, F] = useState(""),
    [hidden, hide] = useState([]),
    [announcement, B] = useState(""),
    [menuOpen, setMenuOpen] = useState(false),
    [menuQuery, setMenuQuery] = useState("");
  let input = useRef(),
    menuInput = useRef(),
    drag = useRef();
  useThemeCSS(p,update);
  function update(change) {
    set((old) => ({
      ...old,
      ...(typeof change === "function" ? change(old) : change),
    }));
  }
  useLayoutEffect(() => {
    if (account && !priv) {
      account
        .save(p)
        .catch(() => alert("Profile could not be saved. Free some storage."));
      return;
    }
    if (!priv)
      try {
        localStorage.setItem(key, JSON.stringify(p));
      } catch {
        alert("Storage full. Remove a wallpaper or export your data.");
      }
  }, [p, priv, account]);
  useEffect(() => {
    let cancelled = false;
    restoreCloudAccount()
      .then((restored) => {
        if (!restored || cancelled) return;
        login(restored.account);
        set(refreshLook({ ...appearanceDefaults, ...defaults, ...(restored.prefs || {}) }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const anonTried = useRef(false);
  useEffect(() => {
    if (studyGate || account || anonTried.current) return;
    anonTried.current = true;
    ensureAnonymousAccount()
      .then((created) => {
        if (!created) {
          anonTried.current = false;
          return;
        }
        login(created.account);
      })
      .catch(() => {
        anonTried.current = false;
      });
  }, [studyGate, account]);
  useEffect(() => {
    fetch("./config.json")
      .then((r) => r.json())
      .then((c) => {
        B(c.announcement);
        hide(c.hidden || []);
        if (c.season) setGlobal(c.season);
      })
      .catch(() => B("Site settings unavailable. Using local defaults."));
  }, []);
  useEffect(() => {
    let off = onNetChange(setNet);
    initNet().then(() => {
      setGhost(true);
      setNet(netStatus());
    });
    return off;
  }, []);
  useEffect(() => {
    if (document.hidden) return;
    const icon = document.querySelector('link[rel="icon"]');
    if (p.tabCloakTitle) {
      document.title = p.tabCloakTitle;
      if (icon) icon.setAttribute("href", p.tabCloakIcon || "./geo.svg");
    }
  }, [p.tabCloakTitle, p.tabCloakIcon]);
  useEffect(() => {
    const key = testerFromUrl(location.href);
    if (!key) return;
    verifyTesterKey(key).then((check) => {
      if (check.valid) {
        update({
          tester: {
            key: check.key,
            tier: check.tier,
            tierLabel: check.tierLabel,
            expiresAt: check.expiresAt,
          },
        });
      }
      try {
        const url = new URL(location.href);
        url.searchParams.delete("tester");
        const hash = url.hash
          .replace(/([#&])tester=[^&]*/i, "$1")
          .replace(/^#&/, "#")
          .replace(/[#&]+$/, "");
        history.replaceState({}, "", url.pathname + url.search + hash);
      } catch {}
    });
  }, []);
  /* Proxy routing is always on: every page, game and external link goes
     through the relay pool. There is no direct fallback switch. */
  function toggleGhost() {
    update({ ghost: true });
    setGhost(true);
  }
  let [global, setGlobal] = useState("");
  function toggle() {
    F("");
    T([]);
    C([]);
    query("");
    E(null);
    Q("");
    if (!priv) prior.current = p;
    set(priv ? prior.current : { ...defaults });
    desk.reset();
    privacy(!priv);
    setOpenPages([]);
    go("Home");
  }
  function launch(url, name) {
    if (!safe(url)) return alert("Enter a valid HTTP or HTTPS address.");
    external(url);
    T((t) => [...t, { url, name }]);
    if (!priv && p.days)
      update({
        history: [
          { url, name, time: Date.now() },
          ...p.history.filter((x) => x.url !== url),
        ].slice(0, 300),
      });
    query("");
  }
  function close(i) {
    C([tabs[i], ...closed].slice(0, 12));
    T(tabs.filter((_, j) => i !== j));
  }
  function restore() {
    if (closed.length) {
      T([...tabs, closed[0]]);
      C(closed.slice(1));
    }
  }
  const [recheck, setRecheck] = useState(false);

  const [toast, setToast] = useState("");
  const [party, setParty] = useState(false);
  const eggBuf = useRef(""),
    konami = useRef([]),
    moonClicks = useRef(0),
    toastTimer = useRef(null);
  const desk=useDesk(sitePage), page=p.desktop?desk.active:sitePage;
  function eggToast(text) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4200);
  }
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || "").toUpperCase();
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[a-z]$/i.test(e.key)) {
        eggBuf.current = (eggBuf.current + e.key.toLowerCase()).slice(-24);
        const buf = eggBuf.current;
        if (buf.endsWith("snow")) {
          update({ season: "Christmas", effect: "Snow", lights: true, scene: "Winter" });
          eggToast("❄️ Snow mode unlocked — type 'santa' for a blizzard.");
          eggBuf.current = "";
        } else if (buf.endsWith("santa")) {
          update({ season: "Christmas", effect: "Blizzard", lights: true, scene: "Winter" });
          eggToast("🎅 Santa mode unlocked — full blizzard + lights!");
          eggBuf.current = "";
        } else if (buf.endsWith("party")) {
          setParty(true);
          update({ effect: "Fireworks", lights: true });
          eggToast("🎉 Party mode on — type 'calm' to chill.");
          eggBuf.current = "";
        } else if (buf.endsWith("calm")) {
          setParty(false);
          eggToast("😌 Back to chill.");
          eggBuf.current = "";
        } else if (buf.endsWith("lunar")) {
          eggToast("LUNAR loaded.");
          eggBuf.current = "";
        }
      }
      const seq = [
        "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown",
        "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a",
      ];
      konami.current = [...konami.current, e.key].slice(-seq.length);
      if (seq.every((key, index) => konami.current[index] === key)) {
        konami.current = [];
        update({ effect: "Fireworks", lights: true });
        setParty(true);
        eggToast("🌈 Konami code accepted — fireworks party!");
      }
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      clearTimeout(toastTimer.current);
    };
  }, []);
  const [openPages, setOpenPages] = useState(sitePage==="Home" ? [] : [sitePage]);
  function closePage(name) {
    if (p.desktop) return desk.close(name);
    const remaining = openPages.filter(n=>n!==name);
    setOpenPages(remaining);
    if (name===sitePage) go(remaining.at(-1)||"Home");
  }
  function nav(n, check = false) {
    if (n === "Browser") n = "Home";
    if (n === "Settings") n = "Customize";
    if (!destinations.some(d => d.page === n) && !tools.includes(n) &&
        !["Profile", "Sign in", "Preview"].includes(n)) n = "Apps";
    setRecheck(check === true);
    setMenuOpen(false);
    setMenuQuery("");
    if (location.hash) history.replaceState({}, "", location.pathname);
    if(p.desktop){desk.open(n); E(null);return;}
    if(n!=="Home") setOpenPages(old=>old.includes(n)?old:[...old,n]);
    go(n);
    E(null);
    Q("");
    window.scrollTo(0, 0);
    if (n === "Search") setTimeout(() => input.current?.focus());
  }
  useEffect(() => {
    if (menuOpen) setTimeout(() => menuInput.current?.focus());
  }, [menuOpen]);
  useEffect(() => {
    function keys(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMenuOpen((open) => !open);
        setMenuQuery("");
        return;
      }
      if (e.altKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMenuOpen(true);
        setMenuQuery("");
        return;
      }
      if (e.key === "Escape") {
        if (menuOpen) {
          setMenuOpen(false);
          setMenuQuery("");
          return;
        }
        document.activeElement.blur();
        if (edit) E(null);
        else nav("Home");
      }
      if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)
      ) {
        e.preventDefault();
        nav("Search");
      }
      if (e.altKey && e.key === "t") restore();
      if (e.altKey && e.key === "f") full();
      if (e.altKey && e.key.toLowerCase() === "b") nav("Home");
      if (e.altKey && e.key.toLowerCase() === "p") nav("Proxy");
    }
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  });
  let d = new Date(),
    m = d.getMonth(),
    season =
      p.season === "Auto"
        ? global ||
          (m === 11
            ? "Christmas"
            : m === 9
              ? "Halloween"
              : m >= 5 && m <= 7
                ? "Summer"
                : m === 0 && d.getDate() < 6
                  ? "New Year"
                  : "Off")
        : p.season;
  let effect =
    p.effect === "Auto"
      ? { Christmas: "Snow", "New Year": "Fireworks", Summer: "Aurora" }[
          season
        ] || "Stars"
      : p.effect;
  let search = (
    <form
      class={"search " + p.shape}
      onSubmit={(e) => {
        e.preventDefault();
        if (!q.trim()) return;
        const next = target(q.trim(), p);
        if (page === "Home" && typeof window.__lunarBrowse === "function") {
          window.__lunarBrowse(next);
        } else {
          launch(next, q.trim());
        }
      }}
    >
      <label class="engine" title={p.engine}>
        <I n="Search" size={22} />
        <I n="ChevronDown" size={14} />
        <select
          key={p.engine}
          aria-label="Search engine"
          value={p.engine}
          onChange={(e) => {
            if (e.target.value === "Custom" && !p.custom) {
              nav("Customize");
              return;
            }
            update({ engine: e.target.value });
          }}
        >
          {[...Object.keys(engines), "Custom"].map((x) => (
            <option>{x}</option>
          ))}
        </select>
      </label>
      <input
        autocomplete="off"
        ref={input}
        aria-label="Search"
        list="suggest"
        placeholder={"Search " + p.engine + " or enter a URL"}
        value={q}
        onInput={(e) => query(e.target.value)}
      />
      <datalist id="suggest">
        {[
          ...new Map(
            [...p.bookmarks, ...p.history].map((x) => [x.url, x]),
          ).values(),
        ]
          .filter((x) =>
            (x.name + " " + x.url).toLowerCase().includes(q.toLowerCase()),
          )
          .slice(0, 40)
          .map((x) => (
            <option value={x.url}>{x.name}</option>
          ))}
      </datalist>
      <button aria-label="Go">
        <I n="ArrowRight" size={21} />
      </button>
    </form>
  );
  function draggable(a, i, cb) {
    return {
      draggable: true,
      onDragStart: () => (drag.current = i),
      onDragOver: (e) => e.preventDefault(),
      onDrop: () => cb(reorder(a, drag.current, i)),
    };
  }
  const launcher = [
    ...destinations,
    ...tools.filter(name => !destinations.some(d => d.page === name))
      .map(name => ({ title:name, page:name, icon:glyph(name), description:"App" })),
  ];
  const term = menuQuery.trim().toLowerCase();
  if (term) launcher.sort((a,b)=>Number(b.title.toLowerCase().startsWith(term))-Number(a.title.toLowerCase().startsWith(term)));
  const controls = <div class="workspace-actions">
    <button class="mode-switch" role="switch" aria-label="Desktop mode" aria-checked={!!p.desktop}
          title={p.desktop?"Switch to website":"Switch to desktop OS"}
          onClick={()=>{setMenuOpen(false);setOpenPages([]);desk.reset();go("Home");update({desktop:!p.desktop})}}>
          <span>Site</span><span>OS</span>
        </button>
        {priv && <button onClick={toggle}>Exit private</button>}
        {!priv && (
          <button
            class="signin"
            onClick={() => nav(account ? "Profile" : "Sign in")}
          >
            {account?.name || "Sign in"}
          </button>
        )}
        {p.tester && (
          <span
            class="badge tester-badge"
            title={
              "Tester access · " +
              (p.tester.tierLabel || p.tester.tier) +
              " · expires " +
              new Date(p.tester.expiresAt).toLocaleDateString()
            }
          >
            Tester · {p.tester.tierLabel || p.tester.tier}
          </span>
        )}
        <button title="Fullscreen" onClick={() => full()}>
          <I n="Maximize" size={17} />
        </button>

  </div>;
  const pageLabel = (n) => ({ Proxy: "Link Forge", "Movies & Music": "Media", AI: "Bri", Credits: "Made by Anon" }[n] || n);
  const openTabs = <div class="open-tabs" aria-label="Open tabs">
    {(p.desktop?desk.windows.map(w=>w.name):openPages).map(name=>
      <div key={name} class={page===name?"current":""}>
        <button onClick={()=>nav(name)} aria-current={page===name?"page":undefined}>{pageLabel(name)}</button>
        <button aria-label={"Close "+pageLabel(name)} onClick={()=>closePage(name)}><I n="X" size={14}/></button>
      </div>
    )}
  </div>;
  const exploreButton = <button class="navbtn" aria-label="Explore navigation" title="Explore (Ctrl+K)" onClick={()=>{setMenuOpen(true);setMenuQuery("")}}>
    <I n="Menu" size={18}/><span>Explore</span><kbd>Ctrl K</kbd>
  </button>;
  let home = page === "Home";
  let link =
    edit?.url && safe(edit.url)
      ? location.href.split("#")[0] +
        "#link=" +
        encodeURIComponent(
          JSON.stringify([edit.name, safe(edit.url), edit.expires]),
        )
      : "";
  function preview() {
    try {
      let [name, url, exp] = JSON.parse(
        decodeURIComponent(location.hash.slice(6)),
      );
      if (safe(url) && typeof name === "string")
        return (
          <>
            <h2>{name}</h2>
            <p>{safe(url)}</p>
            {exp && Date.now() > Date.parse(exp) ? (
              "Link expired"
            ) : (
              <button onClick={() => external(url)}>
                Continue to {new URL(url).hostname} ↗
              </button>
            )}
          </>
        );
    } catch {}
    return "Invalid link";
  }
  if (studyGate) {
    return (
      <Hospital key="study-gate" onDone={unlockSite} />
    );
  }
  return (
    <div
      data-motion={p.reduceMotion?"reduced":"normal"} data-hide-mark={String(p.hideMark)} data-hide-title={String(p.hideTitle)}
      class={"shell " + p.scene + (p.desktop?" desktop-mode":" website-mode") + (party ? " party-mode" : "")}
      style={{
        "--r": p.radius + "px",
        "--bg": p.background,
        "--panel": "color-mix(in oklab, color-mix(in oklab, " + p.background + ", #fff 7%) " + p.opacity + "%, transparent)",
        "--blur": p.blur + "px",
        "--speed": 100 / p.speed,
        "--accent": p.accent,
        "--sidebar-w": p.sidebarWidth+"px", "--home-width":p.homeWidth+"px",
        "--home-gap":p.homeGap+"px", "--tracking":p.titleSpacing/100+"em",
        fontFamily: p.font,
        backgroundColor: p.background,
        filter: p.contrast === 100 ? "none" : "contrast(" + p.contrast + "%)",
      }}
    >
      {p.wallpaper && <img alt="" class="wall" style={{opacity:1-p.wallpaperDim/100,filter:"blur("+p.wallpaperBlur+"px)"}} src={p.wallpaper} />}
      <Sky effect={p.reduceMotion?"Static":effect} season={season} />
      {p.lights && <Garland p={p}/>}
      <aside class="app-sidebar" aria-label="Sidebar">
        <button type="button" class="side-brand" onClick={() => nav("Home")}>
          <img alt="" src="./moon.svg" width="26" />
          <span>LUNAR</span>
        </button>
        <div class="side-nav side-browse">
          {["Home", "Search", "AI", "Favorites", "Games", "Movies & Music", "Apps", "Chat"].map((name) => {
            const item = destinations.find((d) => d.page === name);
            return (
              <button
                type="button"
                key={name}
                data-page={name}
                class={"side-link" + (page === name ? " active" : "")}
                onClick={() => nav(name)}
              >
                <I n={item?.icon || "Globe"} size={18} />
                <span>{({ "Movies & Music": "Media", AI: "Bri" }[name] || name)}</span>
              </button>
            );
          })}
        </div>
        <details class="side-tools" onClick={(e) => { if (e.target.closest(".side-link")) e.currentTarget.open = false; }}
          onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
        <summary>Tools<I n="ChevronDown" size={15} /></summary>
        <div class="side-nav">
          {["Proxy", "Bypass", "Game tools", "Network", "Community", "Customize", "Credits"].map((name) => {
            const item = destinations.find((d) => d.page === name);
            return (
              <button
                type="button"
                key={name}
                data-page={name}
                class={"side-link" + (page === name ? " active" : "")}
                onClick={() => nav(name)}
              >
                <I n={item?.icon || "Globe"} size={18} />
                <span>{({ Proxy: "Link Forge", Credits: "Made by Anon" }[name] || name)}</span>
              </button>
            );
          })}
        </div>
        </details>
        {exploreButton}
        <div class="side-foot">{controls}<ClockView p={p} update={update}/></div>
        {openPages.length>0 && openTabs}
      </aside>

      {announcement && <center>{announcement}</center>}
      {p.desktop && <Desk p={p} explore={()=>{setMenuQuery("");setMenuOpen(true)}} {...{I,nav,destinations}}/>}
      {!p.desktop && home && (
        <main class="start-page">
          <div class="start-content" style={{ zoom: p.scale / 100 }}>
            <div
              class="start-brand"
              title="Easter egg: click the moon a few times"
              onClick={() => {
                moonClicks.current++;
                if (moonClicks.current >= 5) {
                  moonClicks.current = 0;
                  update({ season: "Christmas", effect: "Snow", lights: true, scene: "Winter" });
                  setParty(false);
                  eggToast("🌙 Moon egg! Snow + holiday lights turned on.");
                }
              }}
            >
              <div class="identity" style={{ "--logo-size": p.size+"px" }}>
                {p.logo ? <img alt="Logo" width="100%" src={p.logo} /> : <Moon season={season} />}
              </div>
              <span>{p.greeting || "LUNAR"}</span>
              <small class="break-welcome">{breakWelcomeText()}</small>
            </div>
            {search}
            {p.layout !== "Hidden" && (
              <div class={"quick " + p.layout}>
                {p.bookmarks.slice(0, p.shortcuts ?? 7).map((b, i) => (
                  <button
                    aria-label={b.name}
                    title={b.name}
                    {...draggable(p.bookmarks, i, (bookmarks) => update({ bookmarks }))}
                    onContextMenu={(e) => { e.preventDefault(); E({ ...b, i }); }}
                    onClick={() => {
                      if (page === "Home" && typeof window.__lunarBrowse === "function")
                        window.__lunarBrowse(safe(b.url) || b.url);
                      else launch(b.url, b.name);
                    }}
                  >
                    <span>
                      <I n={Object.hasOwn(icons, b.name) ? b.name : "Globe"} size={18} />
                    </span>
                    {b.name}
                  </button>
                ))}
                <button onClick={() => E({})}>
                  <span><I n="Plus" size={18} /></span>
                  Add
                </button>
              </div>
            )}
          </div>
          {addons.some((a) => a.enabled && a.type !== "cosmetic") && (
            <details class="home-addon-widgets">
              <summary>Your add-ons</summary>
              <div class="home-addon-grid">
                {addons.filter((a) => a.enabled && a.type !== "cosmetic").map((addon) => (
                  <div class="home-addon-card" key={addon.id}>
                    <small>{addon.name}</small>
                    <iframe
                      class="home-addon-frame"
                      title={addon.name}
                      sandbox="allow-scripts allow-forms allow-modals allow-popups"
                      srcDoc={buildWidgetDoc(addon)}
                    />
                  </div>
                ))}
              </div>
            </details>
          )}
        </main>
      )}
      {(p.desktop?desk.windows:openPages.map(name=>({name,hidden:name!==sitePage}))).map(win=>{
        const page=win.name;
        return <Frame key={page} {...{win,desk,I,nav,p,closePage}}><PageBoundary name={page}>
          {page==="Screen mirror" && <><Mirror/><Cast/></>}
          {page==="Dashboard" && <Dashboard {...{p,update,nav}}/>}
          {page==="Entertainment" && <Entertainment/>}
          {page==="Markets" && <Markets/>}
          {page==="Site links" && <Links/>}
          {page==="Feature requests" && <Requests repo={repo}/>}
          {page==="Credits" && (
            <div class="credits-page">
              <h2>Made by Anon</h2>
            </div>
          )}
          {page === "Customize" && <Customize {...{ p, update }} />}
          {page === "Search" && (
            <>
              {search}
              <p>
                Search and generated links open in a new tab. Workspace tabs keep useful
                links here.
              </p>
              <div class="row wrap">
                <button onClick={() => nav("Home")}>Go home</button>
                <button onClick={() => nav("Proxy")}>Link Forge</button>
                <button class="primary" onClick={() => nav("Proxy")}>
                  Generate link
                </button>
                <button class="primary" onClick={toggleGhost}>
                  Routing: always on
                </button>
              </div>
              <div class="row wrap">
                {tabs.map((x, i) => (
                  <div class="tab" {...draggable(tabs, i, T)}>
                    <button
                      title="Pin"
                      class={x.pin ? "active" : ""}
                      onClick={() =>
                        T(
                          tabs
                            .map((y) => (x === y ? { ...y, pin: !y.pin } : y))
                            .sort((a, b) => Number(!!b.pin) - Number(!!a.pin)),
                        )
                      }
                    >
                      <I n="Pin" size={15} />
                    </button>
                    <button onClick={() => external(x.url)}>{x.name}</button>
                    <button title="Save" onClick={() => E({ ...x })}>
                      ☆
                    </button>
                    {!x.pin && <button onClick={() => close(i)}>×</button>}
                  </div>
                ))}
              </div>
              {closed.length > 0 && (
                <button onClick={restore}>Restore {closed[0].name}</button>
              )}
              <p class="summary">
                Start a search with !w for Wikipedia, !gh for GitHub or !yt for
                YouTube.
              </p>
              <h3>History</h3>
              {p.history.length === 0 && (
                <small>Searches and opened bookmarks will appear here.</small>
              )}
              {p.history.map((x) => (
                <div class="row">
                  <button class="line" onClick={() => launch(x.url, x.name)}>
                    {x.name}
                    <small>{x.url}</small>
                  </button>
                  <button
                    aria-label={"Forget " + x.name}
                    onClick={() =>
                      update({
                        history: p.history.filter((item) => item !== x),
                      })
                    }
                  >
                    Forget
                  </button>
                </div>
              ))}
            </>
          )}
          {page === "Favorites" && (
            <>
              <div class="row wrap">
                <button onClick={() => E({})}>Add bookmark</button>
                <select
                  aria-label="Folder"
                  value={folder}
                  onChange={(e) => F(e.target.value)}
                >
                  <option value="">All folders</option>
                  {[
                    ...new Set(
                      p.bookmarks.map((b) => b.folder).filter(Boolean),
                    ),
                  ].map((x) => (
                    <option>{x}</option>
                  ))}
                </select>
                <button
                  onClick={() =>
                    download(JSON.stringify(p.bookmarks), "bookmarks.json")
                  }
                >
                  Export
                </button>
                <label>
                  Import JSON
                  <input
                    type="file"
                    accept=".json"
                    onChange={async (e) => {
                      try {
                        let a = JSON.parse(await e.target.files[0].text());
                        update({
                          bookmarks: [
                            ...p.bookmarks,
                            ...a
                              .filter(
                                (x) =>
                                  safe(x.url) && typeof x.name === "string",
                              )
                              .map((x) => ({
                                name: x.name,
                                url: safe(x.url),
                                folder: String(x.folder || ""),
                              })),
                          ],
                        });
                      } catch {
                        alert("Invalid bookmark file");
                      }
                    }}
                  />
                </label>
              </div>
              {p.bookmarks.map(
                (b, i) =>
                  (!folder || b.folder === folder) && (
                    <div class="row">
                      <button
                        class="line"
                        onClick={() => launch(b.url, b.name)}
                      >
                        {b.name}
                        <small>{b.url}</small>
                      </button>
                      <button onClick={() => E({ ...b, i })}>
                        Edit & share
                      </button>
                    </div>
                  ),
              )}
            </>
          )}
          {page === "Preview" && preview()}
          <Suspense
            fallback={
              <p class="skeleton" role="status">
                Loading…
              </p>
            }
          >
            {(page === "Apps" || tools.includes(page)) && (
              <Apps {...{p,update,priv}} app={page==="Apps"?"":page} A={name=>nav(name||"Apps")}/>
            )}
            {["Games", "Favorites"].includes(page) && (
              <Games key={page} {...{ p, update, page, hidden }} />
            )}
            {["Sign in", "Profile"].includes(page) && (
              <Profiles
                {...{ account, enter, leave, defaults, p, update, file }}
              />
            )}
            {page === "Proxy" && <Forge go={nav} recheck={recheck} />}
            {page === "Chat" && <Chat />}
          {page === "AI" && <AI />}
            {page === "Bypass" && <Bypass {...{ p, update, go: nav }} />}
            {page === "Game tools" && <GameTools />}
            {page === "Network" && <Network go={nav} />}
            {page === "Community" && <Servers go={nav} p={p} />}
            {page === "Movies & Music" && <Media />}
          </Suspense>
          {[
            "Preview",
            "Favorites",
            "Games",
            "Browser",
            "Proxy",
            "Chat",
          ].includes(page) && (
            <footer>
              <a href={repo + "/issues/new"} target="_blank" rel="noopener">
                Public report or request ↗
              </a>
              <a href="./credits.txt">Credits</a>
              <a href="./status.html">Status & administration ↗</a>
            </footer>
          )}
        </PageBoundary></Frame>
      })}
      {toast && <div class="egg-toast" role="status">{toast}</div>}
      <nav class={p.position + (p.autoHide ? " auto" : "")}>
        {exploreButton}
        {(p.desktop?[...new Set([...p.dock,...desk.windows.map(w=>w.name)].filter(n=>n!=="Browser"))]:[...new Set(["Home",...openPages,"Games","Apps","Chat","Customize"])]).map((n, i) => {
          const dockLabel = pageLabel(n);
          return (
          <button
            aria-label={dockLabel}
            data-label={dockLabel}
            title={dockLabel} class={page===n?"selected":desk.windows.some(w=>w.name===n)?"running":""}
            {...(p.desktop && i<p.dock.length?draggable(p.dock, i, (dock) => update({ dock })): {})}
            onClick={() => p.desktop && page===n ? desk.hide(n) : nav(n)}
          >
            <I n={glyph(n,destinations)} size={22} />
            <span class="dock-label" aria-hidden="true">
              {dockLabel}
            </span>
          </button>
          );
        })}
      </nav>
      {menuOpen && (
        <div
          class="overlay nav-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Navigate"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMenuOpen(false);
          }}
        >
          <div class="nav-palette">{controls}{openTabs}
            <form
              class="nav-search"
              onSubmit={(event) => {
                event.preventDefault();
                let first = launcher.find((item) =>
                  (
                    item.title +
                    " " +
                    item.description +
                    " " +
                    item.page
                  )
                    .toLowerCase()
                    .includes(menuQuery.trim().toLowerCase()),
                );
                if (first) nav(first.page);
              }}
            >
              <I n="Search" size={20} />
              <input
                ref={menuInput}
                aria-label="Find a page"
                placeholder="Jump to a page… (try notes, links, chat)"
                value={menuQuery}
                onInput={(event) => setMenuQuery(event.target.value)}
              />
              <button
                type="button"
                class="nav-close"
                aria-label="Close navigation"
                onClick={() => setMenuOpen(false)}
              >
                <I n="X" size={17} />
              </button>
            </form>
            <div class="nav-list">
              {launcher
                .filter((item) =>
                  (
                    item.title +
                    " " +
                    item.description +
                    " " +
                    item.page
                  )
                    .toLowerCase()
                    .includes(menuQuery.trim().toLowerCase()),
                )
                .map((item) => (
                  <button
                    type="button"
                    class={"nav-item " + (page === item.page ? "current" : "")}
                    onClick={() => nav(item.page)}
                  >
                    <span class="nav-item-icon">
                      <I n={item.icon} size={20} />
                    </span>
                    <span class="nav-item-text">
                      <b>{item.title}</b>
                      <small>{item.description}</small>
                    </span>
                    {page === item.page && <em>Current</em>}
                  </button>
                ))}
              {!launcher.some((item) =>
                (
                  item.title +
                  " " +
                  item.description +
                  " " +
                  item.page
                )
                  .toLowerCase()
                  .includes(menuQuery.trim().toLowerCase()),
              ) && (
                <p class="nav-empty">
                  No page matches "{menuQuery}". Try notes, apps, chat, search
                  or links.
                </p>
              )}
            </div>
            <div class="nav-hint">
              <span>
                <kbd>Ctrl</kbd> + <kbd>K</kbd> open
              </span>
              <span>
                <kbd>Esc</kbd> close
              </span>
              <span>
                <kbd>Enter</kbd> open first result
              </span>
            </div>
          </div>
        </div>
      )}
      {edit && (
        <div class="overlay">
          <form
            class="modal"
            onSubmit={(e) => {
              e.preventDefault();
              if (!safe(edit.url)) return alert("Use http:// or https://");
              let bookmarks = [...p.bookmarks];
              bookmarks[edit.i ?? bookmarks.length] = {
                ...edit,
                url: safe(edit.url),
              };
              update({ bookmarks });
              E(null);
              Q("");
            }}
          >
            <h2>Bookmark</h2>
            {["name", "url", "folder", "expires"].map((k) => (
              <label>
                {k === "name" ? "Alias" : k}
                <input
                  type={
                    k === "expires"
                      ? "datetime-local"
                      : k === "url"
                        ? "url"
                        : "text"
                  }
                  required={["name", "url"].includes(k)}
                  value={edit[k] || ""}
                  onInput={(e) => {
                    Q("");
                    E({ ...edit, [k]: e.target.value });
                  }}
                />
              </label>
            ))}
            {link && (
              <>
                <small>
                  Shared previews show the destination. Expiry is advisory and
                  can be edited.
                </small>
                <div class="row">
                  <button
                    type="button"
                    onClick={async (e) => {
                      await navigator.clipboard.writeText(link);
                      alert("Copied");
                    }}
                  >
                    Copy link
                  </button>
                  <button
                    type="button"
                    onClick={async () =>
                      Q(await (await import("qrcode")).default.toDataURL(link))
                    }
                  >
                    QR
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await fetch(edit.url, {
                          mode: "no-cors",
                          credentials: "omit",
                          signal: AbortSignal.timeout(6000),
                        });
                        alert("Response received. Status may be hidden.");
                      } catch {
                        alert("Unavailable or blocked");
                      }
                    }}
                  >
                    Check
                  </button>
                </div>
              </>
            )}
            {qr && <img alt="Shared bookmark QR code" width="160" src={qr} />}
            <div class="row">
              <button class="primary">Save</button>
              <button
                type="button"
                onClick={() => {
                  E(null);
                  Q("");
                }}
              >
                Cancel
              </button>
              {edit.i != null && (
                <button
                  type="button"
                  onClick={() => {
                    update({
                      bookmarks: p.bookmarks.filter((_, i) => i !== edit.i),
                    });
                    E(null);
                    Q("");
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          </form>
        </div>
      )}
      <div class="intro" onAnimationEnd={e=>{if(e.target===e.currentTarget)e.currentTarget.style.display="none"}}>
        <Moon season={season} />
      </div>
      {focusShield && !studyGate && <FocusShield onClose={() => setFocusShield(false)} />}
    </div>
  );
}
const rootElement = document.querySelector("#root");
let mountRoot = rootElement;
try {
  if (rootElement?.attachShadow) {
    const testHost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    // Closed shadow root everywhere except local test previews: page filter
    // scripts can then neither read the app DOM, its visible text nor any
    // canvas inside it through element.shadowRoot.
    const shadow = rootElement.attachShadow({ mode: testHost ? "open" : "closed" });
    rootElement.style.cssText =
      "position:fixed;inset:0;z-index:10000;display:block;background:#050505;";
    const cloneCss = (node) => {
      if (!node || node.nodeType !== 1) return;
      try {
        if (node.tagName === "LINK" && /stylesheet/i.test(node.rel)) {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = node.href;
          link.setAttribute("data-shadow-copy", "1");
          shadow.appendChild(link);
        } else if (node.tagName === "STYLE" && !node.hasAttribute("data-shadow-copy")) {
          const style = document.createElement("style");
          style.textContent = node.textContent;
          style.setAttribute("data-shadow-copy", "1");
          shadow.appendChild(style);
        }
      } catch {}
    };
    document
      .querySelectorAll('head link[rel="stylesheet"], head style')
      .forEach(cloneCss);
    try {
      const cs = getComputedStyle(document.documentElement);
      const props = [];
      for (let i = 0; i < cs.length; i++) {
        const name = cs[i];
        if (name.startsWith("--")) props.push(name + ":" + cs.getPropertyValue(name));
      }
      props.push("font-family:Geist Variable,Inter Variable,system-ui,sans-serif");
      const hostStyle = document.createElement("style");
      hostStyle.textContent = ":host{" + props.join(";") + "}";
      shadow.appendChild(hostStyle);
    } catch {}
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) cloneCss(node);
      }
    }).observe(document.head, { childList: true });
    window.__lunarShadow = shadow;
    mountRoot = shadow;
  }
} catch {}
render(<Main />, mountRoot);
