import { h, Fragment } from "preact";
import { useState, useEffect, useLayoutEffect, useRef } from "preact/hooks";
import GeForceNow from "./gfn";

function useClock() {
  const [now, set] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => set(new Date()), 10000);
    return () => clearInterval(id);
  }, []);
  return now;
}
const day = (d) => d.toLocaleDateString("sv-SE");
const time = (d, p) =>
  d.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: p.clock === "12 hour",
  });
export function Lock({ p, close }) {
  const now = useClock();
  const unlock = useRef();
  useLayoutEffect(() => {
    unlock.current.focus();
  }, []);
  return (
    <button
      ref={unlock}
      class="lunar-lock"
      onClick={close}
      onKeyDown={(e) => {
        if (!e.ctrlKey && !e.altKey && !e.metaKey) {
          e.stopPropagation();
          e.preventDefault();
          close();
        }
      }}
    >
      <span>
        {now.toLocaleDateString([], {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
      </span>
      <strong>{time(now, p)}</strong>
      <span>
        {p.conditions?.label} {p.tasks?.[0]?.name}
      </span>
      <small>Click or press a key to continue</small>
    </button>
  );
}
export function Dashboard({ p, update, nav, compact = false }) {
  const now = useClock(),
    today = day(now),
    [city, setCity] = useState(p.conditions?.city || ""),
    [status, setStatus] = useState("");
  const [name, setName] = useState(""),
    [date, setDate] = useState(today);
  const tasks = p.tasks || [];
  const first = new Date(now.getFullYear(), now.getMonth(), 1),
    last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  async function weather(e) {
    e.preventDefault();
    setStatus("Loading…");
    try {
      const geo = await fetch(
        "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" +
          encodeURIComponent(city.trim()),
      ).then((r) => r.json());
      const place = geo.results[0];
      const data = await fetch(
        "https://api.open-meteo.com/v1/forecast?latitude=" +
          place.latitude +
          "&longitude=" +
          place.longitude +
          "&current=temperature_2m,wind_speed_10m",
      ).then((r) => r.json());
      update({
        conditions: {
          city: place.name,
          label:
            place.name + " · " + Math.round(data.current.temperature_2m) + "°C",
          wind: Math.round(data.current.wind_speed_10m),
          at: Date.now(),
        },
      });
      setStatus("");
    } catch {
      setStatus("Weather unavailable. Try another city.");
    }
  }
  return (
    <div class={"lunar-dashboard" + (compact ? " compact-board" : "")}>
      <div class="widget calendar-widget">
        <strong>{time(now, p)}</strong>
        <span>
          {now.toLocaleDateString([], {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </span>
        <div class="mini-month">
          {Array.from("SMTWTFS").map((x) => (
            <b>{x}</b>
          ))}
          {Array.from({ length: first.getDay() + last.getDate() }, (_, i) =>
            i < first.getDay() ? (
              <span />
            ) : (
              <span
                class={i - first.getDay() + 1 === now.getDate() ? "today" : ""}
              >
                {i - first.getDay() + 1}
              </span>
            ),
          )}
        </div>
      </div>
      <div class="widget weather-widget">
        <b>Weather</b>
        <strong>{p.conditions?.label || "Choose a city"}</strong>
        {p.conditions && (
          <small>
            {p.conditions.wind} km/h wind ·{" "}
            {new Date(p.conditions.at).toLocaleString()}
          </small>
        )}
        {!compact && (
          <form onSubmit={weather}>
            <input
              aria-label="Weather city"
              required
              placeholder="City"
              value={city}
              onInput={(e) => setCity(e.currentTarget.value)}
            />
            <button disabled={status === "Loading…"}>Update</button>
          </form>
        )}
        <small role="status">{status || "Open-Meteo"}</small>
      </div>
      <div class="widget">
        <b>Up next</b>
        {!tasks.length && <small>No reminders</small>}
        {tasks.slice(0, compact ? 2 : tasks.length).map((t) => (
          <label class="to-do">
            <input
              type="checkbox"
              onChange={() =>
                update({ tasks: tasks.filter((item) => item.id !== t.id) })
              }
            />
            {t.name}
            <small>{t.date === today ? "Today" : t.date}</small>
          </label>
        ))}
        {!compact && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              update({
                tasks: [
                  ...tasks,
                  { name: name.trim(), id: Date.now(), date },
                ].sort((a, b) => a.date.localeCompare(b.date)),
              });
              setName("");
            }}
          >
            <input
              required
              placeholder="New reminder"
              aria-label="New reminder"
              maxLength={80}
              value={name}
              onInput={(e) => setName(e.currentTarget.value)}
            />
            <input
              type="date"
              aria-label="Due date"
              required
              value={date}
              onInput={(e) => setDate(e.currentTarget.value)}
            />
            <button>Add reminder</button>
          </form>
        )}
      </div>
      <div class="widget">
        <b>Focus sessions today</b>
        <strong>{p.focusDay === today ? p.focusCount : 0}</strong>
        <button onClick={() => nav(compact ? "Dashboard" : "Pomodoro")}>
          {compact ? "Edit widgets" : "Focus timer"}
        </button>
      </div>
      {!compact && (
        <div class="widget">
          <b>About Lunar</b>
          <span>
            {p.desktop ? "Desktop" : "Website"} · {p.scene}
          </span>
          <small>
            {window.innerWidth} × {window.innerHeight} · {p.scale}%
          </small>
          <button onClick={() => nav("Customize")}>Appearance & dock</button>
        </div>
      )}
    </div>
  );
}
const services = {
  "Cloud gaming": [
    ["GeForce NOW", "https://play.geforcenow.com/"],
    ["Xbox Cloud Gaming", "https://www.xbox.com/play"],
    ["Steam", "https://store.steampowered.com/search/?term="],
    ["Epic Games", "https://store.epicgames.com/en-US/browse?q="],
    ["itch.io", "https://itch.io/search?q="],
    ["Boosteroid", "https://cloud.boosteroid.com/"],
  ],
  "Movies & TV": [
    ["Netflix", "https://www.netflix.com/search?q="],
    ["Disney+", "https://www.disneyplus.com/"],
    ["Prime Video", "https://www.primevideo.com/search?phrase="],
    ["Apple TV", "https://tv.apple.com/"],
    ["YouTube", "https://www.youtube.com/results?search_query="],
    ["Tubi", "https://tubitv.com/search/"],
    ["Pluto TV", "https://pluto.tv/"],
    ["Crunchyroll", "https://www.crunchyroll.com/search?q="],
    ["Where to watch", "https://www.justwatch.com/us/search?q="],
  ],
  "Web apps": [
    ["Google", "https://www.google.com/search?q="],
    ["ChatGPT", "https://chatgpt.com/"],
    ["Discord", "https://discord.com/app"],
    ["TikTok", "https://www.tiktok.com/"],
  ],
};
export function Entertainment() {
  const [term, set] = useState("");
  return (
    <>
      <div class="cloud-banner">
        <small>CLOUD GAMING</small>
        <h2>GeForce NOW · native integration</h2>
        <p>
          Stream your library with your NVIDIA account. LUNAR can hand off to the
          native desktop client, open a game's deep link through the relay, or
          generate a native launcher shortcut.
        </p>
        <GeForceNow />
      </div>
      <input
        type="search"
        aria-label="Find a game or movie"
        placeholder="Find a game or movie"
        value={term}
        onInput={(e) => set(e.currentTarget.value)}
      />
      <p>
        Choose a provider to open its site. Search providers receive your title.
      </p>
      {Object.entries(services).map(([group, items]) => (
        <>
          <h3>{group}</h3>
          <div class="service-grid">
            {items.map(([name, url], i) => {
              const searchable = url.endsWith("=") || name === "Tubi";
              return (
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href={
                    url + (searchable ? encodeURIComponent(term.trim()) : "")
                  }
                >
                  <span style={{ "--tone": i * 61 + 123 + "deg" }}>
                    {name[0]}
                  </span>
                  {name}
                  <small>{searchable && term ? "Search ↗" : "Open ↗"}</small>
                </a>
              );
            })}
          </div>
        </>
      ))}
    </>
  );
}

export function Markets() {
  const [currency, unit] = useState("usd"),
    [rows, set] = useState([]),
    [message, report] = useState(""),
    [selected, pick] = useState("bitcoin"),
    [term, filter] = useState(""),
    [days, period] = useState(1),
    [refresh, reload] = useState(0),
    [line, draw] = useState([]);
  const coin = rows.find((c) => c.id === selected) || rows[0];
  const format = (n) =>
    n == null
      ? "—"
      : n.toLocaleString(undefined, {
          style: "currency",
          currency,
          maximumFractionDigits: n < 1 ? 6 : 2,
        });
  useEffect(() => {
    let cancelled = false;
    set([]);
    report("Loading markets…");
    fetch(
      "https://api.coingecko.com/api/v3/coins/markets?vs_currency=" +
        currency +
        "&order=market_cap_desc&per_page=100&sparkline=true",
    )
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (!Array.isArray(data) || !data.length) throw Error();
        set(data);
        report("Updated " + new Date().toLocaleTimeString());
      })
      .catch(() => {
        if (!cancelled)
          report("Market data unavailable. Try refreshing later.");
      });
    return () => {
      cancelled = true;
    };
  }, [currency, refresh]);
  useEffect(() => {
    let cancelled = false;
    draw([]);
    if (!coin || days <= 7) return;
    fetch(
      "https://api.coingecko.com/api/v3/coins/" +
        encodeURIComponent(coin.id) +
        "/market_chart?vs_currency=" +
        currency +
        "&days=" +
        days,
    )
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) draw(d.prices.map((p) => p[1]));
      })
      .catch(() => {
        if (!cancelled) draw(null);
      });
    return () => {
      cancelled = true;
    };
  }, [coin, currency, days]);
  const values =
    days <= 7 ? coin?.sparkline_in_7d?.price?.slice(-24 * days) : line;
  const low = Math.min(...(values || [])),
    high = Math.max(...(values || []));
  const visible = rows.filter((c) =>
    (c.name + " " + c.symbol).toLowerCase().includes(term.toLowerCase()),
  );
  return (
    <>
      <div class="row wrap">
        <b>Top 100</b>
        <select
          aria-label="Currency"
          value={currency}
          onChange={(e) => unit(e.currentTarget.value)}
        >
          {["usd", "eur", "gbp", "cad"].map((c) => (
            <option value={c}>{c.toUpperCase()}</option>
          ))}
        </select>
        <input
          aria-label="Filter assets"
          placeholder="Filter assets"
          value={term}
          onInput={(e) => filter(e.currentTarget.value)}
        />
        <button onClick={() => reload(refresh + 1)}>Refresh</button>
      </div>
      <p role="status">
        {message} · <a href="https://www.coingecko.com/">CoinGecko</a>
      </p>
      {coin && (
        <div class="market-view">
          <div class="coin-list">
            {visible.map((c) => (
              <button
                aria-pressed={coin.id === c.id}
                onClick={() => pick(c.id)}
              >
                {c.name} <small>{c.symbol.toUpperCase()}</small>
                <b>{format(c.current_price)}</b>
              </button>
            ))}
            {!visible.length && "No matches"}
          </div>
          <div>
            <h3>
              {coin.name} · #{coin.market_cap_rank}
            </h3>
            <h2>{format(coin.current_price)}</h2>
            <p>24h change {coin.price_change_percentage_24h?.toFixed(2)}%</p>
            <div class="row wrap">
              {[1, 7, 30, 365].map((n, i) => (
                <button aria-pressed={days === n} onClick={() => period(n)}>
                  {["1D", "1W", "1M", "1Y"][i]}
                </button>
              ))}
            </div>
            {values?.length > 1 ? (
              <svg
                viewBox="0 0 400 152"
                role="img"
                aria-label={coin.name + " price over " + days + " days"}
                style="width:100%"
              >
                <polyline
                  stroke={values.at(-1) >= values[0] ? "#62e4ae" : "#ff7787"}
                  stroke-width="2"
                  fill="none"
                  points={values
                    .map((v, i) =>
                      [
                        (400 * i) / (values.length - 1),
                        146 - ((v - low) / (high - low || 1)) * 140,
                      ].join(","),
                    )
                    .join(" ")}
                />
              </svg>
            ) : (
              <p>{values ? "Loading chart…" : "Chart unavailable"}</p>
            )}
            <p>
              Market cap {format(coin.market_cap)}
              <br />
              24h high {format(coin.high_24h)}
              <br />
              24h low {format(coin.low_24h)}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
const songs = {
  "Jingle Bells":
    "EEE-EEE-EGCDE---FFFFFEEEEDDE D-G-EEE-EEE-EGCDE---FFFFFEEEGGFD C---",
  "Joy to the World": "c-BAG-FE-D-C--G-A--A-B--B-c---ccBAGGFEc-cBAGGFE",
  "Ode to Joy": "EEFGGFEDCCDEEDD-EEFGGFEDCCDE DCC-",
};
function carol(name) {
  const notes = songs[name].replaceAll(" ", ""),
    rate = 16000,
    step = 4480,
    size = notes.length * step,
    buf = new ArrayBuffer(44 + 2 * size),
    v = new DataView(buf);
  function word(i, n) {
    v.setUint32(i, n, true);
  }
  function tag(i, s) {
    Array.from(s).forEach((c, k) => v.setUint8(i + k, c.charCodeAt()));
  }
  tag(0, "RIFF");
  word(4, 36 + 2 * size);
  tag(8, "WAVEfmt ");
  word(16, 16);
  word(20, 65537);
  word(24, rate);
  word(28, 2 * rate);
  word(32, 1048578);
  tag(36, "data");
  word(40, 2 * size);
  const pitch = {
    C: 262,
    D: 294,
    E: 330,
    F: 349,
    G: 392,
    A: 440,
    B: 494,
    c: 523,
  };
  for (let i = 0; i < size; i++) {
    const t = (i % step) / rate,
      x = 2 * Math.PI * (pitch[notes[Math.floor(i / step)]] || 0) * t;
    v.setInt16(
      44 + 2 * i,
      12500 *
        (Math.sin(x) + 0.23 * Math.sin(2 * x)) *
        Math.exp(-12 * t) *
        Math.min(1, t * 150, (0.28 - t) * 150),
      true,
    );
  }
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}
export function MusicSearch() {
  const [query, set] = useState(""),
    [tracks, list] = useState([]),
    [current, play] = useState(null),
    [msg, report] = useState("");
  const last = useRef(0);
  useEffect(
    () => () => {
      if (current?.src.startsWith("blob:")) URL.revokeObjectURL(current.src);
    },
    [current],
  );
  async function search(q) {
    if (!q.trim()) return;
    const id = ++last.current;
    set(q);
    report("Searching…");
    list([]);
    try {
      const response = await fetch(
        "https://itunes.apple.com/search?media=music&entity=song&limit=20&term=" +
          encodeURIComponent(q),
      );
      const items = (await response.json()).results.filter((t) => t.previewUrl);
      if (id === last.current) {
        list(items);
        report(items.length ? "Apple Music previews" : "No previews found.");
      }
    } catch {
      if (id === last.current)
        report("Previews unavailable. Try a music service below.");
    }
  }
  return (
    <div class="music-finder">
      <form
        class="row wrap"
        onSubmit={(e) => {
          e.preventDefault();
          search(query);
        }}
      >
        <input
          type="search"
          aria-label="Search music"
          required
          placeholder="Search songs or artists"
          value={query}
          onInput={(e) => set(e.currentTarget.value)}
        />
        <button class="primary">Search music</button>
      </form>
      <div class="row wrap">
        {Object.entries({
          Spotify: "https://open.spotify.com/search/",
          "Apple Music": "https://music.apple.com/us/search?term=",
          "YouTube Music": "https://music.youtube.com/search?q=",
          SoundCloud: "https://soundcloud.com/search?q=",
        }).map(([name, url]) => (
          <a
            href={url + encodeURIComponent(query)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {name} ↗
          </a>
        ))}
      </div>
      {current && (
        <div class="widget">
          <b>{current.title}</b>
          <audio
            key={current.src}
            src={current.src}
            controls
            autoPlay
            onError={() => report("Playback unavailable.")}
          />
        </div>
      )}
      <p role="status">{msg}</p>
      <div class="track-list">
        {tracks.map((t) => (
          <button
            onClick={() =>
              play({
                src: t.previewUrl,
                title: t.trackName + " · " + t.artistName,
              })
            }
          >
            <img width="42" height="42" src={t.artworkUrl60} alt="" />
            <span>
              {t.trackName}
              <br />
              <small>{t.artistName}</small>
            </span>
            ▶
          </button>
        ))}
      </div>
      <h3>Built-in holiday music</h3>
      <div class="row wrap">
        {Object.keys(songs).map((title) => (
          <button onClick={() => play({ src: carol(title), title })}>
            ♫ {title}
          </button>
        ))}
      </div>
      <h3>Holiday mixes</h3>
      <div class="row wrap">
        {["Christmas lofi", "Christmas jazz", "Winter piano"].map((q) => (
          <button onClick={() => search(q)}>{q}</button>
        ))}
      </div>
      <h3>Files & radio</h3>
    </div>
  );
}
export function Cast() {
  const ref = useRef(),
    [url, set] = useState(""),
    [msg, say] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function choose() {
    const v = ref.current;
    try {
      if (v.remote) await v.remote.prompt();
      else if (v.webkitShowPlaybackTargetPicker)
        v.webkitShowPlaybackTargetPicker();
      else say("Use the browser’s Cast menu to share this tab.");
    } catch {
      say("No display selected. Use the browser’s Cast menu or try again.");
    }
  }
  return (
    <div class="widget">
      <b>Cast a local video</b>
      <input
        type="file"
        aria-label="Video to cast"
        accept="video/*"
        onChange={(e) => {
          const file = e.currentTarget.files[0];
          if (file) {
            set(URL.createObjectURL(file));
            say("");
          }
        }}
      />
      {url && (
        <>
          <video
            controls
            playsInline
            ref={ref}
            src={url}
            style="max-width:100%;max-height:40vh"
          />
          <button onClick={choose}>Choose display</button>
        </>
      )}
      <small role="status">
        {msg ||
          "Select a video, then use the device picker to choose a display."}
      </small>
    </div>
  );
}
