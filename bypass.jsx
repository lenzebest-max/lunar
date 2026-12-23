import { h, Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { I, external, download } from "./main";
import {
  PUBLIC_RELAYS,
  isPrimaryRelay,
  isStealthRelay,
  activeRelay,
  activateRelay,
  stealthBuild,
} from "./net.mjs";
import { CLOAK_PROFILES } from "./mirrors.mjs";
import {
  MONITORS,
  MONITOR_IDS,
  POLICY_PAGES,
  EVASION_PROFILES,
  redirectorVariants,
  buildBlankLauncher,
  compareDns,
  normalizeHost,
} from "./toolkit.mjs";
import { TRACKER_GROUPS, TRACKER_DOMAINS } from "./trackers.mjs";
import {
  TESTER_TIERS,
  keyApiBases,
  verifyTesterKey,
} from "./tester-keys.mjs";

/* ---------- shared bits ---------- */

function CopyButton({ text, label = "Copy", class: cls = "" }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    } catch {
      setDone(false);
      window.prompt("Copy this value:", text);
    }
  }
  return (
    <button type="button" class={cls} onClick={copy} aria-label={label + " to clipboard"}>
      {done ? "Copied" : label}
    </button>
  );
}

function decoyIcon(profile) {
  const letter = profile.letter || "S";
  const bg = profile.accent || "#1d4ed8";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="32" y="43" font-family="Arial,sans-serif" font-size="34" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

function openCloaked(destination, profile) {
  const title = profile.title || "Study notes";
  const icon = decoyIcon(profile);
  let tab = null;
  try {
    tab = window.open("about:blank", "_blank");
  } catch {}
  if (tab && tab.document) {
    try {
      tab.document.title = title;
      const link = tab.document.createElement("link");
      link.rel = "icon";
      link.href = icon;
      tab.document.head.appendChild(link);
      tab.document.documentElement.style.height = "100%";
      tab.document.body.style.cssText =
        "margin:0;height:100%;background:#0b0c10;overflow:hidden";
      const frame = tab.document.createElement("iframe");
      frame.title = title;
      frame.setAttribute("sandbox", "allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation");
      frame.setAttribute("allow", "fullscreen; autoplay; gamepad; clipboard-read; clipboard-write");
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.src = destination;
      tab.document.body.appendChild(frame);
      return true;
    } catch {}
  }
  external(destination);
  return false;
}

/* ---------- 1. Filters ---------- */

function FiltersTab({ go }) {
  const [target, setTarget] = useState("https://www.google.com/");
  const [host, setHost] = useState("www.google.com");
  const [dns, setDns] = useState(null);
  const [busy, setBusy] = useState(false);
  const [probe, setProbe] = useState("");
  const variants = useMemo(() => redirectorVariants(target.trim()), [target]);

  async function checkDns() {
    const clean = normalizeHost(host || target);
    if (!clean) return setDns({ error: "Enter a hostname such as example.com" });
    setBusy(true);
    setDns(null);
    const report = await compareDns(clean, async (provider, name) => {
      const url = provider.url.replace("{name}", encodeURIComponent(name));
      const headers = provider.accept ? { accept: provider.accept } : {};
      const response = await fetch(url, { headers, cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      return (data.Answer || [])
        .filter((a) => a.type === 1 || a.type === 28)
        .map((a) => a.data);
    });
    setDns(report);
    setBusy(false);
  }

  async function probeDirect() {
    const clean = normalizeHost(host || target);
    if (!clean) return;
    setProbe("Probing https://" + clean + " …");
    const started = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await fetch("https://" + clean + "/favicon.ico?l=" + Date.now(), {
        mode: "no-cors",
        cache: "no-store",
        signal: controller.signal,
      });
      setProbe(`Reached ${clean} directly in ${Math.round(performance.now() - started)} ms (opaque response).`);
    } catch (error) {
      setProbe(
        `Direct request to ${clean} failed after ${Math.round(performance.now() - started)} ms (${error.name === "AbortError" ? "timeout" : error.message}). The host may be blocked or offline.`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    <>
      <p>
        If a site will not open, the cause is usually local DNS, a network issue, or a browser extension. Run the checks below, then try the link.
      </p>
      <div class="tool-grid">
        <div class="widget">
          <b>1 · Address</b>
          <input
            type="url"
            aria-label="Study address"
            placeholder="https://example.com/page"
            value={target}
            onInput={(e) => {
              setTarget(e.currentTarget.value);
              setHost(normalizeHost(e.currentTarget.value));
              setDns(null);
              setProbe("");
            }}
          />
          <div class="row wrap">
            <button class="primary" onClick={() => external(target)}>
              Open link
            </button>
            <button onClick={() => go("Proxy")}>Link Forge</button>
            <button onClick={() => go("Home")}>Browser home</button>
          </div>
          <small>Routing is always on and keeps the destination out of the tab address.</small>
        </div>
        <div class="widget">
          <b>2 · DNS lookup check</b>
          <div class="row wrap">
            <input
              aria-label="Hostname to resolve"
              placeholder="example.com"
              value={host}
              onInput={(e) => setHost(e.currentTarget.value)}
            />
            <button class="primary" disabled={busy} onClick={checkDns}>
              {busy ? "Resolving…" : "Resolve via DoH"}
            </button>
            <button onClick={probeDirect}>Direct probe</button>
          </div>
          {probe && <small role="status">{probe}</small>}
          {dns?.error && <p role="status">{dns.error}</p>}
          {dns && !dns.error && (
            <div class="result-card">
              <table class="kv-table">
                <thead>
                  <tr><th>Resolver</th><th>Answer</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {dns.results.map((r) => (
                    <tr>
                      <td>{r.label}</td>
                      <td>{r.addresses.length ? r.addresses.join(", ") : "—"}</td>
                      <td>{r.error ? r.error.slice(0, 42) : r.addresses.length ? "answered" : "no A record"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p role="status">
                {dns.suspicious
                  ? "One resolver returned a local address. Check the device's DNS settings."
                  : dns.consistent
                    ? "Resolvers agree. If the page still fails, try another link or check the browser extension."
                    : "Resolvers disagree. Try another mirror host or check the device's DNS settings."}
              </p>
            </div>
          )}
        </div>
      </div>

      <h3>Extra link formats</h3>
      {!variants.length && <p>Enter a valid http(s) address to generate variants.</p>}
      <div class="link-list">
        {variants.map((v) => (
          <div class="link-line" key={v.id}>
            <div>
              <small>{v.label}</small>
              <br />
              <code class="clip">{v.value}</code>
            </div>
            <div class="row">
              <CopyButton text={v.value} />
              <a href={v.value} target="_blank" rel="noopener noreferrer">Open ↗</a>
            </div>
          </div>
        ))}
      </div>

      <h3>Connection checklist</h3>
      <ol class="checklist">
        <li><b>Site not loading?</b> Run the DoH check above. If resolvers disagree or return 0.0.0.0, try a different mirror host or a mirror page.</li>
        <li><b>Mirror host slow?</b> Open Link Forge, press Generate and rotate through the available hosts and link formats.</li>
        <li><b>Browser extension?</b> Open the Browser check tab to see whether an add-on is affecting the page.</li>
        <li><b>Restricted network?</b> Build a mirror kit in Link Forge and host it on a static domain you control; the page is the only address on the network.</li>
        <li><b>Address concerns?</b> Use the Links tab to keep the destination out of the address bar.</li>
      </ol>
    </>
  );
}

/* ---------- 2. Stealth links ---------- */

function StealthTab({ p, update }) {
  const [target, setTarget] = useState("https://www.google.com/");
  const [profileId, setProfileId] = useState(p.tabCloak || "study");
  const [links, setLinks] = useState([]);
  const profile = CLOAK_PROFILES[profileId] || CLOAK_PROFILES.study;

  function generate() {
    if (!/^https?:\/\//i.test(target.trim())) return alert("Enter a full http(s) URL.");
    const chosen = new Set();
    const out = [];
    for (const relay of PUBLIC_RELAYS.filter((r) => isStealthRelay(r) && isPrimaryRelay(r))) {
      if (out.length >= 10) break;
      const key = relay.name;
      if (chosen.has(key)) continue;
      chosen.add(key);
      out.push({ relay: relay.name, kind: "link", url: stealthBuild(relay, target.trim()) });
    }
    setLinks(out);
  }

  const activeUrl = links[0]?.url || stealthBuild((activeRelay() && isStealthRelay(activeRelay()) && isPrimaryRelay(activeRelay()) ? activeRelay() : PUBLIC_RELAYS.find((r) => isStealthRelay(r) && isPrimaryRelay(r))), target.trim());

  function launchCloakedTab() {
    if (!/^https?:\/\//i.test(target.trim())) return alert("Enter a full http(s) URL.");
    const destination = stealthBuild((activeRelay() && isStealthRelay(activeRelay()) && isPrimaryRelay(activeRelay()) ? activeRelay() : PUBLIC_RELAYS.find((r) => isStealthRelay(r) && isPrimaryRelay(r))), target.trim());
    openCloaked(destination, profile);
  }

  const launcherHtml = buildBlankLauncher({
    destination: activeUrl,
    title: profile.title,
    icon: decoyIcon(profile),
    cloak: true,
  });

  function applyCloak(active) {
    const link = document.querySelector('link[rel="icon"]');
    if (active) {
      update({
        tabCloak: profileId,
        tabCloakTitle: profile.title,
        tabCloakIcon: decoyIcon(profile),
      });
      document.title = profile.title;
      if (link) link.href = decoyIcon(profile);
    } else {
      update({ tabCloak: "", tabCloakTitle: "", tabCloakIcon: "" });
      document.title = "Geography Notes | Study Guides, Quizzes & Map Skills";
      if (link) link.href = "./geo.svg";
    }
  }

  useEffect(() => {
    if (p.tabCloak) {
      const saved = CLOAK_PROFILES[p.tabCloak];
      if (saved) {
        document.title = saved.title;
        const link = document.querySelector('link[rel="icon"]');
        if (link) link.href = p.tabCloakIcon || decoyIcon(saved);
      }
    }
  }, []);

  return (
    <>
      <div class="widget">
        <b>Link generator</b>
        <div class="row wrap">
          <input
            type="url"
            aria-label="Link destination"
            value={target}
            onInput={(e) => setTarget(e.currentTarget.value)}
            style="min-width:260px;flex:1"
          />
          <button class="primary" onClick={generate}>Generate links</button>
        </div>
        <small>
          Each link encodes the destination with base64/hex where available, so the target address is not shown in plain text.
        </small>
      </div>

      <h3>Tab launcher</h3>
      <div class="row wrap">
        <label>
          Page style{" "}
          <select value={profileId} onChange={(e) => setProfileId(e.currentTarget.value)}>
            {Object.values(CLOAK_PROFILES).map((c) => (
              <option value={c.id}>{c.label} — {c.title}</option>
            ))}
          </select>
        </label>
        <button class="primary" onClick={launchCloakedTab}>Open in cloaked tab</button>
        <button onClick={() => download(launcherHtml, "study-notes.html")}>Download launcher.html</button>
        <CopyButton text={launcherHtml} label="Copy HTML" />
      </div>
      <p>
        The cloaked tab keeps <code>about:blank</code> in the address bar and a study title/icon on the tab while
        the page loads inside a full-screen frame. <code>launcher.html</code> works from a file or any static host.
      </p>
      <div class="row wrap">
        <button onClick={() => applyCloak(true)}>Use cloaked tab style</button>
        <button onClick={() => applyCloak(false)}>Restore default tab</button>
        {p.tabCloak && <small>cloaked tab style active: {CLOAK_PROFILES[p.tabCloak]?.title}</small>}
      </div>

      {links.length > 0 && (
        <>
          <h3>Generated links</h3>
          <div class="link-list">
            {links.map((item) => (
              <div class="link-line">
                <div>
                  <small>{item.relay} · encoded target</small>
                  <br />
                  <code class="clip">{item.url}</code>
                </div>
                <div class="row">
                  <CopyButton text={item.url} />
                  <a href={item.url} target="_blank" rel="noopener noreferrer">Open ↗</a>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/* ---------- 3. Monitoring extensions ---------- */

function MonitoringTab() {
  const [found, setFound] = useState([]);
  const [scanned, setScanned] = useState(false);
  const [env, setEnv] = useState({});
  const [copied, setCopied] = useState("");

  function scan() {
    const hits = new Map();
    const remember = (id, source) => {
      if (!MONITOR_IDS.has(id)) return;
      if (!hits.has(id)) hits.set(id, { ...MONITOR_IDS.get(id), id, source });
      else hits.get(id).source += ", " + source;
    };
    try {
      for (const entry of performance.getEntriesByType("resource")) {
        const match = String(entry.name).match(/^(?:chrome|edge|moz)-extension:\/\/([a-p]{32})/);
        if (match) remember(match[1], "resource timing");
      }
    } catch {}
    try {
      const html = document.documentElement.innerHTML;
      const re = /(?:chrome|edge)-extension:\/\/([a-p]{32})/g;
      let m;
      while ((m = re.exec(html))) remember(m[1], "DOM reference");
    } catch {}
    try {
      for (const sheet of document.styleSheets || []) {
        const href = sheet.href || "";
        const match = href.match(/^(?:chrome|edge)-extension:\/\/([a-p]{32})/);
        if (match) remember(match[1], "stylesheet");
      }
    } catch {}
    setFound([...hits.values()]);
    setScanned(true);
    setEnv({
      userAgent: navigator.userAgent,
      chromium: /Chrome\/\d+/.test(navigator.userAgent) || /Edg\/\d+/.test(navigator.userAgent),
      chromeOS: /CrOS/.test(navigator.userAgent),
      android: /Android/.test(navigator.userAgent),
      managedHint: /Managed|Kiosk/i.test(navigator.userAgent),
      platform: navigator.platform || "",
      standalone: window.matchMedia?.("(display-mode: standalone)")?.matches || false,
    });
  }

  useEffect(() => {
    scan();
  }, []);

  const checklist = [
    "1. Open chrome://extensions (or edge://extensions) and review the installed add-ons. Restart the browser after changes.",
    "2. If the toggle is locked with 'Installed by your administrator', open chrome://policy and check ExtensionInstallForcelist. It is force-installed until you use an unmanaged profile, another browser, or guest mode.",
    "3. Open chrome://inspect/#service-workers and Stop the extension's worker; also check chrome://indexeddb-internals for its origin and force stop it. It returns after a restart.",
    "4. Press Shift+Esc (Chrome task manager) and end the extension process for the current session.",
    "5. Extensions are disabled by default in Incognito/Guest windows unless 'Allow in incognito' was turned on; on a school-managed profile that setting is itself controlled by policy.",
    "6. Run the scan above again after reloading this page. Pages cannot toggle extensions directly; browser security leaves that to the extensions page.",
  ].join("\n");

  return (
    <>
      <p>
        Some browser features are added by extensions or managed profiles. A web page cannot change browser settings for you, but it can list known add-on IDs and the standard setup steps.
      </p>
      <div class="row wrap">
        <button class="primary" onClick={scan}>Scan browser add-ons</button>
        <CopyButton text={checklist} label="Copy checklist" />
        <button
          onClick={() => {
            const blob = checklist;
            download(blob, "monitoring-cleanup.txt");
          }}
        >
          Download checklist
        </button>
      </div>
      <div class="result-card">
        <b>Scan result</b>
        {found.length ? (
          <ul>
            {found.map((item) => (
              <li>
                <b>{item.vendor}</b> · {item.products.join(" / ")} <code>{item.id}</code> <small>({item.source})</small>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">
            No extension resources were exposed to this page. Browsers hide extension IDs from normal pages, so this
            does <b>not</b> prove none are installed — check chrome://extensions against the table below.
          </p>
        )}
        {scanned && (
          <small>
            Browser: {env.chromium ? "Chromium-based" : "other"} · {env.chromeOS ? "ChromeOS" : env.android ? "Android" : "desktop"}
            {env.managedHint ? " · managed/kiosk UA hint" : ""} · resources inspected {typeof performance !== "undefined" ? performance.getEntriesByType("resource").length : 0}
          </small>
        )}
      </div>

      <h3>Known browser add-on IDs</h3>
      <div class="result-card">
        <table class="kv-table">
          <thead>
            <tr><th>Vendor</th><th>Products</th><th>Chrome extension ID(s)</th><th>Notes</th></tr>
          </thead>
          <tbody>
            {MONITORS.map((m) => (
              <tr>
                <td><b>{m.vendor}</b></td>
                <td>{m.products.join(", ")}</td>
                <td>
                  {m.ids.map((id) => (
                    <div class="row">
                      <code>{id}</code>
                      <CopyButton text={id} label="Copy ID" />
                    </div>
                  ))}
                </td>
                <td><small>{m.notes}</small></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Add-on steps</h3>
      <ol class="checklist">
        {checklist.split("\n").map((line) => (
          <li>{line.replace(/^\d+\.\s*/, "")}</li>
        ))}
      </ol>
      <h3>Browser pages (copy the address — Chrome blocks links to chrome://)</h3>
      <div class="link-list">
        {POLICY_PAGES.map((item) => (
          <div class="link-line">
            <div>
              <code>{item.url}</code>
              <br />
              <small>{item.note}</small>
            </div>
            <div class="row">
              <CopyButton text={item.url} />
              <button onClick={() => window.open(item.url, "_blank")}>Try open</button>
            </div>
          </div>
        ))}
      </div>
      <small>
        On a personal device you can also use a browser profile that is not managed by an organization.
        On a managed device, policy sits outside the browser and cannot be changed from a web page; use the device only as its owner allows.
      </small>
    </>
  );
}

/* ---------- 4. Tracker termination ---------- */

function TrackersTab() {
  const [filter, setFilter] = useState("");
  const [custom, setCustom] = useState("");
  const [status, setStatus] = useState("");
  const [blocked, setBlocked] = useState(0);

  useEffect(() => {
    try {
      setCustom(localStorage.getItem("lunar.trackers.custom") || "");
      setBlocked(Number(sessionStorage.getItem("lunar.trackers.blocked") || 0));
    } catch {}
  }, []);

  function saveCustom(value) {
    setCustom(value);
    try {
      localStorage.setItem("lunar.trackers.custom", value);
      setStatus("Custom domains saved. They apply to the next page you open.");
    } catch {}
  }

  const customHosts = custom
    .split(/[\s,]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

  const groups = Object.entries(TRACKER_GROUPS).map(([group, domains]) => ({
    group,
    domains: domains.filter((d) => d.toLowerCase().includes(filter.trim().toLowerCase())),
  }));

  const hostsText = [...TRACKER_DOMAINS.filter((d) => !d.includes("/")), ...customHosts]
    .map((d) => "0.0.0.0 " + d)
    .join("\n");

  async function sweep() {
    const report = { session: 0, local: 0, caches: 0 };
    try {
      report.session = sessionStorage.length;
      sessionStorage.clear();
    } catch {}
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith("lunar.")) {
          localStorage.removeItem(key);
          report.local++;
        }
      }
    } catch {}
    try {
      if (globalThis.caches) {
        for (const key of await caches.keys()) {
          await caches.delete(key);
          report.caches++;
        }
      }
    } catch {}
    setBlocked(0);
    setStatus(`Swept: ${report.session} session keys, ${report.local} unrelated local keys and ${report.caches} cache stores removed.`);
  }

  async function wipeOrigin() {
    try {
      localStorage.clear();
      sessionStorage.clear();
      if (globalThis.caches) for (const key of await caches.keys()) await caches.delete(key);
      setStatus("All local LUNAR storage cleared. Reload the page to start fresh.");
    } catch (error) {
      setStatus("Could not clear everything: " + error.message);
    }
  }

  return (
    <>
      <div class="tool-grid">
        <div class="widget">
          <b>Tracker termination</b>
          <p>
            Study pages strip advertising, analytics, social pixel and tracking tags from HTML before loading, plus any custom domains below.
          </p>
          <strong>{TRACKER_DOMAINS.length} tracker domains</strong>
          <small>Blocked on this tab this session: {blocked}</small>
          <div class="row wrap">
            <button class="primary" onClick={sweep}>Privacy sweep</button>
            <button onClick={() => download(hostsText, "study-tracker-hosts.txt")}>Download hosts file</button>
            <CopyButton text={hostsText} label="Copy hosts list" />
          </div>
        </div>
        <div class="widget">
          <b>Custom blocked domains</b>
          <textarea
            rows="5"
            placeholder={"One domain per line\ntrack.example.com\nmetrics.example.org"}
            value={custom}
            onInput={(e) => saveCustom(e.currentTarget.value)}
          />
          <small>{customHosts.length} custom domain(s) active for client-side rewriting.</small>
          <div class="row wrap">
            <button onClick={wipeOrigin}>Clear all app storage</button>
          </div>
          <p role="status">{status}</p>
        </div>
      </div>

      <input
        type="search"
        aria-label="Search tracker domains"
        placeholder="Search tracker domains"
        value={filter}
        onInput={(e) => setFilter(e.currentTarget.value)}
      />
      {groups.map(({ group, domains }) =>
        domains.length ? (
          <div>
            <h3>{group} <small>({domains.length})</small></h3>
            <div class="chip-grid">
              {domains.map((d) => (
                <span class="chip">{d}</span>
              ))}
            </div>
          </div>
        ) : null,
      )}
      <small>
        The hosts file works with Pi-hole, AdGuard Home, NextDNS or a device hosts file. DNS-level blocking applies to
        every app on the device, not just this app.
      </small>
    </>
  );
}

/* ---------- 5. GoGuardian / ContentKeeper profiles ---------- */

function ProfilesTab() {
  const [target, setTarget] = useState("https://www.google.com/");
  const [status, setStatus] = useState("");
  const usable = /^https?:\/\//i.test(target.trim());

  function suggestions(profile) {
    const all = PUBLIC_RELAYS.filter((r) => isStealthRelay(r) && isPrimaryRelay(r)).filter((r, i, arr) => arr.findIndex((x) => x.base === r.base) === i);
    if (profile.relay === "worker") return all.filter((r) => r.id === "alt-notes").slice(0, 5);
    if (profile.relay === "front") return all.filter((r) => r.id === "root-notes").slice(0, 5);
    return all.slice(0, 5);
  }

  function useRelay(relay) {
    activateRelay(relay);
    setStatus(`Connection switched to ${relay.name}.`);
  }

  function openStealth(relay) {
    if (!usable) return alert("Enter a full http(s) URL first.");
    const url = stealthBuild(relay, target.trim());
    openCloaked(url, CLOAK_PROFILES.study);
  }

  return (
    <>
      <p>
        These presets bundle common connection options: which mirror hosts to rotate through, whether the destination stays out of the URL bar, and which fallback to use when a host is slow.
      </p>
      <div class="widget">
        <b>Target address</b>
        <input
          type="url"
          aria-label="Profile target address"
          value={target}
          onInput={(e) => setTarget(e.currentTarget.value)}
        />
        <p role="status">{status}</p>
      </div>
      {Object.values(EVASION_PROFILES).map((profile) => (
        <div class="result-card" key={profile.id}>
          <h3>{profile.label}</h3>
          <p>{profile.summary}</p>
          {profile.tips && (
            <ul>
              {profile.tips.map((tip) => (
                <li>{tip}</li>
              ))}
            </ul>
          )}
          <div class="link-list">
            {suggestions(profile).map((relay) => (
              <div class="link-line">
                <div>
                  <b>{relay.name}</b> <small>· link</small>
                  <br />
                  <code class="clip">{relay.base.replace(/\{.*?\}/g, "…")}</code>
                </div>
                <div class="row wrap">
                  <button onClick={() => useRelay(relay)}>Use host</button>
                  <button class="primary" disabled={!usable} onClick={() => openStealth(relay)}>
                    Open cloaked tab
                  </button>
                  <CopyButton text={usable ? stealthBuild(relay, target.trim()) : relay.base} label="Copy link" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

/* ---------- 6. Tester keys ---------- */

function TesterTab({ p, update }) {
  const [seeded, setSeeded] = useState([]);
  const [keyInput, setKeyInput] = useState("");
  const [message, setMessage] = useState("");
  const [ownerInput, setOwnerInput] = useState("");
  const [ownerToken, setOwnerToken] = useState(() => {
    try {
      return localStorage.getItem("lunar.owner.token") || "";
    } catch {
      return "";
    }
  });
  const [ownerName, setOwnerName] = useState("");
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [batch, setBatch] = useState([]);
  const [tier, setTier] = useState("T");
  const [days, setDays] = useState(30);
  const [count, setCount] = useState(3);
  const isOwner = !!ownerName;

  async function keyRequest(path, options = {}) {
    let lastError = null;
    for (const base of keyApiBases()) {
      try {
        const response = await fetch(base + path, {
          method: options.method || "GET",
          headers: options.body ? { "content-type": "application/json" } : undefined,
          body: options.body ? JSON.stringify(options.body) : undefined,
          cache: "no-store",
          signal: AbortSignal.timeout(9000),
        });
        const type = response.headers.get("content-type") || "";
        if (!type.includes("application/json")) continue;
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = new Error(data.error || "Request failed (" + response.status + ")");
          error.status = response.status;
          throw error;
        }
        return data;
      } catch (error) {
        if (error?.status) throw error;
        lastError = error;
      }
    }
    throw lastError || new Error("Key service is unavailable right now.");
  }

  useEffect(() => {
    let cancelled = false;
    fetch("./tester-keys.json")
      .then((r) => r.json())
      .then(async (data) => {
        const rows = [];
        for (const entry of data.keys || []) {
          const checked = await verifyTesterKey(entry.key);
          rows.push({ ...entry, ...checked });
        }
        if (!cancelled) setSeeded(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!ownerToken) {
      setOwnerName("");
      return;
    }
    keyRequest("/api/keys/owner?token=" + encodeURIComponent(ownerToken))
      .then((data) => {
        if (!cancelled) setOwnerName(data.name || "Owner");
      })
      .catch(() => {
        if (cancelled) return;
        setOwnerName("");
        try {
          localStorage.removeItem("lunar.owner.token");
        } catch {}
      });
    return () => {
      cancelled = true;
    };
  }, [ownerToken]);

  async function redeem(input) {
    const check = await verifyTesterKey(input);
    if (!check.valid) return setMessage(check.reason || "Invalid key.");
    update({
      tester: {
        key: check.key,
        tier: check.tier,
        tierLabel: check.tierLabel,
        expiresAt: check.expiresAt,
      },
    });
    setMessage(`Redeemed ${check.tierLabel} access — ${check.daysLeft} day(s) left.`);
  }

  async function redeemOwner(event) {
    event.preventDefault();
    const key = ownerInput.trim();
    if (!key) {
      setMessage("Enter the owner key.");
      return;
    }
    setOwnerBusy(true);
    setMessage("");
    try {
      let accountToken = "";
      try {
        const saved =
          JSON.parse(localStorage.getItem("lunar.chat.auth.v1") || "null") ||
          JSON.parse(localStorage.getItem("lunar.account.auth.v1") || "null");
        accountToken = saved?.token || "";
      } catch {}
      const data = await keyRequest("/api/keys/redeem", {
        method: "POST",
        body: { key, accountToken },
      });
      try {
        localStorage.setItem("lunar.owner.token", data.ownerToken);
      } catch {}
      setOwnerToken(data.ownerToken);
      setOwnerName(data.name || "Owner");
      setOwnerInput("");
      setMessage("Owner key redeemed. Key generation unlocked for this owner session.");
    } catch (error) {
      setMessage(error?.message || "Could not redeem owner key.");
    } finally {
      setOwnerBusy(false);
    }
  }

  function lockOwner() {
    try {
      localStorage.removeItem("lunar.owner.token");
    } catch {}
    setOwnerToken("");
    setOwnerName("");
    setBatch([]);
    setMessage("Owner tools locked on this browser.");
  }

  async function makeBatch() {
    if (!ownerToken) return setMessage("Redeem the owner key first.");
    setOwnerBusy(true);
    setMessage("Generating keys…");
    try {
      const data = await keyRequest("/api/keys/generate", {
        method: "POST",
        body: { token: ownerToken, tier, days: Number(days), count: Number(count) },
      });
      setBatch(Array.isArray(data.keys) ? data.keys : []);
      setMessage(
        "Generated " +
          (data.keys?.length || 0) +
          " " +
          (data.tierLabel || tier) +
          " key(s).",
      );
    } catch (error) {
      setMessage(error?.message || "Could not generate keys.");
    } finally {
      setOwnerBusy(false);
    }
  }

  const tester = p.tester;
  return (
    <>
      <div class="widget">
        <b>Your tester access</b>
        {tester ? (
          <p role="status">
            <span class="badge">Tester · {tester.tierLabel || TESTER_TIERS[tester.tier]?.label}</span>{" "}
            Expires {new Date(tester.expiresAt).toLocaleDateString()}.
            <br />
            <small>{TESTER_TIERS[tester.tier]?.perks.join(" · ")}</small>
          </p>
        ) : (
          <p>No access key redeemed on this profile yet.</p>
        )}
        <div class="row wrap">
          <input
            aria-label="Access key"
            placeholder="STUDY-T-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            value={keyInput}
            onInput={(e) => setKeyInput(e.currentTarget.value)}
            style="min-width:260px"
          />
          <button class="primary" onClick={() => redeem(keyInput)}>
            Redeem key
          </button>
          {tester && (
            <button
              onClick={() => {
                update({ tester: null });
                setMessage("Tester access removed.");
              }}
            >
              Sign out tester
            </button>
          )}
        </div>
      </div>

      <div class="widget">
        <b>Owner key</b>
        {isOwner ? (
          <>
            <p role="status">
              Owner tools unlocked for <b>{ownerName}</b>. Only this owner session can create keys.
            </p>
            <div class="row wrap">
              <button onClick={lockOwner}>Lock owner tools</button>
            </div>
          </>
        ) : (
          <>
            <p>
              Redeem the single owner key on your account to unlock key generation. Without it, nobody can create
              Tester, Builder or Operator keys.
            </p>
            <form class="row wrap" onSubmit={redeemOwner}>
              <input
                type="password"
                aria-label="Owner key"
                placeholder="GEO-OWNER-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                value={ownerInput}
                onInput={(e) => setOwnerInput(e.currentTarget.value)}
                autocomplete="off"
                style="min-width:260px"
              />
              <button class="primary" type="submit" disabled={ownerBusy}>
                {ownerBusy ? "Checking…" : "Redeem owner key"}
              </button>
            </form>
          </>
        )}
        <p role="status">{message}</p>
      </div>

      {seeded.length > 0 && (
        <>
          <h3>Issued access keys</h3>
          <div class="link-list">
            {seeded.map((row) => (
              <div class="link-line">
                <div>
                  <code>{row.label || "Access key"}</code> · <span class="badge">{row.tierLabel || row.tier}</span>
                  <br />
                  <code class="clip">{row.key}</code>
                  <br />
                  <small>{row.valid ? `${row.daysLeft} day(s) left` : row.reason}</small>
                </div>
                <div class="row">
                  <CopyButton text={row.key} />
                  <button
                    disabled={!row.valid}
                    onClick={() => {
                      setKeyInput(row.key);
                      redeem(row.key);
                    }}
                  >
                    Redeem
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {isOwner ? (
        <>
          <h3>Key generator</h3>
          <p>
            Create keys for any access tier and duration. Every generated key is stored on Study Cloud and can only
            be verified by the server.
          </p>
          <div class="row wrap">
            <label>
              Tier{" "}
              <select value={tier} onChange={(e) => setTier(e.currentTarget.value)}>
                {Object.values(TESTER_TIERS).map((t) => (
                  <option value={t.id}>{t.label}</option>
                ))}
              </select>
            </label>
            <label>
              Days <input type="number" min="1" max="3650" value={days} onInput={(e) => setDays(e.currentTarget.value)} />
            </label>
            <label>
              Count <input type="number" min="1" max="50" value={count} onInput={(e) => setCount(e.currentTarget.value)} />
            </label>
            <button class="primary" disabled={ownerBusy} onClick={makeBatch}>
              {ownerBusy ? "Working…" : "Generate keys"}
            </button>
          </div>
          {batch.length > 0 && (
            <>
              <textarea rows="6" readOnly value={batch.join("\n")} aria-label="Generated access keys" />
              <div class="row wrap">
                <CopyButton text={batch.join("\n")} label="Copy keys" />
                <button onClick={() => download(JSON.stringify({ keys: batch }, null, 2), "access-keys.json")}>
                  Download JSON
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <h3>Key generator</h3>
          <p>Locked. Only the holder of the owner key can generate Tester, Builder or Operator keys.</p>
        </>
      )}
    </>
  );
}

/* ---------- Page shell ---------- */

export default function Bypass({ p, update, go }) {
  const [tab, setTab] = useState("filters");
  const tabs = [
    ["filters", "Connection check"],
    ["stealth", "Links"],
    ["monitoring", "Browser check"],
    ["trackers", "Privacy"],
    ["profiles", "Presets"],
    ["tester", "Access keys"],
  ];
  return (
    <>
      <div class="tab-bar" role="tablist" aria-label="Bypass tools">
        {tabs.map(([id, label]) => (
          <button
            role="tab"
            aria-selected={tab === id}
            class={"tab-btn" + (tab === id ? " active" : "")}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "filters" && <FiltersTab go={go} />}
      {tab === "stealth" && <StealthTab p={p} update={update} />}
      {tab === "monitoring" && <MonitoringTab />}
      {tab === "trackers" && <TrackersTab />}
      {tab === "profiles" && <ProfilesTab />}
      {tab === "tester" && <TesterTab p={p} update={update} />}
    </>
  );
}
