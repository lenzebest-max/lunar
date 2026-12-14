import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { download, safe } from "./main";
import {
  defaultBaseLines,
  defaultRelays,
  discoverFreeRelays,
  farmRelays,
  forgeCandidates,
  parseBases,
  probeCandidate,
  setPool,
  status,
} from "./net.mjs";

const STORE = "lunar.forge.v1";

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

function workingRelays(results) {
  let best = new Map();
  for (let result of results) {
    if (!result.ok || !result.base) continue;
    let previous = best.get(result.base);
    if (!previous || (result.ms ?? Infinity) < (previous.ms ?? Infinity))
      best.set(result.base, result);
  }
  // setPool merges these fresh results with the relay's saved history and
  // ranks the pool by success rate and latency, fastest first.
  return [...best.values()]
    .sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity))
    .map((result) => ({
      name: result.relay || "Relay",
      base: result.base,
      kind: result.kind || "rewrite",
      json: result.json,
      ms: result.ms || 0,
      fresh: true,
    }));
}

function resultOrder(a, b) {
  let rank = (result) =>
    result.ok ? 0 : result.state === "fail" ? 2 : 1;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  return (a.ms ?? Infinity) - (b.ms ?? Infinity);
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default function Forge({ go, recheck }) {
  let [saved] = useState(readSettings),
    [bases, setBases] = useState(() => {
      let current = status().relays;
      if (current.length) return current.map((relay) => relay.base).join("\n");
      return defaultBaseLines().join("\n");
    }),
    [target, setTarget] = useState(saved.target || "https://example.com/"),
    [limit, setLimit] = useState(saved.limit || 1200),
    [timeout, setTimeoutMs] = useState(saved.timeout || 8),
    [concurrency, setConcurrency] = useState(saved.concurrency || 12),
    [farm, setFarm] = useState(saved.farm || ""),
    [prefix, setPrefix] = useState(saved.prefix || "r"),
    [count, setCount] = useState(saved.count || 24),
    [padding, setPadding] = useState(saved.padding || 2),
    [random, setRandom] = useState(!!saved.random),
    [candidates, setCandidates] = useState([]),
    [results, setResults] = useState([]),
    [running, setRunning] = useState(false),
    [finding, setFinding] = useState(false),
    [done, setDone] = useState(0),
    [filter, setFilter] = useState("all"),
    [message, setMessage] = useState(""),
    stop = useRef(false),
    resultsRef = useRef([]);
  let relayCount = parseBases(bases).length,
    working = results.filter((result) => result.ok),
    failed = results.filter((result) => result.state === "fail"),
    queued = results.filter((result) => result.state === "queued").length,
    shown = results.filter((result) =>
      filter === "ok"
        ? result.ok
        : filter === "fail"
          ? result.state === "fail"
          : true,
    ),
    fastest = working
      .slice()
      .sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity))[0],
    visible;
  if (!running) shown = [...shown].sort(resultOrder);
  visible = shown.slice(0, 400);

  useEffect(() => {
    saveSettings({
      target,
      limit,
      timeout,
      concurrency,
      farm,
      prefix,
      count,
      padding,
      random,
    });
  }, [
    target,
    limit,
    timeout,
    concurrency,
    farm,
    prefix,
    count,
    padding,
    random,
  ]);

  useEffect(() => {
    return () => {
      stop.current = true;
    };
  }, []);

  function addFarm() {
    let generated = farmRelays({
      base: farm,
      prefix,
      count,
      padding,
      token: random,
    });
    if (!generated.length) {
      setMessage("Enter a wildcard host such as relay.example.com.");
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
        " relay hosts. Point wildcard DNS at the relay before testing.",
    );
  }

  function generate() {
    let relays = parseBases(bases);
    if (!relays.length) {
      setMessage("Add at least one relay base.");
      return null;
    }
    let destination = safe(String(target).trim());
    if (!destination) {
      setMessage("Enter a valid HTTP or HTTPS target URL.");
      return null;
    }
    let list = forgeCandidates({
      relays,
      target: destination,
      limit,
    });
    setCandidates(list);
    setResults([]);
    setDone(0);
    resultsRef.current = [];
    setMessage(
      list.length +
        " candidates from " +
        relays.length +
        " relay bases. Nothing is contacted until you test.",
    );
    return list;
  }

  async function probeList(list) {
    if (!list.length || running) return;
    stop.current = false;
    setRunning(true);
    setDone(0);
    resultsRef.current = list.map((candidate) => ({
      ...candidate,
      state: "queued",
    }));
    setResults([...resultsRef.current]);
    let index = 0,
      completed = 0,
      last = 0,
      total = list.length,
      wait = Math.max(1000, Math.min(30000, Number(timeout) * 1000)),
      workers = Math.max(
        1,
        Math.min(32, Math.min(Number(concurrency) || 1, total)),
      );

    async function worker() {
      while (!stop.current) {
        let at = index++;
        if (at >= total) return;
        let result = await probeCandidate(list[at], { timeout: wait });
        resultsRef.current[at] = {
          ...list[at],
          ...result,
          state: result.ok ? "ok" : "fail",
        };
        completed++;
        if (Date.now() - last > 140 || completed === total) {
          last = Date.now();
          setResults([...resultsRef.current]);
          setDone(completed);
        }
      }
    }

    await Promise.all(Array.from({ length: workers }, worker));
    setResults([...resultsRef.current]);
    setDone(completed);
    setRunning(false);
    setMessage(
      (stop.current ? "Stopped after " : "Finished ") +
        completed +
        " of " +
        total +
        " probes.",
    );
  }

  function useWorking(open) {
    let relays = workingRelays(resultsRef.current);
    if (!relays.length) {
      setMessage("No working relays yet.");
      return;
    }
    let chosen = setPool(relays);
    setMessage(
      "Saved " +
        relays.length +
        " working relays, ranked by health and latency. Active: " +
        (chosen?.name || relays[0].name) +
        (relays[0].ms ? " · " + relays[0].ms + " ms" : "") +
        ".",
    );
    if (open) go?.("Browser");
  }

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied " + label + ".");
    } catch {
      setMessage("Clipboard is unavailable in this browser.");
    }
  }

  function exportPool() {
    let relays = workingRelays(resultsRef.current).map((relay) => ({
      name: relay.name,
      base: relay.base,
      kind: relay.kind,
      lastMs: relay.ms,
      ...(relay.json ? { json: relay.json } : {}),
    }));
    download(
      JSON.stringify(
        { version: 1, updated: new Date().toISOString(), relays },
        null,
        2,
      ),
      "lunar-relays.json",
    );
    setMessage("Exported " + relays.length + " working relays.");
  }

  function setOne(result) {
    setPool([
      {
        name: result.relay,
        base: result.base,
        kind: result.kind,
        json: result.json,
        ms: result.ms || 0,
        fresh: true,
      },
    ]);
    setMessage(
      "Active relay set to " +
        result.relay +
        (result.ms ? " · " + result.ms + " ms" : "") +
        ".",
    );
  }

  async function freeRelay() {
    if (running || finding) return;
    setFinding(true);
    setMessage("Testing built-in free relays. No API key or signup needed…");
    let wait = Math.min(8000, Math.max(3000, (Number(timeout) || 8) * 1000));
    let out = await discoverFreeRelays("https://example.com/", {
      timeout: wait,
    });
    setBases(defaultBaseLines().join("\n"));
    setCandidates(out.results);
    setResults(out.results);
    setDone(out.results.length);
    setFilter("all");
    setFinding(false);
    if (out.active) {
      setMessage(
        "Free relay active: " +
          out.active.name +
          (out.active.avgMs ? " · " + out.active.avgMs + " ms" : "") +
          ". " +
          out.relays.length +
          " working relays saved · no API key required.",
      );
    } else {
      setMessage(
        "No built-in free relay responded. Add your own relay base below and test it.",
      );
    }
  }

  function testSaved() {
    let relays = status().relays;
    if (!relays.length) {
      setMessage("No saved relay pool yet. Test candidates first.");
      return;
    }
    let destination = safe(String(target).trim());
    if (!destination) {
      setMessage("Enter a valid HTTP or HTTPS target URL.");
      return;
    }
    let list = forgeCandidates({
      relays,
      target: destination,
      limit: Math.max(1, Math.min(Number(limit) || 1, relays.length * 6)),
    });
    if (!list.length) {
      setMessage("The saved pool produced no candidates.");
      return;
    }
    setBases(relays.map((relay) => relay.base).join("\n"));
    setCandidates(list);
    setResults([]);
    setDone(0);
    resultsRef.current = [];
    probeList(list);
  }

  useEffect(() => {
    if (recheck) testSaved();
  }, []);

  let progress = candidates.length
    ? Math.round((done / candidates.length) * 100)
    : 0;

  return (
    <div class="forge">
      <div class="summary">{status().relays.length} saved / {status().active?.name || "No relay selected"} / Ghost {status().ghost ? "on" : "off"}</div>
      <div class="row wrap forge-badges" aria-label="Proxy Forge features">
        <span class="badge strong">100% free</span>
        <span class="badge">No API key</span>
        <span class="badge">No signup</span>
        <span class="badge">Auto-failover</span>
      </div>
      <p class="forge-lead">
        Build a pool of relay endpoints, generate encoded, base64 and hex
        variants for the same destination, then test them in parallel. Working
        relays are ranked by measured latency and saved success history, and the
        fastest healthy relay becomes active automatically for Ghost mode.
        The proxy generator is completely free and never asks for an API key.
      </p>
      <div class="row wrap">
        <button
          type="button"
          class="primary"
          onClick={freeRelay}
          disabled={running || finding}
        >
          {finding ? "Finding fastest free relay…" : "Find & activate free proxy"}
        </button>
      </div>

      <div class="forge-grid">
        <label class="forge-wide">
          Relay bases · one per line
          <textarea
            aria-label="Relay bases"
            rows="7"
            value={bases}
            onInput={(event) => setBases(event.target.value)}
            spellcheck={false}
            placeholder={"https://relay.example.com/api/proxy?url={url}\nhttps://r01.relay.example.com/{raw}"}
          />
          <small>{relayCount} unique relay bases</small>
        </label>
        <label>
          Target URL
          <input
            aria-label="Target URL"
            value={target}
            onInput={(event) => setTarget(event.target.value)}
            placeholder="https://example.com/"
          />
        </label>
        <label>
          Candidate limit
          <input
            aria-label="Candidate limit"
            type="number"
            min="1"
            max="10000"
            value={limit}
            onInput={(event) => setLimit(+event.target.value || 1)}
          />
        </label>
        <label>
          Timeout · seconds
          <input
            aria-label="Probe timeout"
            type="number"
            min="1"
            max="30"
            value={timeout}
            onInput={(event) => setTimeoutMs(+event.target.value || 1)}
          />
        </label>
        <label>
          Parallel probes · {concurrency}
          <input
            type="range"
            min="1"
            max="32"
            value={concurrency}
            onInput={(event) => setConcurrency(+event.target.value)}
          />
        </label>
      </div>

      <div class="row wrap">
        <button
          type="button"
          onClick={() => {
            let list = generate();
            if (list) probeList(list);
          }}
          disabled={running}
        >
          Generate &amp; test
        </button>
        <button type="button" onClick={generate} disabled={running}>
          Generate only
        </button>
        <button type="button" onClick={() => probeList(candidates)} disabled={running || !candidates.length}>
          Test candidates
        </button>
        <button type="button" onClick={testSaved} disabled={running}>
          Test saved pool
        </button>
        <button
          type="button"
          onClick={() => {
            stop.current = true;
            setMessage("Stopping after the current probes finish…");
          }}
          disabled={!running}
        >
          Stop
        </button>
        <button
          type="button"
          onClick={() => {
            setBases(defaultRelays().map((relay) => relay.base).join("\n"));
            setMessage("Restored the built-in relay list.");
          }}
        >
          Built-in list
        </button>
        <button
          type="button"
          onClick={() => {
            setBases("");
            setCandidates([]);
            setResults([]);
            setDone(0);
            setMessage("");
          }}
        >
          Clear
        </button>
        <button type="button" onClick={() => copy(bases, "relay bases")}>
          Copy bases
        </button>
        <button
          type="button"
          onClick={() => useWorking(false)}
          disabled={!working.length}
        >
          Use working pool
        </button>
        <button
          type="button"
          onClick={() => useWorking(true)}
          disabled={!working.length}
        >
          Use &amp; open browser
        </button>
        <button
          type="button"
          onClick={() => go?.("Browser")}
        >
          Open browser
        </button>
        <button
          type="button"
          onClick={exportPool}
          disabled={!working.length}
        >
          Export JSON
        </button>
      </div>

      <h3>Wildcard farm</h3>
      <p class="forge-note">
        A Cloudflare Worker deployed on <code>*.relay.example.com</code> gives
        every subdomain the same relay, so the site can rotate through many
        hostnames. Generate hosts here, add the wildcard DNS record and Worker
        route, then test them above.
      </p>
      <div class="forge-grid">
        <label>
          Wildcard host
          <input
            aria-label="Wildcard host"
            value={farm}
            onInput={(event) => setFarm(event.target.value)}
            placeholder="relay.example.com"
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
              generated.length + " farm relays",
            );
          }}
          disabled={!farm}
        >
          Copy farm hosts
        </button>
      </div>

      <p class="forge-status" role="status">
        {message}
        {running
          ? " · " + done + "/" + candidates.length + " · " + queued + " queued"
          : ""}
      </p>
      {candidates.length > 0 && (
        <>
          <div class="forge-progress" aria-hidden="true">
            <i style={{ width: progress + "%" }} />
          </div>
          <div class="row wrap forge-counts">
            <button
              type="button"
              class={filter === "all" ? "primary" : ""}
              onClick={() => setFilter("all")}
            >
              All {results.length || candidates.length}
            </button>
            <button
              type="button"
              class={filter === "ok" ? "primary" : ""}
              onClick={() => setFilter("ok")}
            >
              Working {working.length}
            </button>
            <button
              type="button"
              class={filter === "fail" ? "primary" : ""}
              onClick={() => setFilter("fail")}
            >
              Failed {failed.length}
            </button>
            <small>
              {fastest
                ? "Fastest healthy: " +
                  fastest.relay +
                  (fastest.ms != null ? " · " + fastest.ms + " ms · " : " · ") +
                  (shown.length > visible.length
                    ? "showing " + visible.length + " of " + shown.length
                    : shown.length + " results")
                : shown.length > visible.length
                  ? "Showing " +
                    visible.length +
                    " of " +
                    shown.length +
                    " results"
                  : shown.length + " results"}
            </small>
          </div>
          <div class="forge-list">
            {visible.map((result, index) => (
              <div
                class={
                  "forge-hit " +
                  (result.ok ? "ok" : result.state === "fail" ? "fail" : "")
                }
              >
                <b>{result.ok ? "OK" : result.state === "fail" ? "DEAD" : "…"}</b>
                <div>
                  <strong>{result.relay}</strong>
                  <small>
                    {result.ok ? "#" + (index + 1) + " · " : ""}
                    {result.variant} · {hostOf(result.url)}
                    {result.ms != null ? " · " + result.ms + " ms" : ""}
                    {result.error ? " · " + result.error : ""}
                  </small>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    window.open(result.url, "_blank", "noopener,noreferrer")
                  }
                  disabled={!result.ok}
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => setOne(result)}
                  disabled={!result.ok}
                >
                  Use
                </button>
                <button
                  type="button"
                  onClick={() => copy(result.url, "candidate URL")}
                >
                  Copy
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <p class="forge-note">
        A relay only changes where the request comes from. It cannot uninstall a
        browser extension, an endpoint agent or a DNS filter on this device.
        Use relays you own or are allowed to use. Some destinations block
        datacenter IPs, require JavaScript or break under HTML rewriting.
      </p>
    </div>
  );
}
