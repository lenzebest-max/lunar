import { h, render } from "preact";
import Browser from "./browser";
import "./browser-home.css";
import { initUnveil } from "./unveil.js";

// Unveil only after the fake study landing page is dismissed so the first
// screen never exposes LUNAR to content filters or a quick glance.
window.addEventListener("lunar-entered", () => initUnveil(), { once: true });

// Mounts the embedded browser into the website-mode Home start page. It stays
// collapsed until opened with the small toggle under the search shortcuts or
// via window.__lunarOpenBrowser.
function appRoot() {
  return window.__lunarShadow || document;
}

function goLinkForge() {
  const click = () => {
    const links = [...appRoot().querySelectorAll(".app-sidebar .side-link")];
    const target = links.find((el) => /Study Links|Link Forge|forge/i.test(el.textContent || ""));
    if (target) target.click();
  };
  click();
  setTimeout(click, 60);
}

let mountedMain = null;
let mountedPanel = null;
let mountedToggle = null;
let openRequested = false;
let pendingBrowseUrl = "";

function updateToggle() {
  if (!mountedMain || !mountedToggle) return;
  const open = mountedMain.classList.contains("browser-open");
  mountedToggle.textContent = open ? "Hide embedded browser" : "Open embedded browser";
  mountedToggle.setAttribute("aria-expanded", String(open));
}

function openBrowser(url) {
  openRequested = true;
  if (mountedMain) {
    mountedMain.classList.add("browser-open");
    updateToggle();
  }
  if (typeof url === "string" && url) {
    if (mountedPanel) {
      setTimeout(
        () => window.dispatchEvent(new CustomEvent("lunar-browse", { detail: { url } })),
        0,
      );
    } else {
      pendingBrowseUrl = url;
    }
  }
}

function toggleBrowser() {
  if (!mountedMain) return;
  openRequested = mountedMain.classList.toggle("browser-open");
  updateToggle();
}

if (typeof window !== "undefined") {
  window.__lunarOpenBrowser = openBrowser;
  window.__lunarBrowse = openBrowser;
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
  const main = appRoot().querySelector("main.start-page");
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
  main.appendChild(toggle);
  main.appendChild(panel);
  render(h(Browser, { go: goLinkForge }), panel);
  mountedMain = main;
  mountedPanel = panel;
  mountedToggle = toggle;
  if (openRequested) main.classList.add("browser-open");
  openRequested = false;
  updateToggle();
  if (pendingBrowseUrl) {
    const url = pendingBrowseUrl;
    pendingBrowseUrl = "";
    setTimeout(
      () => window.dispatchEvent(new CustomEvent("lunar-browse", { detail: { url } })),
      30,
    );
  }
}

const observer = new MutationObserver(() => sync());
let observedShadow = null;
observer.observe(document.documentElement, { childList: true, subtree: true });
function attachShadowObserver() {
  const shadow = window.__lunarShadow;
  if (shadow && observedShadow !== shadow) {
    observedShadow = shadow;
    observer.observe(shadow, { childList: true, subtree: true });
    sync();
  }
}
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", sync, { once: true });
else sync();
attachShadowObserver();
setTimeout(() => {
  attachShadowObserver();
  sync();
}, 150);
setTimeout(() => {
  attachShadowObserver();
  sync();
}, 600);
setInterval(attachShadowObserver, 400);
