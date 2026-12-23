// Service worker for offline game/activity loading.
// Caches every proxied study-path request so the game window can be opened
// and run even after Wi-Fi is switched off immediately.
const CACHE = "lunar-games-v2";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function isStudyPath(pathname) {
  return (
    /^\/(?:study|revision|course|library|class|notes)\/notes\//.test(pathname) ||
    pathname === "/assets/app.js" ||
    pathname.startsWith("/assets/app.js/")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (!isStudyPath(url.pathname)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const copy = response.clone();
          cache.put(request, copy).catch(() => {});
        }
        return response;
      } catch {
        const fallback = await cache.match(request, { ignoreVary: true, ignoreSearch: true });
        if (fallback) return fallback;
        return new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
      }
    })(),
  );
});
