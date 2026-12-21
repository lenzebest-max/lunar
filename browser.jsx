import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { I, safe } from "./main";
import {
  activateRelay,
  onChange as onNetChange,
  open,
  proxiedPage,
  status,
} from "./net.mjs";

function prettyName(name) {
  return String(name || "Provider").replace(/\s+[·\-]\s+/g, " · ");
}

function relayHost(base) {
  try {
    return new URL(String(base).replace(/\{[^}]+\}/g, "x")).hostname;
  } catch {
    return "";
  }
}

export default function BrowserView({ start = "", go: navigate }) {
  let [address, setAddress] = useState(start),
    [display, setDisplay] = useState(""),
    [src, setSrc] = useState(""),
    [doc, setDoc] = useState(""),
    [history, setHistory] = useState([]),
    [at, setAt] = useState(-1),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [nonce, setNonce] = useState(0),
    [providersOpen, setProvidersOpen] = useState(false),
    [net, setNet] = useState(() => status()),
    frame = useRef(),
    addressRef = useRef(),
    goRef = useRef(null);
  let { active: relay, ghost } = net;
  useEffect(() => onNetChange(setNet), []);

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

  goRef.current = go;

  function move(step) {
    let index = at + step;
    if (index < 0 || index >= history.length) return;
    setAt(index);
    go(history[index], false);
  }

  useEffect(() => {
    if (start) go(start);
  }, []);

  // Client-rewritten pages live in a sandboxed srcdoc frame. Links, forms and
  // popups hand the destination back to the parent LUNAR browser, which routes
  // it through the relay pool again.
  useEffect(() => {
    function onMessage(event) {
      if (!frame.current || event.source !== frame.current.contentWindow)
        return;
      let data = event.data;
      if (!data || typeof data.url !== "string") return;
      if (data.source === "lunar-retry") {
        go(data.url, false);
        return;
      }
      if (data.source !== "lunar-page") return;
      if (data.type === "navigate") go(data.url);
      else if (data.type === "open") open(data.url, true);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [history, at]);

  // Home search / bookmarks ask the embedded browser to open a URL.
  useEffect(() => {
    function onBrowse(event) {
      const url = event?.detail?.url;
      if (typeof url === "string" && url) goRef.current?.(url);
    }
    window.addEventListener("lunar-browse", onBrowse);
    return () => window.removeEventListener("lunar-browse", onBrowse);
  }, []);

  let active = !!(src || doc),
    direct = !doc && !!src && src === display,
    relays = net.relays || [];

  function switchProvider(item) {
    activateRelay(item);
    setProvidersOpen(false);
    setNote("Provider set to " + prettyName(item.name) + ".");
  }

  return (
    <div class={"browser" + (providersOpen ? " providers-open" : "")}>
      <div class="browser-bar">
        <button type="button" title="Back" aria-label="Back" disabled={at <= 0} onClick={() => move(-1)}>
          ←
        </button>
        <button type="button" title="Forward" aria-label="Forward" disabled={at >= history.length - 1} onClick={() => move(1)}>
          →
        </button>
        <button
          type="button"
          title="Reload"
          aria-label="Reload"
          disabled={!display}
          onClick={() => {
            setNonce((n) => n + 1);
            if (display) go(display, false);
          }}
        >
          ⟳
        </button>
        <form
          class="browser-address"
          onSubmit={(event) => {
            event.preventDefault();
            go(address);
          }}
        >
          <I n="Globe" size={15} />
          <input
            ref={addressRef}
            aria-label="Address"
            value={address}
            onInput={(event) => setAddress(event.target.value)}
            placeholder="Search or enter a URL"
            autocomplete="off"
            spellcheck={false}
          />
        </form>
        <button type="button" class="browser-go" onClick={() => go(address)}>
          Go
        </button>
        <button
          type="button"
          title="Open this page in a new proxied tab"
          aria-label="Open in new tab"
          disabled={!display}
          onClick={() => display && open(display)}
        >
          ↗
        </button>
        <button
          type="button"
          class="provider-button"
          aria-label="Choose proxy provider"
          aria-expanded={providersOpen}
          title={relay ? "Provider: " + relay.name : "Choose a provider"}
          onClick={() => setProvidersOpen(!providersOpen)}
        >
          <span class={"proxy-dot " + (busy ? "busy" : relay ? "ok" : "idle")} />
          <span class="provider-button-name">{relay ? prettyName(relay.name) : "No provider"}</span>
          <I n="ChevronDown" size={14} />
        </button>
        <span class={"browser-badge " + (direct ? "direct" : "")}>
          {active ? (direct ? "Direct" : "Relay") : "Idle"}
        </span>
      </div>

      {providersOpen && (
        <>
          <div class="provider-scrim" onClick={() => setProvidersOpen(false)} />
          <aside class="provider-drawer" role="dialog" aria-label="Proxy providers">
            <div class="provider-drawer-head">
              <div>
                <b>Proxy provider</b>
                <small>{relays.length} available · choose one</small>
              </div>
              <button type="button" aria-label="Close providers" onClick={() => setProvidersOpen(false)}>
                <I n="X" size={16} />
              </button>
            </div>
            <div class="provider-list">
              {relays.map((item) => (
                <button
                  type="button"
                  key={item.id || item.base}
                  class={"provider-item" + (relay?.id === item.id ? " active" : "")}
                  onClick={() => switchProvider(item)}
                >
                  <span class={"proxy-dot " + (relay?.id === item.id ? "ok" : "idle")} />
                  <span class="provider-item-text">
                    <b>{prettyName(item.name)}</b>
                    <small>{relayHost(item.base)}</small>
                  </span>
                  {relay?.id === item.id && <em>Active</em>}
                </button>
              ))}
              {!relays.length && <p>No providers yet. Open Proxy Forge to generate working ones.</p>}
            </div>
            <div class="provider-drawer-foot">
              <button
                type="button"
                onClick={() => {
                  setProvidersOpen(false);
                  navigate?.("Proxy");
                }}
              >
                Open Proxy Forge
              </button>
              <small>{relay ? "All pages, games and links use this provider." : ""}</small>
            </div>
          </aside>
        </>
      )}

      {note && (
        <p class="browser-note" role="status">
          {note}
        </p>
      )}
      {!active && (
        <div class="browser-empty">
          <I n="Globe" size={26} />
          <p>Type a URL or search above. The page loads through your selected provider.</p>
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
            (!doc ? " allow-same-origin" : "")
          }
          onLoad={() => setBusy(false)}
          onError={() => {
            setBusy(false);
            setNote("The provider could not load this page.");
          }}
        />
      )}
    </div>
  );
}
