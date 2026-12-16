import "./browser-home.css";
import { initUnveil } from "./unveil.js";

// Unveil only after the fake study landing page is dismissed so the first
// screen never exposes LUNAR to content filters or a quick glance.
window.addEventListener("lunar-entered", () => initUnveil(), { once: true });

// Home is the browser: keep the centered big-logo + search layout marker on the
// start page. No embedded browser panel/toggle is shown; submitting a search or
// URL opens a new proxied tab through the relay like games.
let mountedMain = null;

function sync() {
  const main = document.querySelector("main.start-page");
  if (!main) {
    mountedMain = null;
    return;
  }
  if (!main.classList.contains("browser-home")) main.classList.add("browser-home");
  // Clean up any stale embedded-browser nodes from older cached markup.
  main
    .querySelectorAll(".home-browser-panel, .embedded-browser-toggle")
    .forEach((node) => node.remove());
  mountedMain = main;
}

const observer = new MutationObserver(() => sync());
observer.observe(document.documentElement, { childList: true, subtree: true });
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", sync, { once: true });
else sync();
setTimeout(sync, 150);
setTimeout(sync, 600);
