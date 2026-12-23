import { h, Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { I, external } from "./main";
import { open as openProxied, proxiedPage } from "./net.mjs";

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


/* Curated free-streaming / music-ripping index (from the FMHY directory,
   verified live). Every "Open" button routes through our relay in a new
   about:blank tab; pages run in an opaque sandboxed frame. "Direct" is a
   no-proxy fallback for when a site blocks datacenter IPs or the user is not
   on a filtered network. */
const SOURCE_GROUPS = {
  movies: [
    ["7Movies", "https://7movies.mn/", "4K movies & TV, dual audio, external subs, ad toggle"],
    ["Catflix", "https://catflix.mov/", "4K movies & series, external subtitles, ad toggle"],
    ["Atlantic", "https://atlantic.st/", "4K movies & TV, dual audio, ad toggle"],
    ["SweetFox", "https://sweetfox.st/", "4K movies & TV, dual audio, ad toggle"],
    ["CineLite", "https://cinelite.st/", "4K streaming with ad toggle"],
    ["ArrowTV", "https://arrowtv.net/", "4K movies, TV and live channels"],
    ["Cinejoy", "https://cinejoy.pk/", "4K movie & TV streaming"],
    ["Chillflix", "https://chillflix.lol/", "4K multi-server movie & TV streaming"],
    ["Flixer", "https://flixer.gd/", "1080p movies & TV with ad toggle"],
    ["Ghostflix", "https://ghostflix.st/", "4K movies & series with external subs"],
    ["Watched", "https://watched.cx/", "4K movies, TV, live TV and sports"],
    ["1Waves", "https://1waves.gd/", "8-source movie, TV & anime aggregator"],
    ["Primeshows", "https://www.primeshows.org/", "9-source movie & TV aggregator"],
    ["HydraHD", "https://hydrahd.app/", "13-source movie & TV streamer"],
    ["HDToday", "https://hdtoday.com.tr/", "38-source movies & series"],
    ["WatchSeries", "https://watchseries.bar/", "TV series & movies, 8 sources"],
    ["WatchOrbit", "https://watchorbit.me/", "Streaming guide with 51 sources"],
    ["PrimeWire", "https://www.primewire.mov/", "Long-running movie & TV link index"],
    ["LookMovie", "https://lookmovie2.to/", "Movies & TV episodes, external subs"],
    ["MovieBox", "https://movieboxonline.net/", "HD movies, TV & shorts"],
    ["FshareTV", "https://fsharetv.co/", "1080p movie & TV streams"],
    ["MyFlixer", "https://myflixerz.page/", "HD movies and series streaming"],
    ["Movies2Watch", "https://movies2watch.tv/", "Movies & TV shows online"],
  ],
  moviesSearch: [
    ["Streaming CSE", "https://cse.google.com/cse?cx=006516753008110874046:cfdhwy9o57g", "Google multi-site search across streaming sites"],
    ["Streaming CSE 2", "https://cse.google.com/cse?cx=006516753008110874046:o0mf6t-ugea", "Second multi-site movie & TV search"],
    ["Streaming CSE 3", "https://cse.google.com/cse?cx=98916addbaef8b4b6", "Third movie & TV search index"],
    ["Streaming CSE 4", "https://cse.google.com/cse?cx=0199ade0b25835f2e", "Fourth streaming search index"],
  ],
  anime: [
    ["Aniyan", "https://aniyan.to/", "Sub & dub anime with auto-next"],
    ["AnimeSuge", "https://animesuge.cz/", "Sub & dub anime streaming"],
    ["Re:ANIME", "https://reanime.cz/", "Sub & dub anime with auto-next"],
    ["Miruro", "https://miruro.to/", "HD sub & dub anime, soft subs"],
    ["Gotaku", "https://gotaku.to/", "Sub & dub anime with auto-next"],
    ["Ani.pm", "https://anipm.pk/", "Sub & dub anime streaming"],
    ["AnimeX", "https://animex.one/", "Sub & dub anime with auto-next"],
    ["AniLight", "https://anilight.live/", "Anime streaming with auto-next"],
    ["NekoWatch", "https://nekowatch.xyz/", "Anime & manga discovery"],
    ["AniStream", "https://anistream.one/", "Sub & dub anime with auto-next"],
    ["JustAnime", "https://justanime.to/", "HD sub & dub anime"],
    ["KickAssAnime", "https://kaa.lt/", "Sub & dub anime streaming"],
    ["Anime Nexus", "https://anime.nexus/", "Sub & dub anime with auto-next"],
    ["Kuroko", "https://kuroko.cc/", "Sub & dub anime with auto-next"],
    ["MeguAnimes", "https://meguanime.com/", "Free HD sub & dub anime"],
    ["AniZone", "https://anizone.to/", "Subbed anime streaming"],
    ["Lunar Anime", "https://lunarx.to/", "Sub & dub anime streaming"],
    ["AniChan", "https://anichan.to/", "Subbed & dubbed HD anime"],
    ["Shonen", "https://shonen.to/", "Free HD anime streaming"],
    ["9anime", "https://9animstv.to/", "Sub & dub anime streaming"],
    ["PirateXPlay", "https://piratexplay.cc/", "Anime, cartoons, movies & TV"],
  ],
  animeSearch: [
    ["Anime Streaming CSE", "https://cse.google.com/cse?cx=006516753008110874046:vzcl7wcfhei", "Multi-site anime streaming search"],
    ["EverythingMoe", "https://everythingmoe.com/", "Anime site index"],
    ["The Index", "https://theindex.moe/library/anime", "Community anime site index"],
  ],
  live: [
    ["NTV", "https://ntv.st/", "Live TV & sports aggregator"],
    ["DaddyLive", "https://thedaddy.li/", "Live sports & TV channels"],
    ["Famelack", "https://famelack.com/", "Free live TV, radio & webcams"],
    ["IPTV Web", "https://iptv-web.app/", "Browser live TV player"],
    ["TVNow", "https://tvnow.st/", "Live television organizer"],
    ["FreeTV Garden", "https://freetvgarden.com/", "200+ countries of live TV"],
    ["TV Explorer", "https://tvexplorer.live/", "10,000+ free live TV channels"],
    ["Global Free TV", "https://www.globalfreetv.com/", "4,000+ live TV channels"],
    ["VipTV", "https://vipotv.com/", "Free live TV platform index"],
    ["SquidTV", "https://www.squidtv.net/", "Worldwide free live TV channels"],
    ["TVAtlas", "https://tvatlas.app/", "13,000+ channels in 200+ countries"],
    ["Matchora", "https://matchora.st/channels", "Live sports & TV channels"],
    ["FawaNews", "http://www.fawanews.sc/", "Live football streams"],
    ["Live24", "https://livelive24.com/", "Live TV & sports channels"],
    ["TV.Jest", "https://tv.jest.one/", "Live news channels"],
  ],
  sports: [
    ["TimStreams", "https://tim-streams.com/", "Live sports events"],
    ["StreamCorner", "https://strmcrnr.st/", "24/7 sports & TV channels"],
    ["StreamFree", "https://strmfree.pk/", "NBA, NFL, UFC & soccer streams"],
    ["PPV.ST", "https://ppv.st/", "Live PPV events"],
    ["AuraSports", "https://aurasports.live/", "Live sports streams"],
    ["sports4u", "https://sports4u.st/", "Free live sports streams"],
    ["StreamSports99", "https://streamsports99.is/", "Live sports streams"],
    ["WatchSports", "https://watchsports.su/", "Free live sports streaming"],
    ["Strumyk", "https://strumyk.pk/", "Free sports streams"],
    ["Reedstreams", "https://reedstreams.pk/", "Clean ad-free sports links"],
    ["RoxieStreams", "https://roxiestreams.su/", "Live sports, F1, UFC, NFL & TV"],
    ["Futbol-X", "https://www.futbol-x.xyz/", "Free football PPV streams"],
    ["LiveTV.sx", "https://livetv.sx/enx/", "Live sport streams & scores"],
    ["Full90", "https://full90.org/", "Football live streams"],
    ["TotalSportek", "https://totalsport-ek.st/", "Live sports streams & schedule"],
    ["FreeStreams-live1", "https://freestreams-live1k.pk/", "Football & sports streams"],
    ["SportOnTV", "https://sportontv.stream/", "Live sports TV channels"],
    ["FalconStreams", "https://falconstreams.st/", "NFL, UFC, soccer & F1 streams"],
    ["CricHD", "https://crichd.es/", "Live cricket streaming"],
    ["TheTVApp", "https://thetvapp.plus/", "Live sports, TV shows & news"],
    ["VIPLeague", "https://vipleague.li/", "Free sports streaming & schedule"],
    ["OnHockey", "https://onhockey.tv/", "Live hockey streams"],
    ["Pitsport", "https://pitsport.st/", "Motorsports live streams"],
    ["FreeF1", "https://www.freef1.online/", "F1 live streams, ad-free"],
  ],
  musicStream: [
    ["Monochrome", "https://monochrome.st/", "Browser music streaming, lossless"],
    ["SoundCloud", "https://soundcloud.com/", "User-uploaded tracks, mixes & remixes"],
    ["YouTube Music", "https://music.youtube.com/", "Full streaming catalogue"],
    ["pointify", "https://pointify.qzz.io/", "Browser music streaming"],
    ["ytify", "https://ytify.pp.ua/", "YouTube Music web client"],
    ["SoundCloak", "https://sc.maid.zone/", "Ad-free SoundCloud client"],
    ["am-hook", "https://music.ak1ra.de5.net/", "Apple Music browser client (ALAC/Atmos)"],
    ["Audiomack", "https://audiomack.com/", "Free hip-hop, Afrobeats & more"],
    ["Audius", "https://audius.co/", "User-made music streaming"],
    ["Bandcamp", "https://bandcamp.com/discover/free-music", "Free & name-your-price releases"],
    ["JioSaavn", "https://www.jiosaavn.com/", "Large streaming catalogue"],
    ["Hayasaka", "https://hayasaka.8man.in/", "JioSaavn web client"],
    ["Mixupload", "https://mixupload.com/", "DJ mixes & electronic music"],
    ["Newgrounds Audio", "https://www.newgrounds.com/audio", "User-made electronic music"],
  ],
  musicDownload: [
    ["Lucida", "https://lucida.to/", "Lossless ripper: Amazon Music, SoundCloud, Qobuz"],
    ["DoubleDouble", "https://doubledouble.top/", "Amazon Music & SoundCloud lossless ripper"],
    ["cyan-dl", "https://cyan-dl.pages.dev/", "Amazon Music FLAC, Atmos & 360RA"],
    ["Antra Web", "https://antra.hoshi.cfd/", "Multi-site FLAC, AAC & MP3 ripper"],
    ["anything.rip", "https://anything.rip/", "Multi-site 320kbps MP3 ripper"],
    ["CYBROX", "https://cybrox.pro/", "Multi-site 320kbps MP3 downloader"],
    ["AMP3", "https://amp3.cc/", "Ad-free YouTube to MP3 (320kbps)"],
    ["AudioFetcher", "https://audiofetcher.com/", "Multi-site MP3 & Opus downloader"],
    ["Spotisaver", "https://spotisaver.net/", "Spotify playlists to 320kbps MP3"],
    ["Riplet", "https://riplet.cc/", "YouTube to 320kbps MP3"],
    ["cobalt", "https://cobalt.tools/", "Open-source SoundCloud & media downloader"],
    ["squid.wtf", "https://squid.wtf/", "Lossless music tools & ripper"],
    ["vdwn.cloud", "https://vdwn.cloud/", "Multi-site 320kbps MP3 downloader"],
    ["loudl", "https://loudl.top/", "Tidal, Bandcamp & SoundCloud downloader"],
    ["Rhythmax TIDAL", "https://tidal.odskyler.com/", "Tidal FLAC downloader"],
    ["Rhythmax JioSaavn", "https://saavn.odskyler.com/", "JioSaavn 320kbps AAC downloader"],
    ["Jumo-DL", "https://jumo-dl.pages.dev/", "Qobuz FLAC & MP3 downloader"],
    ["YTiz", "https://ytiz.xyz/", "SoundCloud, Bandcamp & YouTube ripper"],
    ["Tubidy", "https://mp3juices.cc/", "Free MP3 search & download"],
    ["YTMP3", "https://ytmp3.cc/", "YouTube to MP3 converter"],
    ["HipHopa", "https://hiphopa.net/", "Hip-hop albums & mixtapes (MP3)"],
    ["HQ Hip Hop", "https://94hiphop.com/", "Hip-hop & R&B album downloads"],
    ["MP3DB", "https://mp3db.pro/", "Daily music release downloads"],
  ],
  musicSearch: [
    ["Audio Download CSE", "https://cse.google.com/cse?cx=006516753008110874046:ibmyuhh72io", "Multi-site music download search"],
    ["Audio Download CSE 2", "https://cse.google.com/cse?cx=006516753008110874046:ohobg3wvr_w", "Second music download search"],
    ["Audio Download CSE 3", "https://cse.google.com/cse?cx=32d85b41e2feacd3f", "Third music download search"],
    ["Music Download Guide", "https://rentry.co/wheredownloadmusic", "Guide & index for music downloads"],
  ],
};

// Sites whose Cloudflare/anti-bot challenge rejects our relay's datacenter
// IPs: they open directly, with an optional "Try relay" fallback.
const DIRECT_ONLY = new Set([
  "https://arrowtv.net/",
  "https://chillflix.lol/",
  "https://hydrahd.app/",
  "https://www.primewire.mov/",
  "https://lookmovie2.to/",
  "https://gotaku.to/",
  "https://anipm.pk/",
  "https://kaa.lt/",
  "https://lucida.to/",
  "https://antra.hoshi.cfd/",
  "https://spotisaver.net/",
  "https://riplet.cc/",
  "https://vdwn.cloud/",
  "https://mp3juices.cc/",
  "https://www.squidtv.net/",
  "https://tim-streams.com/",
  "https://strmfree.pk/",
  "https://onhockey.tv/",
]);

const SOURCE_TABS = [
  { id: "movies", label: "Movies & TV", groups: [
    ["Free movie & TV streaming", "movies"],
    ["Search every streaming site", "moviesSearch"],
  ]},
  { id: "music", label: "Music", groups: [
    ["Free music streaming", "musicStream"],
    ["Music rippers & downloaders (MP3 / FLAC)", "musicDownload"],
    ["Search music downloads", "musicSearch"],
  ]},
  { id: "live", label: "Live TV & Sports", groups: [
    ["Live TV", "live"],
    ["Live sports", "sports"],
  ]},
  { id: "anime", label: "Anime", groups: [
    ["Anime streaming", "anime"],
    ["Anime indexes & search", "animeSearch"],
  ]},
];

function SourceCard({ item, onEmbed, embedded }) {
  const [name, url, note] = item;
  const directOnly = DIRECT_ONLY.has(url);
  const letter = name.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase() || "?";
  return (
    <div class={"source-card" + (embedded === url ? " active" : "") + (directOnly ? " direct-only" : "")}>
      <span class="source-mark" aria-hidden="true">{letter}</span>
      <div class="source-info">
        <b>{name}</b>
        <small>{note}</small>
        <code>{url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</code>
      </div>
      <div class="source-actions">
        {directOnly ? (
          <>
            <button type="button" class="primary" onClick={() => external(url)}>
              Open direct
            </button>
            <button type="button" onClick={() => openProxied(url)} title="Try routing through the relay anyway">
              Try relay
            </button>
          </>
        ) : (
          <>
            <button type="button" class="primary" onClick={() => openProxied(url)}>
              Open
            </button>
            <button type="button" onClick={() => onEmbed(url)} title="Open inside this page">Here</button>
            <button type="button" onClick={() => external(url)} title="Open directly without the relay">Direct</button>
          </>
        )}
      </div>
    </div>
  );
}

function SourceDirectory({ groups }) {
  const [query, setQuery] = useState("");
  const [openSrc, setOpenSrc] = useState("");
  const [frame, setFrame] = useState(null);
  const [frameNote, setFrameNote] = useState("");
  const [loading, setLoading] = useState("");
  const term = query.trim().toLowerCase();
  async function embed(url) {
    setOpenSrc(url);
    setFrameNote("");
    setLoading(url);
    try {
      const page = await proxiedPage(url);
      if (page.mode === "srcdoc") setFrame({ url, html: page.html || "" });
      else setFrame({ url, src: page.url || url });
      if (page.failed) setFrameNote("Trying another mirror...");
    } catch (error) {
      setFrameNote("Could not load here — use Open instead.");
    } finally {
      setLoading("");
    }
  }
  return (
    <div class="source-directory">
      <div class="source-toolbar">
        <input
          type="search"
          aria-label="Filter media sources"
          placeholder="Filter sites (e.g. movies, hip-hop, live sports, FLAC)"
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        <small>{Object.values(SOURCE_GROUPS).reduce((n, list) => n + list.length, 0)} verified sources</small>
      </div>
      {frame && (
        <div class="source-frame-wrap">
          <div class="row wrap media-player-head">
            <b>{openSrc.replace(/^https?:\/\//, "").replace(/\/$/, "")}</b>
            {loading === openSrc && <small>Loading...</small>}
            {frameNote && <small>{frameNote}</small>}
            <button type="button" onClick={() => openProxied(openSrc)}>Open in new tab</button>
            <button type="button" onClick={() => external(openSrc)}>Direct</button>
            <button type="button" onClick={() => { setFrame(null); setOpenSrc(""); }}>Close</button>
          </div>
          <iframe
            class="source-frame"
            title="Media"
            key={openSrc + (frame.src || "doc")}
            src={frame.src || undefined}
            srcdoc={frame.html || undefined}
            sandbox="allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-presentation"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-read; clipboard-write"
            allowFullScreen
            referrerpolicy="no-referrer"
          />
        </div>
      )}
      {groups.map(([title, key]) => {
        const list = (SOURCE_GROUPS[key] || []).filter((item) =>
          !term || (item[0] + " " + item[1] + " " + item[2]).toLowerCase().includes(term),
        );
        if (!list.length) return null;
        return (
          <section class="source-section" key={key}>
            <h3>{title} <span class="badge">{list.length}</span></h3>
            <div class="source-grid">
              {list.map((item) => (
                <SourceCard key={item[1]} item={item} onEmbed={embed} embedded={frame ? openSrc : ""} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function PirateMedia({ initialTab = "movies" }) {
  const [tab, setTab] = useState(initialTab);
  const active = SOURCE_TABS.find((item) => item.id === tab) || SOURCE_TABS[0];
  return (
    <div class="media-page pirate-media">
      <div class="tab-bar" role="tablist" aria-label="Streaming sources">
        {SOURCE_TABS.map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            class={"tab-btn" + (tab === item.id ? " active" : "")}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p class="source-lead">
        Tap <b>Open</b> to stream in a new cloaked tab, <b>Here</b> to embed it in this page, or <b>Direct</b> if a site blocks the relay. Sites marked <b>Open direct</b> reject relay servers with a bot check; open them directly. Use an ad blocker.
      </p>
      <SourceDirectory key={active.id} groups={active.groups} />
    </div>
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
  const [tab, setTab] = useState(initialTab === "music" ? "music" : "movies");
  const [legal, setLegal] = useState(false);
  return (
    <>
      <div class="media-top-switch row wrap">
        <button
          type="button"
          class={"tab-btn" + (!legal ? " active" : "")}
          onClick={() => setLegal(false)}
        >
          Streaming &amp; Downloads
        </button>
        <button
          type="button"
          class={"tab-btn" + (legal ? " active" : "")}
          onClick={() => setLegal(true)}
        >
          Public Domain Archive
        </button>
      </div>
      {!legal ? (
        <PirateMedia initialTab={tab} />
      ) : (
        <>
          <div class="tab-bar" role="tablist" aria-label="Archive movies and music">
            <button
              role="tab"
              aria-selected={tab === "movies"}
              class={"tab-btn" + (tab === "movies" ? " active" : "")}
              onClick={() => setTab("movies")}
            >
              Archive Movies &amp; TV
            </button>
            <button
              role="tab"
              aria-selected={tab === "music"}
              class={"tab-btn" + (tab === "music" ? " active" : "")}
              onClick={() => setTab("music")}
            >
              Archive Music &amp; Radio
            </button>
          </div>
          {tab === "movies" ? <Movies /> : <FreeMusic />}
        </>
      )}
    </>
  );
}
