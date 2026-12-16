// Serves the static LUNAR site on the clean study domain only. Older or
// game-flavoured subdomains redirect to the clean root so links never expose
// reveal words like "lunar", "games" or "play" in the address bar.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    if (host !== "geography-notes.top" && host !== "www.geography-notes.top") {
      const target = new URL(url.pathname + url.search, "https://geography-notes.top");
      return Response.redirect(target.href, 302);
    }
    return env.ASSETS.fetch(request);
  },
};
