import { h, Fragment } from "preact";
import { useState } from "preact/hooks";
import { external, download } from "./main";

function buildWebUrl(cmsId, shortName) {
  if (!cmsId.trim()) return "https://play.geforcenow.com/";
  const route = new URLSearchParams({
    launchSource: "External",
    cmsId: cmsId.trim(),
  });
  if (shortName.trim()) route.set("shortName", shortName.trim());
  return "https://play.geforcenow.com/mall/#/streamer?" + route.toString();
}

function nativeRoute(cmsId, shortName) {
  if (!cmsId.trim()) return "#?launchSource=External";
  const route = new URLSearchParams({
    cmsId: cmsId.trim(),
    launchSource: "External",
    shortName: shortName.trim() || "game_gfn_pc",
    parentGameId: "",
  });
  return "#?" + route.toString().replace(/parentGameId=$/, "parentGameId=");
}

function shortcutFiles(cmsId, shortName) {
  const route = nativeRoute(cmsId, shortName);
  const safeRoute = route.replace(/"/g, '\\"');
  const win = [
    "@echo off",
    "rem LUNAR - launch GeForce NOW natively",
    'set "GFN=%LocalAppData%\\NVIDIA Corporation\\GeForceNOW\\CEF\\GeForceNOWStreamer.exe"',
    'if not exist "%GFN%" ( echo GeForce NOW desktop client was not found. Install it from nvidia.com/geforce-now. & pause & exit /b 1 )',
    'start "" "%GFN%" --url-route="' + route.replace(/%/g, "%%") + '"',
    "",
  ].join("\r\n");
  const linux = [
    "#!/usr/bin/env sh",
    "# LUNAR - launch GeForce NOW natively (Flatpak client)",
    'if ! command -v flatpak >/dev/null 2>&1; then echo "Install the com.nvidia.geforcenow Flatpak first."; exit 1; fi',
    'flatpak kill com.nvidia.geforcenow >/dev/null 2>&1 || true',
    'sleep 1',
    'exec flatpak run --command=/app/cef/GeForceNOW --cwd=/app/cef com.nvidia.geforcenow --url-route="' + safeRoute + '"',
    "",
  ].join("\n");
  const desktop = [
    "[Desktop Entry]",
    "Type=Application",
    "Name=GeForce NOW (LUNAR)",
    "Comment=Launch GeForce NOW through LUNAR",
    "Exec=flatpak run --command=/app/cef/GeForceNOW --cwd=/app/cef com.nvidia.geforcenow --url-route=" + route,
    "Terminal=false",
    "Categories=Game;",
    "",
  ].join("\n");
  return { win, linux, desktop };
}

export default function GeForceNow() {
  const [cmsId, setCmsId] = useState("");
  const [shortName, setShortName] = useState("");
  const [msg, setMsg] = useState("");
  const webUrl = buildWebUrl(cmsId, shortName);
  const files = shortcutFiles(cmsId, shortName);

  function launchNative() {
    setMsg("Asking the operating system to open the native GeForce NOW client…");
    try {
      const frame = document.createElement("iframe");
      frame.style.display = "none";
      frame.src = "geforcenow://";
      document.body.appendChild(frame);
      setTimeout(() => frame.remove(), 2000);
    } catch {}
    setTimeout(() => {
      setMsg(
        "If no client window opened, the native app is not installed or protocol handlers are blocked here. Use Launch in LUNAR below, or download a launcher shortcut.",
      );
    }, 1800);
  }

  return (
    <div class="gfn-native">
      <div class="row wrap">
        <button class="primary" onClick={() => { external(webUrl); setMsg("Opening GeForce NOW in a LUNAR player tab through the relay pool."); }}>
          Launch in LUNAR
        </button>
        <button onClick={launchNative}>Launch native app</button>
        <a href="https://play.geforcenow.com/" target="_blank" rel="noopener noreferrer">Open store page ↗</a>
      </div>
      <details>
        <summary>Game deep link &amp; native shortcuts</summary>
        <p>
          The native client accepts an internal route with a numeric <code>cmsId</code> (the variant id from a
          <code>play.geforcenow.com/games?game-id=…</code> link) and an inert <code>shortName</code> such as{" "}
          <code>game_gfn_pc</code>. The web player takes the same parameters under <code>/mall/#/streamer</code>.
        </p>
        <div class="row wrap">
          <label>
            cmsId
            <input inputMode="numeric" placeholder="11285111" value={cmsId} onInput={(e) => setCmsId(e.currentTarget.value.replace(/[^\d]/g, ""))} />
          </label>
          <label>
            shortName
            <input placeholder="game_gfn_pc" value={shortName} onInput={(e) => setShortName(e.currentTarget.value.replace(/[^\w-]/g, ""))} />
          </label>
        </div>
        <code class="clip">{webUrl}</code>
        <div class="row wrap">
          <button onClick={() => { external(webUrl); setMsg("Launching the GeForce NOW streamer route through the relay."); }}>
            Launch deep link in LUNAR
          </button>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(webUrl);
                setMsg("Copied the GeForce NOW deep link.");
              } catch {}
            }}
          >
            Copy deep link
          </button>
        </div>
        <h3>Native shortcuts</h3>
        <div class="row wrap">
          <button onClick={() => download(files.win, "GeForceNOW-LUNAR.bat")}>Download Windows .bat</button>
          <button onClick={() => download(files.linux, "geforcenow-lunar.sh")}>Download Linux .sh</button>
          <button onClick={() => download(files.desktop, "geforcenow-lunar.desktop")}>Download Linux .desktop</button>
          <button onClick={() => download(files.linux.replace(/\n/g, "\r\n"), "geforcenow-lunar.txt")}>Download route notes</button>
        </div>
        <small>
          Windows uses <code>%LocalAppData%\NVIDIA Corporation\GeForceNOW\CEF\GeForceNOWStreamer.exe</code>. Linux uses
          the official <code>com.nvidia.geforcenow</code> Flatpak CEF binary. Sign-in, membership and game ownership
          stay inside NVIDIA's client.
        </small>
      </details>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
