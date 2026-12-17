import { h, Fragment } from "preact";
import { useState, useEffect } from "preact/hooks";
export const tools = [
  "Music",
  "Notes",
  "Calculator",
  "Calendar",
  "Stopwatch",
  "Timer",
  "Pomodoro",
  "Drawing",
  "Weather",
  "Converter",
  "Dictionary",
  "Translation",
  "QR code",
  "Text editor",
  "File viewer",
  "AI assistant",
  "Markdown",
  "Ambient",
  "Cinema",
  "Word count",
  "JSON formatter",
  "Add-on Studio",
];
export function glyph(n, items = []) {
  return (
    {
      Weather: "Cloud",
      Cinema: "Netflix",
      "JSON formatter": "FileText",
      "Word count": "Notes",
      "Add-on Studio": "Puzzle",
    }[n] ||
    items.find((x) => x.page === n)?.icon ||
    n
  );
}
function create(name, i) {
  return { name, z: i + 1, offset: (i % 5) * 22 };
}
export function useDesk(initial) {
  const [windows, set] = useState(() =>
    initial === "Home" ? [] : [create(initial, 0)],
  );
  const active = windows.reduce(
    (top, w) => (!w.hidden && w.z > top.z ? w : top),
    { name: "Home", z: 0 },
  ).name;
  function open(name) {
    set((ws) => {
      if (name === "Home") return ws.map((w) => ({ ...w, hidden: true }));
      const z = Math.max(0, ...ws.map((w) => w.z)) + 1;
      return ws.some((w) => w.name === name)
        ? ws.map((w) => (w.name === name ? { ...w, z, hidden: false } : w))
        : [...ws, { ...create(name, ws.length), z }];
    });
  }
  return {
    windows,
    active,
    open,
    reset: () => set([]),
    hide: (name) =>
      set((ws) =>
        ws.map((w) => (w.name === name ? { ...w, hidden: true } : w)),
      ),
    close: (name) => set((ws) => ws.filter((w) => w.name !== name)),
  };
}
const shortcuts = [
  "Apps",
  "Games",
  "Notes",
  "Calculator",
  "Drawing",
  "Music",
  "File viewer",
  "Chat",
  "Dashboard",
  "Movies & Music",
  "Customize",
];
export function Desk({ p, I, nav, destinations, explore }) {
  return (
    <div class={"desk-surface"+(p.showApps?"":" focused")+(p.colorful?"":" muted")}>
      <div class="desk-grid">
        {shortcuts.map((n, i) => (
          <button key={n} onClick={() => nav(n)}>
            <span
              style={{
                "--tone": [
                  208, 258, 148, 34, 354, 293, 337, 197, 233, 171, 18, 218,
                ][i],
              }}
            >
              <I n={glyph(n, destinations)} size={26} />
            </span>
            {n}
          </button>
        ))}
      </div>
      <div class="desk-center">
        <img src={p.logo || "./moon.svg"} width={p.size * .75} alt="" />
        <strong class={p.greeting?"greeting":""}>{p.greeting || "Study Notes"}</strong>
        {p.showDate && <div>
          {new Date().toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </div>}
        <button onClick={explore}>
          <I n="Search" />
          Find apps and pages <kbd>Ctrl K</kbd>
        </button>
        <button onClick={() => nav("Search")}>
          Search the web <I n="ArrowRight" size={16} />
        </button>
      </div>
    </div>
  );
}
export function Frame({ win, desk, I, nav, p, closePage, children }) {
  const n = win.name;
  // Open windows restored/down-sized by default (not maximized full-screen).
  const [mode, setMode] = useState("");
  const [box, setBox] = useState({});
  const toggle = () => setMode(mode === "full" ? "" : "full");
  const focus = () => {
    if (desk.active !== n) desk.open(n);
  };
  function drag(e, resize = false) {
    if (
      e.button !== 0 ||
      e.target.closest("button") ||
      mode ||
      innerWidth < 761
    )
      return;
    const handle = e.currentTarget,
      el = handle.parentElement;
    const r = el.getBoundingClientRect(),
      area = el.parentElement.getBoundingClientRect();
    const x = e.clientX,
      y = e.clientY;
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = (m) => {
      if (!handle.hasPointerCapture(m.pointerId)) return;
      const dx = m.clientX - x,
        dy = m.clientY - y;
      const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
      setBox(
        resize
          ? {
              left: r.left - area.left,
              top: r.top - area.top,
              width: clamp(r.width + dx, 320, area.right - r.left),
              height: clamp(r.height + dy, 160, area.bottom - r.top),
            }
          : {
              left: clamp(r.left - area.left + dx, 0, area.width - r.width),
              top: clamp(r.top - area.top + dy, 0, area.height - r.height),
              width: r.width,
              height: r.height,
            },
      );
    };
  }
  useEffect(() => {
    const reset = () => setBox({});
    window.addEventListener("resize", reset);
    return () => window.removeEventListener("resize", reset);
  }, []);
  const cls = n === "Chat" ? "chat-section" : "";
  if (!p.desktop)
    return (
      <section
        hidden={win.hidden}
        data-page={n}
        class={cls}
        style={{ zoom: p.scale / 100 }}
      >
        <div class="row">
          <h2>{{ Proxy: "Study Links", Bypass: "Study Tools", "Game tools": "Class Tools", Network: "Devices", Community: "Groups", Games: "Study Breaks", "Movies & Music": "Media", Chat: "Study Chat", Favorites: "Saved", AI: "Bri", Credits: "Made by Anon" }[n] || n}</h2>
          <button title="Close" onClick={() => closePage(n)}>
            <I n="X" />
          </button>
        </div>
        {children}
      </section>
    );
  return (
    <div
      class="desk-layer"
      hidden={win.hidden}
      style={{ zIndex: 1 + desk.windows.filter((w) => w.z < win.z).length }}
    >
      <div
        role="region"
        aria-label={n}
        class={"desk-window " + mode + (desk.active === n ? " front" : "")}
        style={mode ? {} : { "--shift": win.offset + "px", ...box }}
        onPointerDownCapture={focus}
        onFocusIn={focus}
      >
        <div
          class="desk-title"
          onPointerDown={(e) => drag(e)}
          onDblClick={(e) => {
            if (!e.target.closest("button")) toggle();
          }}
        >
          <b>{n}</b>
          {["left", "right"].map((side) => (
            <button
              class="snap"
              title={"Snap " + side}
              onClick={() => setMode(mode === side ? "" : side)}
            >
              <span class={side} />
            </button>
          ))}
          <button title="Minimize" onClick={() => desk.hide(n)}>
            &minus;
          </button>
          <button
            title={mode === "full" ? "Restore window" : "Maximize window"}
            onClick={toggle}
          >
            <I n="Maximize" size={15} />
          </button>
          <button title="Close" onClick={() => desk.close(n)}>
            <I n="X" size={17} />
          </button>
        </div>
        <section class={"desk-content " + cls} style={{ zoom: p.scale / 100 }}>
          {children}
        </section>
        {!mode && (
          <div class="desk-grip" onPointerDown={(e) => drag(e, true)} />
        )}
      </div>
    </div>
  );
}
export function BrowserTabs({ Browser, nav, I }) {
  const [tabs, setTabs] = useState([{ id: 1 }]);
  const [active, select] = useState(1);
  function add() {
    const id = tabs.at(-1).id + 1;
    setTabs([...tabs, { id }]);
    select(id);
  }
  function close(id) {
    const rest = tabs.filter((t) => t.id !== id);
    if (active === id) select(rest.at(-1).id);
    setTabs(rest);
  }
  return (
    <>
      <div class="desk-tabs">
        {tabs.map(({ id, title }) => (
          <div key={id} class={active === id ? "current" : ""}>
            <button aria-pressed={active === id} onClick={() => select(id)}>
              {title || "Tab " + id}
            </button>
            {tabs.length > 1 && (
              <button title="Close tab" onClick={() => close(id)}>
                <I n="X" size={14} />
              </button>
            )}
          </div>
        ))}
        <button title="New tab" onClick={add}>
          <I n="Plus" size={16} />
        </button>
      </div>
      {tabs.map(({ id }) => (
        <div key={id} hidden={id !== active}>
          <Browser
            go={nav}
            onAddress={(url) => {
              let title;
              try {
                title = new URL(url).hostname;
              } catch {
                return;
              }
              setTabs((prev) =>
                prev.map((t) => (t.id === id ? { ...t, title } : t)),
              );
            }}
          />
        </div>
      ))}
    </>
  );
}
