// Same-origin media backend for the in-site Movies / TV / Anime / Live TV /
// Music pages. Everything is served through our own Worker routes so the
// browser only ever talks to the clean site host.
//
//   /api/media/catalog?type=movie|tv|anime&category=...&page=1
//   /api/media/search?type=movie|tv|multi&q=...&page=1
//   /api/media/details?type=movie|tv&id=<tmdb>
//   /api/media/season?type=tv&id=<tmdb>&season=1
//   /api/media/stream?type=movie|tv&id=<tmdb>&s=1&e=1   -> HLS proxy URL
//   /api/media/hls?u=<encoded playlist/segment url>
//   /api/media/img?u=<encoded image url>
//   /api/media/live?category=sports
//   /api/media/music/search?q=...
//   /api/media/audio?id=<youtube id>[&download=1&name=...]
//
// Metadata comes from TMDB's public API, streams are resolved from the same
// open embed source vidsrc.pm uses, live channels come from iptv-org and
// music is searched on YouTube and streamed as audio-only via the IOS client.

const TMDB_KEY = "e716f19ab4d25edc5247239a8f3494f8";
const TMDB_BASE = "https://api.themoviedb.org/3";
const IMG_BASE = "https://image.tmdb.org/t/p/";
const PLAYER_KEY = "f3b72e73c80c9a996574379798703796a1936efa3516a7105cb0e43048b46b5a";
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "cache-control": "no-store",
};

const memoryCache = new Map();
function cacheGet(key) {
  const hit = memoryCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (hit) memoryCache.delete(key);
  return null;
}
function cacheSet(key, value, ttlMs) {
  if (memoryCache.size > 300) {
    for (const [k, v] of memoryCache) if (v.expires <= Date.now()) memoryCache.delete(k);
    if (memoryCache.size > 500) memoryCache.clear();
  }
  memoryCache.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function proxiedImage(path, size = "w500") {
  if (!path) return "";
  return "/api/media/img?u=" + encodeURIComponent(IMG_BASE + size + path);
}

function imgProxy(url) {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return "";
    return "/api/media/img?u=" + encodeURIComponent(u.href);
  } catch {
    return "";
  }
}

async function tmdb(path, params = {}) {
  const u = new URL(TMDB_BASE + path);
  u.searchParams.set("api_key", TMDB_KEY);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") u.searchParams.set(key, String(value));
  }
  const cacheKey = "tmdb:" + u.pathname + u.search;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const response = await fetch(u.href, {
    headers: { accept: "application/json", "user-agent": CHROME_UA },
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (!response.ok) throw new Error("TMDB " + response.status);
  const data = await response.json();
  cacheSet(cacheKey, data, 5 * 60 * 1000);
  return data;
}

function mapItem(item, fallbackType) {
  const type =
    item.media_type === "tv" || fallbackType === "tv"
      ? "tv"
      : item.media_type === "movie" || fallbackType === "movie"
        ? "movie"
        : "movie";
  const date = item.release_date || item.first_air_date || "";
  return {
    id: item.id,
    type,
    title: item.title || item.name || item.original_title || item.original_name || "Untitled",
    year: date.slice(0, 4),
    overview: item.overview || "",
    poster: proxiedImage(item.poster_path, "w500"),
    backdrop: proxiedImage(item.backdrop_path, "w1280"),
    rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : 0,
    votes: item.vote_count || 0,
  };
}

const MOVIE_CATEGORIES = {
  trending: { path: "/trending/movie/week", type: "movie" },
  popular: { path: "/movie/popular", type: "movie" },
  top_rated: { path: "/movie/top_rated", type: "movie" },
  now_playing: { path: "/movie/now_playing", type: "movie" },
  upcoming: { path: "/movie/upcoming", type: "movie" },
};
const TV_CATEGORIES = {
  trending: { path: "/trending/tv/week", type: "tv" },
  popular: { path: "/tv/popular", type: "tv" },
  top_rated: { path: "/tv/top_rated", type: "tv" },
  on_the_air: { path: "/tv/on_the_air", type: "tv" },
  anime: {
    path: "/discover/tv",
    type: "tv",
    params: {
      with_genres: "16",
      with_original_language: "ja",
      sort_by: "popularity.desc",
      "vote_count.gte": "40",
    },
  },
};
const ANIME_MOVIE_CATEGORY = {
  path: "/discover/movie",
  type: "movie",
  params: {
    with_genres: "16",
    with_original_language: "ja",
    sort_by: "popularity.desc",
    "vote_count.gte": "20",
  },
};

async function handleCatalog(url) {
  const type = String(url.searchParams.get("type") || "movie");
  const category = String(url.searchParams.get("category") || "trending");
  const page = Math.max(1, Math.min(500, Number(url.searchParams.get("page")) || 1));
  let spec;
  if (type === "movie") spec = category === "anime" ? ANIME_MOVIE_CATEGORY : MOVIE_CATEGORIES[category];
  else spec = TV_CATEGORIES[category] || TV_CATEGORIES.trending;
  if (!spec) spec = MOVIE_CATEGORIES.trending;
  const data = await tmdb(spec.path, { ...(spec.params || {}), page });
  return json({
    page: data.page || page,
    total_pages: Math.min(data.total_pages || 1, 500),
    results: (data.results || []).filter((x) => x && x.adult !== true).map((x) => mapItem(x, spec.type)),
  });
}

async function handleSearch(url) {
  const type = ["movie", "tv", "multi"].includes(url.searchParams.get("type")) ? url.searchParams.get("type") : "multi";
  const q = String(url.searchParams.get("q") || "").trim().slice(0, 120);
  const page = Math.max(1, Math.min(200, Number(url.searchParams.get("page")) || 1));
  if (!q) return json({ page: 1, total_pages: 0, results: [] });
  const data = await tmdb("/search/" + type, { query: q, page, include_adult: "false" });
  return json({
    page: data.page || page,
    total_pages: Math.min(data.total_pages || 1, 200),
    results: (data.results || []).filter((x) => x && x.adult !== true && (x.media_type === "movie" || x.media_type === "tv" || type !== "multi")).map((x) => mapItem(x, type === "multi" ? undefined : type)),
  });
}

async function handleDetails(url) {
  const type = url.searchParams.get("type") === "tv" ? "tv" : "movie";
  const id = String(url.searchParams.get("id") || "").replace(/[^0-9]/g, "");
  if (!id) return json({ error: "Missing id." }, 400);
  const data = await tmdb(`/${type}/${id}`, { append_to_response: "external_ids,credits" });
  const base = mapItem(data, type);
  const out = {
    ...base,
    genres: (data.genres || []).map((g) => g.name),
    runtime: data.runtime || (data.episode_run_time || [])[0] || 0,
    release_date: data.release_date || data.first_air_date || "",
    tagline: data.tagline || "",
    status: data.status || "",
    imdb_id: data.imdb_id || data.external_ids?.imdb_id || "",
    cast: (data.credits?.cast || []).slice(0, 8).map((c) => c.name),
  };
  if (type === "tv") {
    out.number_of_seasons = data.number_of_seasons || 0;
    out.number_of_episodes = data.number_of_episodes || 0;
    out.seasons = (data.seasons || [])
      .filter((s) => s && s.season_number > 0)
      .sort((a, b) => a.season_number - b.season_number)
      .map((s) => ({
        season_number: s.season_number,
        name: s.name || "Season " + s.season_number,
        episode_count: s.episode_count || 0,
        air_date: s.air_date || "",
        overview: s.overview || "",
        poster: proxiedImage(s.poster_path, "w342"),
      }));
  }
  return json(out);
}

async function handleSeason(url) {
  const id = String(url.searchParams.get("id") || "").replace(/[^0-9]/g, "");
  const season = Number(url.searchParams.get("season")) || 1;
  if (!id) return json({ error: "Missing id." }, 400);
  const data = await tmdb(`/tv/${id}/season/${Math.max(0, season)}`);
  return json({
    season_number: data.season_number || season,
    episodes: (data.episodes || []).map((ep) => ({
      episode_number: ep.episode_number,
      season_number: ep.season_number,
      name: ep.name || "Episode " + ep.episode_number,
      overview: ep.overview || "",
      still: proxiedImage(ep.still_path, "w500"),
      air_date: ep.air_date || "",
      runtime: ep.runtime || 0,
      rating: ep.vote_average ? Math.round(ep.vote_average * 10) / 10 : 0,
    })),
  });
}

function encodeHeaderProfile(headers) {
  try {
    return btoa(JSON.stringify(headers || {}))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  } catch {
    return "";
  }
}
function decodeHeaderProfile(value) {
  try {
    const padded = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const parsed = JSON.parse(atob(padded + "=".repeat((4 - (padded.length % 4)) % 4)));
    const safe = {};
    if (typeof parsed.referer === "string" && /^https?:\/\//.test(parsed.referer)) safe.referer = parsed.referer;
    if (typeof parsed.origin === "string" && /^https?:\/\//.test(parsed.origin)) safe.origin = parsed.origin;
    return safe;
  } catch {
    return {};
  }
}
function unwrapStreamSource(raw) {
  try {
    const u = new URL(raw);
    if (/(^|\.)lostareyou\.lol$/i.test(u.hostname) && u.searchParams.get("url")) {
      const inner = new URL(u.searchParams.get("url"));
      if (/^https?:$/.test(inner.protocol)) {
        const headers = {};
        const data = u.searchParams.get("data");
        if (data) {
          try {
            for (const part of atob(data).split("|")) {
              const at = part.indexOf("=");
              if (at < 0) continue;
              const key = part.slice(0, at).toLowerCase();
              const value = part.slice(at + 1);
              if (key === "origin" && /^https?:\/\//.test(value)) headers.origin = value;
              if (key === "referer" && /^https?:\/\//.test(value)) headers.referer = value;
            }
          } catch {}
        }
        return { url: inner.href, headers };
      }
    }
    return { url: u.href, headers: {} };
  } catch {
    return { url: raw, headers: {} };
  }
}
function hlsProxyPath(rawUrl, headerProfile) {
  let out = "/api/media/hls?u=" + encodeURIComponent(rawUrl);
  if (headerProfile && Object.keys(headerProfile).length)
    out += "&h=" + encodeHeaderProfile(headerProfile);
  return out;
}

/* ---------- Stream resolution (movies / TV / anime) ---------- */
async function handleStream(url) {
  const type = url.searchParams.get("type") === "tv" ? "tv" : "movie";
  const id = String(url.searchParams.get("id") || "").replace(/[^0-9]/g, "");
  if (!id) return json({ error: "Missing id." }, 400);
  const s = Math.max(0, Number(url.searchParams.get("s")) || 1);
  const e = Math.max(0, Number(url.searchParams.get("e")) || 1);
  const apiUrl =
    "https://vidprime.top/api/vidora/v1/" +
    (type === "tv" ? `tv/${id}/${s}/${e}` : `movie/${id}`) +
    "?source=h5kq";
  const cacheKey = `stream:${type}:${id}:${s}:${e}`;
  const cached = cacheGet(cacheKey);
  if (cached) return json(cached);
  let lastError = "No stream found.";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(apiUrl, {
        signal: AbortSignal.timeout(12000),
        headers: {
          accept: "application/json, */*",
          "user-agent": CHROME_UA,
          "x-player-key": PLAYER_KEY,
          referer: `https://vidprime.top/${type === "tv" ? `tv/${id}/${s}/${e}` : `movie/${id}`}`,
          origin: "https://vidprime.top",
        },
      });
      const data = await response.json().catch(() => null);
      const source = data?.sources?.find((item) => item && item.url);
      if (data?.result && source?.url) {
        const unwrapped = unwrapStreamSource(source.url);
        const payload = {
          url: hlsProxyPath(unwrapped.url, unwrapped.headers),
          title: data.title || "",
          imdb_id: data.imdb_id || "",
          source: source.source || "",
        };
        cacheSet(cacheKey, payload, 8 * 60 * 1000);
        return json(payload);
      }
      lastError = data?.message || lastError;
    } catch (error) {
      lastError = String(error?.message || error);
    }
  }
  return json({ error: lastError }, 404);
}

/* ---------- HLS proxy (playlists + segments, same-origin) ---------- */
async function handleHls(request, url) {
  const raw = url.searchParams.get("u");
  if (!raw) return new Response("Missing url", { status: 400 });
  let target;
  try {
    target = new URL(raw);
    if (!/^https?:$/.test(target.protocol)) throw new Error("bad protocol");
  } catch {
    return new Response("Bad url", { status: 400 });
  }
  const headerProfile = decodeHeaderProfile(url.searchParams.get("h") || "");
  const headers = { "user-agent": CHROME_UA, accept: "*/*", ...headerProfile };
  const targetHost = target.hostname.toLowerCase();
  if (!headers.referer && (targetHost.endsWith("lostareyou.lol") || targetHost === "vidprime.top")) {
    headers.referer = "https://vidprime.top/";
    headers.origin = "https://vidprime.top";
  }
  const range = request.headers.get("range");
  if (range) headers.range = range;
  let upstream;
  try {
    upstream = await fetch(target.href, { headers, redirect: "follow" });
  } catch {
    return new Response("Upstream unreachable", { status: 502 });
  }
  if (!upstream.ok && upstream.status !== 206)
    return new Response("Upstream error " + upstream.status, { status: upstream.status || 502 });
  const contentType = upstream.headers.get("content-type") || "";
  const finalUrl = upstream.url || target.href;
  const playlist =
    /mpegurl/i.test(contentType) ||
    /\.m3u8(\?|$)/i.test(finalUrl) ||
    /\.m3u8(\?|$)/i.test(target.href) ||
    /\/proxy\?url=.*m3u8/i.test(finalUrl);
  if (playlist) {
    const text = await upstream.text();
    if (!/#EXTM3U/i.test(text.slice(0, 200))) {
      return new Response(text, {
        status: 200,
        headers: {
          "content-type": contentType || "application/vnd.apple.mpegurl",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
      });
    }
    const proxied = (value) => {
      try {
        return hlsProxyPath(new URL(value, finalUrl).href, headerProfile);
      } catch {
        return value;
      }
    };
    const rewritten = text
      .split(/\r?\n/)
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith("#")) {
          return trimmed.replace(/URI="([^"]+)"/g, (m, uri) => 'URI="' + proxied(uri) + '"');
        }
        return proxied(trimmed);
      })
      .join("\n");
    return new Response(rewritten, {
      status: 200,
      headers: {
        "content-type": "application/vnd.apple.mpegurl; charset=utf-8",
        "access-control-allow-origin": "*",
        "cache-control": "no-store",
      },
    });
  }
  const out = new Headers();
  for (const name of [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "last-modified",
    "etag",
  ]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  if (!upstream.headers.get("content-type")) out.set("content-type", "video/mp2t");
  out.set("access-control-allow-origin", "*");
  out.set("cache-control", "no-store");
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

/* ---------- Image proxy ---------- */
async function handleImage(url) {
  const raw = url.searchParams.get("u");
  if (!raw) return new Response("Missing url", { status: 400 });
  let target;
  try {
    target = new URL(raw);
    if (!/^https?:$/.test(target.protocol)) throw new Error("bad protocol");
  } catch {
    return new Response("Bad url", { status: 400 });
  }
  const load = async () => {
    const response = await fetch(target.href, {
      headers: { "user-agent": CHROME_UA, accept: "image/avif,image/webp,image/png,image/*,*/*;q=0.8" },
      cf: { cacheTtl: 86400, cacheEverything: true },
    });
    if (!response.ok) return null;
    const type = response.headers.get("content-type") || "";
    if (!/^image\//i.test(type)) return null;
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > 6 * 1024 * 1024) return null;
    return { buffer, type };
  };
  try {
    let loaded = await load();
    if (!loaded) return new Response("Not found", { status: 404 });
    return new Response(loaded.buffer, {
      status: 200,
      headers: {
        "content-type": loaded.type,
        "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
        "access-control-allow-origin": "*",
      },
    });
  } catch {
    return new Response("Image failed", { status: 502 });
  }
}

/* ---------- Live TV (iptv-org) ---------- */
const LIVE_CATEGORIES = new Set([
  "sports",
  "news",
  "movies",
  "music",
  "kids",
  "documentary",
  "entertainment",
  "general",
  "animation",
  "comedy",
  "classic",
  "science",
  "travel",
  "cooking",
  "lifestyle",
  "outdoor",
  "auto",
  "business",
  "education",
  "family",
  "religious",
  "shop",
  "weather",
  "series",
]);

async function handleLive(url) {
  const rawCategory = String(url.searchParams.get("category") || "sports").toLowerCase();
  const category = LIVE_CATEGORIES.has(rawCategory) ? rawCategory : "sports";
  const cacheKey = "live:" + category;
  const cached = cacheGet(cacheKey);
  if (cached) return json(cached);
  const playlistUrl = `https://iptv-org.github.io/iptv/categories/${category}.m3u`;
  const response = await fetch(playlistUrl, {
    headers: { "user-agent": CHROME_UA, accept: "*/*" },
    cf: { cacheTtl: 600, cacheEverything: true },
  });
  if (!response.ok) return json({ error: "IPTV playlist unavailable." }, 502);
  const text = await response.text();
  const lines = text.split(/\r?\n/);
  const channels = [];
  const seen = new Set();
  for (let i = 0; i < lines.length && channels.length < 200; i++) {
    const line = lines[i].trim();
    if (!line.startsWith("#EXTINF")) continue;
    let stream = "";
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (!next) continue;
      if (next.startsWith("#")) break;
      stream = next;
      break;
    }
    if (!/^https?:\/\//i.test(stream)) continue;
    const attrs = {};
    for (const match of line.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[match[1]] = match[2];
    const comma = line.lastIndexOf(",");
    const name = (comma >= 0 ? line.slice(comma + 1) : "Channel").trim() || "Channel";
    const key = name.toLowerCase() + "|" + stream;
    if (seen.has(key)) continue;
    seen.add(key);
    channels.push({
      name,
      group: attrs["group-title"] || category,
      logo: attrs["tvg-logo"] ? imgProxy(attrs["tvg-logo"]) : "",
      url: "/api/media/hls?u=" + encodeURIComponent(stream),
      source: stream,
    });
  }
  const payload = { category, channels };
  cacheSet(cacheKey, payload, 10 * 60 * 1000);
  return json(payload);
}

/* ---------- Music (SoundCloud search + full audio streams) ---------- */
let scClientCache = { id: "", expires: 0 };

async function soundcloudClientId(env) {
  if (scClientCache.id && scClientCache.expires > Date.now()) return scClientCache.id;
  try {
    if (env?.LUNAR_SERVERS) {
      const saved = await env.LUNAR_SERVERS.get("media:sc_client", "json");
      if (saved?.id && saved.expires > Date.now() + 60000) {
        scClientCache = saved;
        return saved.id;
      }
    }
  } catch {}
  const headers = { "user-agent": CHROME_UA, "accept-language": "en-US,en;q=0.9" };
  const html = await (
    await fetch("https://soundcloud.com/search?q=music", { headers, cf: { cacheTtl: 600 } })
  ).text();
  const assets = [
    ...new Set(
      [...html.matchAll(/src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)].map((m) => m[1]),
    ),
  ].slice(-8);
  let id = "";
  for (const asset of assets.reverse()) {
    try {
      const js = await (await fetch(asset, { headers })).text();
      const match = js.match(/client_id[:=]"?([a-zA-Z0-9]{32})/);
      if (match) {
        id = match[1];
        break;
      }
    } catch {}
  }
  if (!id) throw new Error("SoundCloud client id not found");
  const entry = { id, expires: Date.now() + 6 * 3600 * 1000 };
  scClientCache = entry;
  try {
    if (env?.LUNAR_SERVERS)
      await env.LUNAR_SERVERS.put("media:sc_client", JSON.stringify(entry), {
        expirationTtl: 6 * 3600,
      });
  } catch {}
  return id;
}

function scTranscodings(track) {
  return (track?.media?.transcodings || []).filter(
    (tr) => tr?.url && tr.format?.protocol && !/encrypted/i.test(tr.format.protocol),
  );
}
function scPlayable(track) {
  return track?.streamable !== false && scTranscodings(track).length > 0;
}
function formatDuration(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(total / 60);
  const sec = String(total % 60).padStart(2, "0");
  return m + ":" + sec;
}

async function handleMusicSearch(env, url) {
  const q = String(url.searchParams.get("q") || "").trim().slice(0, 120);
  if (!q) return json({ results: [] });
  const cacheKey = "scsearch:" + q.toLowerCase();
  const cached = cacheGet(cacheKey);
  if (cached) return json(cached);
  const cid = await soundcloudClientId(env);
  const headers = { "user-agent": CHROME_UA, accept: "application/json" };
  const apiUrl =
    "https://api-v2.soundcloud.com/search/tracks?q=" +
    encodeURIComponent(q) +
    "&client_id=" +
    cid +
    "&limit=48&offset=0";
  const response = await fetch(apiUrl, { headers });
  if (!response.ok) return json({ error: "SoundCloud search failed (" + response.status + ")." }, 502);
  const data = await response.json().catch(() => null);
  const collection = Array.isArray(data?.collection) ? data.collection : [];
  const mapped = collection
    .filter((t) => t && t.id && t.title)
    .map((t) => ({
      id: String(t.id),
      title: t.title,
      artist: t.user?.username || "SoundCloud",
      duration: formatDuration(t.duration),
      durationMs: t.duration || 0,
      thumb: imgProxy(
        String(t.artwork_url || t.user?.avatar_url || "")
          .replace("-large", "-t300x300")
          .replace("-t500x500", "-t300x300"),
      ),
      playable: scPlayable(t),
      genre: t.genre || "",
      plays: t.playback_count || 0,
    }));
  const playable = mapped.filter((x) => x.playable);
  const results = (playable.length >= 4 ? playable : [...playable, ...mapped.filter((x) => !x.playable)]).slice(0, 40);
  const payload = { results, source: "soundcloud" };
  cacheSet(cacheKey, payload, 10 * 60 * 1000);
  return json(payload);
}

function pickScTranscoding(track) {
  const list = scTranscodings(track);
  for (const protocol of ["progressive", "hls"]) {
    const hit = list.find((tr) => tr.format?.protocol === protocol);
    if (hit) return hit;
  }
  return list[0] || null;
}

async function handleMusicAudio(env, url) {
  const id = String(url.searchParams.get("id") || "").replace(/[^0-9]/g, "");
  if (!id) return json({ error: "Missing track id." }, 400);
  const cacheKey = "scaudio:" + id;
  const cached = cacheGet(cacheKey);
  if (cached) return json(cached);
  const cid = await soundcloudClientId(env);
  const headers = { "user-agent": CHROME_UA, accept: "application/json" };
  const detailRes = await fetch("https://api-v2.soundcloud.com/tracks/" + id + "?client_id=" + cid, { headers });
  if (!detailRes.ok) return json({ error: "Track lookup failed (" + detailRes.status + ")." }, 502);
  const track = await detailRes.json().catch(() => null);
  if (!track || track.streamable === false)
    return json({ error: "This track is not streamable." }, 404);
  const tr = pickScTranscoding(track);
  if (!tr) return json({ error: "No playable stream for this track." }, 404);
  let finalUrl = "";
  let kind = tr.format?.protocol === "progressive" ? "file" : "hls";
  try {
    const transcodeUrl = tr.url + (tr.url.includes("?") ? "&" : "?") + "client_id=" + cid;
    const trRes = await fetch(transcodeUrl, {
      headers: { "user-agent": CHROME_UA, accept: "application/json, */*" },
      redirect: "follow",
    });
    if (!trRes.ok) return json({ error: "Stream lookup failed (" + trRes.status + ")." }, 502);
    const type = trRes.headers.get("content-type") || "";
    if (/json/i.test(type)) {
      const body = await trRes.json().catch(() => null);
      finalUrl = body?.url || "";
    } else if (trRes.url && trRes.url !== transcodeUrl) {
      finalUrl = trRes.url;
    } else {
      finalUrl = transcodeUrl;
    }
  } catch (error) {
    return json({ error: String(error?.message || error).slice(0, 120) }, 502);
  }
  if (!finalUrl) return json({ error: "No stream URL returned." }, 502);
  if (!kind) kind = /\.m3u8/i.test(finalUrl) ? "hls" : "file";
  if (/\.m3u8/i.test(finalUrl)) kind = "hls";
  const payload = {
    kind,
    url: "/api/media/hls?u=" + encodeURIComponent(finalUrl),
    title: track.title || "",
    artist: track.user?.username || "",
    durationMs: track.duration || 0,
  };
  cacheSet(cacheKey, payload, 5 * 60 * 1000);
  return json(payload);
}

function sanitizeFilename(value, fallback) {
  const clean = String(value || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return clean || fallback;
}

export async function handleMediaApi(request, env, url) {
  try {
    if (url.pathname === "/api/media/catalog") return await handleCatalog(url);
    if (url.pathname === "/api/media/search") return await handleSearch(url);
    if (url.pathname === "/api/media/details") return await handleDetails(url);
    if (url.pathname === "/api/media/season") return await handleSeason(url);
    if (url.pathname === "/api/media/stream") return await handleStream(url);
    if (url.pathname === "/api/media/hls") return await handleHls(request, url);
    if (url.pathname === "/api/media/img") return await handleImage(url);
    if (url.pathname === "/api/media/live") return await handleLive(url);
    if (url.pathname === "/api/media/music/search") return await handleMusicSearch(env, url);
    if (url.pathname === "/api/media/audio" || url.pathname === "/api/media/music/audio")
      return await handleMusicAudio(env, url);
    return json({ error: "Not found." }, 404);
  } catch (error) {
    return json({ error: String(error?.message || error).slice(0, 200) }, 502);
  }
}
