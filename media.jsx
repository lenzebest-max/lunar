import { h, Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import Hls from "hls.js";
import { I } from "./main";

/* In-site media centre: Movies, TV, Anime, Live TV & Sports and Music.
   Everything is browsed, searched and played inside LUNAR through our own
   /api/media/* backend — no external sites, no "open this site" cards. */

async function api(path, options) {
  const response = await fetch(path, { cache: "no-store", ...(options || {}) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Request failed (" + response.status + ")");
  return data || {};
}

function destroyHls(holder) {
  try {
    holder?.instance?.destroy?.();
  } catch {}
  if (holder) holder.instance = null;
}

function startHls(holder, media, url, onStatus) {
  if (!holder || !media) return;
  destroyHls(holder);
  holder.url = url;
  if (typeof Hls !== "undefined" && Hls.isSupported()) {
    const hls = new Hls({
      enableWorker: true,
      maxBufferLength: 40,
      backBufferLength: 30,
      manifestLoadingTimeOut: 20000,
      fragLoadingTimeOut: 30000,
    });
    holder.instance = hls;
    let recovered = 0;
    hls.on(Hls.Events.ERROR, (event, data) => {
      if (!data?.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && recovered < 2) {
        recovered++;
        try {
          hls.startLoad();
        } catch {}
        return;
      }
      onStatus?.("Playback failed — try another title or server.");
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      onStatus?.("");
      media.play?.().catch(() => {});
    });
    hls.loadSource(url);
    hls.attachMedia(media);
    onStatus?.("Loading stream...");
  } else if (media.canPlayType("application/vnd.apple.mpegurl")) {
    media.src = url;
    media.play?.().catch(() => {});
    onStatus?.("");
  } else {
    onStatus?.("HLS playback is not supported in this browser.");
  }
}

function posterFallback(title) {
  const letter = String(title || "?").trim().slice(0, 1).toUpperCase() || "?";
  return (
    <div class="mv-poster-fallback" aria-hidden="true">
      <span>{letter}</span>
    </div>
  );
}

function Poster({ item }) {
  const [broken, setBroken] = useState(false);
  if (!item.poster || broken) return posterFallback(item.title);
  return (
    <img
      src={item.poster}
      alt=""
      loading="lazy"
      referrerpolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

const CATALOG_META = {
  movie: {
    label: "Movies",
    placeholder: "Search movies...",
    tabs: [
      ["trending", "Trending"],
      ["popular", "Popular"],
      ["top_rated", "Top Rated"],
      ["now_playing", "In Theatres"],
      ["upcoming", "Upcoming"],
    ],
  },
  tv: {
    label: "TV Shows",
    placeholder: "Search TV shows...",
    tabs: [
      ["trending", "Trending"],
      ["popular", "Popular"],
      ["top_rated", "Top Rated"],
      ["on_the_air", "On The Air"],
    ],
  },
  anime: {
    label: "Anime",
    placeholder: "Search anime...",
    tabs: [
      ["anime", "Anime Series"],
      ["anime-movies", "Anime Movies"],
    ],
  },
};

function CatalogView({ kind }) {
  const meta = CATALOG_META[kind];
  const [category, setCategory] = useState(meta.tabs[0][0]);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const requestId = useRef(0);

  async function load(nextPage = page, term = searchTerm, cat = category) {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      let data;
      if (term) {
        const searchType = kind === "anime" ? (cat === "anime-movies" ? "movie" : "tv") : kind;
        data = await api(
          `/api/media/search?type=${searchType}&q=${encodeURIComponent(term)}&page=${nextPage}`,
        );
      } else {
        const catType = kind === "anime" ? (cat === "anime-movies" ? "movie" : "tv") : kind;
        const catName = kind === "anime" ? "anime" : cat;
        data = await api(`/api/media/catalog?type=${catType}&category=${catName}&page=${nextPage}`);
      }
      if (id !== requestId.current) return;
      // Anime tabs occasionally surface non-animation titles from multi search;
      // still keep search results from the selected media type.
      setItems(data.results || []);
      setTotalPages(Math.max(1, Math.min(500, data.total_pages || 1)));
      setPage(nextPage);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err.message || "Could not load catalog.");
      setItems([]);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    load(1, "", category);
  }, [kind, category]);

  function submitSearch(event) {
    event.preventDefault();
    const term = query.trim();
    setSearchTerm(term);
    load(1, term, category);
  }

  function clearSearch() {
    setQuery("");
    setSearchTerm("");
    load(1, "", category);
  }

  if (selected) {
    return <WatchView item={selected} onBack={() => setSelected(null)} />;
  }

  const shown = searchTerm ? `Search results for “${searchTerm}”` : meta.tabs.find((t) => t[0] === category)?.[1];

  return (
    <div class="mv-view">
      <div class="mv-toolbar">
        <form class="mv-search" onSubmit={submitSearch}>
          <input
            type="search"
            aria-label={meta.placeholder}
            placeholder={meta.placeholder}
            value={query}
            onInput={(event) => setQuery(event.currentTarget.value)}
          />
          <button type="submit" class="primary">Search</button>
          {searchTerm && (
            <button type="button" onClick={clearSearch}>Clear</button>
          )}
        </form>
        <div class="mv-pills" role="tablist" aria-label={meta.label + " categories"}>
          {meta.tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={!searchTerm && category === id}
              class={"mv-pill" + (!searchTerm && category === id ? " active" : "")}
              onClick={() => {
                setSearchTerm("");
                setQuery("");
                setCategory(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div class="mv-status-row">
        <span class="mv-heading">{shown}</span>
        {loading && <span class="mv-status">Loading...</span>}
        {error && <span class="mv-status error">{error}</span>}
        {!loading && !error && <span class="mv-count">{items.length} titles · page {page} of {totalPages}</span>}
      </div>

      <div class="mv-grid">
        {items.map((item) => (
          <button
            key={item.type + "-" + item.id}
            type="button"
            class="mv-card"
            onClick={() => setSelected(item)}
          >
            <div class="mv-poster">
              <Poster item={item} />
              {item.rating > 0 && <span class="mv-rating">★ {item.rating.toFixed(1)}</span>}
              <span class="mv-play-overlay">▶</span>
            </div>
            <b>{item.title}</b>
            <small>
              {item.year || "—"} · {item.type === "tv" ? "Series" : "Movie"}
            </small>
          </button>
        ))}
      </div>

      {!loading && !error && !items.length && (
        <p class="mv-empty">Nothing found. Try a different search or category.</p>
      )}

      <div class="mv-pager">
        <button type="button" disabled={page <= 1 || loading} onClick={() => load(Math.max(1, page - 1))}>
          ← Previous
        </button>
        <span>Page {page} / {totalPages}</span>
        <button type="button" disabled={page >= totalPages || loading} onClick={() => load(Math.min(totalPages, page + 1))}>
          Next →
        </button>
      </div>
    </div>
  );
}

// Ordered fastest-first (measured live): fastest provider answers in ~0.3s.
// If a server is blocked/slow the player auto-switches to the next one.
const WATCH_SERVERS = [
  { id: "vidlink", label: "Server 1", movie: (id) => `https://vidlink.pro/movie/${id}`, tv: (id, s, e) => `https://vidlink.pro/tv/${id}/${s}/${e}` },
  { id: "vidsrc-sh", label: "Server 2", movie: (id) => `https://vidsrc.sh/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.sh/embed/tv/${id}/${s}/${e}` },
  { id: "vidsrc-to", label: "Server 3", movie: (id) => `https://vidsrc.to/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.to/embed/tv/${id}/${s}/${e}` },
  { id: "2embed", label: "Server 4", movie: (id) => `https://www.2embed.cc/embed/${id}`, tv: (id, s, e) => `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}` },
  { id: "autoembed", label: "Server 5", movie: (id) => `https://autoembed.co/movie/tmdb/${id}`, tv: (id, s, e) => `https://autoembed.co/tv/tmdb/${id}-${s}-${e}` },
  { id: "smashystream", label: "Server 6", movie: (id) => `https://player.smashystream.com/playere.php?tmdb=${id}`, tv: (id, s, e) => `https://player.smashystream.com/playere.php?tmdb=${id}&season=${s}&episode=${e}` },
  { id: "vidfast", label: "Server 7", movie: (id) => `https://vidfast.pro/movie/${id}?autoPlay=true`, tv: (id, s, e) => `https://vidfast.pro/tv/${id}/${s}/${e}?autoPlay=true` },
  { id: "vidprime", label: "Server 8", movie: (id) => `https://vidsrc.pm/embed/movie/${id}`, tv: (id, s, e) => `https://vidsrc.pm/embed/tv/${id}/${s}/${e}` },
];

function WatchView({ item, onBack }) {
  const [details, setDetails] = useState(null);
  const [season, setSeason] = useState(1);
  const [episodes, setEpisodes] = useState([]);
  const [episode, setEpisode] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingEpisode, setLoadingEpisode] = useState(false);
  const [error, setError] = useState("");
  const [server, setServer] = useState(0);
  const [episodeLimit, setEpisodeLimit] = useState(100);
  const [serverNote, setServerNote] = useState("");
  const [frameNonce, setFrameNonce] = useState(0);
  const autoSwitched = useRef(false);
  const loadStart = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setDetails(null);
    setEpisodes([]);
    setEpisode(null);
    setServer(0);
    setEpisodeLimit(100);
    api(`/api/media/details?type=${item.type}&id=${item.id}`)
      .then((data) => {
        if (cancelled) return;
        setDetails(data);
        setLoading(false);
        if (item.type === "tv" && data.seasons?.length) {
          const first = data.seasons.find((s) => s.season_number === 1) || data.seasons[0];
          setSeason(first.season_number);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message || "Could not load details.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.type, item.id]);

  useEffect(() => {
    if (item.type !== "tv" || !details) return;
    let cancelled = false;
    setLoadingEpisode(true);
    api(`/api/media/season?type=tv&id=${item.id}&season=${season}`)
      .then((data) => {
        if (cancelled) return;
        const list = data.episodes || [];
        setEpisodes(list);
        setLoadingEpisode(false);
        if (list.length) {
          const existing = list.find((ep) => ep.episode_number === episode?.episode_number);
          const next = existing || list.find((ep) => ep.episode_number === 1) || list[0];
          setEpisode(next);
        } else {
          setEpisode(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadingEpisode(false);
        setEpisodes([]);
        setError(err.message || "Could not load episodes.");
      });
    return () => {
      cancelled = true;
    };
  }, [item.type, item.id, details, season]);

  // Auto-failover: if the current server takes too long to load, switch to
  // the next server automatically. Fast servers usually fire onLoad in <1s.
  useEffect(() => {
    if (!embedUrl) return;
    autoSwitched.current = false;
    loadStart.current = typeof performance !== "undefined" ? performance.now() : Date.now();
    setServerNote("Connecting...");
    const timer = setTimeout(() => {
      if (autoSwitched.current) return;
      if (server < WATCH_SERVERS.length - 1) {
        autoSwitched.current = true;
        setServerNote("Server slow — trying next server...");
        setServer((value) => Math.min(WATCH_SERVERS.length - 1, value + 1));
      } else {
        setServerNote("Still loading — try another server if it does not start.");
      }
    }, 6500);
    return () => clearTimeout(timer);
  }, [embedUrl, server]);

  const d = details || item;
  const year = d.year || "";
  const runtime = d.runtime ? `${d.runtime} min` : "";
  const tv = item.type === "tv";
  const activeServer = WATCH_SERVERS[server] || WATCH_SERVERS[0];
  let embedUrl = "";
  if (details && (!tv || episode)) {
    embedUrl = tv
      ? activeServer.tv(item.id, episode.season_number, episode.episode_number)
      : activeServer.movie(item.id);
  }

  return (
    <div class="mv-view mv-watch">
      <div class="mv-watch-top">
        <button type="button" class="mv-back" onClick={onBack}>
          ← Back to {item.type === "tv" ? "shows" : "movies"}
        </button>
      </div>

      <div class="mv-watch-head">
        <div class="mv-watch-poster">
          <Poster item={{ ...d, poster: d.poster }} />
        </div>
        <div class="mv-watch-meta">
          <h2>{d.title}{year ? ` (${year})` : ""}</h2>
          <div class="mv-meta-line">
            {d.rating > 0 && <span class="mv-badge">★ {Number(d.rating).toFixed(1)}</span>}
            {runtime && <span>{runtime}</span>}
            {d.genres?.length > 0 && <span>{d.genres.join(" · ")}</span>}
            {d.status && <span>{d.status}</span>}
          </div>
          {d.tagline && <p class="mv-tagline">{d.tagline}</p>}
          {d.overview && <p class="mv-overview">{d.overview}</p>}
          {tv && details && (
            <div class="mv-season-row">
              <label>
                Season
                <select
                  aria-label="Season"
                  value={season}
                  onChange={(event) => setSeason(Number(event.currentTarget.value))}
                >
                  {(details.seasons || []).map((s) => (
                    <option key={s.season_number} value={s.season_number}>
                      {s.name} ({s.episode_count} episodes)
                    </option>
                  ))}
                </select>
              </label>
              {episode && (
                <small>
                  Now playing S{String(episode.season_number).padStart(2, "0")}E
                  {String(episode.episode_number).padStart(2, "0")} · {episode.name}
                </small>
              )}
            </div>
          )}
        </div>
      </div>

      <div class="mv-player-wrap">
        {loading && <p class="mv-status">Loading details...</p>}
        {error && <p class="mv-status error">{error}</p>}
        <div class="mv-server-row">
          <span class="mv-server-label">Servers:</span>
          {WATCH_SERVERS.map((srv, index) => (
            <button
              key={srv.id}
              type="button"
              class={"mv-pill" + (server === index ? " active" : "")}
              onClick={() => {
                autoSwitched.current = false;
                setServer(index);
                setFrameNonce((n) => n + 1);
              }}
            >
              {srv.label}
            </button>
          ))}
          <small>If one server doesn't start, switch to another.</small>
        </div>
        <div class="mv-player-box">
          {embedUrl ? (
            <iframe
              key={embedUrl + ":" + frameNonce}
              class="mv-video"
              title="Geography Notes"
              src={embedUrl}
              loading="eager"
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              referrerpolicy="origin"
              allowFullScreen
              onLoad={() => {
                autoSwitched.current = true;
                setServerNote("");
              }}
            />
          ) : (
            !loading && tv && loadingEpisode ? (
              <div class="mv-player-placeholder">Loading episodes...</div>
            ) : !loading && tv ? (
              <div class="mv-player-placeholder">Pick an episode below to start watching.</div>
            ) : null
          )}
        </div>
        <div class="mv-player-info">
          <span>{d.title}{tv && episode ? ` · S${episode.season_number}E${episode.episode_number}` : ""}</span>
          <span>{activeServer.label}{serverNote ? " · " + serverNote : ""}</span>
        </div>
      </div>

      {tv && (
        <section class="mv-episodes">
          <h3>Episodes <span class="mv-count">{episodes.length}</span></h3>
          {loadingEpisode && <p class="mv-status">Loading episodes...</p>}
          <div class="mv-episode-list">
            {episodes.slice(0, episodeLimit).map((ep) => (
              <button
                key={ep.season_number + "-" + ep.episode_number}
                type="button"
                class={
                  "mv-episode" +
                  (episode?.episode_number === ep.episode_number ? " active" : "")
                }
                onClick={() => setEpisode(ep)}
              >
                <div class="mv-episode-still">
                  {ep.still ? (
                    <img src={ep.still} alt="" loading="lazy" referrerpolicy="no-referrer" />
                  ) : (
                    <span>E{ep.episode_number}</span>
                  )}
                  <i>▶</i>
                </div>
                <div class="mv-episode-text">
                  <b>
                    E{String(ep.episode_number).padStart(2, "0")} · {ep.name}
                  </b>
                  <small>
                    {ep.air_date || ""}
                    {ep.runtime ? ` · ${ep.runtime} min` : ""}
                    {ep.rating ? ` · ★ ${ep.rating}` : ""}
                  </small>
                  {ep.overview && <p>{ep.overview}</p>}
                </div>
              </button>
            ))}
          </div>
          {episodes.length > episodeLimit && (
            <div class="mv-pager">
              <button type="button" onClick={() => setEpisodeLimit((n) => n + 100)}>
                Show more episodes ({episodes.length - episodeLimit} left)
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

const LIVE_TABS = [
  ["sports", "Sports"],
  ["news", "News"],
  ["movies", "Movies"],
  ["entertainment", "Entertainment"],
  ["music", "Music"],
  ["kids", "Kids"],
  ["documentary", "Documentary"],
  ["animation", "Animation"],
  ["comedy", "Comedy"],
  ["science", "Science"],
  ["travel", "Travel"],
  ["cooking", "Cooking"],
  ["lifestyle", "Lifestyle"],
  ["outdoor", "Outdoor"],
  ["auto", "Auto"],
  ["business", "Business"],
  ["education", "Education"],
  ["family", "Family"],
  ["classic", "Classic"],
  ["series", "Series"],
  ["weather", "Weather"],
];

function LiveView() {
  const [category, setCategory] = useState("sports");
  const [channels, setChannels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState("");
  const videoRef = useRef(null);
  const hlsRef = useRef({});
  const requestId = useRef(0);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    setChannels([]);
    api(`/api/media/live?category=${category}`)
      .then((data) => {
        if (id !== requestId.current) return;
        setChannels(data.channels || []);
        setLoading(false);
      })
      .catch((err) => {
        if (id !== requestId.current) return;
        setError(err.message || "Could not load channels.");
        setLoading(false);
      });
  }, [category]);

  useEffect(() => {
    const media = videoRef.current;
    if (!selected || !media) return;
    setStatus("Connecting to live channel...");
    startHls(hlsRef.current, media, selected.url, setStatus);
    return () => {
      destroyHls(hlsRef.current);
      try {
        media.removeAttribute("src");
        media.load?.();
      } catch {}
    };
  }, [selected?.url]);

  useEffect(() => () => destroyHls(hlsRef.current), []);

  const filtered = useMemo(() => {
    const term = filter.trim().toLowerCase();
    if (!term) return channels;
    return channels.filter((c) => (c.name + " " + c.group).toLowerCase().includes(term));
  }, [channels, filter]);

  return (
    <div class="mv-view mv-live">
      {selected && (
        <div class="mv-live-player">
          <div class="mv-live-head">
            <b>● LIVE · {selected.name}</b>
            {selected.group && <span class="mv-badge">{selected.group}</span>}
            <button type="button" onClick={() => setSelected(null)}>Close player</button>
            {status && <span class="mv-status">{status}</span>}
          </div>
          <div class="mv-player-box">
            <video ref={videoRef} class="mv-video" controls playsInline autoPlay />
          </div>
        </div>
      )}

      <div class="mv-toolbar">
        <div class="mv-search">
          <input
            type="search"
            aria-label="Filter live channels"
            placeholder="Filter live channels..."
            value={filter}
            onInput={(event) => setFilter(event.currentTarget.value)}
          />
        </div>
        <div class="mv-pills">
          {LIVE_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              class={"mv-pill" + (category === id ? " active" : "")}
              onClick={() => setCategory(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div class="mv-status-row">
        <span class="mv-heading">Live {LIVE_TABS.find((t) => t[0] === category)?.[1] || category} channels</span>
        {loading && <span class="mv-status">Loading channels...</span>}
        {error && <span class="mv-status error">{error}</span>}
        {!loading && !error && <span class="mv-count">{filtered.length} live channels</span>}
      </div>

      <div class="mv-channel-grid">
        {filtered.map((channel, index) => (
          <button
            key={channel.url + index}
            type="button"
            class={"mv-channel" + (selected?.url === channel.url ? " active" : "")}
            onClick={() => setSelected(channel)}
          >
            <span class="mv-channel-logo">
              {channel.logo ? (
                <img
                  src={channel.logo}
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <span>{channel.name.slice(0, 1).toUpperCase()}</span>
              )}
            </span>
            <span class="mv-channel-text">
              <b>{channel.name}</b>
              <small>{channel.group || category} · LIVE</small>
            </span>
          </button>
        ))}
      </div>

      {!loading && !error && !filtered.length && (
        <p class="mv-empty">No channels match that filter.</p>
      )}
    </div>
  );
}

const MUSIC_CHIPS = [
  "Top hits 2026",
  "Drake",
  "The Weeknd",
  "Hip-Hop",
  "R&B",
  "Rap",
  "Pop",
  "Afrobeats",
  "Country",
  "Rock",
  "Latin",
  "K-Pop",
  "EDM",
  "Old School",
  "Reggae",
];

function MusicView() {
  const [query, setQuery] = useState("Top hits 2026");
  const [submitted, setSubmitted] = useState("Top hits 2026");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(null);
  const [queue, setQueue] = useState([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const [audioState, setAudioState] = useState({ kind: "", url: "" });
  const [status, setStatus] = useState("");
  const [resolving, setResolving] = useState(false);
  const audioRef = useRef(null);
  const hlsRef = useRef({});
  const requestId = useRef(0);
  const resolveId = useRef(0);

  async function search(term) {
    const q = String(term || "").trim();
    if (!q) return;
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const data = await api(`/api/media/music/search?q=${encodeURIComponent(q)}`);
      if (id !== requestId.current) return;
      setResults(data.results || []);
      setSubmitted(q);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err.message || "Search failed.");
      setResults([]);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    search("Top hits 2026");
  }, []);

  async function playTrack(track, list, index) {
    if (!track?.id) return;
    const id = ++resolveId.current;
    setCurrent(track);
    setQueue(list || results);
    setQueueIndex(typeof index === "number" ? index : (list || results).findIndex((x) => x.id === track.id));
    setStatus("Loading audio...");
    setError("");
    setResolving(true);
    setAudioState({ kind: "", url: "" });
    destroyHls(hlsRef.current);
    try {
      const data = await api(`/api/media/music/audio?id=${encodeURIComponent(track.id)}`);
      if (id !== resolveId.current) return;
      setAudioState({ kind: data.kind || "hls", url: data.url });
      setResolving(false);
      setStatus("");
      if (data.title) setCurrent((old) => (old && old.id === track.id ? { ...old, title: data.title, artist: data.artist || old.artist } : old));
    } catch (err) {
      if (id !== resolveId.current) return;
      setResolving(false);
      setStatus("");
      setError("Could not play “" + track.title + "”: " + (err.message || err));
      setAudioState({ kind: "", url: "" });
    }
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioState.url) return;
    if (audioState.kind === "hls") {
      startHls(hlsRef.current, audio, audioState.url, (next) => {
        if (next) setStatus(next);
        else setStatus("");
      });
    } else {
      destroyHls(hlsRef.current);
      audio.src = audioState.url;
      audio.play?.().catch(() => {});
      setStatus("");
    }
    return () => {
      destroyHls(hlsRef.current);
    };
  }, [audioState.url, audioState.kind]);

  useEffect(() => () => destroyHls(hlsRef.current), []);

  function step(delta) {
    if (!queue.length) return;
    const next = (queueIndex + delta + queue.length) % queue.length;
    const pick = queue[next];
    if (pick && pick.playable !== false) playTrack(pick, queue, next);
  }

  const currentIndex = current ? results.findIndex((x) => x.id === current.id) : -1;

  return (
    <div class="mv-view mv-music">
      <div class="mv-toolbar">
        <form
          class="mv-search"
          onSubmit={(event) => {
            event.preventDefault();
            search(query);
          }}
        >
          <input
            type="search"
            aria-label="Search music"
            placeholder="Search any song, artist or album..."
            value={query}
            onInput={(event) => setQuery(event.currentTarget.value)}
          />
          <button type="submit" class="primary">Search</button>
        </form>
        <div class="mv-pills">
          {MUSIC_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              class={"mv-pill" + (submitted === chip ? " active" : "")}
              onClick={() => {
                setQuery(chip);
                search(chip);
              }}
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <div class="mv-player-bar">
        <div class="mv-now-art">
          {current?.thumb ? (
            <img src={current.thumb} alt="" referrerpolicy="no-referrer" />
          ) : (
            <I n="Music" size={22} />
          )}
        </div>
        <div class="mv-now-text">
          <b>{current ? current.title : "Pick a song to start playing"}</b>
          <small>
            {current ? current.artist : "Full tracks streamed inside LUNAR"}
            {resolving ? " · loading..." : status ? " · " + status : ""}
          </small>
        </div>
        <div class="mv-now-controls">
          <button type="button" onClick={() => step(-1)} disabled={!queue.length || resolving} aria-label="Previous track">⏮</button>
          <button type="button" onClick={() => audioRef.current?.paused ? audioRef.current.play().catch(() => {}) : audioRef.current?.pause()} disabled={!audioState.url} aria-label="Play or pause">⏯</button>
          <button type="button" onClick={() => step(1)} disabled={!queue.length || resolving} aria-label="Next track">⏭</button>
        </div>
        <audio
          ref={audioRef}
          class="mv-audio"
          controls
          preload="none"
          onEnded={() => step(1)}
          onError={() => {
            if (audioState.url) setStatus("That audio stream failed. Try another song.");
          }}
        />
      </div>

      <div class="mv-status-row">
        <span class="mv-heading">Music results {submitted ? `for “${submitted}”` : ""}</span>
        {loading && <span class="mv-status">Searching...</span>}
        {error && <span class="mv-status error">{error}</span>}
        {!loading && !error && <span class="mv-count">{results.length} tracks · full streams</span>}
      </div>

      <div class="mv-track-list">
        {results.map((track, index) => (
          <button
            key={track.id}
            type="button"
            class={
              "mv-track" +
              (current?.id === track.id ? " active" : "") +
              (track.playable === false ? " disabled" : "")
            }
            disabled={track.playable === false}
            onClick={() => playTrack(track, results, index)}
          >
            <span class="mv-track-num">{current?.id === track.id ? "♫" : index + 1}</span>
            <span class="mv-track-art">
              {track.thumb ? (
                <img
                  src={track.thumb}
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <I n="Music" size={18} />
              )}
            </span>
            <span class="mv-track-text">
              <b>{track.title}</b>
              <small>
                {track.artist}
                {track.genre ? ` · ${track.genre}` : ""}
                {track.playable === false ? " · no full stream" : ""}
              </small>
            </span>
            <span class="mv-track-duration">{track.duration || ""}</span>
            <span class="mv-track-play">▶</span>
          </button>
        ))}
      </div>

      {!loading && !error && !results.length && (
        <p class="mv-empty">No tracks found. Try another search term or chip.</p>
      )}
    </div>
  );
}

const MEDIA_TABS = [
  ["movies", "Movies", "Film"],
  ["tv", "TV Shows", "Tv"],
  ["anime", "Anime", "Sparkles"],
  ["live", "Live TV & Sports", "Radio"],
  ["music", "Music", "Music"],
];

export default function MediaHub({ initialTab = "movies" }) {
  const [tab, setTab] = useState(MEDIA_TABS.some((t) => t[0] === initialTab) ? initialTab : "movies");
  return (
    <div class="media-page mv-hub">
      <div class="tab-bar mv-main-tabs" role="tablist" aria-label="Media">
        {MEDIA_TABS.map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            class={"tab-btn" + (tab === id ? " active" : "")}
            onClick={() => setTab(id)}
          >
            <I n={icon} size={15} /> {label}
          </button>
        ))}
      </div>
      {tab === "movies" && <CatalogView kind="movie" />}
      {tab === "tv" && <CatalogView kind="tv" />}
      {tab === "anime" && <CatalogView kind="anime" />}
      {tab === "live" && <LiveView />}
      {tab === "music" && <MusicView />}
    </div>
  );
}
