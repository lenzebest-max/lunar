import { h } from "preact";
import { useEffect, useRef } from "preact/hooks";
export function Moon({ season }) {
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
      {season === "Christmas" && (
        <g transform="rotate(-24 42 28)">
          <path
            fill="#e22b36"
            d="M16 27Q24 -10 51 7Q63 15 68 28L55 18L57 29Z"
          />
          <path fill="#ad1120" d="M48 13L56 19L58 28H50Z" />
          <g fill="white" stroke="#ddd">
            <rect x="12" y="24" width="50" height="11" rx="5" />
            <circle cx="68" cy="28" r="6" />
          </g>
        </g>
      )}
      {season === "Halloween" && (
        <path fill="#333" stroke="white" d="M6 41L20 28L22 1L49 19L66 18Z" />
      )}
      {season === "Summer" && (
        <path
          stroke="white"
          fill="#111"
          d="M11 52H69Q69 78 44 58H38Q14 78 11 52"
        />
      )}
    </svg>
  );
}
export function Sky({ effect, season, lights }) {
  let el = useRef();
  useEffect(() => {
    let c = el.current,
      ctx = c.getContext("2d");
    function draw() {
      let w = (c.width = innerWidth),
        H = (c.height = innerHeight),
        seed = 17,
        r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      if (effect === "Static") return;
      for (let i = 0; i < (w * H) / 3100; i++) {
        let x = r() * w,
          y = r() * H,
          s = r() ** 5 * 1.25 + 0.35;
        ctx.fillStyle = "rgba(255,255,255," + (0.18 + r() * 0.66) + ")";
        ctx.beginPath();
        ctx.arc(x, y, s, 0, 7);
        ctx.fill();
        if (s > 1.49) {
          ctx.fillRect(x - 4, y, 8, 0.55);
          ctx.fillRect(x, y - 4, 0.55, 8);
        }
        if (effect === "Constellations" && s > 1.3) {
          ctx.strokeStyle = "#ffffff36";
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 60, y - 24);
          ctx.lineTo(x + 120, y + 32);
          ctx.stroke();
        }
      }
      for (let layer = 0; layer < 4; layer++) {
        let noise = Array.from({ length: 2048 }, r),
          f = (t) =>
            noise[Math.floor(t) % 2048] * (1 - (t % 1)) +
            noise[(Math.floor(t) + 1) % 2048] * (t % 1);
        for (let x = 0; x < w; x++) {
          let t = x / w,
            height =
              0.07 +
              0.19 * Math.abs(t - 0.5) * 2 +
              0.13 * f(t * 9 + layer * 40) +
              0.055 * f(t * 35) +
              0.02 * f(t * 120) +
              0.009 * r() -
              layer * 0.052;
          let y = H - height * Math.min(H, w * 1.18, 820),
            v = [33, 23, 14, 7][layer];
          ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
          ctx.fillRect(x, y, 1, H);
          for (let j = 0; j < 24; j++) {
            let b = r() * r() * 80;
            ctx.fillStyle =
              "rgba(255,255,255," +
              (0.14 * r() * (1 - b / 80)) / (layer + 1) +
              ")";
            ctx.fillRect(x + b * 0.45, y + b, 1, 2);
          }
        }
      }
    }
    draw();
    addEventListener("resize", draw);
    return () => removeEventListener("resize", draw);
  }, [effect]);
  return (
    <div class={"sky " + effect}>
      <canvas ref={el} />
      {effect !== "Static" &&
        Array.from({ length: innerWidth < 600 ? 30 : 65 }, (_, i) => (
          <i
            style={{
              left: ((i * 37) % 100) + "%",
              top: ((i * 83) % 100) + "%",
              animationDelay: -i * 0.63 + "s",
              animationDuration: effect === "Rain" ? "1s" : 4 + (i % 10) + "s",
            }}
          />
        ))}
      {lights && <div class="lights" />}
      {season === "Halloween" && <aside>🐈‍⬛　👻</aside>}
    </div>
  );
}
