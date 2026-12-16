import { h, render } from "preact";
import Browser from "./browser";
import "./browser-home.css";

// Mounts the minimal proxy browser into the website-mode Home start page.
// Kept as a separate entry so layout refactors of the main shell cannot drop
// the home browser integration.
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

function sync() {
  const main = document.querySelector("main.start-page");
  if (!main) {
    if (mountedPanel) {
      try {
        render(null, mountedPanel);
      } catch {}
    }
    mountedMain?.classList.remove("browser-home");
    mountedMain = null;
    mountedPanel = null;
    return;
  }
  if (main === mountedMain && main.querySelector(".home-browser-panel")) return;
  if (mountedPanel && mountedPanel.parentNode) {
    try {
      render(null, mountedPanel);
    } catch {}
    mountedPanel.remove();
  }
  mountedMain?.classList.remove("browser-home");
  main.classList.add("browser-home");
  const panel = document.createElement("div");
  panel.className = "home-browser-panel";
  main.appendChild(panel);
  render(h(Browser, { go: goProxyForge }), panel);
  mountedMain = main;
  mountedPanel = panel;
}

const observer = new MutationObserver(() => sync());
observer.observe(document.documentElement, { childList: true, subtree: true });
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", sync, { once: true });
else sync();
setTimeout(sync, 150);
setTimeout(sync, 600);
