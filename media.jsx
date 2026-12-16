import { h, Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { I, external } from "./main";

const ARCHIVE = "https://archive.org";

const MOVIE_QUERIES = {
  Films: "collection:(feature_films) AND mediatype:movies AND format:(MPEG4)",
  "Classic TV": "collection:(classic_tv) AND mediatype:movies",
  Prelinger: "collection:(prelinger) AND mediatype:movies",
  "Silent era": "collection:(silent_films) AND mediatype:movies",
  Animation: "collection:(animationandcartoons) AND mediatype:movies",
  "Sci-Fi": "collection:(feature_films) AND mediatype:movies AND format:(MPEG4) AND (subject:sci-fi OR subject:science fiction)",
  Horror: "collection:(feature_films) AND mediatype:movies AND subject:(horror)",
  Comedy: "collection:(feature_films) AND mediatype:movies AND subject:(comedy)",
  Westerns: "collection:(feature_films) AND mediatype:movies AND subject:(western)",
  Noir: "collection:(feature_films) AND mediatype:movies AND subject:(noir)",
  Documentary: "collection:(prelinger) AND mediatype:movies",
  Holiday: "mediatype:movies AND (subject:christmas OR title:christmas) AND collection:(feature_films OR classic_tv OR prelinger OR animationandcartoons)",
};
const MUSIC_QUERIES = {
  Netlabels: "collection:(netlabels) AND mediatype:audio",
  "Live Concerts": "collection:(etree)",
  "78 RPM": "collection:(78rpm) AND mediatype:audio",
  "Old-Time Radio": "collection:(oldtimeradio) AND mediatype:audio",
  Audiobooks: "collection:(librivoxaudio) AND mediatype:audio",
  Electronic: "mediatype:audio AND collection:(netlabels OR audio_music) AND subject:(electronic OR electronica OR techno OR house)",
  Rock: "mediatype:audio AND collection:(netlabels OR audio_music OR etree) AND subject:(rock OR punk OR alternative)",
  "Hip-Hop": "mediatype:audio AND collection:(netlabels OR audio_music) AND subject:(hip-hop OR \"hip hop\" OR rap)",
  Classical: "mediatype:audio AND collection:(audio_music OR netlabels) AND subject:classical",
  Jazz: "mediatype:audio AND collection:(audio_music OR netlabels OR 78rpm) AND subject:jazz",
  Christmas: "mediatype:audio AND (subject:christmas OR title:christmas) AND collection:(netlabels OR audio_music OR 78rpm OR etree)",
};
const RADIO = [
  ["Groove Salad", "groovesalad", "Chill ambient beats"],
  ["Groove Salad 2", "groovesalad2", "Deeper chill & downtempo"],
  ["Groove Salad Classic", "gsclassic", "Classic ambient grooves"],
  ["Lush", "lush", "Dreamy vocals & electronica"],
  ["Fluid", "fluid", "Instrumental hip-hop & slow beats"],
  ["Beat Blender", "beatblender", "Late-night downtempo & house"],
  ["DEF CON Radio", "defcon", "Computer music & hacking culture"],
  ["Secret Agent", "secretagent", "Cinematic spy & lounge"],
  ["Indie Pop Rocks", "indiepop", "Indie pop & rock"],
  ["PopTron", "poptron", "Electropop & indie dance"],
  ["BAGeL Radio", "bagel", "Indie rock & alternative"],
  ["Left Coast 70s", "seventies", "Mellow 70s album rock"],
  ["Underground 80s", "u80s", "80s underground & synth"],
  ["Metal Detector", "metal", "Heavy metal & hard rock"],
  ["Boot Liquor", "bootliquor", "Americana roots & alt-country"],
  ["Folk Forward", "folkfwd", "Indie folk & acoustic"],
  ["Heavyweight Reggae", "reggae", "Roots, dub & reggae"],
  ["Dub Step Beyond", "dubstep", "Dubstep, garage & bass"],
  ["Drone Zone", "dronezone", "Atmospheric textures"],
  ["Drone Zone 2", "dz2", "Deep ambient drones"],
  ["Space Station", "spacestation", "Ambient space music"],
  ["Deep Space One", "deepspaceone", "Deep ambient & experimental"],
  ["Vaporwaves", "vaporwaves", "Vaporwave & synth nostalgia"],
  ["Synphaera Radio", "synphaera", "Space ambient & electronic"],
  ["The Trip", "thetrip", "Progressive trip-hop & downtempo"],
  ["Tiki Time", "tikitime", "Exotic tiki & lounge"],
  ["Illinois Street Lounge", "illstreet", "Bachelor-pad & space-age pop"],
  ["Seven Inch Soul", "7soul", "Vintage soul 45s"],
  ["Covers", "covers", "Cover songs & reinterpretations"],
  ["Bossa Beyond", "bossa", "Bossa nova & Brazilian rhythms"],
  ["ThistleRadio", "thistle", "Celtic & world music"],
  ["Sonic Universe", "sonicuniverse", "Avant-garde jazz"],
  ["Christmas Lounge", "christmas", "Holiday lounge & classics"],
  ["Christmas Rocks!", "xmasrocks", "Holiday rock & indie"],
  ["Xmas in Frisko", "xmasinfrisko", "Eclectic holiday mix"],
  ["Jolly Ol' Soul", "jollysoul", "Classic soulful Christmas"],
];

function archiveSearch(query, rows = 24) {
  const url =
    ARCHIVE +
    "/advancedsearch.php?q=" +
    encodeURIComponent(query) +
    "&fl[]=identifier&fl[]=title&fl[]=description&fl[]=year&fl[]=creator&fl[]=downloads&sort[]=downloads+desc" +
    "&rows=" +
    rows +
    "&page=1&output=json";
  return fetch(url, { cache: "no-store" }).then((response) => {
    if (!response.ok) throw new Error("Archive search HTTP " + response.status);
    return response.json();
  });
}

async function archiveMediaFiles(identifier) {
  const response = await fetch(ARCHIVE + "/metadata/" + encodeURIComponent(identifier), { cache: "no-store" });
  if (!response.ok) throw new Error("Archive metadata HTTP " + response.status);
  const data = await response.json();
  return { meta: data.metadata || {}, files: Array.isArray(data.files) ? data.files : [] };
}

function pickVideo(files) {
  const score = (file) => {
    const name = String(file.name || "");
    const format = String(file.format || "");
    const size = Number(file.size) || 0;
    if (!/\.(mp4|m4v|webm|ogv|mpg|mov)$/i.test(name) || size < 200000) return -1;
    let value = 1;
    if (/h\.264|mpeg4|mp4/i.test(format)) value += 5;
    if (/512kb|256kb|mpeg4/i.test(name)) value += 2;
    return value + Math.min(3, size / 1e9);
  };
  return files
    .map((file) => ({ file, score: score(file) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score)[0]?.file;
}

function pickTracks(files) {
  const mp3 = files.filter(
    (file) => /\.mp3$/i.test(file.name || "") && Number(file.size || 0) > 20000,
  );
  const source = mp3.length
    ? mp3
    : files.filter((file) => /\.(ogg|m4a|flac)$/i.test(file.name || "") && Number(file.size || 0) > 20000);
  const clean = (file) => {
    let title = String(file.title || file.name || "Track").replace(/\.(mp3|ogg|m4a|flac)$/i, "");
    return title.replace(/^\d+[\s._-]+/, "").replace(/_/g, " ").trim() || file.name;
  };
  return source.slice(0, 40).map((file) => ({
    name: file.name,
    title: clean(file),
    url: `${ARCHIVE}/download/${encodeURIComponent(file.identifier || "")}/${encodeURIComponent(file.name)}`,
  }));
}

function cleanDescription(value) {
  const text = Array.isArray(value) ? value.join(" ") : String(value || "");
  return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

function MediaCard({ item, active, onPlay }) {
  const [broken, setBroken] = useState(false);
  return (
    <button
      type="button"
      class={"media-card" + (active ? " active" : "")}
      onClick={() => onPlay(item)}
    >
      <div class="media-thumb">
        {!broken ? (
          <img
            loading="lazy"
            src={`${ARCHIVE}/services/img/${encodeURIComponent(item.identifier)}`}
            alt=""
            onError={() => setBroken(true)}
          />
        ) : (
          <I n="Film" size={30} />
        )}
        <span class="media-play">▶</span>
      </div>
      <b>{item.title || item.identifier}</b>
      <small>
        {item.year ? item.year + " · " : ""}
        {item.creator ? (Array.isArray(item.creator) ? item.creator[0] : item.creator) : "Internet Archive"}
      </small>
    </button>
  );
}

export function Movies() {
  const [category, setCategory] = useState("Films");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("Loading movies…");
  const [selected, setSelected] = useState(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [embed, setEmbed] = useState("");
  const [loadingMedia, setLoadingMedia] = useState(false);
  const videoRef = useRef();
  const requestId = useRef(0);

  async function load(cat, term) {
    const id = ++requestId.current;
    setStatus("Loading movies…");
    let query = MOVIE_QUERIES[cat] || MOVIE_QUERIES.Films;
    if (term.trim()) query += ` AND (${term.trim()})`;
    try {
      const data = await archiveSearch(query, 24);
      if (id !== requestId.current) return;
      const docs = (data.response?.docs || []).map((doc) => ({
        identifier: doc.identifier,
        title: doc.title,
        year: doc.year,
        description: cleanDescription(doc.description),
        creator: doc.creator,
      }));
      setItems(docs);
      setStatus(docs.length ? `${docs.length} titles loaded` : "No titles matched that search.");
    } catch (error) {
      if (id !== requestId.current) return;
      setStatus("Internet Archive could not be reached: " + error.message);
    }
  }

  useEffect(() => {
    load(category, search);
  }, [category]);

  async function playMovie(item) {
    setSelected(item);
    setVideoUrl("");
    setEmbed("");
    setLoadingMedia(true);
    try {
      const { files } = await archiveMediaFiles(item.identifier);
      const file = pickVideo(files);
      if (file) {
        const url = `${ARCHIVE}/download/${encodeURIComponent(item.identifier)}/${encodeURIComponent(file.name)}`;
        setVideoUrl(url);
        setStatus("Playing " + (item.title || item.identifier));
      } else {
        setEmbed(`${ARCHIVE}/embed/${encodeURIComponent(item.identifier)}`);
        setStatus("Playing through the Internet Archive embed.");
      }
    } catch {
      setEmbed(`${ARCHIVE}/embed/${encodeURIComponent(item.identifier)}`);
      setStatus("Playing through the Internet Archive embed.");
    } finally {
      setLoadingMedia(false);
    }
  }

  return (
    <div class="media-page">
      <div class="media-toolbar">
        <div class="row wrap">
          {Object.keys(MOVIE_QUERIES).map((name) => (
            <button
              type="button"
              class={"tab-btn" + (category === name ? " active" : "")}
              onClick={() => setCategory(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <form
          class="row wrap"
          onSubmit={(event) => {
            event.preventDefault();
            load(category, search);
          }}
        >
          <input
            type="search"
            aria-label="Search movies"
            placeholder="Search free movies & TV (no account needed)"
            value={search}
            onInput={(event) => setSearch(event.currentTarget.value)}
            style="min-width:240px;flex:1"
          />
          <button class="primary">Search</button>
        </form>
      </div>

      {selected && (
        <div class="media-player">
          <div class="row wrap media-player-head">
            <b>{selected.title || selected.identifier}</b>
            <button type="button" onClick={() => videoRef.current?.requestFullscreen?.()}>
              Fullscreen
            </button>
            <button type="button" onClick={() => external(ARCHIVE + "/details/" + selected.identifier)}>
              Archive page ↗
            </button>
            <button type="button" onClick={() => setSelected(null)}>Close player</button>
          </div>
          {loadingMedia && <p class="skeleton">Loading stream…</p>}
          {videoUrl && (
            <video
              ref={videoRef}
              key={videoUrl}
              class="media-video"
              src={videoUrl}
              controls
              autoPlay
              playsInline
              onError={() => {
                setVideoUrl("");
                setEmbed(`${ARCHIVE}/embed/${encodeURIComponent(selected.identifier)}`);
                setStatus("Direct video failed; using the Archive embed instead.");
              }}
            />
          )}
          {!videoUrl && embed && (
            <iframe
              class="media-video"
              title={selected.title || "Movie"}
              src={embed}
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          )}
          {selected.description && <p>{selected.description}</p>}
        </div>
      )}

      <p role="status" class="media-status">{status} · Public domain, Creative Commons and licensed archive.org streams only</p>
      <div class="media-grid">
        {items.map((item) => (
          <MediaCard
            key={item.identifier}
            item={item}
            active={selected?.identifier === item.identifier}
            onPlay={playMovie}
          />
        ))}
      </div>
    </div>
  );
}

export function FreeMusic() {
  const [category, setCategory] = useState("Netlabels");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("Loading music…");
  const [nowPlaying, setNowPlaying] = useState(null);
  const [queue, setQueue] = useState([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const audioRef = useRef();
  const requestId = useRef(0);

  async function load(cat, term) {
    const id = ++requestId.current;
    setStatus("Loading music…");
    let query = MUSIC_QUERIES[cat] || MUSIC_QUERIES.Netlabels;
    if (term.trim()) query += ` AND (${term.trim()})`;
    try {
      const data = await archiveSearch(query, 24);
      if (id !== requestId.current) return;
      const docs = data.response?.docs || [];
      setItems(docs);
      setStatus(docs.length ? `${docs.length} albums / recordings loaded` : "No music matched that search.");
    } catch (error) {
      if (id !== requestId.current) return;
      setStatus("Internet Archive could not be reached: " + error.message);
    }
  }

  useEffect(() => {
    load(category, search);
  }, [category]);

  function playTrack(tracks, index, label) {
    const track = tracks[index];
    if (!track) return;
    setQueue(tracks);
    setQueueIndex(index);
    setNowPlaying({ title: track.title, artist: label });
    setSource(track.url);
    setLoading(false);
  }

  async function playAlbum(item) {
    setLoading(true);
    setNowPlaying({ title: "Loading " + (item.title || item.identifier) + "…", artist: "Internet Archive" });
    setSource("");
    try {
      const { meta, files } = await archiveMediaFiles(item.identifier);
      const tracks = pickTracks(files.map((file) => ({ ...file, identifier: item.identifier })));
      if (!tracks.length) throw new Error("No audio files found in this recording.");
      const label =
        (Array.isArray(meta.creator) ? meta.creator[0] : meta.creator) || item.creator || "Internet Archive";
      playTrack(tracks, 0, label);
      setStatus(`Playing ${tracks[0].title} (${tracks.length} tracks)`);
    } catch (error) {
      setLoading(false);
      setSource(`${ARCHIVE}/embed/${encodeURIComponent(item.identifier)}`);
      setNowPlaying({ title: item.title || item.identifier, artist: "Archive embed" });
      setStatus("Playing through the Archive embed: " + error.message);
    }
  }

  function playRadio(name, id, blurb) {
    setQueue([]);
    setNowPlaying({ title: name, artist: blurb });
    setSource(`https://ice2.somafm.com/${id}-128-mp3`);
    setLoading(false);
    setStatus("Streaming live radio: " + name);
  }

  function skip(delta) {
    if (!queue.length) return;
    const next = (queueIndex + delta + queue.length) % queue.length;
    playTrack(queue, next, nowPlaying?.artist || "Internet Archive");
  }

  let embedMode = source.startsWith(ARCHIVE + "/embed/");

  return (
    <div class="media-page music-page">
      <div class="media-toolbar">
        <div class="row wrap">
          {Object.keys(MUSIC_QUERIES).map((name) => (
            <button
              type="button"
              class={"tab-btn" + (category === name ? " active" : "")}
              onClick={() => setCategory(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <form
          class="row wrap"
          onSubmit={(event) => {
            event.preventDefault();
            load(category, search);
          }}
        >
          <input
            type="search"
            aria-label="Search music"
            placeholder="Search free music, albums & live concerts"
            value={search}
            onInput={(event) => setSearch(event.currentTarget.value)}
            style="min-width:240px;flex:1"
          />
          <button class="primary">Search</button>
        </form>
      </div>

      <section class="radio-panel">
        <b>Live radio · instant play</b>
        <div class="row wrap">
          {RADIO.map(([name, id, blurb]) => (
            <button
              type="button"
              class={"radio-chip" + (nowPlaying?.title === name ? " active" : "")}
              onClick={() => playRadio(name, id, blurb)}
              title={blurb}
            >
              ▶ {name}
            </button>
          ))}
        </div>
      </section>

      {(source || loading) && (
        <div class="media-player music-player">
          <div class="row wrap media-player-head">
            <b>{loading ? "Loading album…" : nowPlaying?.title || "Now playing"}</b>
            <small>{nowPlaying?.artist || ""}</small>
            {queue.length > 0 && (
              <>
                <button type="button" onClick={() => skip(-1)}>⏮ Previous</button>
                <button type="button" onClick={() => skip(1)}>Next ⏭</button>
                <span class="badge">{queueIndex + 1} / {queue.length}</span>
              </>
            )}
          </div>
          {source && !embedMode && (
            <audio
              ref={audioRef}
              key={source}
              src={source}
              controls
              autoPlay
              onError={() => setStatus("That stream could not start. Try another track or radio station.")}
              onEnded={() => skip(1)}
            />
          )}
          {embedMode && (
            <iframe
              class="media-audio-embed"
              title="Archive audio player"
              src={source}
              allow="autoplay"
            />
          )}
          {queue.length > 1 && (
            <div class="track-list music-queue">
              {queue.map((track, index) => (
                <button
                  type="button"
                  class={index === queueIndex ? "active" : ""}
                  onClick={() => playTrack(queue, index, nowPlaying?.artist || "Internet Archive")}
                >
                  <span>{index + 1}. {track.title}</span>
                  <span>{index === queueIndex ? "▶ playing" : "play"}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <p role="status" class="media-status">{status} · Public domain, Creative Commons, netlabel and licensed SomaFM radio streams</p>
      <div class="media-grid">
        {items.map((item) => (
          <MediaCard
            key={item.identifier}
            item={{ ...item, creator: item.creator || "Internet Archive" }}
            active={nowPlaying?.title?.startsWith(item.title || "\u0000")}
            onPlay={playAlbum}
          />
        ))}
      </div>
    </div>
  );
}

export default function MediaHub({ initialTab = "movies" }) {
  const [tab, setTab] = useState(initialTab);
  return (
    <>
      <div class="tab-bar" role="tablist" aria-label="Movies and music">
        <button
          role="tab"
          aria-selected={tab === "movies"}
          class={"tab-btn" + (tab === "movies" ? " active" : "")}
          onClick={() => setTab("movies")}
        >
          Movies & TV
        </button>
        <button
          role="tab"
          aria-selected={tab === "music"}
          class={"tab-btn" + (tab === "music" ? " active" : "")}
          onClick={() => setTab("music")}
        >
          Music & Radio
        </button>
      </div>
      {tab === "movies" ? <Movies /> : <FreeMusic />}
    </>
  );
}
