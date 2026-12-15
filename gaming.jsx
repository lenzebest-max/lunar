import { h, Fragment } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { I, external, download } from "./main";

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
  const source = useScript("./scripts/kahoot-lobby-bot.mjs");
  const [pin, setPin] = useState("");
  const [bots, setBots] = useState(5);
  const [prefix, setPrefix] = useState("StudyBot");
  const [answer, setAnswer] = useState("random");
  const [delay, setDelay] = useState(900);
  const [jitter, setJitter] = useState(700);
  const [joinDelay, setJoinDelay] = useState(350);

  const command = useMemo(() => {
    const parts = ["node kahoot-lobby-bot.mjs"];
    parts.push("--pin " + (pin.trim() || "<game-pin>"));
    parts.push("--bots " + Math.max(1, Math.min(200, Number(bots) || 1)));
    if (prefix.trim()) parts.push("--name " + JSON.stringify(prefix.trim()));
    parts.push("--answer " + answer);
    parts.push("--delay " + Math.max(0, Number(delay) || 0));
    parts.push("--jitter " + Math.max(0, Number(jitter) || 0));
    parts.push("--join-delay " + Math.max(0, Number(joinDelay) || 0));
    return parts.join(" ");
  }, [pin, bots, prefix, answer, delay, jitter, joinDelay]);

  return (
    <>
      <div class="tool-grid">
        <div class="widget">
          <b>Lobby settings</b>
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
          <div class="row wrap">
            <label>
              Bots
              <input type="number" min="1" max="200" value={bots} onInput={(e) => setBots(e.currentTarget.value)} />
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
          <p>
            Each bot fetches a live session token, solves the server challenge, opens its own CometD WebSocket and
            answers every question after the configured delay.
          </p>
        </div>
        <div class="widget">
          <b>Run it</b>
          <ol class="checklist">
            <li>Install Node.js 22 or newer (built-in fetch + WebSocket, no dependencies).</li>
            <li>Download <code>kahoot-lobby-bot.mjs</code> below into an empty folder.</li>
            <li>Open a terminal in that folder and run the generated command.</li>
            <li>Bots join one at a time; Ctrl+C makes them all leave.</li>
          </ol>
          <pre class="code-box" aria-label="Generated command">{command}</pre>
          <div class="row wrap">
            <CopyButton text={command} label="Copy command" />
            <button disabled={!source} onClick={() => download(source, "kahoot-lobby-bot.mjs")}>
              Download script
            </button>
            <CopyButton text={source} label="Copy script" />
          </div>
          <small>
            Use this only in lobbies you own or have permission to test. Kahoot rate-limits lobbies and hosts can see
            or kick bots.
          </small>
        </div>
      </div>
      <details class="code-details">
        <summary>View kahoot-lobby-bot.mjs ({source ? source.split("\n").length : 0} lines)</summary>
        <pre class="code-box">{source || "Loading…"}</pre>
      </details>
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
      </div>
      {tab === "kahoot" ? <KahootPanel /> : <BlooketPanel />}
    </>
  );
}
