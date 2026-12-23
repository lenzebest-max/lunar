import {
  TrainFront,
  Trophy,
  Store,
  Bike,
  Orbit,
  Footprints,
  Mountain,
  Rabbit,
  Goal,
  Volleyball,
  Zap,
  CarFront,
  Gamepad2,
  Puzzle,
  Ghost,
  Dices,
  Swords,
  Flag,
  Tent,
  Trees,
  Rocket,
  Joystick,
  Crown,
  Bus,
  Users,
  Brain,
  Blocks,
  Music,
  Heart,
  Compass,
  Globe,
  Plane,
  Shirt,
  Apple,
  CookingPot,
  Cat,
} from "lucide";
import { h, Fragment } from "preact";
import { useState, useEffect, useRef, useMemo } from "preact/hooks";
import { full } from "./main";
import { launchGameDirect, launchPreparedGame, resolveWorkingGameHtml, resolveWorkingGameUrl } from "./game-launch";
import { prewarmGame } from "./offline-games.mjs";

const additions = [
  ["hextris", "Hextris", "Puzzle", "https://hextris.io/"],
  ["astray", "Astray", "Arcade", "https://wwwtyro.github.io/Astray/"],
  [
    "clumsy-bird",
    "Clumsy Bird",
    "Arcade",
    "https://ellisonleao.github.io/clumsy-bird/",
  ],
  [
    "radius-raid",
    "Radius Raid",
    "Action",
    "https://jackrugile.github.io/radius-raid/",
  ],
].map(([slug, name, genre, url]) => ({
  id: "indie-" + slug,
  name,
  genre,
  url,
  tags: ["New"],
}));
additions.unshift({
  id: "minecraft-26-3",
  name: "Minecraft 26.3",
  genre: "Sandbox",
  url: "https://eaglercraft.com/play?version=26.3",
  tags: ["New", "Sandbox", "Multiplayer"],
  desc: "Minecraft 26.3 (Eaglercraft) — block building, survival and servers, streamed straight into the browser as pure game HTML.",
});

const catalogs = new Map();
function catalog(path) {
  if (!catalogs.has(path))
    catalogs.set(
      path,
      fetch(path)
        .then((r) => {
          if (!r.ok) throw Error(r.statusText);
          return r.json();
        })
        .catch((error) => {
          catalogs.delete(path);
          throw error;
        }),
    );
  return catalogs.get(path);
}
export default function Games({ page, p, update, hidden }) {
  let [local, L] = useState([]),
    [web, W] = useState([]),
    [icons, setIcons] = useState({}),
    [limit, more] = useState(36),
    [q, Q] = useState(""),
    [sort, order] = useState(p.gameSort || "Featured"),
    [shelf, setShelf] = useState("Browse"),
    [genre, G] = useState("All"),
    [id, S] = useState(page === "Games" ? location.hash.slice(6) : ""),
    [play, P] = useState(0),
    [qr, QR] = useState(null),
    [direct, setDirect] = useState(null),
    [launchMsg, setLaunchMsg] = useState(""),
    [embedUrl, setEmbedUrl] = useState(""),
    [embedHtml, setEmbedHtml] = useState(""),
    [embedLoading, setEmbedLoading] = useState(false),
    [embedFallbacks, setEmbedFallbacks] = useState([]),
    [prepared, setPrepared] = useState(null),
    [prep, setPrep] = useState({ status: "idle", done: 0, total: 0, cached: 0 }),
    autoEmbed = useRef(""),
    prepareId = useRef(0),
    relayTries = useRef(0),
    box = useRef();
  useEffect(() => {
    setEmbedUrl("");
    setEmbedHtml("");
    setEmbedFallbacks([]);
    setLaunchMsg("");
    setEmbedLoading(false);
    relayTries.current = 0;
  }, [id]);
  function switchEmbedFallback() {
    if (!embedFallbacks || embedFallbacks.length < 2 || !embedUrl) return false;
    const index = embedFallbacks.indexOf(embedUrl);
    const next =
      embedFallbacks[(index + 1 + embedFallbacks.length) % embedFallbacks.length];
    if (!next || next === embedUrl) return false;
    setEmbedUrl(next);
    setLaunchMsg("Switching source…");
    return true;
  }
  // If the chosen front is blocked/offline on this network, automatically
  // rotate to the next working cloaked relay instead of showing an offline game.
  useEffect(() => {
    if (!embedUrl || embedHtml || !embedFallbacks || embedFallbacks.length < 2) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    fetch(embedUrl, {
      method: "GET",
      headers: { Range: "bytes=0-64" },
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        try {
          response.body?.cancel?.();
        } catch {}
        clearTimeout(timer);
        if (cancelled) return;
        if ((response.status >= 500 || response.status === 429 || response.status === 403) && relayTries.current < 6) {
          relayTries.current++;
          switchEmbedFallback();
        }
      })
      .catch(() => {
        clearTimeout(timer);
        if (cancelled) return;
        if (relayTries.current < 6) {
          relayTries.current++;
          switchEmbedFallback();
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [embedUrl, embedHtml, embedFallbacks]);
  useEffect(() => {
    if (!embedHtml || !embedUrl) return;
    const timer = setTimeout(() => {
      try {
        const frame = box.current?.querySelector("iframe.embedded-frame");
        const doc = frame?.contentDocument;
        if (!doc) return;
        const hasMedia = doc.querySelector("canvas,iframe,video,embed,object");
        const text = (doc.body?.innerText || "").trim();
        const htmlLen = (doc.body?.innerHTML || "").length;
        if (!hasMedia && text.length < 20 && htmlLen < 900) {
          setEmbedHtml("");
          setLaunchMsg("Switched source.");
        }
      } catch {}
    }, 7000);
    return () => clearTimeout(timer);
  }, [embedHtml, embedUrl]);
  useEffect(() => {
    catalog("./game-icons.json")
      .then(setIcons)
      .catch(() => {});
    catalog("./direct-games.json")
      .then((data) => setDirect(data.games || {}))
      .catch(() => setDirect({}));
    catalog("./directory.json")
      .then(W)
      .catch(() => alert("External game directory unavailable."));
    catalog("./catalog.json")
      .then((rows) =>
        L([
          ...rows.map((x) => ({
            ...x,
            genre:
              x.genre ||
              (x.id === "undead"
                ? "Horror"
                : ["net", "bridges", "tents"].includes(x.id)
                  ? "Strategy"
                  : "Puzzle"),
          })),
        ]),
      )
      .catch(() =>
        alert(
          "Catalog unavailable right now.",
        ),
      );
  }, []);

  /* The game list is the real web directory (1,500+ external games, routed
     through the chained relay) plus the indie additions. No local mini-games. */
  const list = useMemo(
    () => [...web, ...additions].filter((x) => !hidden.includes(x.id)),
    [web, additions, hidden],
  );
  const genres = useMemo(
    () => [
      ...new Set([
        "All",
        "Web",
        "Arcade",
        "Retro",

        ...list.flatMap((x) => [x.genre, ...(x.tags || [])]).sort(),
      ]),
    ],
    [list],
  );
  const keys = useMemo(
    () =>
      new Map(
        list.map((x) => [
          x,
          [x.name, x.genre, x.author, ...(x.tags || [])]
            .join(" ")
            .toLowerCase(),
        ]),
      ),
    [list],
  );

  async function startEmbedded(game, entry) {
    if (!game?.url) return;
    setLaunchMsg("Loading game…");
    setEmbedLoading(true);
    setEmbedHtml("");
    setEmbedUrl("");
    setEmbedFallbacks([]);
    relayTries.current = 0;
    try {
      let result;
      try {
        result = await resolveWorkingGameHtml(game, entry);
      } catch {
        const fallback = await resolveWorkingGameUrl(game, entry);
        result = { html: "", url: fallback.url };
      }
      setEmbedUrl(result.url);
      setEmbedFallbacks(result.fallbacks || []);
      setEmbedHtml(result.html || "");
      setLaunchMsg(
        result.html
          ? "Game loaded."
          : "Game loaded.",
      );
    } catch (error) {
      setLaunchMsg("Could not load this game.");
    } finally {
      setEmbedLoading(false);
    }
  }

  // Resolve the fastest clean lesson URL and pre-cache the whole game
  // (HTML, scripts, WASM, data, media, images) into Cache Storage so the new
  // activity tab opens instantly and keeps working with Wi-Fi switched off.
  async function prepareGame(game, entry) {
    if (!game?.url) return;
    const myId = ++prepareId.current;
    setPrepared(null);
    setLaunchMsg("");
    setPrep({ status: "resolving", done: 0, total: 0, cached: 0 });
    try {
      let result;
      try {
        result = await resolveWorkingGameHtml(game, entry);
      } catch {
        const fallback = await resolveWorkingGameUrl(game, entry);
        result = {
          html: "",
          url: fallback.url,
          fallbacks: fallback.fallbacks || [fallback.url],
          target: fallback.target,
        };
      }
      if (myId !== prepareId.current) return;
      setPrepared(result);
      setPrep({ status: "caching", done: 0, total: 1, cached: 0 });
      const cached = await prewarmGame(result.url, (progress) => {
        if (myId === prepareId.current) {
          setPrep({
            status: "caching",
            done: progress.done || 0,
            total: progress.total || 1,
            cached: progress.cached || 0,
          });
        }
      });
      if (myId !== prepareId.current) return;
      if (cached.shellUrl) {
        setPrepared((old) => (old ? { ...old, shellUrl: cached.shellUrl } : old));
        setPrep({
          status: "ready",
          offlineReady: true,
          done: cached.total || 1,
          total: cached.total || 1,
          cached: cached.cached || 0,
        });
      } else {
        setPrep({
          status: "ready",
          offlineReady: false,
          done: cached.total || 1,
          total: cached.total || 1,
          cached: cached.cached || 0,
        });
      }
    } catch (error) {
      if (myId === prepareId.current) {
        setPrep({ status: "error", error: String(error?.message || error), done: 0, total: 0, cached: 0 });
      }
    }
  }

  const g = list.find((x) => x.id === id);
  // Never auto-open/auto-embed external games. Instead prepare the offline
  // cache and show the warning gate with the "Open activity tab" button.
  useEffect(() => {
    if (!g || !g.url || direct === null) return;
    if (autoEmbed.current === g.id) return;
    autoEmbed.current = g.id;
    prepareGame(g, direct[g.id]);
  }, [g?.id, direct]);

  const term = q.trim().toLowerCase();
  let fav = p.favorites,
    stats = p.stats,
    recent = useMemo(
      () =>
        list
          .filter((x) => stats[x.id]?.time)
          .sort((a, b) => stats[b.id].time - stats[a.id].time),
      [list, stats],
    ),
    all = useMemo(
      () =>
        page === "Favorites" ? list.filter((x) => fav.includes(x.id)) : list,
      [page, list, fav],
    );
  let matches = useMemo(() => {
    let rows = all.filter(
      (x) =>
        keys.get(x).includes(term) &&
        (genre === "All" ||
          (genre === "On Lunar" && !x.url) ||
          (genre === "Web" && x.url) ||
          x.tags?.includes(genre) ||
          x.genre === genre) &&
        (shelf === "Browse" ||
          (shelf === "Saved" ? fav.includes(x.id) : stats[x.id]?.time)),
    );
    if (sort === "Name") rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "Recently opened")
      rows.sort((a, b) => (stats[b.id]?.time || 0) - (stats[a.id]?.time || 0));
    if (sort === "Most opened")
      rows.sort(
        (a, b) => (stats[b.id]?.count || 0) - (stats[a.id]?.count || 0),
      );
    if (sort === "Favorites first")
      rows.sort(
        (a, b) => Number(fav.includes(b.id)) - Number(fav.includes(a.id)),
      );
    return rows;
  }, [all, keys, term, genre, sort, stats, fav, shelf]);
  function stat(change) {
    update((old) => ({
      stats: { ...old.stats, [id]: { ...old.stats[id], ...change } },
    }));
  }
  function choose(id) {
    P(0);
    S(id);
    scrollTo(0, 0);
  }
  function card(x) {
    let hue = [...x.id].reduce(
      (a, c) => (a * 31 + c.charCodeAt(0)) >>> 0,
      0,
    ) % 360;
    return (
      <button key={x.id} class="game" onClick={() => choose(x.id)}>
        {x.url ? (
          <Cover game={x} icon={icons[x.id]} />
        ) : x.icon ? (
          <div class="poster arcade-poster" style={{ "--h": hue + "deg" }}>
            <strong>{x.icon}</strong>
          </div>
        ) : (
          <img alt="" loading="lazy" src={"./covers/" + x.id + ".png"} />
        )}
        <b>
          {fav.includes(x.id) && <span aria-label="Saved" class="saved-mark" />}
          {x.name}
        </b>
        <small>
          {x.genre} · Game
        </small>
      </button>
    );
  }
  function rail(label, a) {
    return (
      a.length > 0 && (
        <>
          <h3>{label}</h3>
          <div class="rail">{a.slice(0, 9).map(card)}</div>
        </>
      )
    );
  }
  if (g) {
    /* External games launch their real playable build directly in a new tab
       through the relay pool — no host website page inside LUNAR. Local
       (on-Lunar) games stay same-origin. */
    let s = stats[id] || {},
      url = location.href.split("#")[0] + "#game=" + id;
    const directInfo = direct?.[g.id];
    return (
      <>
        <button onClick={() => choose("")}>← Activities</button>
        <h3>
          {g.name} · {g.genre}
        </h3>
        {!play && g.desc && <p>Play this game.</p>}
        <div ref={box} class="lunar-player">
          {g.url && (
            <div class={"offline-gate" + (prep.status === "ready" ? " ready" : "") + (prep.status === "error" ? " error" : "")}>
              <div class="offline-gate-icon" aria-hidden="true">⚠️</div>
              <div class="offline-gate-text">
                <b>Turn Wi-Fi off immediately after opening</b>
                <p>
                  Press <strong>Open activity tab</strong>, then switch Wi-Fi off straight away. The game is being
                  pre-loaded onto this device, so it keeps running offline and Deledao can't reach it.
                </p>
                <div class="offline-gate-status" role="status" aria-live="polite">
                  {prep.status === "resolving" && "Finding the fastest working source..."}
                  {prep.status === "caching" &&
                    "Caching activity for offline play... " +
                      (prep.total ? Math.min(100, Math.round((prep.done / prep.total) * 100)) : 0) +
                      "% (" + prep.done + "/" + prep.total + " files)"}
                  {prep.status === "ready" &&
                    (prep.offlineReady === false
                      ? "Ready (online only) — offline cache unavailable here; reload once to enable offline play."
                      : "Ready offline — " + prep.cached + " files cached. Press Open activity tab, then turn Wi-Fi off immediately.")}
                  {prep.status === "error" && "Preparation failed: " + (prep.error || "unknown error") + ". Tap Retry."}
                  {prep.status === "idle" && "Preparing activity..."}
                </div>
                <div class="offline-gate-progress" aria-hidden="true">
                  <i
                    style={{
                      width:
                        prep.status === "ready"
                          ? "100%"
                          : prep.status === "caching" && prep.total
                            ? Math.max(6, Math.min(100, Math.round((prep.done / prep.total) * 100))) + "%"
                            : "6%",
                    }}
                  />
                </div>
              </div>
              <button
                type="button"
                class="primary offline-gate-btn"
                disabled={prep.status !== "ready" && prep.status !== "error"}
                onClick={() => {
                  if (prep.status === "error") {
                    prepareGame(g, directInfo);
                    return;
                  }
                  if (!prepared || prep.status !== "ready") return;
                  stat({ count: (s.count || 0) + 1, time: Date.now() });
                  setLaunchMsg("Activity tab opened — turn Wi-Fi off NOW.");
                  try {
                    launchPreparedGame(g, prepared);
                  } catch (error) {
                    setLaunchMsg("Could not open activity tab: " + (error?.message || error));
                  }
                }}
              >
                {prep.status === "ready"
                  ? "Open activity tab"
                  : prep.status === "error"
                    ? "Retry"
                    : "Preparing..."}
              </button>
            </div>
          )}
          <div class="row wrap">
            {!g.url && (
              <button
                class="primary"
                onClick={() => {
                  stat({ count: (s.count || 0) + 1, time: Date.now() });
                  P(play + 1);
                }}
              >
                {play ? "Restart" : "Open"}
              </button>
            )}
            <button
              onClick={() =>
                update({
                  favorites: fav.includes(id)
                    ? fav.filter((x) => x !== id)
                    : [...fav, id],
                })
              }
            >
              {fav.includes(id) ? "♥ Saved" : "♡ Favorite"}
            </button>
            <select
              aria-label="Rating"
              value={s.rating || ""}
              onChange={(e) => stat({ rating: e.target.value })}
            >
              <option value="">Rate</option>
              {[1, 2, 3, 4, 5].map((x) => (
                <option>{x} ★</option>
              ))}
            </select>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(url);
                alert("Copied");
              }}
            >
              Copy link
            </button>
            <button
              onClick={async () =>
                QR(
                  qr?.id === id
                    ? null
                    : {
                        id,
                        image: await (
                          await import("qrcode")
                        ).default.toDataURL(url),
                      },
                )
              }
            >
              QR
            </button>
          </div>
          {qr?.id === id && <img alt="QR code" src={qr.image} />}
          {!g.url && !!play && (
            <div class="embedded-game" key={play}>
              <div class="embedded-game-bar">
                <span class="badge">Game</span>
                <button
                  type="button"
                  onClick={() => {
                    const frame = box.current?.querySelector("iframe");
                    frame?.requestFullscreen?.().catch(() => full(box.current));
                  }}
                >
                  Fullscreen
                </button>
                {g.url && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await launchGameDirect(g, directInfo, { mode: "blank" });
                      } catch (error) {
                        setLaunchMsg("Could not launch: " + (error?.message || error));
                      }
                    }}
                  >
                    Open separate tab
                  </button>
                )}
                {g.url && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmbedUrl("");
                      setEmbedHtml("");
                      setLaunchMsg("");
                    }}
                  >
                    Close
                  </button>
                )}
              </div>
              <iframe
                title="Game"
                class={g.url ? "web-play embedded-frame" : "play-frame"}
                src={g.url ? (embedHtml ? undefined : embedUrl) : g.src || "./play/" + id + ".html"}
                srcdoc={g.url && embedHtml ? embedHtml : undefined}
                sandbox={
                  g.url
                    ? "allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation"
                    : undefined
                }
                referrerpolicy="no-referrer"
                allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write; camera; microphone"
                allowFullScreen
                onError={() => {
                  if (!switchEmbedFallback())
                    setLaunchMsg("Could not load this game. Try another tab.");
                }}
              />
            </div>
          )}
          {embedLoading && <p class="skeleton">Loading game…</p>}
          {launchMsg && (
            <p role="status" class="game-launch-status">
              {launchMsg}
            </p>
          )}
        </div>
        <p>
          {g.url
            ? "Opens this game in its own tab"
            : g.src
              ? "Built in · works offline"
              : "Simon Tatham & contributors"}{" "}
          · {s.count || 0} opens
        </p>
        {rail(
          "Related",
          list
            .filter((x) => x !== g)
            .sort(
              (a, b) =>
                Number(b.genre === g.genre) - Number(a.genre === g.genre),
            ),
        )}
      </>
    );
  }
  return (
    <>
      {page === "Favorites" && (
        <>
          <h3>Achievements</h3>
          <p>
            {[
              recent.length > 0 && "First launch",
              recent.length >= 5 && "Explorer · five activities",
              fav.length >= 3 && "Collector · three favorites",
              Object.values(stats).some((x) => x.best >= 10) &&
                "High scorer · ten points",
            ]
              .filter(Boolean)
              .join(" / ") || "Open an activity to unlock your first achievement."}
          </p>
        </>
      )}
      <section class="game-tools">
        <div class="row wrap">
          {(page === "Games"
            ? ["Browse", "Saved", "Recent"]
            : ["Browse", "Recent"]
          ).map((label) => (
            <button
              aria-pressed={shelf === label}
              onClick={() => {
                setShelf(label);
                more(36);
              }}
            >
              {label}
            </button>
          ))}
          <button
            disabled={!matches.length}
            onClick={() =>
              choose(matches[Math.floor(Math.random() * matches.length)].id)
            }
          >
            Surprise me
          </button>
          <select
            aria-label="Card size"
            value={p.gameSize || "Standard"}
            onChange={(e) => update({ gameSize: e.currentTarget.value })}
          >
            {["Compact", "Standard", "Large"].map((size) => (
              <option>{size}</option>
            ))}
          </select>
        </div>
        <div class="row wrap">
          <input
            aria-label="Find game"
            type="search"
            placeholder="Search activities, subjects or tags"
            value={q}
            onInput={(e) => {
              more(36);
              Q(e.currentTarget.value);
            }}
          />
          <select
            aria-label="Genre"
            value={genre}
            onChange={(e) => {
              more(36);
              G(e.target.value);
            }}
          >
            {genres.map((x) => (
              <option>{x}</option>
            ))}
          </select>
          <select
            aria-label="Sort activities"
            value={sort}
            onChange={(e) => {
              order(e.target.value);
              update({ gameSort: e.target.value });
              more(36);
            }}
          >
            {[
              "Featured",
              "Name",
              "Recently opened",
              "Most opened",
              "Favorites first",
            ].map((x) => (
              <option>{x}</option>
            ))}
          </select>
        </div>
        <div class="genre-strip">
          {[
            "All",
            "Two-player",
            "Sports",
            "Racing",
            "Arcade",
            "Puzzle",
            "Action",
            "New",
          ].map((tag) => (
            <button
              aria-pressed={genre === tag}
              onClick={() => {
                G(tag);
                more(36);
              }}
            >
              {tag}
            </button>
          ))}
        </div>
      </section>
      <section class="game-library" data-size={p.gameSize || "Standard"}>
        {/* Every game is shown straight away in the grid — no horizontal
            rails pushing the grid below the fold. */}
        <div class="row wrap">
          <h3>
            {page === "Favorites"
              ? "Saved"
              : genre === "All"
                ? "Activities"
                : genre}{" "}
            · {matches.length}
          </h3>
          {(q || genre !== "All" || shelf !== "Browse") && (
            <button
              onClick={() => {
                Q("");
                G("All");
                setShelf("Browse");
                more(36);
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        <div class="grid">{matches.slice(0, limit).map(card)}</div>
      </section>
      {limit < matches.length && (
        <button class="load" onClick={() => more(limit + 36)}>
          Show more · {matches.length - limit} left
        </button>
      )}
      {!matches.length && (
        <p>
          {(page === "Favorites" || shelf === "Saved") && !fav.length
            ? "Open an activity and choose Save to keep it here."
            : shelf === "Recent" && !recent.length
              ? "Open an activity to see it here."
              : "No activities match. Try another title or select All genres."}
        </p>
      )}
      <p>
        <a href="./play/LICENCE">Puzzle credits & MIT license</a>
      </p>
    </>
  );
}

function host(x) {
  return x.url.includes("poki.com/") ? "Poki" : "TwoPlayerGames";
}
const symbols = {
  "Subway Surfers": TrainFront,
  "Retro Bowl": Trophy,
  "Monkey Mart": Store,
  "Moto X3M": Bike,
  "Stickman Hook": Orbit,
  "Temple Run 2": Footprints,
  "Level Devil": Mountain,
  "Crossy Road": Rabbit,
  "Soccer Random": Goal,
  "Basketball Stars": Volleyball,
  "Tunnel Rush": Zap,
  "Smash Karts": CarFront,
  "Master Chess": Crown,
  "Real Bus Driving": Bus,
  Sports: Trophy,
  Basketball: Volleyball,
  Soccer: Goal,
  Racing: Flag,
  Platformer: Blocks,
  Driving: CarFront,
  Retro: Joystick,
  Strategy: Crown,
  Puzzle,
  Horror: Ghost,
  Adventure: Compass,
  Action: Zap,
  Fighting: Swords,
  Parkour: Mountain,
  Running: Footprints,
  Simulation: Store,
  Multiplayer: Users,
  "Two-player": Users,
  Music,
  Animals: Cat,
  Beauty: Heart,
  Food: Apple,
  Cooking: CookingPot,
  Brain,
  Board: Dices,
  "Dress-up": Shirt,
};
function Cover({ game: x, icon }) {
  let [broken, setBroken] = useState(false),
    glyph = symbols[x.name] || symbols[x.genre] || Gamepad2;
  let n = [...x.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 0);
  if (x.url && icon && !broken)
    return (
      <div class="poster art">
        <img
          class="game-icon"
          alt=""
          loading="lazy"
          decoding="async"
          src={icon}
          onError={() => setBroken(true)}
        />
        <span>▶</span>
      </div>
    );
  return (
    <div class="poster" style={{ "--h": (n % 360) + "deg" }}>
      {x.id === "web-basket-random" ? (
        <svg viewBox="0 0 160 90">
          <circle
            cx="80"
            cy="45"
            r="37"
            fill="#ef8e49"
            stroke="#171717"
            stroke-width="3"
          />
          <path
            d="M43 45H117M80 8V82M58 15Q86 45 58 75M102 15Q74 45 102 75"
            stroke="#151515"
            fill="none"
            stroke-width="3"
          />
        </svg>
      ) : x.id === "web-drive-mad" ? (
        <img alt="" src="./covers/drive.svg" />
      ) : (
        <svg
          class="glyph"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          {glyph.map(([tag, props]) => h(tag, props))}
        </svg>
      )}
      <span>▶</span>
    </div>
  );
}
