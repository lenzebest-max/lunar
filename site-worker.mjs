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
    const response = await env.ASSETS.fetch(request);
    const type = response.headers.get("content-type") || "";
    if (/text\/html/i.test(type) || url.pathname === "/" || url.pathname === "/index.html") {
      const headers = new Headers(response.headers);
      // Always serve the latest index.html so a cached old shell can never
      // point at removed hashed chunks (which caused random reload loops).
      headers.set("cache-control", "no-store, no-cache, must-revalidate, max-age=0");
      headers.set("pragma", "no-cache");
      headers.set("expires", "0");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
    return response;
  },
};
