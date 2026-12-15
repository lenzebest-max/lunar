import { healthResponse, handleProxy, isRelayPath } from "../proxy-fetch.mjs";

// Deploy with `npx wrangler deploy`. A Worker can serve one hostname or a
// wildcard route such as *.relay.example.com/* (see wrangler.toml).
// Endpoint aliases (/api/proxy, /proxy, /raw, /fetch, /cors, /__lunar/proxy)
// and path-embedded targets (/api/proxy/https%3A%2F%2Fexample.com) all hit
// the same relay so one blocked URL shape does not take the relay down.
export default {
  async fetch(request) {
    let url = new URL(request.url);
    if (url.pathname === "/__lunar/health") return healthResponse();
    if (isRelayPath(url.pathname))
      return handleProxy(request, {
        proxyPath: "/api/proxy",
        // The Worker runs on its own workers.dev origin, separate from the
        // LUNAR site, so same-origin lets proxied apps run without exposing
        // LUNAR's localStorage.
        allowSameOrigin: true,
      });
    return new Response(
      "LUNAR relay. Use /api/proxy?url=https%3A%2F%2Fexample.com",
      {
        status: 404,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      },
    );
  },
};
