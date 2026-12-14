import { h, Fragment } from "preact";
import { useState, useEffect, useRef } from "preact/hooks";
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
    "three",
    "Eclipse",
    "Two-player",
    "Take turns placing moons. Make a row of three.",
  ],
].map(([id, name, genre, desc]) => ({ id, name, genre, desc }));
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
export default function Games({ page, p, update, hidden }) {
  let [list, L] = useState(originals),
    [q, Q] = useState(""),
    [genre, G] = useState("All"),
    [id, S] = useState(page === "Games" ? location.hash.slice(6) : ""),
    [play, P] = useState(0),
    [qr, QR] = useState(null),
    box = useRef();
  useEffect(() => {
    fetch("./catalog.json")
      .then((r) => r.json())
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
  list = list.filter((x) => !hidden.includes(x.id));
  let fav = p.favorites,
    stats = p.stats,
    g = list.find((x) => x.id === id),
    recent = list
      .filter((x) => stats[x.id]?.time)
      .sort((a, b) => stats[b.id].time - stats[a.id].time),
    all = page === "Favorites" ? list.filter((x) => fav.includes(x.id)) : list;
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
      <button class="game" onClick={() => choose(x.id)}>
        {originals.includes(x) ? (
          <img alt="" src={"./covers/" + x.id + ".svg"} />
        ) : (
          <img alt="" loading="lazy" src={"./covers/" + x.id + ".png"} />
        )}
        <b>{x.name}</b>
        <small>{x.genre}</small>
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
        <p>{g.desc}</p>
        <p>
          {originals.includes(g)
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
              onClick={() => {
                P(play + 1);
                stat({ count: (s.count || 0) + 1, time: Date.now() });
              }}
            >
              {play ? "Restart" : "Play"}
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
            <button onClick={() => full(box.current)}>Fullscreen</button>
            <button onClick={() => external(url)}>New tab ↗</button>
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
      {page === "Games" && !q && genre === "All" && (
        <>
          {rail("Featured", [
            ...originals.filter((x) => list.includes(x)),
            ...list.filter((x) => ["bridges", "net", "solo"].includes(x.id)),
          ])}
          {rail(
            "New arrivals",
            list
              .filter((x) => !originals.includes(x))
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
      <h3>
        {page === "Games" ? "All games" : "Favorite games"} · {all.length}
      </h3>
      <div class="row wrap">
        <input
          aria-label="Find game"
          placeholder="Find a game"
          value={q}
          onInput={(e) => Q(e.target.value)}
        />
        <select
          aria-label="Genre"
          value={genre}
          onChange={(e) => G(e.target.value)}
        >
          {[
            "All",
            "Arcade",
            "Multiplayer",
            "Retro",
            "Casual",
            ...new Set(list.map((x) => x.genre)),
          ].map((x) => (
            <option>{x}</option>
          ))}
        </select>
      </div>
      <div class="grid">
        {all
          .filter(
            (x) =>
              x.name.toLowerCase().includes(q.toLowerCase()) &&
              (genre === "All" ||
                x.genre === genre ||
                {
                  Arcade: ["jump", "bat", "drive"],
                  Multiplayer: ["three"],
                  Retro: ["mines", "bat", "fifteen"],
                  Casual: ["flood", "samegame", "guess"],
                }[genre]?.includes(x.id)),
          )
          .map(card)}
      </div>
      <p>
        <a href="./play/LICENCE">Puzzle credits & MIT license</a>
      </p>
    </>
  );
}
