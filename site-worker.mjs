import relayWorker from "./worker/index.mjs";
import { isRelayPath } from "./proxy-fetch.mjs";

// Serves the static LUNAR site on the clean study domain only. Older or
// game-flavoured subdomains redirect to the clean root. API routes, streamed
// game files and cloaked proxy routes also live on the clean root so game and
// search traffic never needs a suspicious subdomain or path.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    // Legacy game-flavoured subdomains under geography-notes.top redirect to
    // the clean root. Every other hostname (pages.dev and workers.dev mirrors)
    // serves the full app and same-origin relay directly.
    const legacySubdomain =
      host.endsWith(".geography-notes.top") &&
      host !== "www.geography-notes.top";
    if (legacySubdomain) {
      const target = new URL(url.pathname + url.search, "https://geography-notes.top");
      return Response.redirect(target.href, 302);
    }
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname === "/__lunar/health" ||
      url.pathname === "/assets/app.js" ||
      url.pathname.startsWith("/assets/app.js/") ||
      isRelayPath(url.pathname) ||
      url.pathname === "/assets/offline" ||
      url.pathname.startsWith("/assets/offline/") ||
      url.pathname.startsWith("/api/proxy")
    ) {
      return relayWorker.fetch(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
