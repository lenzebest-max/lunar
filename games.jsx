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
import { full, external, I } from "./main";
const originals = [
  [
    "drive",
    "Night Shift",
    "Racing",
    "Dodge traffic. Tap either side or use ← and → to steer.",
  ],
  [
    "jump",
    "Moonbound",
    "Platformer",
    "Leap over the spikes. Tap or press Space to jump.",
  ],
  [
    "bat",
    "Rebound",
    "Sports",
    "Return the ball. Touch to move or use ← and →.",
  ],
  [
    "land",
    "Soft Landing",
    "Simulation",
    "Hold Space or touch for thrust. Land below 35 px/s before fuel runs out.",
  ],
  [
    "orbit-pairs",
    "Orbit Pairs",
    "Memory",
    "Flip two tiles at a time. Match all six pairs in as few turns as possible.",
  ],
  [
    "three",
    "Eclipse",
    "Two-player",
    "Take turns placing moons. Make a row of three.",
  ],
].map(([id, name, genre, desc]) => ({ id, name, genre, desc }));
function Pairs({ win }) {
  const [deck] = useState(() => {
    const cards = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6];
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  });
  const [open, flip] = useState([]),
    [found, match] = useState([]),
    [turns, count] = useState(0);
  useEffect(() => {
    if (open.length !== 2) return;
    const timer = setTimeout(() => flip([]), 750);
    return () => clearTimeout(timer);
  }, [open]);
  function pick(i) {
    if (open.length === 2) return;
    if (!open.length) return flip([i]);
    count(turns + 1);
    if (deck[open[0]] !== deck[i]) return flip([...open, i]);
    match([...found, ...open, i]);
    flip([]);
    if (found.length === 10) win(Math.max(1, 105 - turns));
  }
  return (
    <>
      <p role="status">
        {found.length === 12
          ? "All pairs matched!"
          : "Pairs " + found.length / 2 + "/6"}{" "}
        / Turns {turns}
      </p>
      <div class="pairs">
        {deck.map((value, i) => {
          const visible = found.includes(i) || open.includes(i);
          return (
            <button
              aria-label={"Tile " + (i + 1) + (visible ? ", " + value : "")}
              disabled={visible}
              onClick={() => pick(i)}
            >
              {visible ? value : "?"}
            </button>
          );
        })}
      </div>
    </>
  );
}
function Board({ win }) {
  let [b, B] = useState(Array(9).fill("")),
    move = b.filter(Boolean).length % 2 ? "○" : "●",
    winner = ["012", "345", "678", "036", "147", "258", "048", "246"].find(
      ([a, c, d]) => b[a] && b[a] === b[c] && b[a] === b[d],
    );
  return (
    <>
      <h3>
        {winner
          ? b[winner[0]] + " wins"
          : b.every(Boolean)
            ? "Draw"
            : move + " to move"}
      </h3>
      <div class="board" style="grid-template-columns:repeat(3,1fr)">
        {b.map((v, i) => (
          <button
            aria-label={"Cell " + i}
            onClick={() => {
              if (!winner && !v) {
                let a = [...b];
                a[i] = move;
                B(a);
              }
            }}
          >
            {v}
          </button>
        ))}
      </div>
    </>
  );
}
function Arcade({ id, win }) {
  let ref = useRef();
  useEffect(() => {
    let c = ref.current,
      g = c.getContext("2d"),
      x = 200,
      y = id === "land" ? 40 : 328,
      v = 0,
      z = 400,
      a = 60,
      b = 80,
      vx = 2.6,
      vy = 3,
      down = {},
      fuel = 100,
      t = 0,
      score = 0,
      end = "",
      frame,
      last = 0;
    function press(e) {
      if (["ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
        down[e.code] = true;
      }
    }
    function up(e) {
      down[e.code] = false;
    }
    function touch(e) {
      c.setPointerCapture(e.pointerId);
      down.Space = true;
      let left = e.offsetX < c.clientWidth / 2;
      down.ArrowLeft = left;
      down.ArrowRight = !left;
    }
    c.onpointerdown = touch;
    c.onpointerup = c.onpointercancel = () => (down = {});
    addEventListener("keydown", press);
    addEventListener("keyup", up);
    function rect(x, y, w, h, color = "white") {
      g.fillStyle = color;
      g.fillRect(x, y, w, h);
    }
    function draw(now) {
      if (now - last < 15) {
        frame = requestAnimationFrame(draw);
        return;
      }
      last = now;
      t++;
      rect(0, 0, 400, 400, "#090909");
      for (let i = 1; i < 70; i++)
        rect((i * 173) % 400, (i * 37) % 400, 1, 1, "#888");
      x = Math.min(
        364,
        Math.max(36, x + (+!!down.ArrowRight - +!!down.ArrowLeft) * 5),
      );
      if (id === "drive") {
        for (let i = -1; i < 9; i++)
          rect(199, i * 50 + ((t * 4) % 50), 3, 25, "#555");
        rect(x - 15, 320, 30, 48);
        rect(x - 11, 329, 22, 12, "#333");
        b += 3 + score * 0.18;
        rect(a - 17, b, 34, 44, "#aaa");
        if (b > 400) {
          a = 20 + Math.random() * 360;
          b = -50;
          score++;
        }
        if (b > 276 && b < 368 && Math.abs(a - x) < 32) end = "Collision";
      } else if (id === "jump") {
        if (down.Space && y >= 328) v = -11;
        v += 0.52;
        y = Math.min(328, y + v);
        z -= 4 + score * 0.15;
        rect(0, 350, 400, 2);
        rect(60, y, 22, 22);
        for (let j = 0; j < 30; j++) rect(z + j / 2, 350 - j, 30 - j, 1);
        if (z < -30) {
          score++;
          z = 400 + Math.random() * 130;
        }
        if (z < 80 && z > 34 && y > 302) end = "Fell";
      } else if (id === "bat") {
        a += vx;
        b += vy;
        if (a < 6 || a > 394) vx = -vx;
        if (b < 6) vy = Math.abs(vy);
        if (b >= 340 && b < 353 && Math.abs(a - x) < 44 && vy > 0) {
          vy = -vy - 0.1;
          score++;
        }
        rect(a - 6, b - 6, 12, 12);
        rect(x - 38, 350, 76, 9);
        if (b > 400) end = "Missed";
      } else {
        v += 0.034;
        if (down.Space && fuel > 0) {
          v -= 0.074;
          fuel -= 0.5;
          rect(195, y + 20, 10, 15, "#aaa");
        }
        y += v;
        rect(188, y, 24, 20);
        rect(0, 370, 400, 4);
        if (y >= 350) {
          end = v < 35 / 60 ? "Landed!" : "Crash";
          score = end === "Landed!" ? Math.ceil(fuel) + 1 : 0;
        }
        if (y < 0) end = "Lost in orbit";
      }
      g.fillStyle = "white";
      g.font = "16px monospace";
      g.fillText(
        id === "land"
          ? "Fuel " + fuel + "   Speed " + Math.round(v * 60)
          : "Score " + score,
        16,
        24,
      );
      if (end) {
        g.font = "bold 30px sans-serif";
        g.fillText(end, 90, 184);
        win(score);
      } else frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("keydown", press);
      removeEventListener("keyup", up);
    };
  }, [id]);
  return (
    <canvas
      class="pad"
      ref={ref}
      width="400"
      height="400"
      style="max-width:480px;display:block;margin:auto"
    />
  );
}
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
  let [local, L] = useState(originals),
    [web, W] = useState([]),
    [icons, setIcons] = useState({}),
    [limit, more] = useState(36),
    [q, Q] = useState(""),
    [sort, order] = useState("Featured"),
    timer = useRef(),
    [genre, G] = useState("All"),
    [id, S] = useState(page === "Games" ? location.hash.slice(6) : ""),
    [play, P] = useState(0),
    [qr, QR] = useState(null),
    box = useRef();
  useEffect(() => {
    catalog("./game-icons.json")
      .then(setIcons)
      .catch(() => {});
    catalog("./directory.json")
      .then(W)
      .catch(() => alert("External game directory unavailable."));
    catalog("./catalog.json")
      .then((rows) =>
        L([
          ...originals,
          ...rows.map((x) => ({
            ...x,
            genre:
              x.id === "undead"
                ? "Horror"
                : ["net", "bridges", "tents"].includes(x.id)
                  ? "Strategy"
                  : "Puzzle",
          })),
        ]),
      )
      .catch(() =>
        alert(
          "The puzzle catalog is unavailable. Local games are still available.",
        ),
      );
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const list = useMemo(
    () => [...local, ...web].filter((x) => !hidden.includes(x.id)),
    [local, web, hidden],
  );
  const genres = useMemo(
    () => [
      ...new Set([
        "All",
        "On Lunar",
        "External",
        "Arcade",
        "Retro",
        "Casual",
        ...list.flatMap((x) => [x.genre, ...(x.tags || [])]),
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
  const term = q.trim().toLowerCase();
  let fav = p.favorites,
    stats = p.stats,
    g = list.find((x) => x.id === id),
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
          (genre === "External" && x.url) ||
          x.tags?.includes(genre) ||
          x.genre === genre ||
          {
            Arcade: ["jump", "bat", "drive"],
            Multiplayer: ["three"],
            Retro: ["mines", "bat", "fifteen"],
            Casual: ["flood", "samegame", "guess"],
          }[genre]?.includes(x.id)),
    );
    if (sort === "Name") rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "Recently played")
      rows.sort((a, b) => (stats[b.id]?.time || 0) - (stats[a.id]?.time || 0));
    if (sort === "Most played")
      rows.sort(
        (a, b) => (stats[b.id]?.count || 0) - (stats[a.id]?.count || 0),
      );
    if (sort === "Favorites first")
      rows.sort(
        (a, b) => Number(fav.includes(b.id)) - Number(fav.includes(a.id)),
      );
    return rows;
  }, [all, keys, term, genre, sort, stats, fav]);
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
    return (
      <button key={x.id} class="game" onClick={() => choose(x.id)}>
        {x.url ? (
          <Cover game={x} icon={icons[x.id]} />
        ) : originals.includes(x) ? (
          <img alt="" loading="lazy" src={"./covers/" + x.id + ".svg"} />
        ) : (
          <img alt="" loading="lazy" src={"./covers/" + x.id + ".png"} />
        )}
        <b>{x.name}</b>
        <small>
          {x.genre} {x.url ? " · " + host(x) + " ↗" : " · Lunar"}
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
    let s = stats[id] || {},
      url = location.href.split("#")[0] + "#game=" + id;
    return (
      <>
        <button onClick={() => choose("")}>← Library</button>
        <h3>
          {g.name} · {g.genre}
        </h3>
        {g.url && (
          <div class="webdetail">
            <Cover game={g} icon={icons[g.id]} />
            <div>
              <strong>{g.author}</strong>
              <p>{g.url}</p>
              <p>
                Opens on {host(g)} in a new tab through the active proxy. The
                host provides controls and may show ads or request cookies.
                Lunar records launches only.
              </p>
            </div>
          </div>
        )}
        <p>{g.desc}</p>
        <p>
          {g.url
            ? host(g)
            : originals.includes(g)
              ? "LUNAR"
              : "Simon Tatham & contributors · Mouse or touch · Instructions below board"}{" "}
          · {s.count || 0} local plays
          {originals.includes(g) && id !== "three"
            ? " · Best " + (s.best || 0)
            : ""}
        </p>
        <div ref={box} style="background:#0d0d0d;overflow:auto">
          <div class="row wrap">
            <button
              class="primary"
              title={
                g.url
                  ? "Opens in a new tab through the active proxy"
                  : "Play inside LUNAR"
              }
              onClick={() => {
                if (g.url) external(g.url, true);
                else P(play + 1);
                stat({ count: (s.count || 0) + 1, time: Date.now() });
              }}
            >
              {g.url ? "Play on " + host(g) + " ↗" : play ? "Restart" : "Play"}
            </button>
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
            {!g.url && (
              <button onClick={() => full(box.current)}>Fullscreen</button>
            )}
            <button onClick={() => external(url, true)}>New tab ↗</button>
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
          {qr?.id === id && <img alt="Game QR code" src={qr.image} />}
          {!!play && (
            <div key={play}>
              {id === "three" ? (
                <Board />
              ) : id === "orbit-pairs" ? (
                <Pairs
                  win={(score) => stat({ best: Math.max(score, s.best || 0) })}
                />
              ) : originals.includes(g) ? (
                <Arcade
                  id={id}
                  win={(score) => stat({ best: Math.max(score, s.best || 0) })}
                />
              ) : (
                <iframe title={g.name} src={"./play/" + id + ".html"} />
              )}
            </div>
          )}
        </div>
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
              recent.length >= 5 && "Explorer · five games",
              fav.length >= 3 && "Collector · three favorites",
              Object.values(stats).some((x) => x.best >= 10) &&
                "High scorer · ten points",
            ]
              .filter(Boolean)
              .join(" / ") || "Play a game to unlock your first achievement."}
          </p>
        </>
      )}
      <h3>
        {page === "Games" ? "All games" : "Favorite games"} · {matches.length}
      </h3>
      <div class="row wrap">
        <input
          aria-label="Find game"
          placeholder="Title, genre or tag"
          defaultValue={q}
          onInput={(e) => {
            more(36);
            const value = e.target.value;
            clearTimeout(timer.current);
            timer.current = setTimeout(() => Q(value), 100);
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
          aria-label="Sort games"
          value={sort}
          onChange={(e) => {
            order(e.target.value);
            more(36);
          }}
        >
          {[
            "Featured",
            "Name",
            "Recently played",
            "Most played",
            "Favorites first",
          ].map((x) => (
            <option>{x}</option>
          ))}
        </select>
      </div>
      {page === "Games" && !q && genre === "All" && sort === "Featured" && (
        <>
          {rail(
            "Popular picks",
            list.filter((x) => x.url),
          )}
          {rail("Play on Lunar", [
            ...originals.filter((x) => list.includes(x)),
            ...list.filter((x) => ["bridges", "net", "solo"].includes(x.id)),
          ])}
          {rail(
            "New arrivals",
            list
              .filter((x) => x.tags?.includes("New"))
              .slice(-6)
              .reverse(),
          )}
          {rail("Recently played", recent)}
          {rail(
            "Trending on this device",
            [...recent].sort((a, b) => stats[b.id].count - stats[a.id].count),
          )}
          {rail(
            "Recommended",
            list.filter(
              (x) =>
                recent.some((r) => r.genre === x.genre) && !recent.includes(x),
            ),
          )}
        </>
      )}
      <div class="grid">{matches.slice(0, limit).map(card)}</div>
      {limit < matches.length && (
        <button class="load" onClick={() => more(limit + 36)}>
          Show more · {matches.length - limit} left
        </button>
      )}
      {!matches.length && (
        <p>
          {page === "Favorites" && !fav.length
            ? "Open a game and choose Favorite to save it here."
            : "No games match. Try another title or select All genres."}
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
        <span>↗</span>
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
      <span>↗</span>
    </div>
  );
}
