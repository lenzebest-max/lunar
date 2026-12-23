import { h } from "preact";
import { useEffect, useRef } from "preact/hooks";

function calendarSeason(date = new Date()) {
  const m = date.getMonth();
  if (m === 11) return "Christmas";
  if (m === 9) return "Halloween";
  if (m >= 5 && m <= 7) return "Summer";
  if (m === 0 && date.getDate() < 6) return "New Year";
  return "Off";
}

export function Moon({ season }) {
  // The logo follows the real calendar season by default (so December shows
  // the Santa hat automatically) and still allows an explicit theme override.
  const activeSeason =
    season && season !== "Off" && season !== "Auto" ? season : calendarSeason();
  return (
    <svg class="moon" viewBox="0 0 120 120" aria-label="Lunar moon">
      <path
        fill="white"
        d="M69 18A46 46 0 1 0 105 75Q106 71 103 74A37 37 0 0 1 70 21Q73 18 69 18"
      />
      <path
        fill="white"
        d="M88 34Q89 46 99 47Q89 48 88 60Q87 48 77 47Q87 46 88 34M67 55Q68 61 73 62Q68 63 67 69Q66 63 61 62Q66 61 67 55M105 23l1.6 5 4.4 1-4.4 1-1.6 5-1-5-5-1 5-1Z"
      />
      {activeSeason === "Christmas" && (
        <g transform="rotate(-24 42 28)">
          <path fill="#e22b36" d="M16 27Q24 -10 51 7Q63 15 68 28L55 18L57 29Z" />
          <path fill="#ad1120" d="M48 13L56 19L58 28H50Z" />
          <g fill="white" stroke="#ddd">
            <rect x="12" y="24" width="50" height="11" rx="5" />
            <circle cx="68" cy="28" r="6" />
          </g>
        </g>
      )}
      {activeSeason === "Winter" && (
        <g fill="#cfe9ff">
          <circle cx="52" cy="26" r="3" />
          <circle cx="64" cy="36" r="2.2" />
          <circle cx="44" cy="45" r="2" />
          <path d="M76 52l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#bfe4ff" />
        </g>
      )}
      {activeSeason === "Halloween" && (
        <path fill="#333" stroke="white" d="M6 41L20 28L22 1L49 19L66 18Z" />
      )}
      {activeSeason === "Summer" && (
        <path stroke="white" fill="#111" d="M11 52H69Q69 78 44 58H38Q14 78 11 52" />
      )}
    </svg>
  );
}

export function Sky({ effect, season }) {
  const el = useRef();
  useEffect(() => {
    const canvas = el.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    let frame = 0,
      timer = 0;
    function draw() {
      const w = (canvas.width = innerWidth),
        H = (canvas.height = innerHeight);
      ctx.clearRect(0, 0, w, H);
      if (effect === "Static") return;
      let seed = 17;
      const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const count = Math.min(520, Math.floor((w * H) / 5200));
      for (let i = 0; i < count; i++) {
        const x = r() * w,
          y = r() * H * 0.9,
          s = r() ** 5 * 1.25 + 0.35;
        ctx.fillStyle = "rgba(255,255,255," + (0.18 + r() * 0.66) + ")";
        ctx.beginPath();
        ctx.arc(x, y, s, 0, 6.283);
        ctx.fill();
        if (s > 1.5 && effect !== "Snow" && effect !== "Blizzard" && effect !== "Rain") {
          ctx.fillRect(x - 4, y, 8, 0.55);
          ctx.fillRect(x, y - 4, 0.55, 8);
        }
      }
      if (effect === "Constellations") {
        ctx.strokeStyle = "#ffffff2e";
        ctx.lineWidth = 0.7;
        for (let i = 0; i < 7; i++) {
          const x = r() * w * 0.8,
            y = r() * H * 0.45;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 70, y - 30);
          ctx.lineTo(x + 140, y + 36);
          ctx.stroke();
        }
      }
      const layers = 4;
      for (let layer = 0; layer < layers; layer++) {
        const v = [33, 23, 14, 7][layer];
        ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
        const step = 2;
        const points = [];
        for (let x = 0; x <= w + step; x += step) {
          const t = x / w;
          const height =
            0.07 +
            0.19 * Math.abs(t - 0.5) * 2 +
            0.11 * Math.sin(t * 19 + layer * 13) * Math.sin(t * 7 + layer * 3) +
            0.05 * Math.sin(t * 61 + layer * 17) +
            0.025 * Math.sin(t * 143 + layer * 5);
          const y = H - height * Math.min(H, w * 1.18, 820);
          points.push([x, y]);
        }
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (const [x, y] of points) ctx.lineTo(x, y);
        ctx.lineTo(w, H);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255," + (0.06 - layer * 0.012) + ")";
        for (let i = 0; i < points.length; i += 5) {
          const [x, y] = points[i];
          ctx.fillRect(x + ((i * 7) % 24), y + 6 + ((i * 11) % 40), 1, 2);
        }
      }
    }
    function schedule() {
      frame = requestAnimationFrame(() => {
        timer = setTimeout(draw, 80);
      });
    }
    draw();
    let resizeTimer = 0;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(schedule, 150);
    };
    addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(resizeTimer);
      removeEventListener("resize", onResize);
    };
  }, [effect]);

  const flakes = innerWidth < 600 ? 26 : 64;
  const snowing = effect === "Snow" || effect === "Blizzard";
  const particleCount = snowing ? (effect === "Blizzard" ? flakes + 46 : flakes + 14) : flakes;
  return (
    <div class={"sky " + effect}>
      <canvas ref={el} />
      {effect !== "Static" &&
        Array.from({ length: particleCount }, (_, i) => (
          <i
            style={{
              left: (i * 37) % 100 + "%",
              top: (i * 83) % 100 + "%",
              animationDelay: -i * 0.53 + "s",
              animationDuration:
                effect === "Rain" ? "1s" : effect === "Blizzard" ? 2 + (i % 5) + "s" : 4 + (i % 10) + "s",
            }}
          />
        ))}
      {season === "Halloween" && <aside>🎃 👻 🦇</aside>}
      {(season === "Christmas" || season === "Winter" || effect === "Blizzard") && (
        <div class="winter-decor" aria-hidden="true">
          <span class="snowbank" />
          {season === "Christmas" && <span class="xmas-tree">🎄</span>}
          <span class="snow-star">❄</span>
        </div>
      )}
    </div>
  );
}
