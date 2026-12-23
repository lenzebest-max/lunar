import { h } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { download, safe } from "./main";
import {
  activateRelay,
  defaultBaseLines,
  isStealthRelay,
  defaultRelays,
  farmRelays,
  forgeCandidates,
  isPrimaryRelay,
  isCleanOrigin,
  onChange as onNetChange,
  parseBases,
  probeCandidate,
  status,
} from "./net.mjs";
import {
  S3_KEYS,
  buildMirrorKit,
  cdnMirrorVariants,
  kitLinks,
  listCloakProfiles,
} from "./mirrors.mjs";

const STORE = "lunar.forge.v1";

function currentRoot() {
  try {
    return new URL("./", location.href).href;
  } catch {
    return "https://lenzebest-max.github.io/lunar/";
  }
}

function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORE) || "{}");
  } catch {
    return {};
  }
}

function saveSettings(value) {
  try {
    localStorage.setItem(STORE, JSON.stringify(value));
  } catch {}
}

function normalizeTarget(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return safe(value) || "";
  // Bare domain such as "wikipedia.org" or "poki.com/games"
  if (/^[^\s/]+\.[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i.test(value))
    return safe("https://" + value) || "";
  // Anything else (spaces, no domain) becomes a web search target.
  return safe("https://duckduckgo.com/?q=" + encodeURIComponent(value)) || "";
}

function initialTarget(saved) {
  const value = String(saved.target || "").trim();
  // Older builds defaulted to the documentation placeholder; replace it with a
  // real site so the first generated proxy visibly loads something useful.
  if (!value || /^https?:\/\/(www\.)?example\.(com|org)\/?$/i.test(value))
    return "https://www.wikipedia.org/";
  return value;
}

export default function Forge({ go, recheck }) {
  let [saved] = useState(readSettings),
    [target, setTarget] = useState(() => initialTarget(saved)),
    [bases, setBases] = useState(() => {
      let pick = (list) =>
        list.filter(
          (relay) =>
            isStealthRelay(relay) &&
            (isPrimaryRelay(relay) ||
              /^(c-|farm-|community-)/.test(String(relay.id || ""))),
        );
      let current = pick(status().relays);
      return (current.length ? current : pick(defaultRelays()))
        .map((relay) => relay.base)
        .join("\n");
    }),
    [farm, setFarm] = useState(saved.farm || ""),
    [prefix, setPrefix] = useState(saved.prefix || "r"),
    [count, setCount] = useState(saved.count || 24),
    [padding, setPadding] = useState(saved.padding || 2),
    [random, setRandom] = useState(!!saved.random),
    [mirrorBases, setMirrorBases] = useState(
      () =>
        saved.mirrorBases || currentRoot(),
    ),
    [mirrorProfile, setMirrorProfile] = useState(saved.mirrorProfile || "study"),
    [mirrorBucket, setMirrorBucket] = useState(saved.mirrorBucket || ""),
    [mirrorRegion, setMirrorRegion] = useState(saved.mirrorRegion || "us-east-1"),
    [mirrorRepo, setMirrorRepo] = useState(
      saved.mirrorRepo || "lenzebest-max/lunar",
    ),
    [mirrorRef, setMirrorRef] = useState(saved.mirrorRef || "main"),
    [mirrorLinks, setMirrorLinks] = useState(""),
    [mirrorMessage, setMirrorMessage] = useState(""),
    [generating, setGenerating] = useState(false),
    [batchRunning, setBatchRunning] = useState(false),
    [batch, setBatch] = useState([]),
    [progress, setProgress] = useState({ done: 0, total: 0 }),
    [current, setCurrent] = useState(null),
    [result, setResult] = useState(null),
    [message, setMessage] = useState(""),
    [net, setNet] = useState(() => status()),
    busy = useRef(false),
    batchBusy = useRef(false),
    cursor = useRef(0);
  let relayCount = parseBases(bases).length,
    percent = progress.total
      ? Math.round((progress.done / progress.total) * 100)
      : 0;

  useEffect(() => onNetChange(setNet), []);
  useEffect(() => {
    saveSettings({
      target,
      farm,
      prefix,
      count,
      padding,
      random,
      mirrorBases,
      mirrorProfile,
      mirrorBucket,
      mirrorRegion,
      mirrorRepo,
      mirrorRef,
    });
  }, [
    target,
    farm,
    prefix,
    count,
    padding,
    random,
    mirrorBases,
    mirrorProfile,
    mirrorBucket,
    mirrorRegion,
    mirrorRepo,
    mirrorRef,
  ]);

  function generationRelays() {
    let defaults = defaultRelays(),
      byBase = new Map(defaults.map((relay) => [relay.base, relay])),
      order = new Map(defaults.map((relay, index) => [relay.base, index])),
      parsed = parseBases(bases);
    if (!parsed.length) parsed = defaults;
    const here = (() => {
      try {
        return new URL(String(location.origin)).origin;
      } catch {
        return "";
      }
    })();
    const originOf = (relay) => {
      try {
        return new URL(String(relay.base).replace(/\{[^}]+\}/g, "x")).origin;
      } catch {
        return "";
      }
    };
    return parsed
      .map((relay) => byBase.get(relay.base) || relay)
      .filter(
        (relay) =>
          isStealthRelay(relay) &&
          (isPrimaryRelay(relay) ||
            /^(c-|farm-|community-)/.test(String(relay.id || ""))) &&
          (relay.kind === "rewrite" ||
            relay.kind === "reader" ||
            relay.kind === "cors"),
      )
      .sort(
        (a, b) =>
          // The host that just loaded the app is the one guaranteed reachable
          // right now, so always try it first.
          Number(originOf(b) === here) - Number(originOf(a) === here) ||
          Number(!isPrimaryRelay(a)) - Number(!isPrimaryRelay(b)) ||
          (a.id === "root-notes" ? -1 : 0) - (b.id === "root-notes" ? -1 : 0) ||
          (a.kind === "rewrite" ? 0 : 1) - (b.kind === "rewrite" ? 0 : 1) ||
          (order.get(a.base) ?? 9999) - (order.get(b.base) ?? 9999),
      );
  }

  function activateGenerated(candidate, probed) {
    let source = generationRelays().find(
      (relay) => relay.base === candidate.base,
    ) || {
      name: candidate.relay,
      base: candidate.base,
      kind: candidate.kind,
      json: candidate.json,
    };
    let active = activateRelay({
      ...source,
      ms: probed?.ms || 0,
      fresh: true,
    });
    return active?.name || candidate.relay;
  }

  // Probes the built-in pool in parallel and returns a full set of working
  // proxies (default 32), fastest first. Each link is usable for any site.
  async function generateMany(goal = 32) {
    if (batchBusy.current || busy.current || generating) return;
    let destination = normalizeTarget(target);
    if (!destination) {
      setMessage("Enter a website, domain or search term first.");
      return;
    }
    if (destination !== String(target).trim()) setTarget(destination);
    let list = forgeCandidates({
      relays: generationRelays(),
      target: destination,
      limit: 400,
    });
    if (!list.length) {
      setMessage("Add at least one host in Advanced.");
      return;
    }
    batchBusy.current = true;
    setBatchRunning(true);
    setGenerating(true);
    setResult(null);
    setCurrent(null);
    setBatch([]);
    let total = list.length,
      done = 0,
      next = 0,
      found = [],
      seenRelay = new Set();
    setProgress({ done: 0, total });
    setMessage("Checking up to " + total + " link candidates for " + goal + " working links…");
    async function worker() {
      while (next < total && found.length < goal) {
        let index = next++;
        let candidate = list[index];
        let key = candidate.url || candidate.base;
        if (seenRelay.has(key)) continue;
        seenRelay.add(key);
        setCurrent({ name: candidate.relay, url: candidate.url });
        let probed = await probeCandidate(candidate, { timeout: 6000 });
        done++;
        setProgress({ done, total });
        if (probed.ok) found.push({ candidate, probed });
        if (found.length >= goal) break;
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(10, total) }, () => worker()),
    );
    const hostOf = (item) => {
      try {
        return new URL(item.candidate.url).hostname;
      } catch {
        return "";
      }
    };
    const cleanRank = (item) => {
      try {
        return isCleanOrigin(new URL(item.candidate.url).origin) ||
          /^https:\/\/(?:geography-notes\.top|study-notes-portal\.wisp-server-workers\.workers\.dev)\//.test(item.candidate.url)
          ? 0
          : 1;
      } catch {
        return 1;
      }
    };
    const sorted = found.sort(
      (a, b) => cleanRank(a) - cleanRank(b) || (a.probed.ms || 99999) - (b.probed.ms || 99999),
    );
    // One verified link per distinct hostname first so a batch of 32 spans as
    // many unrelated pages.dev / workers.dev hosts as possible, then fill the
    // rest with the fastest remaining links.
    const firstPerHost = [];
    const seenHosts = new Set();
    const extras = [];
    for (const item of sorted) {
      const host = hostOf(item);
      if (!seenHosts.has(host)) {
        seenHosts.add(host);
        firstPerHost.push(item);
      } else {
        extras.push(item);
      }
    }
    let verified = [...firstPerHost, ...extras]
      .slice(0, goal)
      .map(({ candidate, probed }) => ({
        name: candidate.relay,
        relayId: candidate.relayId,
        base: candidate.base,
        kind: candidate.kind,
        json: candidate.json,
        url: candidate.url,
        target: destination,
        ms: probed.ms || 0,
      }));
    setCurrent(null);
    setGenerating(false);
    setBatchRunning(false);
    batchBusy.current = false;
    if (!verified.length) {
      setMessage(
        "No connection responded for that target. Check the URL or add a custom host in Advanced.",
      );
      return;
    }
    setBatch(verified);
    let top = verified[0];
    let activeName = activateGenerated(
      { relay: top.name, relayId: top.relayId, base: top.base, kind: top.kind, json: top.json },
      { ms: top.ms },
    );
    setResult({
      url: top.url,
      name: top.name,
      target: destination,
      ms: top.ms,
      active: activeName,
    });
    setProgress({ done: goal, total: verified.length });
    setMessage(
      "Ready — " +
        verified.length +
        " working links generated and verified. Fastest: " +
        top.name +
        (top.ms ? " — " + top.ms + " ms" : "") +
        " — active for all links.",
    );
  }

  function useBatchProxy(item) {
    let activeName = activateGenerated(
      { relay: item.name, relayId: item.relayId, base: item.base, kind: item.kind, json: item.json },
      { ms: item.ms },
    );
    setResult({
      url: item.url,
      name: item.name,
      target: item.target,
      ms: item.ms,
      active: activeName,
    });
    setMessage(
      "Link ready — " +
        item.name +
        (item.ms ? " — " + item.ms + " ms" : "") +
        " — active for all links.",
    );
  }

  // Generate exactly one proxy at a time. Candidates are probed sequentially,
  // and each press continues where the last one stopped so every press rotates
  // to the next verified working proxy.
  async function generateOne() {
    if (busy.current || generating) return;
    let destination = normalizeTarget(target);
    if (!destination) {
      setMessage("Enter a website, domain or search term first.");
      return;
    }
    if (destination !== String(target).trim()) setTarget(destination);
    let list = forgeCandidates({
      relays: generationRelays(),
      target: destination,
      limit: 100,
    });
    if (!list.length) {
      setMessage("Add at least one host in Advanced.");
      return;
    }
    busy.current = true;
    setGenerating(true);
    setResult(null);
    setCurrent(null);
    let total = list.length,
      start = cursor.current % total,
      found = null;
    setProgress({ done: 0, total });
    for (let step = 0; step < total; step++) {
      let at = (start + step) % total,
        candidate = list[at];
      setCurrent({ name: candidate.relay, url: candidate.url });
      setProgress({ done: step, total });
      setMessage("Testing link " + (step + 1) + " of " + total + "…");
      let probed = await probeCandidate(candidate, { timeout: 3800 });
      if (probed.ok) {
        cursor.current = at + 1;
        found = { candidate, probed };
        setProgress({ done: step + 1, total });
        break;
      }
    }
    if (!found) {
      setCurrent(null);
      setGenerating(false);
      busy.current = false;
      setMessage(
        "No connection responded. Check the target URL or add a custom host in Advanced.",
      );
      return;
    }
    let { candidate, probed } = found,
      source = generationRelays().find(
        (relay) => relay.base === candidate.base,
      ) || {
        name: candidate.relay,
        base: candidate.base,
        kind: candidate.kind,
        json: candidate.json,
      },
      active = activateRelay({
        ...source,
        ms: probed.ms || 0,
        fresh: true,
      });
    setCurrent(null);
    setResult({
      url: candidate.url,
      name: candidate.relay,
      target: destination,
      ms: probed.ms || 0,
      active: active?.name || candidate.relay,
    });
    setMessage(
      "Link ready · " +
        candidate.relay +
        (probed.ms ? " · " + probed.ms + " ms" : "") +
        " · active for all links.",
    );
    setGenerating(false);
    busy.current = false;
  }

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied " + label + ".");
    } catch {
      setMessage("Clipboard is unavailable in this browser.");
    }
  }

  function downloadBatch() {
    if (!batch.length) {
      setMessage("Generate a batch of working links first.");
      return;
    }
    let lines = batch.map((item) => item.url);
    download(lines.join("\n") + "\n", "lunar-working-links.txt");
    setMessage(
      "Downloaded lunar-working-links.txt with " +
        lines.length +
        " verified links for " +
        batch[0]?.target,
    );
  }

  function addFarm() {
    let generated = farmRelays({
      base: farm,
      prefix,
      count,
      padding,
      token: random,
    });
    if (!generated.length) {
      setMessage("Enter a wildcard host such as host.example.com.");
      return;
    }
    let lines = bases
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    let next = [...new Set([...lines, ...generated.map((relay) => relay.base)])];
    setBases(next.join("\n"));
    setMessage(
      "Added " +
        generated.length +
        " hosts. Point wildcard DNS at the host before generating.",
    );
  }

  function generateMirrorLinks() {
    let lines = [],
      seen = new Set(),
      add = (url) => {
        if (seen.has(url)) return;
        seen.add(url);
        lines.push(url);
      };
    if (mirrorBucket.trim())
      for (let item of kitLinks({
        bucket: mirrorBucket.trim(),
        region: mirrorRegion.trim() || "us-east-1",
        keys: S3_KEYS,
      }))
        add(item.url);
    if (mirrorRepo.trim())
      for (let file of ["index.html", "index.svg", "logo.svg", "sw.js", "math.html"])
        for (let item of cdnMirrorVariants({
          repo: mirrorRepo.trim(),
          ref: mirrorRef.trim() || "main",
          file,
        }))
          add(item.url);
    if (!lines.length) {
      setMirrorLinks("");
      setMirrorMessage("Enter a valid S3 bucket name or owner/repo to list links.");
      return;
    }
    setMirrorLinks(lines.join("\n"));
    setMirrorMessage("Generated " + lines.length + " mirror links.");
  }

  function downloadKitFile(name) {
    let kit = buildMirrorKit({ mirrors: mirrorBases, profile: mirrorProfile });
    if (!kit.files[name]) {
      setMirrorMessage("Add at least one valid mirror base first.");
      return;
    }
    download(kit.files[name], name);
    setMirrorMessage(
      "Downloaded " + name + " · page style: " + kit.profile + ".",
    );
  }

  function exportPool() {
    let relays = status().relays.map((relay) => ({
      name: relay.name,
      base: relay.base,
      kind: relay.kind,
      ...(relay.avgMs ? { lastMs: relay.avgMs } : {}),
      ...(relay.json ? { json: relay.json } : {}),
    }));
    download(
      JSON.stringify(
        { version: 2, updated: new Date().toISOString(), relays },
        null,
        2,
      ),
      "lunar-hosts.json",
    );
    setMessage("Exported " + relays.length + " saved hosts.");
  }

  return (
    <div class="forge forge-simple">
      <div class="summary">
        {net.relays.filter(isStealthRelay).length} hosts ready / {net.active?.name || "Lunar CDN"} /
        Links always on
      </div>
      <div class="row wrap forge-badges" aria-label="Link features">
        <span class="badge strong">100% free</span>
        <span class="badge">No API key</span>
        <span class="badge">No signup</span>
        <span class="badge">Verified working only</span>
      </div>

      <div class="link-generator">
        <label class="link-target">
          Website or game URL to open through the link
          <input
            aria-label="Target URL"
            value={target}
            onInput={(event) => setTarget(event.target.value)}
            placeholder="wikipedia.org, https://poki.com or any search"
            spellcheck={false}
          />
          <small class="forge-target-hint">
            The generated link opens <b>this exact address</b>. Change it to the
            page or game you want before pressing Generate.
          </small>
        </label>
        <button
          type="button"
          class="generate-btn primary"
          onClick={generateOne}
          disabled={generating}
        >
          {generating ? "Generating…" : "Generate"}
        </button>
        <button
          type="button"
          class="generate-btn"
          onClick={() => generateMany(32)}
          disabled={generating || batchRunning}
        >
          {batchRunning ? "Checking links…" : "Generate 32 working links"}
        </button>
        {batch.length > 0 && (
          <button
            type="button"
            class="generate-btn"
            onClick={downloadBatch}
            title="Download every verified link as a plain text file"
          >
            Download links .txt
          </button>
        )}
        <div
          class="link-progress"
          role="progressbar"
          aria-label="Link generation progress"
          aria-valuemin="0"
          aria-valuemax={progress.total || 100}
          aria-valuenow={progress.total ? progress.done : 0}
        >
          <i
            style={{
              width:
                (generating ? Math.max(8, percent) : result ? 100 : percent) +
                "%",
            }}
          />
        </div>
        <div class="link-bar" aria-live="polite">
          <span
            class={
              "route-dot " +
              (generating ? "busy" : result ? "ok" : "idle")
            }
          />
          <code>
            {current
              ? "Testing " +
                current.name +
                " · " +
                Math.min(progress.done + 1, progress.total) +
                "/" +
                progress.total
              : result
                ? result.url
                : "Press Generate to create one working link."}
          </code>
        </div>
      </div>

      {result && (
        <div class="link-result">
          <div class="link-result-head">
            <b>{result.name}</b>
            <span class="link-speed">
              {result.ms ? result.ms + " ms" : "working"} · active
            </span>
          </div>
          <div class="link-url-bar">
            <span class="route-dot ok" />
            <input
              aria-label="Generated link"
              readOnly
              value={result.url}
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
          <small class="link-target-note">
            This link opens <b>{result.target}</b> through {result.name} — it is
            not a home page. To open a different site or game, change the
            URL field above and press Generate again. Every link, game and page
            now routes through this link.
          </small>
          <div class="row wrap">
            <button
              type="button"
              class="primary"
              onClick={() =>
                window.open(result.url, "_blank", "noopener,noreferrer")
              }
            >
              Open link ↗
            </button>
            <button type="button" onClick={() => copy(result.url, "link")}>
              Copy link
            </button>
            <button
              type="button"
              onClick={() => {
                window.__lunarOpenBrowser?.();
                go?.("Home");
              }}
            >
              Open browser
            </button>
          </div>
        </div>
      )}

      {batch.length > 0 && (
        <div class="link-result link-batch">
          <div class="link-result-head">
            <b>{batch.length} verified links ready</b>
            <span class="link-speed">fastest first — every link opens {batch[0]?.target}</span>
          </div>
          <small class="link-target-note">
            These links are for the target URL above. To open a different site
            or game, edit the URL field and press Generate again.
          </small>
          <div class="row wrap">
            <button type="button" class="primary" onClick={downloadBatch}>
              Download all .txt
            </button>
            <button
              type="button"
              onClick={() =>
                copy(batch.map((item) => item.url).join("\n"), "all links")
              }
            >
              Copy all links
            </button>
          </div>
          {batch.map((item, index) => (
            <div class="link-url-bar" key={item.url + index}>
              <span class="route-dot ok" />
              <input
                aria-label={"Generated link " + (index + 1)}
                readOnly
                value={item.url}
                onFocus={(event) => event.currentTarget.select()}
              />
              <button type="button" onClick={() => useBatchProxy(item)}>
                {result?.url === item.url ? "In use" : "Use"}
              </button>
              <button type="button" onClick={() => copy(item.url, "link " + (index + 1))}>
                Copy
              </button>
              <button
                type="button"
                onClick={() => window.open(item.url, "_blank", "noopener,noreferrer")}
              >
                Open ↗
              </button>
            </div>
          ))}
        </div>
      )}

      <p class="forge-status" role="status">
        {message}
        {generating
          ? " · " + progress.done + "/" + progress.total + " tested"
          : ""}
      </p>

      <details class="forge-advanced">
        <summary>Advanced - custom hosts &amp; host setup</summary>
        <div class="forge-grid">
          <label class="forge-wide">
            Mirror host bases · one per line
            <textarea
              aria-label="Mirror host bases"
              rows="6"
              value={bases}
              onInput={(event) => setBases(event.target.value)}
              spellcheck={false}
              placeholder={
                "https://host.example.com/assets/app.js?url={url}\nhttps://r01.host.example.com/{raw}"
              }
            />
            <small>{relayCount} unique hosts</small>
          </label>
        </div>
        <div class="row wrap">
          <button
            type="button"
            onClick={() => {
              setBases(defaultBaseLines().join("\n"));
              setMessage("Restored the built-in host list.");
            }}
          >
            Built-in list
          </button>
          <button
            type="button"
            onClick={() => {
              setBases("");
              setResult(null);
              setMessage("");
            }}
          >
            Clear
          </button>
          <button type="button" onClick={() => copy(bases, "hosts")}>
            Copy hosts
          </button>
          <button type="button" onClick={exportPool}>
            Export saved hosts
          </button>
        </div>

        <h3>Extra hosts</h3>
        <p class="forge-note">
          A Cloudflare Worker deployed on <code>*.host.example.com</code> can
          answer every subdomain. Generate hosts here, add the wildcard DNS
          record and Worker route, then press Generate above.
        </p>
        <div class="forge-grid">
          <label>
            Wildcard host
            <input
              aria-label="Wildcard host"
              value={farm}
              onInput={(event) => setFarm(event.target.value)}
              placeholder="host.example.com"
            />
          </label>
          <label>
            Prefix
            <input
              aria-label="Host prefix"
              value={prefix}
              onInput={(event) => setPrefix(event.target.value)}
              placeholder="r"
            />
          </label>
          <label>
            Number of hosts
            <input
              aria-label="Host count"
              type="number"
              min="1"
              max="2000"
              value={count}
              onInput={(event) => setCount(+event.target.value || 1)}
            />
          </label>
          <label>
            Pad width
            <input
              aria-label="Pad width"
              type="number"
              min="1"
              max="6"
              value={padding}
              onInput={(event) => setPadding(+event.target.value || 1)}
            />
          </label>
        </div>
        <div class="row wrap">
          <label class="forge-inline">
            <input
              type="checkbox"
              checked={random}
              onChange={() => setRandom(!random)}
            />
            Random suffixes instead of numbers
          </label>
          <button type="button" onClick={addFarm}>
            Add farm hosts
          </button>
          <button
            type="button"
            onClick={() => {
              let generated = farmRelays({
                base: farm,
                prefix,
                count,
                padding,
                token: random,
              });
              copy(
                generated.map((relay) => relay.base).join("\n"),
                generated.length + " farm hosts",
              );
            }}
            disabled={!farm}
          >
            Copy farm hosts
          </button>
        </div>
      </details>

      <details class="forge-mirror">
        <summary>Mirror kit · backup links &amp; wrapper</summary>
        <p class="forge-note">
          Generates a deployable study launcher, SVG wrapper, iframe shell and
          mirror loader. Upload them to a static host or S3 bucket you own;
          the worker serves the LUNAR app from the first reachable
          mirror base below. Download the files (or run
          <code>npm run kit</code>) and list the resulting links here. Only
          point these at infrastructure you control.
        </p>
        <div class="forge-grid">
          <label class="forge-wide">
            Mirror bases · one per line (built LUNAR app roots)
            <textarea
              aria-label="Mirror bases"
              rows="3"
              value={mirrorBases}
              onInput={(event) => setMirrorBases(event.target.value)}
              spellcheck={false}
              placeholder={
                "https://study-portal.example.com/\nhttps://mirror.example.com/"
              }
            />
          </label>
          <label>
            Page style
            <select
              aria-label="Page style"
              value={mirrorProfile}
              onChange={(event) => setMirrorProfile(event.currentTarget.value)}
            >
              {listCloakProfiles().map((item) => (
                <option value={item.id}>
                  {item.label} — {item.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            S3 bucket
            <input
              aria-label="S3 bucket"
              value={mirrorBucket}
              onInput={(event) => setMirrorBucket(event.target.value)}
              placeholder="study-kit"
              spellcheck={false}
            />
          </label>
          <label>
            S3 region
            <input
              aria-label="S3 region"
              value={mirrorRegion}
              onInput={(event) => setMirrorRegion(event.target.value)}
              placeholder="us-east-1"
              spellcheck={false}
            />
          </label>
          <label>
            GitHub repo for CDN links
            <input
              aria-label="CDN repo"
              value={mirrorRepo}
              onInput={(event) => setMirrorRepo(event.target.value)}
              placeholder="owner/repo"
              spellcheck={false}
            />
          </label>
          <label>
            Branch / tag
            <input
              aria-label="CDN ref"
              value={mirrorRef}
              onInput={(event) => setMirrorRef(event.target.value)}
              placeholder="main"
              spellcheck={false}
            />
          </label>
        </div>
        <div class="row wrap">
          <button type="button" onClick={generateMirrorLinks}>
            Generate mirror links
          </button>
          {["index.html", "index.svg", "sw.js", "math.html", "mirror.json"].map(
            (name) => (
              <button type="button" onClick={() => downloadKitFile(name)}>
                Download {name}
              </button>
            ),
          )}
        </div>
        {mirrorLinks && (
          <label class="forge-wide">
            Mirror links
            <textarea
              aria-label="Mirror links"
              rows="6"
              readOnly
              value={mirrorLinks}
              onFocus={(event) => event.currentTarget.select()}
              spellcheck={false}
            />
          </label>
        )}
        {mirrorLinks && (
          <div class="row wrap">
            <button
              type="button"
              onClick={() => copy(mirrorLinks, "mirror links")}
            >
              Copy mirror links
            </button>
          </div>
        )}
        {mirrorMessage && (
          <p class="forge-status" role="status">
            {mirrorMessage}
          </p>
        )}
      </details>

      <p class="forge-note">
        Every link has just passed a live check. A device policy,
        browser extension or DNS setting on this computer still applies. Use
        hosts you own or are allowed to use.
      </p>
    </div>
  );
}
