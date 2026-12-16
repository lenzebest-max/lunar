import { h, render } from "preact";
import Browser from "./browser";
import "./browser-home.css";
import { initUnveil } from "./unveil.js";

initUnveil();

// Mounts the embedded proxy browser into the website-mode Home start page.
// It stays collapsed (just logo + search + centered shortcuts) until opened
// with the small toggle under the search bar or via window.__lunarOpenBrowser.
function goProxyForge() {
  const click = () => {
    const links = [...document.querySelectorAll(".app-sidebar .side-link")];
    const target = links.find((el) => /proxy/i.test(el.textContent || ""));
    if (target) target.click();
  };
  click();
  setTimeout(click, 60);
}

let mountedMain = null;
let mountedPanel = null;
let mountedToggle = null;
let openRequested = false;

function updateToggle() {
  if (!mountedMain || !mountedToggle) return;
  const open = mountedMain.classList.contains("browser-open");
  mountedToggle.textContent = open ? "Hide embedded browser" : "Open embedded browser";
  mountedToggle.setAttribute("aria-expanded", String(open));
}

function openBrowser() {
  openRequested = true;
  if (mountedMain) {
    mountedMain.classList.add("browser-open");
    updateToggle();
  }
}

function toggleBrowser() {
  if (!mountedMain) return;
  openRequested = mountedMain.classList.toggle("browser-open");
  updateToggle();
}

if (typeof window !== "undefined") {
  window.__lunarOpenBrowser = openBrowser;
  window.__lunarCloseBrowser = () => {
    openRequested = false;
    if (mountedMain) {
      mountedMain.classList.remove("browser-open");
      updateToggle();
    }
  };
}

function cleanup() {
  if (mountedPanel) {
    try {
      render(null, mountedPanel);
    } catch {}
    mountedPanel.remove();
  }
  mountedToggle?.remove();
  mountedMain?.classList.remove("browser-home", "browser-open");
  mountedMain = null;
  mountedPanel = null;
  mountedToggle = null;
}

function sync() {
  const main = document.querySelector("main.start-page");
  if (!main) {
    if (mountedMain) cleanup();
    return;
  }
  if (main === mountedMain && main.querySelector(".home-browser-panel")) return;
  cleanup();
  main.classList.add("browser-home");
  const panel = document.createElement("div");
  panel.className = "home-browser-panel";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "embedded-browser-toggle";
  toggle.setAttribute("aria-label", "Toggle embedded browser");
  toggle.setAttribute("aria-expanded", "false");
  toggle.textContent = "Open embedded browser";
  toggle.addEventListener("click", toggleBrowser);
  // Keep the browser toggle directly under the centered search shortcuts.
  main.appendChild(toggle);
  main.appendChild(panel);
  render(h(Browser, { go: goProxyForge }), panel);
  mountedMain = main;
  mountedPanel = panel;
  mountedToggle = toggle;
  if (openRequested) main.classList.add("browser-open");
  openRequested = false;
  updateToggle();
}

const observer = new MutationObserver(() => sync());
observer.observe(document.documentElement, { childList: true, subtree: true });
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", sync, { once: true });
else sync();
setTimeout(sync, 150);
setTimeout(sync, 600);
