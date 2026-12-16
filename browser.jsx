import { h } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { I, safe } from "./main";
import {
  discoverFreeRelays,
  onChange as onNetChange,
  open,
  proxiedPage,
  status,
} from "./net.mjs";

const quick = [
  ["Example", "https://example.com/"],
  ["Wikipedia", "https://en.wikipedia.org/wiki/Main_Page"],
  ["DuckDuckGo", "https://duckduckgo.com/"],
  ["Internet Archive", "https://archive.org/"],
];

export default function BrowserView({ start = "", go: navigate, onAddress }) {
  let [address, setAddress] = useState(start),
    [display, setDisplay] = useState(""),
    [src, setSrc] = useState(""),
    [doc, setDoc] = useState(""),
    [history, setHistory] = useState([]),
    [at, setAt] = useState(-1),
    [busy, setBusy] = useState(false),
    [compat, setCompat] = useState(true),
    [note, setNote] = useState(""),
    [nonce, setNonce] = useState(0),
    [finding, setFinding] = useState(false),
    [net, setNet] = useState(() => status()),
    frame = useRef();
  useEffect(() => { if (display) onAddress?.(display); }, [display]);
  let { active: relay, ghost } = net;
  useEffect(() => onNetChange(setNet), []);

  async function autoConnect() {
    if (finding) return;
    setFinding(true);
    setNote("Generating a working free proxy. No API key needed…");
    let out = await discoverFreeRelays("https://example.com/", {
      timeout: 6000,
    });
    setFinding(false);
    if (out.active) {
      setNote(
        "Free relay active: " +
          out.active.name +
          (out.active.avgMs ? " · " + out.active.avgMs + " ms" : "") +
          ".",
      );
    } else {
      setNote("No free relay responded. Add your own relay in Proxy Forge.");
    }
  }

  async function go(raw, push = true) {
    let value = String(raw || "").trim();
    if (!value) return setNote("Enter a website or search term to begin.");
    if (!/^https?:\/\//i.test(value) && !/^[^\s/:]+\.[a-z]{2,}([/:?#]|$)/i.test(value))
      value = "https://duckduckgo.com/?q=" + encodeURIComponent(value);
    else if (!/^https?:\/\//i.test(value)) value = "https://" + value;
    let url = safe(value);
    if (!url) {
      setNote("Enter a valid HTTP or HTTPS address.");
      return;
    }
    setBusy(true);
    setNote("");
    let page = await proxiedPage(url);
    if (page.direct && status().ghost)
      setNote(
        status().active
          ? "No relay could load this page, so it opened directly."
          : "No relay is active, so this page opened directly.",
      );
    setDisplay(url);
    if (page.mode === "srcdoc") {
      setSrc("");
      setDoc(page.html);
    } else {
      setDoc("");
      setSrc(page.url);
    }
    setAddress(url);
    setNonce((n) => n + 1);
    if (push) {
      let next = [...history.slice(0, at + 1), url];
      setHistory(next);
      setAt(next.length - 1);
    }
  }

  function move(step) {
    let index = at + step;
    if (index < 0 || index >= history.length) return;
    setAt(index);
    go(history[index], false);
  }

  useEffect(() => {
    if (start) go(start);
  }, []);

  // Client-rewritten pages live in a sandboxed srcdoc frame. Link clicks,
  // GET forms, popups and script navigations post the real destination back
  // here so it is routed through the relay pool again.
  useEffect(() => {
    function onMessage(event) {
      if (!frame.current || event.source !== frame.current.contentWindow)
        return;
      let data = event.data;
      if (!data || data.source !== "lunar-page" || typeof data.url !== "string")
        return;
      if (data.type === "navigate") go(data.url);
      else if (data.type === "open") open(data.url, true);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [history, at]);

  let active = !!(src || doc),
    direct = !doc && !!src && src === display;

  return (
    <div class="browser">
      <div class="browser-bar">
        <button
          type="button"
          title="Back"
          disabled={at <= 0}
          onClick={() => move(-1)}
        >
          ‹
        </button>
        <button
          type="button"
          title="Forward"
          disabled={at >= history.length - 1}
          onClick={() => move(1)}
        >
          ›
        </button>
        <button
          type="button"
          title="Reload"
          disabled={!display}
          onClick={() => {
            setNonce((n) => n + 1);
            if (display) go(display, false);
          }}
        >
          ↻
        </button>
        <form
          class="browser-address"
          onSubmit={(event) => {
            event.preventDefault();
            go(address);
          }}
        >
          <I n="Globe" size={16} />
          <input
            aria-label="Address"
            value={address}
            onInput={(event) => setAddress(event.target.value)}
            placeholder="Enter a URL"
            autocomplete="off"
          />
        </form>
        <button type="button" class="browser-go" onClick={() => go(address)}>
          Go
        </button>
        <span class={"browser-badge " + (direct ? "direct" : "")}>
          {active ? (direct ? "Direct" : "Relay") : "Idle"}
        </span>
      </div>
      <div class="browser-meta">
        <span>
          {!ghost ? "Ghost off / Direct" : relay ? "Relay: " + relay.name : "No relay configured"}
          {busy ? " · loading" : ""}
        </span>
        <button type="button" onClick={autoConnect} disabled={finding}>
          {finding ? "Generating…" : "Generate free proxy"}
        </button>
        <button type="button" onClick={() => navigate?.("Proxy")}>
          Configure relay
        </button>
        <label>
          <input
            type="checkbox"
            checked={compat}
            onChange={() => setCompat(!compat)}
          />
          Compatibility mode
        </label>
        <button
          type="button"
          disabled={!display}
          onClick={() => display && open(display)}
        >
          Open in tab ↗
        </button>
      </div>
      {note && <p class="browser-note" role="status">{note}</p>}
      {!active && (
        <div class="browser-empty">
          <h3>Proxied browser</h3>
          <p>
            Pages load through the relay pool so the destination host is not
            requested by this tab. Rewriting relays load directly; raw CORS
            relays are rewritten client-side and shown in a sandboxed frame;
            blocked relays fall through to the next provider automatically.
            Sites that depend on service workers or strict anti-bot checks may
            still break.
          </p>
          <div class="row wrap">
            {quick.map(([name, url]) => (
              <button type="button" onClick={() => go(url)}>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      {active && (
        <iframe
          key={nonce}
          ref={frame}
          title="Proxied page"
          class="browser-frame"
          src={doc ? undefined : src}
          srcdoc={doc || undefined}
          sandbox={
            "allow-scripts allow-forms allow-pointer-lock allow-popups allow-downloads allow-modals" +
            (!doc && compat ? " allow-same-origin" : "")
          }
          onLoad={() => setBusy(false)}
          onError={() => {
            setBusy(false);
            setNote("The relay could not load this page.");
          }}
        />
      )}
    </div>
  );
}
