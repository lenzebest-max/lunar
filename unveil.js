import "./unveil.css";

// Shows a ribbon-cutting unveil animation once per day when a visitor enters
// LUNAR (including when opening a shared game/date link).
export function initUnveil() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  } catch {}
  let key = "lunar.unveil.day";
  let today = new Date().toISOString().slice(0, 10);
  try {
    if (localStorage.getItem(key) === today) return;
    localStorage.setItem(key, today);
  } catch {}
  const mount = () => {
    if (document.querySelector(".unveil-overlay")) return;
    const overlay = document.createElement("div");
    overlay.className = "unveil-overlay";
    overlay.setAttribute("aria-hidden", "true");
    overlay.innerHTML = `
      <div class="unveil-center">
        <img src="./moon.svg" alt="" />
        <strong>LUNAR</strong>
        <small>Ribbon cutting · Made by Tommy</small>
      </div>
      <div class="unveil-ribbon left"></div>
      <div class="unveil-ribbon right"></div>
      <div class="unveil-bow"></div>
      <div class="unveil-scissors">✂</div>`;
    document.body.appendChild(overlay);
    const remove = () => {
      clearTimeout(timer);
      overlay.remove();
      window.removeEventListener("keydown", onKey);
    };
    const onKey = (event) => {
      if (event.key === "Escape" || event.key === "Enter" || event.key === " ") remove();
    };
    const timer = setTimeout(remove, 2550);
    window.addEventListener("keydown", onKey);
  };
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount, { once: true });
}
