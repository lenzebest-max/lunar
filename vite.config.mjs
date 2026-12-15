import { readFileSync } from "node:fs";
import { buildProxiesHubPage, normalizeMirrorConfig } from "./mirrors.mjs";

function readMirrorConfig() {
  try {
    return normalizeMirrorConfig(
      JSON.parse(readFileSync(new URL("./mirror.config.json", import.meta.url), "utf8")),
    );
  } catch {
    return normalizeMirrorConfig({});
  }
}

// Emits the standalone /proxies/ link hub at build time and serves it from the
// dev server, so mirror.config.json is the only place links are maintained.
function mirrorHub() {
  const isProxies = (value) =>
    ["/proxies", "/proxies/", "/proxies/index.html"].includes(
      String(value || "").split("?")[0],
    );
  return {
    name: "lunar-proxy-hub",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!isProxies(request.url)) return next();
        response.statusCode = 200;
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.setHeader("cache-control", "no-store");
        response.end(buildProxiesHubPage(readMirrorConfig()));
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "proxies/index.html",
        source: buildProxiesHubPage(readMirrorConfig()),
      });
    },
  };
}

export default {
  base: "./",
  plugins: [mirrorHub()],
  esbuild: { jsxFactory: "h", jsxFragment: "Fragment" },
  build: { target: "es2022" },
};
