import {MusicSearch} from "./lunar-hub";
import ProMusic from "./pro-music";
import { h, Fragment } from "preact";
import { useState, useRef, useEffect } from "preact/hooks";
import { I, download, external } from "./main";
import { activeRelay, build, fetchJson, ghostOn } from "./net.mjs";
import { Parser } from "expr-eval-fork";
import DOMPurify from "dompurify";
import { marked } from "marked";
function Time({ app, update }) {
  let [n, N] = useState(app === "Stopwatch" ? 0 : app === "Timer" ? 300 : 1500),
    [rest,setRest]=useState(false),
    [run, R] = useState(false),
    [done, D] = useState(false);
  useEffect(() => {
    if (!run) return;
    let start = Date.now(),
      id = setInterval(() => {
        let next =
          n +
          Math.floor((Date.now() - start) / 1000) *
            (app === "Stopwatch" ? 1 : -1);
        N(Math.max(0, next));
        if (next <= 0 && app !== "Stopwatch") {
          R(false);
          clearInterval(id);
          if(app==="Pomodoro"&&!rest&&n>0){const focusDay=new Date().toLocaleDateString("sv-SE");update(old=>({focusDay,focusCount:old.focusDay===focusDay?old.focusCount+1:1}))}
          D(true);
        }
      }, 250);
    return () => clearInterval(id);
  }, [run]);
  return (
    <>
      {app !== "Stopwatch" && (
        <label>
          Minutes{" "}
          <input
            disabled={run}
            type="number"
            min="0"
            value={Math.ceil(n / 60)}
            onChange={(e) => N(Math.max(0, +e.target.value * 60))}
          />
        </label>
      )}
      <h2>
        {done
          ? "Time’s up"
          : Math.floor(n / 60) +
            ":" +
            String(Math.floor(n % 60)).padStart(2, "0")}
      </h2>
      <button
        onClick={() => {
          D(false);
          R(!run);
        }}
      >
        {run ? "Pause" : "Start"}
      </button>
      <button
        onClick={() => {
          R(false);
          D(false);
          setRest(false);N(app === "Stopwatch" ? 0 : app === "Timer" ? 300 : 1500);
        }}
      >
        Reset
      </button>
      {app === "Pomodoro" && (
        <button
          onClick={() => {
            R(false);
            setRest(true);N(300);
            D(false);
          }}
        >
          Short break
        </button>
      )}
    </>
  );
}
export default function Tool({ app, p, update, priv }) {
  let [s, S] = useState(""),
    [out, O] = useState(""),
    [date, D] = useState(new Date().toLocaleDateString("sv-SE")),
    [color, C] = useState("#171717"),
    [unit, U] = useState("km → mi"),
    [src, V] = useState(""),
    [key, K] = useState(""),
    [mode, M] = useState(""),
    ref = useRef();
  useEffect(
    () => () => {
      ref.current?.close?.();
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    },
    [src],
  );
  const input = (
    <input aria-label={app} value={s} onInput={(e) => S(e.target.value)} />
  );
  let id = app === "Calendar" ? date : app;
  let field = (
    <textarea
      aria-label={app}
      value={p.views[id] || ""}
      onInput={(e) => update({ views: { ...p.views, [id]: e.target.value } })}
    />
  );
  if (app === "Music" || app === "File viewer")
    return (
      <>
        {app==="Music" && <MusicSearch/>}
        {app==="Music" && <ProMusic/>}
        <input
          type="file"
          accept={app === "Music" ? "audio/*" : undefined}
          onChange={async (e) => {
            let f = e.target.files[0];
            if (!f) return;
            M(f.type);
            V(URL.createObjectURL(f));
            if (f.type.startsWith("text") || f.type === "application/json")
              S(await f.slice(0, 500000).text());
          }}
        />
        {app === "Music" && (
          <button
            onClick={() => {
              M("audio");
              V("https://ice2.somafm.com/groovesalad-128-mp3");
            }}
          >
            SomaFM · Groove Salad
          </button>
        )}
        {src &&
          (mode.startsWith("audio") ? (
            <audio src={src} controls autoPlay />
          ) : mode.startsWith("video") ? (
            <video src={src} controls />
          ) : mode.startsWith("image") ? (
            <img alt="Selected file" width="100%" src={src} />
          ) : mode === "application/pdf" ? (
            <iframe title="PDF" src={src} />
          ) : (
            <pre style="white-space:pre-wrap">{s || "Unsupported format"}</pre>
          ))}
      </>
    );
  if (app === "Cinema")
    return (
      <button
        onClick={() => external("https://archive.org/details/feature_films")}
      >
        Browse Internet Archive films ↗
      </button>
    );
  if (app === "Calendar")
    return (
      <>
        <input
          aria-label="Day"
          type="date"
          value={date}
          onInput={(e) => D(e.target.value)}
        />
        <p>Agenda for {date}</p>
        {field}
      </>
    );
  if (["Notes", "Text editor", "Markdown"].includes(app))
    return (
      <>
        {field}
        <button
          onClick={() =>
            download(
              p.views[id] || "",
              app + (app === "Markdown" ? ".md" : ".txt"),
            )
          }
        >
          Download
        </button>
        {app === "Markdown" && (
          <article
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(marked.parse(p.views[id] || ""), {
                FORBID_TAGS: [
                  "img",
                  "style",
                  "video",
                  "audio",
                  "form",
                  "svg",
                  "math",
                ],
                FORBID_ATTR: ["style"],
              }),
            }}
          />
        )}
      </>
    );
  if (["Timer", "Stopwatch", "Pomodoro"].includes(app))
    return <Time app={app} update={update} />;
  if (app === "Drawing")
    return (
      <>
        <input
          type="color"
          aria-label="Ink"
          value={color}
          onInput={(e) => C(e.target.value)}
        />
        <button
          onClick={() => ref.current.getContext("2d").clearRect(0, 0, 960, 540)}
        >
          Clear
        </button>
        <button
          onClick={() => {
            let a = document.createElement("a");
            a.download = "drawing.png";
            a.href = ref.current.toDataURL();
            a.click();
          }}
        >
          Save PNG
        </button>
        <canvas
          class="pad"
          ref={ref}
          width="960"
          height="540"
          onPointerDown={(e) => {
            let c = e.currentTarget;
            c.setPointerCapture(e.pointerId);
            let ctx = c.getContext("2d");
            ctx.beginPath();
            ctx.moveTo(
              (e.offsetX * 960) / c.clientWidth,
              (e.offsetY * 540) / c.clientHeight,
            );
          }}
          onPointerMove={(e) => {
            if (!e.buttons) return;
            let c = e.currentTarget,
              ctx = c.getContext("2d");
            ctx.strokeStyle = color;
            ctx.lineWidth = 4;
            ctx.lineTo(
              (e.offsetX * 960) / c.clientWidth,
              (e.offsetY * 540) / c.clientHeight,
            );
            ctx.stroke();
          }}
        />
      </>
    );
  if (app === "Ambient")
    return (
      <>
        {["White noise", "Low rumble", "Ocean"].map((x, i) => (
          <button
            onClick={() => {
              ref.current?.close();
              let a = (ref.current = new AudioContext()),
                b = a.createBuffer(1, a.sampleRate * 4, a.sampleRate),
                data = b.getChannelData(0);
              for (let j = 0; j < data.length; j++)
                data[j] = (Math.random() - 0.5) * 0.18;
              let node = a.createBufferSource(),
                filter = a.createBiquadFilter();
              filter.frequency.value = [19000, 300, 1100][i];
              node.buffer = b;
              node.loop = true;
              node.connect(filter).connect(a.destination);
              node.start();
              if (i === 2) {
                let l = a.createOscillator(),
                  g = a.createGain();
                g.gain.value = 750;
                l.frequency.value = 0.14;
                l.connect(g).connect(filter.frequency);
                l.start();
              }
            }}
          >
            {x}
          </button>
        ))}
        <button
          onClick={() => {
            ref.current?.close();
            ref.current = null;
          }}
        >
          Stop
        </button>
      </>
    );
  let conversions = {
    "km → mi": (x) => x * 0.621371,
    "mi → km": (x) => x * 1.609344,
    "°C → °F": (x) => x * 1.8 + 32,
    "°F → °C": (x) => (x - 32) / 1.8,
    "kg → lb": (x) => x * 2.20462,
    "lb → kg": (x) => x / 2.20462,
    "L → gal": (x) => x / 3.78541,
  };
  if (app === "Converter")
    return (
      <>
        {input}
        <select value={unit} onChange={(e) => U(e.target.value)}>
          {Object.keys(conversions).map((x) => (
            <option>{x}</option>
          ))}
        </select>
        <h3>{conversions[unit](+s).toFixed(4)}</h3>
      </>
    );
  let help = {
    Weather: "City · Open-Meteo",
    Dictionary: "English word · Datamuse",
    Translation: "Translate with Google in a new tab",
    Calculator: "Radians · sin(PI/2), sqrt(81), log(2), 2^8",
    "AI assistant":
      "Free to use with no API key. Optionally add a Gemini key to use your own Google account.",
  };
  async function submit(e) {
    e.preventDefault();
    let q = encodeURIComponent(s.trim());
    if (!q) return;
    if (app === "Translation")
      return external(
        "https://translate.google.com/?sl=auto&tl=en&text=" +
          q +
          "&op=translate",
      );
    O("Working…");
    try {
      if (app === "Calculator") {
        if (!/^[0-9A-Za-z +*/^().,-]{1,160}$/.test(s)) throw Error();
        let val = new Parser({
          allowMemberAccess: false,
          operators: { assignment: false },
        }).evaluate(s);
        if (typeof val !== "number") throw Error();
        return O(String(val));
      }
      if (app === "QR code")
        return O(await (await import("qrcode")).default.toDataURL(s));
      async function json(url, options = {}) {
        let signal = AbortSignal.timeout(20000);
        if (!options.method || options.method === "GET")
          return fetchJson(url, { ...options, signal });
        let relay = ghostOn() ? activeRelay() : null;
        if (relay) {
          try {
            let r = await fetch(build(relay, url), {
              ...options,
              signal,
            });
            if (r.ok) return r.json();
          } catch {}
        }
        let r = await fetch(url, { ...options, signal });
        if (!r.ok) throw Error();
        return r.json();
      }
      if (app === "Dictionary")
        return O(
          (
            await json("https://api.datamuse.com/words?sp=" + q + "&md=d&max=1")
          )[0].defs[0],
        );
      if (app === "Weather") {
        let { name, latitude, longitude } = (
            await json(
              "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" +
                q,
            )
          ).results[0],
          c = (
            await json(
              "https://api.open-meteo.com/v1/forecast?latitude=" +
                latitude +
                "&longitude=" +
                longitude +
                "&current=temperature_2m,wind_speed_10m",
            )
          ).current;
        return O(
          name +
            " · " +
            c.temperature_2m +
            " °C · Wind " +
            c.wind_speed_10m +
            " km/h",
        );
      }
      if (app === "AI assistant") {
        if (key.trim()) {
          try {
            let res = await json(
              "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "x-goog-api-key": key.trim(),
                },
                body: JSON.stringify({ contents: [{ parts: [{ text: s }] }] }),
              },
            );
            let text = res.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) return O(text);
          } catch {}
        }
        // Keyless free fallback. Try directly first, then through the active
        // relay in case a network filter blocks the AI host.
        let promptUrl =
          "https://text.pollinations.ai/" + encodeURIComponent(s);
        let relay = ghostOn() ? activeRelay() : null;
        if (relay) {
          try {
            let response = await fetch(build(relay, promptUrl), {
              signal: AbortSignal.timeout(32000),
            });
            if (response.ok) return O((await response.text()).trim());
          } catch {}
        }
        try {
          let response = await fetch(promptUrl, {
            signal: AbortSignal.timeout(32000),
          });
          if (response.ok) return O((await response.text()).trim());
        } catch {}
        throw Error("AI unavailable");
      }
    } catch {
      O("No result. Check input or service availability.");
    }
  }
  return (
    <form onSubmit={submit}>
      <p>{help[app]}</p>
      {app === "AI assistant" && (
        <input
          type="password"
          aria-label="Optional Gemini API key"
          placeholder="Optional Gemini API key · leave blank for free AI"
          value={key}
          onInput={(e) => K(e.target.value)}
        />
      )}
      {input}
      <button>Run</button>
      <p aria-live="polite">
        {out.startsWith("data:image/png;base64,") ? (
          <img alt="Generated QR code" src={out} />
        ) : (
          out
        )}
      </p>
    </form>
  );
}
