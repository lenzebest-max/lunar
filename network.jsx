import { h, Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { I } from "./main";

const PORT_HINTS = {
  80: "Web UI (http)",
  443: "HTTPS UI / Cast",
  631: "Printer (IPP)",
  8008: "Chromecast / Google Cast",
  8009: "Cast V2 (Chromecast, Android TV, some smart boards)",
  8060: "Roku / DIAL TV",
  8080: "Web admin / projector UI",
  8443: "HTTPS admin / projector UI",
  8888: "Smart board / appliance UI",
  9090: "Projector / device control",
  5357: "WS-Discovery (printers, displays)",
  10000: "Webmin / device admin",
  7142: "NEC projector control",
  4352: "PJLink (TCP only — not probeable from a browser)",
};

const DEVICE_HINTS = [
  { match: [8008, 8009], label: "Chromecast / Cast display" },
  { match: [8060], label: "Roku / DIAL display" },
  { match: [631, 5357], label: "Network printer" },
  { match: [7142], label: "NEC projector" },
  { match: [80, 443, 8080, 8443, 9090, 8888], label: "Web-managed projector / SmartBoard UI" },
];

function deviceHint(ports) {
  const labels = new Set();
  for (const hint of DEVICE_HINTS) {
    if (hint.match.some((p) => ports.includes(p))) labels.add(hint.label);
  }
  return [...labels].join(", ") || "Host answered";
}

function probeUrl(ip, port) {
  const scheme = port === 443 || port === 8443 ? "https" : "http";
  return `${scheme}://${ip}${port === 443 || port === 80 ? "" : ":" + port}/`;
}

async function probeHost(ip, port, timeout, signal) {
  const started = performance.now();
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    await fetch(probeUrl(ip, port) + "?lunar=" + Math.random().toString(36).slice(2), {
      mode: "no-cors",
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
    });
    return { ok: true, ms: Math.round(performance.now() - started) };
  } catch (error) {
    const ms = Math.round(performance.now() - started);
    if (error?.name === "AbortError") {
      // A timeout cannot tell "closed" apart from "browser blocked the request".
      return { ok: false, ms, reason: signal?.aborted ? "stopped" : "timeout" };
    }
    return { ok: false, ms, reason: "blocked or refused" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

async function findLocalAddresses() {
  const found = new Set();
  if (typeof RTCPeerConnection === "undefined") return [];
  let pc;
  try {
    pc = new RTCPeerConnection({ iceServers: [] });
    pc.createDataChannel("lunar");
    pc.onicecandidate = (event) => {
      const text = event.candidate?.candidate || "";
      const v4 = text.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
      if (v4 && !v4[1].startsWith("0.")) found.add(v4[1]);
      const mdn = text.match(/([0-9a-f-]+\.local)/i);
      if (mdn) found.add(mdn[1] + " (mDNS)");
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await new Promise((resolve) => setTimeout(resolve, 1500));
  } catch {
  } finally {
    try {
      pc?.close();
    } catch {}
  }
  return [...found];
}

function guessedSubnet(addresses) {
  for (const address of addresses) {
    const m = address.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/);
    if (m) return m[1];
  }
  return "192.168.1";
}

/* ---------- Screen / display connection ---------- */

function ScreenCaster() {
  const videoRef = useRef();
  const streamRef = useRef();
  const [state, setState] = useState("idle");
  const [msg, setMsg] = useState("");
  const supportsRemote = !!(HTMLVideoElement.prototype && "remote" in HTMLVideoElement.prototype);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  async function startCapture() {
    setMsg("");
    setState("waiting");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true,
      });
      streamRef.current = stream;
      stream.getVideoTracks()[0].onended = () => {
        setState("idle");
        setMsg("Screen capture stopped.");
      };
      if (videoRef.current) videoRef.current.srcObject = stream;
      setState("capturing");
    } catch {
      setState("idle");
      setMsg("Screen capture was cancelled or blocked by the browser.");
    }
  }

  async function connectDisplay() {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (video.remote && typeof video.remote.prompt === "function") {
        await video.remote.prompt();
        setState("casting");
        setMsg("Connected to the selected display through the browser's Remote Playback picker.");
      } else if (video.webkitShowPlaybackTargetPicker) {
        video.webkitShowPlaybackTargetPicker();
        setState("casting");
        setMsg("Opened the Safari AirPlay picker.");
      } else {
        setMsg("This browser has no Remote Playback picker. Use its Cast menu (⋮ → Cast, save and share) to send this tab to the display.");
      }
    } catch {
      setMsg("No display was selected. Make sure the projector / SmartBoard is on the same network and visible for casting.");
    }
  }

  function stop() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setState("idle");
    setMsg("Stopped.");
  }

  return (
    <div class="widget">
      <b>Connect to an unauthorized projector / SmartBoard</b>
      <p>
        Capture this screen or a window, then hand the stream to any Cast, AirPlay or Remote-Playback display the
        browser can see on the local network. Nothing is uploaded to LUNAR.
      </p>
      <div class="row wrap">
        {state === "idle" || state === "waiting" ? (
          <button class="primary" disabled={state === "waiting"} onClick={startCapture}>
            {state === "waiting" ? "Waiting for screen…" : "Choose screen or window"}
          </button>
        ) : (
          <>
            <button class="primary" onClick={connectDisplay}>Connect to display</button>
            <button onClick={stop}>Stop</button>
          </>
        )}
        <span class="badge">{supportsRemote ? "Remote Playback ready" : "Cast menu fallback"}</span>
      </div>
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        hidden={state === "idle" || state === "waiting"}
        style="width:100%;max-height:36vh;margin-top:12px;background:#000;border-radius:14px"
      />
      {msg && <p role="status">{msg}</p>}
      <small>
        SmartBoards and projectors usually appear as Cast/AirPlay targets only when they are powered on and on the
        same Wi-Fi or VLAN. If the picker is empty, open the device web panel found by the scan below and start its
        screen-share mode from there.
      </small>
    </div>
  );
}

/* ---------- Page ---------- */

export default function Network({ go }) {
  const [addresses, setAddresses] = useState([]);
  const [subnet, setSubnet] = useState("192.168.1");
  const [start, setStart] = useState(1);
  const [end, setEnd] = useState(254);
  const [ports, setPorts] = useState("80,443,8080,8443,8008,8060,8009,9090");
  const [timeout, setTimeoutMs] = useState(900);
  const [concurrency, setConcurrency] = useState(24);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState([]);
  const [log, setLog] = useState("");
  const abortRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    findLocalAddresses().then((list) => {
      if (cancelled) return;
      setAddresses(list);
      const guess = guessedSubnet(list);
      if (guess) setSubnet(guess);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const portList = useMemo(
    () =>
      ports
        .split(/[,\s]+/)
        .map((x) => Number.parseInt(x, 10))
        .filter((n) => Number.isFinite(n) && n > 0 && n < 65536)
        .slice(0, 16),
    [ports],
  );

  const targets = useMemo(() => {
    const clean = subnet.trim().replace(/\.$/, "");
    const base = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean) ? clean : "192.168.1";
    const from = Math.max(1, Math.min(254, Number(start) || 1));
    const to = Math.max(from, Math.min(254, Number(end) || 254));
    const out = [];
    for (let i = from; i <= to; i++) out.push(base + "." + i);
    return out;
  }, [subnet, start, end]);

  async function scan() {
    if (running) return;
    if (!portList.length) return setLog("Add at least one port.");
    setResults([]);
    setLog("");
    setRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const total = targets.length * portList.length;
    setProgress({ done: 0, total });
    let done = 0;
    const hits = [];
    const queue = [];
    for (const ip of targets) for (const port of portList) queue.push([ip, port]);
    const wait = Math.max(100, Number(timeout) || 900);
    const workers = Array.from({ length: Math.max(1, Math.min(64, Number(concurrency) || 24)) }, async () => {
      while (queue.length && !controller.signal.aborted) {
        const [ip, port] = queue.shift();
        const probe = await probeHost(ip, port, wait, controller.signal);
        done++;
        if (probe.ok) {
          hits.push({ ip, port, ms: probe.ms });
          setResults([...hits].sort((a, b) => a.ip.localeCompare(b.ip, undefined, { numeric: true }) || a.port - b.port));
        }
        if (done % 8 === 0 || queue.length === 0) setProgress({ done, total });
      }
    });
    await Promise.all(workers);
    setProgress({ done, total });
    setRunning(false);
    if (controller.signal.aborted) setLog(`Stopped after ${done} of ${total} probes.`);
    else
      setLog(
        hits.length
          ? `Found ${hits.length} open endpoint(s). Devices with several hits are likely projectors, Cast targets or SmartBoards.`
          : "No hosts answered. HTTPS pages cannot reach plain HTTP devices on many networks (mixed content / Private Network Access), and the browser hides closed vs. refused connections. Try the device web panel links below or run LUNAR locally over http://localhost.",
      );
  }

  function stop() {
    abortRef.current?.abort();
  }

  return (
    <>
      <p>
        Scan the local network for projectors, SmartBoards, Cast targets and other classroom devices, then open their
        control panel or cast to them. Browsers limit what an HTTPS page can probe, so results depend on the device
        answering HTTP(S) and on your network's Private Network Access policy.
      </p>

      <div class="tool-grid">
        <div class="widget">
          <b>Local network scan</b>
          <div class="row wrap">
            <label>
              Subnet
              <input value={subnet} onInput={(e) => setSubnet(e.currentTarget.value)} placeholder="192.168.1" />
            </label>
            <label>
              From
              <input type="number" min="1" max="254" value={start} onInput={(e) => setStart(e.currentTarget.value)} />
            </label>
            <label>
              To
              <input type="number" min="1" max="254" value={end} onInput={(e) => setEnd(e.currentTarget.value)} />
            </label>
          </div>
          <div class="row wrap">
            <label>
              Ports
              <input
                style="min-width:240px"
                value={ports}
                onInput={(e) => setPorts(e.currentTarget.value)}
                placeholder="80,443,8080,8008,8009,8060"
              />
            </label>
            <label>
              Timeout ms
              <input type="number" min="150" max="5000" value={timeout} onInput={(e) => setTimeoutMs(e.currentTarget.value)} />
            </label>
            <label>
              Parallel
              <input type="number" min="1" max="64" value={concurrency} onInput={(e) => setConcurrency(e.currentTarget.value)} />
            </label>
          </div>
          <div class="row wrap">
            <button class="primary" disabled={running} onClick={scan}>
              {running ? "Scanning…" : `Scan ${targets.length} hosts × ${portList.length} ports`}
            </button>
            {running && <button onClick={stop}>Stop</button>}
          </div>
          {progress.total > 0 && (
            <small role="status">
              {progress.done} / {progress.total} probes complete
            </small>
          )}
          <div class="row wrap">
            {Object.entries(PORT_HINTS).slice(0, 10).map(([port, hint]) => (
              <span class="chip" title={hint}>{port} · {hint}</span>
            ))}
          </div>
        </div>

        <div class="widget">
          <b>This device</b>
          {addresses.length ? (
            <ul>
              {addresses.map((address) => (
                <li><code>{address}</code></li>
              ))}
            </ul>
          ) : (
            <p>
              No local IP was exposed — modern browsers return an mDNS alias instead. Enter your subnet manually
              (commonly <code>192.168.1</code>, <code>192.168.0</code> or <code>10.0.0</code>).
            </p>
          )}
          <small>
            Your public IP is not collected or sent anywhere. Probes go straight from this tab to addresses you
            choose.
          </small>
        </div>
      </div>

      {results.length > 0 && (
        <>
          <h3>Discovered devices</h3>
          <div class="result-card">
            <table class="kv-table">
              <thead>
                <tr><th>Address</th><th>Port</th><th>Latency</th><th>Likely device</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {results.map((hit) => {
                  const url = probeUrl(hit.ip, hit.port);
                  return (
                    <tr>
                      <td><code>{hit.ip}</code></td>
                      <td>{hit.port}</td>
                      <td>{hit.ms} ms</td>
                      <td><small>{deviceHint([hit.port])}</small></td>
                      <td>
                        <div class="row wrap">
                          <a href={url} target="_blank" rel="noopener noreferrer">Open panel ↗</a>
                          <button
                            onClick={() => {
                              try {
                                navigator.clipboard.writeText(url);
                                setLog("Copied " + url);
                              } catch {}
                            }}
                          >
                            Copy URL
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {log && <p role="status">{log}</p>}

      <ScreenCaster />

      <div class="widget">
        <b>Common projector & SmartBoard control addresses</b>
        <p>
          Once the scan finds a device, open its panel to start screen sharing, switch inputs or pair a remote. These
          are the usual endpoints for classroom hardware:
        </p>
        <table class="kv-table">
          <thead>
            <tr><th>Device</th><th>How it is reached</th><th>Ports</th></tr>
          </thead>
          <tbody>
            <tr><td>Chromecast / Google TV / Cast-enabled SmartBoard</td><td>Cast picker, DIAL control page, Cast V2</td><td>8008, 8009</td></tr>
            <tr><td>Epson / BenQ / ViewSonic / Optoma projectors</td><td>Built-in web UI (HTTP/HTTPS), PJLink for control</td><td>80, 443, 4352 (TCP)</td></tr>
            <tr><td>SMART Board / Promethean / Mimio</td><td>Built-in web panel or iQ appliance page</td><td>80, 443, 8080</td></tr>
            <tr><td>Roku / many smart TVs</td><td>DIAL page, ECP commands</td><td>8060</td></tr>
            <tr><td>NEC projectors</td><td>Projector web control</td><td>7142, 80</td></tr>
            <tr><td>Windows / AirPlay displays</td><td>Browser Cast menu, Remote Playback picker, AirPlay</td><td>5353 (mDNS), 7000</td></tr>
          </tbody>
        </table>
        <div class="row wrap">
          <button onClick={() => go("Screen mirror")}>Open Screen mirror & Cast</button>
        </div>
        <small>
          Unauthorized casting only works on displays that accept connections without a PIN or pre-pairing. Only
          connect to devices you own or are authorised to use.
        </small>
      </div>
    </>
  );
}
