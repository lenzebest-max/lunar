import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { I, external, download } from "./main";
import { launchLobbyBots } from "./kahoot-browser.mjs";

function CopyButton({ text, label = "Copy" }) {
  const [done, setDone] = useState(false);
  return (
    <button
      class="primary"
      disabled={!text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          window.prompt("Copy this:", text);
        }
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

function useScript(path) {
  const [code, setCode] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch(path)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("HTTP " + r.status))))
      .then((text) => !cancelled && setCode(text))
      .catch(() => !cancelled && setCode(""));
    return () => {
      cancelled = true;
    };
  }, [path]);
  return code;
}

function KahootPanel() {
  const [pin, setPin] = useState("");
  const [bots, setBots] = useState(5);
  const [prefix, setPrefix] = useState("StudyBot");
  const [answer, setAnswer] = useState("correct");
  const [delay, setDelay] = useState(900);
  const [jitter, setJitter] = useState(700);
  const [joinDelay, setJoinDelay] = useState(350);
  const [running, setRunning] = useState(false);
  const [joined, setJoined] = useState(0);
  const [log, setLog] = useState([]);
  const runRef = useRef(null);
  const logRef = useRef(null);

  useEffect(
    () => () => {
      runRef.current?.stop();
    },
    [],
  );

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  function start() {
    const cleanPin = pin.trim();
    if (!/^\d{4,10}$/.test(cleanPin)) {
      setLog((prev) => [...prev.slice(-80), { kind: "error", name: "lobby", message: "Enter the numeric game PIN shown on the host screen." }]);
      return;
    }
    runRef.current?.stop();
    setJoined(0);
    setLog([]);
    setRunning(true);
    const controller = launchLobbyBots({
      pin: cleanPin,
      count: Number(bots) || 1,
      prefix: prefix.trim() || "StudyBot",
      answer,
      delay: Number(delay) || 0,
      jitter: Number(jitter) || 0,
      joinDelay: Number(joinDelay) || 0,
      onEvent: (event) => {
        setLog((prev) => [...prev.slice(-140), event]);
        if (event.kind === "joined") setJoined((n) => n + 1);
      },
    });
    runRef.current = controller;
    controller.done.finally(() => {
      if (runRef.current === controller) setRunning(false);
    });
  }

  function stop() {
    runRef.current?.stop();
    runRef.current = null;
    setRunning(false);
    setLog((prev) => [...prev.slice(-140), { kind: "system", name: "lobby", message: "Stopped all bots." }]);
  }

  return (
    <>
      <div class="tool-grid">
        <div class="widget">
          <b>Kahoot lobby bots — runs right here</b>
          <p>
            Type the PIN from the host screen and press Start. Every bot joins, answers each question automatically
            and leaves when you press Stop. Nothing to install or run.
          </p>
          <div class="row wrap">
            <label>
              Game PIN
              <input
                inputMode="numeric"
                placeholder="123456"
                value={pin}
                maxLength={10}
                onInput={(e) => setPin(e.currentTarget.value.replace(/\D/g, ""))}
              />
            </label>
            <label>
              Bots
              <input type="number" min="1" max="100" value={bots} onInput={(e) => setBots(e.currentTarget.value)} />
            </label>
            <label>
              Name prefix
              <input value={prefix} maxLength={24} onInput={(e) => setPrefix(e.currentTarget.value)} />
            </label>
          </div>
          <div class="row wrap">
            <label>
              Answer
              <select value={answer} onChange={(e) => setAnswer(e.currentTarget.value)}>
                <option value="correct">all correct</option>
                <option value="random">random</option>
                <option value="0">0 — red</option>
                <option value="1">1 — blue</option>
                <option value="2">2 — yellow</option>
                <option value="3">3 — green</option>
                <option value="cycle">cycle</option>
              </select>
            </label>
            <label>
              Delay ms
              <input type="number" min="0" max="60000" value={delay} onInput={(e) => setDelay(e.currentTarget.value)} />
            </label>
            <label>
              Jitter ms
              <input type="number" min="0" max="10000" value={jitter} onInput={(e) => setJitter(e.currentTarget.value)} />
            </label>
            <label>
              Join gap ms
              <input type="number" min="0" max="10000" value={joinDelay} onInput={(e) => setJoinDelay(e.currentTarget.value)} />
            </label>
          </div>
          <div class="row wrap">
            <button class="primary" disabled={running} onClick={start}>
              {running ? "Bots running…" : "Start lobby bots"}
            </button>
            <button disabled={!running} onClick={stop}>Stop bots</button>
            <span class="badge">{joined} joined</span>
          </div>
          <small>
            All correct uses the correct choices Kahoot includes with each question; if a lobby withholds
            them it falls back to a random answer. Use only in lobbies you own or have permission to test.
          </small>
        </div>

        <div class="widget kahoot-log-widget">
          <b>Live activity</b>
          <div class="bot-log" ref={logRef} role="log" aria-label="Kahoot bot activity">
            {!log.length && <small>Bot activity will appear here.</small>}
            {log.map((entry) => (
              <div class={`bot-log-line ${entry.kind || "info"}`}>
                <span>{entry.name || "lobby"}</span>
                <span>{entry.message}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function BlooketPanel() {
  const source = useScript("./scripts/blooket-cheats.js");
  return (
    <>
      <div class="tool-grid">
        <div class="widget">
          <b>In-game panel</b>
          <p>
            Paste the script into the DevTools console while a Blooket game is open. A small LUNAR panel appears in
            the bottom-right corner with every tool one click away.
          </p>
          <div class="row wrap">
            <CopyButton text={source} label="Copy console script" />
            <button disabled={!source} onClick={() => download(source, "blooket-cheats.js")}>
              Download .js
            </button>
            <button class="primary" onClick={() => external("https://play.blooket.com/")}>
              Open Blooket ↗
            </button>
          </div>
          <h3>How to run</h3>
          <ol class="checklist">
            <li>Join or host any Blooket game and wait for the game screen.</li>
            <li>Press <kbd>F12</kbd> → <b>Console</b> (Chromium) or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> (Firefox).</li>
            <li>If the browser asks, type <code>allow pasting</code> and press Enter.</li>
            <li>Paste the script, press Enter, then use the LUNAR panel.</li>
          </ol>
        </div>
        <div class="widget">
          <b>What the tools do</b>
          <ul class="checklist">
            <li>
              <b>Set gold…</b> — finds the game's React state, sets <code>gold</code>/<code>gold2</code> and writes the
              same value to the live game controller so the host sees it (Gold Quest and modes that track gold).
            </li>
            <li>
              <b>Every answer correct</b> — marks every answer option as correct in your local copy of the questions,
              so any choice scores.
            </li>
            <li>
              <b>Auto answer</b> — checks the current question every 220 ms and clicks the correct option (including
              multi-select and typing questions), then advances past feedback.
            </li>
            <li>
              <b>Highlight answers</b> — outlines right options green and wrong options red while a question is open.
            </li>
          </ul>
          <small>
            Only affects the tab you paste it into. Blooket changes its internals from time to time; if the panel
            says "Open a Blooket game first", refresh the game and run it again.
          </small>
        </div>
      </div>
      <details class="code-details">
        <summary>View blooket-cheats.js ({source ? source.split("\n").length : 0} lines)</summary>
        <pre class="code-box">{source || "Loading…"}</pre>
      </details>
    </>
  );
}

function QuizletPanel() {
  const source = useScript("./scripts/quizlet-bot.js");
  return (
    <>
      <div class="tool-grid">
        <div class="widget">
          <b>Quizlet Match auto-solver</b>
          <p>
            Paste the script into the DevTools console on a Quizlet Match or Micromatch page. A small LUNAR
            panel appears bottom-right with Start / Stop controls and adjustable click delay.
          </p>
          <div class="row wrap">
            <CopyButton text={source} label="Copy console script" />
            <button disabled={!source} onClick={() => download(source, "quizlet-bot.js")}>
              Download .js
            </button>
            <button class="primary" onClick={() => external("https://quizlet.com/")}>
              Open Quizlet
            </button>
          </div>
          <h3>How to run</h3>
          <ol class="checklist">
            <li>Open a Quizlet set and start <b>Match</b> (or Micromatch).</li>
            <li>Press <kbd>F12</kbd> and open the Console (on managed Chromebooks try <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd>).</li>
            <li>Paste the script and press Enter. A panel appears bottom-right.</li>
            <li>Press <b>Start auto-solve</b>. It reads the loaded set terms when present and clicks every matching pair; otherwise it brute-forces the visible tiles while remembering mismatches.</li>
          </ol>
        </div>
        <div class="widget">
          <b>What it does</b>
          <ul class="checklist">
            <li><b>Term-aware solving</b> — uses <code>Quizlet.matchModeData.terms</code> when Quizlet exposes it, clicking term → definition in order.</li>
            <li><b>Fallback brute-force</b> — if the set data is hidden, it clicks pairs, remembers which pairs failed and narrows down matches automatically.</li>
            <li><b>Adjustable delay</b> — 30 ms to 800 ms between clicks so it doesn&apos;t look impossibly fast.</li>
            <li><b>Stop / restart any time</b> — the panel can be toggled with the button or re-running the script.</li>
          </ul>
        </div>
      </div>
      <details class="code-details">
        <summary>View quizlet-bot.js ({source ? source.split("\n").length : 0} lines)</summary>
        <pre class="code-box">{source || "Loading..."}</pre>
      </details>
    </>
  );
}

function GimkitPanel() {
  const source = useScript("./scripts/gimkit-cheat.js");
  return (
    <>
      <div class="tool-grid">
        <div class="widget">
          <b>Gimkit auto-answer &amp; game tools</b>
          <p>
            Paste the bundle into the DevTools console on the Gimkit join page <b>before</b> joining a game, or save
            it as a bookmarklet. A floating GimkitCheat panel appears with auto-answer and mode tools.
          </p>
          <div class="row wrap">
            <CopyButton text={source} label="Copy console script" />
            <button disabled={!source} onClick={() => download(source, "gimkit-cheat.js")}>
              Download .js
            </button>
            <button
              disabled={!source}
              onClick={() =>
                download(
                  "javascript:" + encodeURIComponent(source),
                  "gimkit-bookmarklet.txt",
                )
              }
            >
              Download bookmarklet
            </button>
            <button class="primary" onClick={() => external("https://www.gimkit.com/join")}>
              Open Gimkit join
            </button>
          </div>
          <h3>How to run</h3>
          <ol class="checklist">
            <li>Open the Gimkit join page — <b>do not join the game yet</b>.</li>
            <li>Press <kbd>F12</kbd> → Console, paste the bundle and press Enter (or click the bookmarklet).</li>
            <li>Join the game normally. A GimkitCheat panel appears; press <kbd>\</kbd> to hide/show it.</li>
            <li>Enable <b>Auto Answer</b> (and other tools available for your game mode).</li>
          </ol>
        </div>
        <div class="widget">
          <b>Included tools</b>
          <ul class="checklist">
            <li><b>Auto Answer</b> — answers questions automatically in supported game modes.</li>
            <li><b>Freecam / Player Highlighter / Instant Use / Movement</b> — extra tools exposed by the bundle per game mode.</li>
            <li><b>Mode-aware panel</b> — options appear automatically once the game starts.</li>
          </ul>
          <small>
            Gimkit bundle: GimkitCheat by TheLazySquid (community open-source project). Gimkit updates often — if a
            feature stops working, grab the latest bundle file over it.
          </small>
        </div>
      </div>
      <details class="code-details">
        <summary>View gimkit-cheat.js ({source ? source.split("\n").length : 0} lines)</summary>
        <pre class="code-box">{source || "Loading..."}</pre>
      </details>
    </>
  );
}

export default function GameTools() {
  const [tab, setTab] = useState("kahoot");
  return (
    <>
      <div class="tab-bar" role="tablist" aria-label="Game tools">
        <button
          role="tab"
          aria-selected={tab === "kahoot"}
          class={"tab-btn" + (tab === "kahoot" ? " active" : "")}
          onClick={() => setTab("kahoot")}
        >
          Kahoot lobby bots
        </button>
        <button
          role="tab"
          aria-selected={tab === "blooket"}
          class={"tab-btn" + (tab === "blooket" ? " active" : "")}
          onClick={() => setTab("blooket")}
        >
          Blooket gold & auto answers
        </button>
        <button
          role="tab"
          aria-selected={tab === "quizlet"}
          class={"tab-btn" + (tab === "quizlet" ? " active" : "")}
          onClick={() => setTab("quizlet")}
        >
          Quizlet Match bot
        </button>
        <button
          role="tab"
          aria-selected={tab === "gimkit"}
          class={"tab-btn" + (tab === "gimkit" ? " active" : "")}
          onClick={() => setTab("gimkit")}
        >
          Gimkit bots
        </button>
      </div>
      {tab === "kahoot" && <KahootPanel />}
      {tab === "blooket" && <BlooketPanel />}
      {tab === "quizlet" && <QuizletPanel />}
      {tab === "gimkit" && <GimkitPanel />}
    </>
  );
}
