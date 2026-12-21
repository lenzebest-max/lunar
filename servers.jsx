import { h, Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { I, external } from "./main";
import { PUBLIC_RELAYS, activateRelay, activeRelay, isStealthRelay } from "./net.mjs";
import config from "./mirror.config.json";

const REGISTRY = String(config.relay || "").replace(/\/+$/, "");
const LOCAL_KEY = "lunar.servers.local.v1";
const KINDS = [
  ["all", "All"],
  ["relay", "Study links"],
  ["mirror", "Mirrors"],
  ["room", "Rooms"],
  ["game", "Game servers"],
];

function loadLocal() {
  try {
    const list = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveLocal(list) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {}
}

function healthUrl(server) {
  if (server.health) return server.health;
  const raw = String(server.url || "");
  if (!raw) return "";
  try {
    if (raw.includes("{")) {
      const origin = new URL(raw.slice(0, raw.indexOf("{"))).origin + "/";
      return origin;
    }
    return raw;
  } catch {
    return "";
  }
}

async function checkServer(server, timeout = 7000) {
  const url = healthUrl(server);
  if (!url) return { state: "unknown", ms: 0 };
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    await fetch(url + (url.includes("?") ? "&" : "?") + "lunar-health=" + Date.now(), {
      mode: "no-cors",
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
    });
    return { state: "online", ms: Math.round(performance.now() - started) };
  } catch (error) {
    return {
      state: error?.name === "AbortError" ? "offline" : "blocked",
      ms: Math.round(performance.now() - started),
    };
  } finally {
    clearTimeout(timer);
  }
}

export default function Servers({ go, p }) {
  const [seeds, setSeeds] = useState([]);
  const [remote, setRemote] = useState([]);
  const [local, setLocal] = useState(loadLocal);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [health, setHealth] = useState({});
  const [checking, setChecking] = useState(false);
  const [form, setForm] = useState({
    name: "",
    kind: "relay",
    url: "",
    region: "Global",
    description: "",
    owner: "",
    tags: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState("");

  async function refreshRegistry() {
    try {
      const response = await fetch(REGISTRY + "/api/servers", { cache: "no-store" });
      if (!response.ok) throw new Error("Registry HTTP " + response.status);
      const data = await response.json();
      setRemote(Array.isArray(data.servers) ? data.servers : []);
    } catch (error) {
      setNotice("Public registry unavailable right now (" + error.message + "). Showing built-in servers and this device's saves.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("./servers.json")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setSeeds(Array.isArray(data.servers) ? data.servers : []);
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    refreshRegistry();
    return () => {
      cancelled = true;
    };
  }, []);

  const servers = useMemo(() => {
    const map = new Map();
    const add = (server) => {
      const key = String(server.url || "").replace(/\/+$/, "").toLowerCase();
      if (!key) return;
      const existing = map.get(key);
      if (existing) {
        map.set(key, { ...existing, ...server, official: existing.official || server.official, local: existing.local || server.local });
      } else map.set(key, server);
    };
    for (const s of seeds) add({ ...s, official: s.official !== false && s.owner === "LUNAR" });
    for (const s of remote) add({ ...s, community: true });
    for (const s of local) add({ ...s, local: true });
    return [...map.values()].sort((a, b) => Number(!!b.official) - Number(!!a.official) || a.name.localeCompare(b.name));
  }, [seeds, remote, local]);

  const visible = servers.filter((server) => {
    if (filter !== "all" && server.kind !== filter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [server.name, server.description || "", server.region || "", server.owner || "", ...(server.tags || [])]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  async function checkAll() {
    if (checking) return;
    setChecking(true);
    const list = visible.slice();
    let index = 0;
    const workers = Array.from({ length: Math.min(6, list.length) }, async () => {
      while (index < list.length) {
        const server = list[index++];
        setHealth((prev) => ({ ...prev, [server.id]: { state: "checking" } }));
        const result = await checkServer(server);
        setHealth((prev) => ({ ...prev, [server.id]: result }));
      }
    });
    await Promise.all(workers);
    setChecking(false);
  }

  async function checkOne(server) {
    setHealth((prev) => ({ ...prev, [server.id]: { state: "checking" } }));
    const result = await checkServer(server);
    setHealth((prev) => ({ ...prev, [server.id]: result }));
  }

  function connect(server) {
    if (server.kind === "relay") {
      const known = PUBLIC_RELAYS.filter(isStealthRelay).find((r) => r.base === server.url);
      const relay = known || {
        id: "community-" + server.id,
        name: server.name,
        base: server.url,
        kind: server.relayKind || "rewrite",
      };
      activateRelay(relay);
      setNotice(`Active connection: ${server.name}. Opening the browser home.`);
      go("Home");
    } else {
      external(server.url);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setFormMsg("");
    const entry = {
      name: form.name.trim(),
      kind: form.kind,
      url: form.url.trim(),
      region: form.region.trim() || "Global",
      description: form.description.trim(),
      owner: form.owner.trim() || "community",
      tags: form.tags
        .split(/[,\s]+/)
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 6),
    };
    if (entry.name.length < 2) return setFormMsg("Add a name.");
    if (!/^https?:\/\/[^\s]+$/i.test(entry.url)) return setFormMsg("URL must start with http:// or https://.");
    if (!entry.description) return setFormMsg("Add a short description.");
    setSubmitting(true);
    try {
      const response = await fetch(REGISTRY + "/api/servers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(entry),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "HTTP " + response.status);
      setRemote((list) => [{ ...data.server, community: true }, ...list]);
      setFormMsg("Published to the public community directory.");
      setForm({ name: "", kind: "relay", url: "", region: "Global", description: "", owner: "", tags: "" });
    } catch (error) {
      const saved = { ...entry, id: "local-" + Date.now().toString(36), local: true, createdAt: new Date().toISOString() };
      const next = [saved, ...local];
      setLocal(next);
      saveLocal(next);
      setFormMsg(
        `Could not reach the public registry (${error.message}). Saved on this device instead — you can share it once the registry is reachable.`,
      );
    } finally {
      setSubmitting(false);
    }
  }

  function removeLocal(id) {
    const next = local.filter((s) => s.id !== id);
    setLocal(next);
    saveLocal(next);
  }

  const stateLabel = (state) => {
    if (!state) return "";
    if (state.state === "checking") return "Checking…";
    if (state.state === "online") return `Online · ${state.ms} ms`;
    if (state.state === "offline") return "No response";
    if (state.state === "blocked") return "Blocked by browser/CORS";
    return state.state;
  };

  return (
    <>
      <p>
        Community shared resources: study links, site mirrors, game servers and chat rooms. Entries in the
        public directory are visible to every visitor; local entries stay on this device.
      </p>
      <div class="row wrap">
        {KINDS.map(([id, label]) => (
          <button class={"tab-btn" + (filter === id ? " active" : "")} aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
        <input
          type="search"
          aria-label="Search community servers"
          placeholder="Search name, region, tag"
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
          style="min-width:220px;flex:1"
        />
        <button class="primary" disabled={checking} onClick={checkAll}>
          {checking ? "Checking…" : "Check all"}
        </button>
        <button onClick={refreshRegistry}>Refresh directory</button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {activeRelay() && (
        <small>
          Active connection: <b>{activeRelay().name}</b>
        </small>
      )}
      {loading && <p>Loading servers…</p>}
      {!loading && !visible.length && <p>No servers match that filter yet. Add the first one below.</p>}

      <div class="server-list">
        {visible.map((server) => {
          const healthState = health[server.id];
          return (
            <div class="server-card" key={server.id}>
              <div class="server-head">
                <div>
                  <b>{server.name}</b>{" "}
                  {server.official && <span class="badge">Official</span>}{" "}
                  {server.local && <span class="badge">This device</span>}{" "}
                  {server.community && <span class="badge">Community</span>}{" "}
                  <span class="badge">{server.kind === "relay" ? "study link" : server.kind}</span>
                </div>
                <small>{server.region || "Global"}</small>
              </div>
              <p>{server.description}</p>
              <code class="clip">{server.url}</code>
              <div class="row wrap">
                {(server.tags || []).map((tag) => (
                  <span class="chip">#{tag}</span>
                ))}
                {server.owner && <small>by {server.owner}</small>}
                {healthState && <small role="status">{stateLabel(healthState)}</small>}
              </div>
              <div class="row wrap">
                <button class="primary" onClick={() => connect(server)}>
                  {server.kind === "relay" ? "Use as active connection" : "Open"}
                </button>
                <button onClick={() => checkOne(server)}>Check health</button>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(server.url);
                      setNotice("Copied " + server.name + " URL.");
                    } catch {}
                  }}
                >
                  Copy URL
                </button>
                {server.local && <button onClick={() => removeLocal(server.id)}>Remove</button>}
              </div>
            </div>
          );
        })}
      </div>

      <h3>Add a public community server</h3>
      <form class="server-form" onSubmit={submit}>
        <div class="row wrap">
          <label>
            Name
            <input required maxLength={40} value={form.name} onInput={(e) => setForm({ ...form, name: e.currentTarget.value })} />
          </label>
          <label>
            Kind
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.currentTarget.value })}>
              <option value="relay">Study link</option>
              <option value="mirror">Mirror</option>
              <option value="room">Public room</option>
              <option value="game">Game server</option>
            </select>
          </label>
          <label>
            Region
            <input maxLength={24} value={form.region} onInput={(e) => setForm({ ...form, region: e.currentTarget.value })} />
          </label>
        </div>
        <label>
          URL
          <input
            required
            type="url"
            maxLength={300}
            placeholder="https://study.example.com/assets/app.js?b64={b64}  (or a room / server address)"
            value={form.url}
            onInput={(e) => setForm({ ...form, url: e.currentTarget.value })}
          />
        </label>
        <label>
          Description
          <input
            required
            maxLength={180}
            placeholder="What is it for and how should people use it?"
            value={form.description}
            onInput={(e) => setForm({ ...form, description: e.currentTarget.value })}
          />
        </label>
        <div class="row wrap">
          <label>
            Owner / nickname
            <input maxLength={40} value={form.owner} onInput={(e) => setForm({ ...form, owner: e.currentTarget.value })} />
          </label>
          <label>
            Tags
            <input maxLength={80} placeholder="cloudflare, classroom" value={form.tags} onInput={(e) => setForm({ ...form, tags: e.currentTarget.value })} />
          </label>
        </div>
        <div class="row wrap">
          <button class="primary" disabled={submitting}>{submitting ? "Publishing…" : "Publish to directory"}</button>
          <small>
            Public entries must be reachable on the public internet. Never post private addresses, tokens or personal
            information. Study link entries can use <code>{"{url}"}</code>, <code>{"{b64}"}</code> or <code>{"{hex}"}</code>{" "}
            placeholders.
          </small>
        </div>
        {formMsg && <p role="status">{formMsg}</p>}
      </form>
    </>
  );
}
