import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

/* ================= shared helpers ================= */

function randomString(length = 64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => chars[b % chars.length]).join("");
}

function b64url(bytes) {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Challenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(digest);
}

const ms = (value) => {
  const total = Math.max(0, Math.floor((Number(value) || 0) / 1000));
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
};

function Status({ children }) {
  return <p role="status" class="music-status">{children}</p>;
}

/* ================= Spotify (PKCE + Web Playback SDK) ================= */

const SPOTIFY_SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
].join(" ");

const SPOTIFY_CLIENT_KEY = "lunar.spotify.client";
const SPOTIFY_TOKEN_KEY = "lunar.spotify.tokens";

function readSpotifyTokens() {
  try {
    const data = JSON.parse(localStorage.getItem(SPOTIFY_TOKEN_KEY) || "null");
    return data?.accessToken ? data : null;
  } catch {
    return null;
  }
}

async function spotifyTokenRequest(body) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error_description || data.error || "Token request failed");
  return data;
}

export function SpotifyFull() {
  const [clientId, setClientId] = useState(() => localStorage.getItem(SPOTIFY_CLIENT_KEY) || "");
  const [tokens, setTokens] = useState(readSpotifyTokens);
  const [sdkReady, setSdkReady] = useState(typeof window !== "undefined" && !!window.Spotify);
  const [deviceId, setDeviceId] = useState("");
  const [track, setTrack] = useState(null);
  const [paused, setPaused] = useState(true);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState("");
  const [me, setMe] = useState(null);
  const [embedId, setEmbedId] = useState("");
  const playerRef = useRef(null);
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;

  const redirectUri = location.origin + location.pathname;

  async function refreshAccessToken() {
    const current = tokensRef.current;
    if (!current) throw new Error("Not signed in to Spotify.");
    if (current.expiresAt - 45000 > Date.now()) return current.accessToken;
    if (!current.refreshToken || !clientId.trim()) throw new Error("Session expired. Click Connect Spotify again.");
    const data = await spotifyTokenRequest({
      grant_type: "refresh_token",
      refresh_token: current.refreshToken,
      client_id: clientId.trim(),
    });
    const next = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || current.refreshToken,
      expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
    };
    localStorage.setItem(SPOTIFY_TOKEN_KEY, JSON.stringify(next));
    tokensRef.current = next;
    setTokens(next);
    return next.accessToken;
  }

  async function spotifyApi(path, options = {}) {
    let token = await refreshAccessToken();
    const call = (bearer) =>
      fetch("https://api.spotify.com/v1" + path, {
        ...options,
        headers: { Authorization: "Bearer " + bearer, ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
      });
    let response = await call(token);
    if (response.status === 401) {
      const current = tokensRef.current;
      if (current) current.expiresAt = 0;
      token = await refreshAccessToken();
      response = await call(token);
    }
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || "Spotify request failed (" + response.status + ")");
    return data;
  }

  // 1. Finish PKCE redirect.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get("code");
    const state = params.get("state");
    const error = params.get("error");
    if (error) {
      setStatus("Spotify sign-in was cancelled: " + error);
      cleanUrl();
      return;
    }
    if (!code) return;
    const expected = sessionStorage.getItem("lunar.spotify.state");
    const verifier = sessionStorage.getItem("lunar.spotify.verifier");
    const storedClient = localStorage.getItem(SPOTIFY_CLIENT_KEY) || "";
    sessionStorage.removeItem("lunar.spotify.state");
    sessionStorage.removeItem("lunar.spotify.verifier");
    cleanUrl();
    if (!expected || state !== expected || !verifier) {
      setStatus("Spotify sign-in could not be verified. Start again from this tab.");
      return;
    }
    setStatus("Exchanging sign-in code…");
    spotifyTokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: storedClient,
      code_verifier: verifier,
    })
      .then((data) => {
        const next = {
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
          expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
        };
        localStorage.setItem(SPOTIFY_TOKEN_KEY, JSON.stringify(next));
        tokensRef.current = next;
        setTokens(next);
        setStatus("Connected to Spotify.");
      })
      .catch((err) => setStatus("Sign-in failed: " + err.message));
  }, []);

  function cleanUrl() {
    try {
      const url = new URL(location.href);
      ["code", "state", "error"].forEach((key) => url.searchParams.delete(key));
      history.replaceState({}, "", url.pathname + url.search + url.hash);
    } catch {}
  }

  // 2. Load the Web Playback SDK when we have tokens.
  useEffect(() => {
    if (!tokens) return;
    if (window.Spotify) {
      setSdkReady(true);
      return;
    }
    if (document.getElementById("lunar-spotify-sdk")) return;
    const script = document.createElement("script");
    script.id = "lunar-spotify-sdk";
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;
    window.onSpotifyWebPlaybackSDKReady = () => setSdkReady(true);
    document.body.appendChild(script);
  }, [!!tokens]);

  // 3. Create the player once the SDK is ready.
  useEffect(() => {
    if (!sdkReady || !tokens || !window.Spotify || playerRef.current) return;
    const player = new window.Spotify.Player({
      name: "LUNAR Web Player",
      getOAuthToken: (cb) => {
        refreshAccessToken().then(cb).catch((err) => setStatus(err.message));
      },
      volume: 0.8,
    });
    player.addListener("ready", ({ device_id }) => {
      setDeviceId(device_id);
      setStatus("Player ready. Search for a track and press Play — audio streams inside LUNAR.");
    });
    player.addListener("not_ready", () => setDeviceId(""));
    player.addListener("player_state_changed", (state) => {
      if (!state) return;
      setPaused(state.paused);
      setPosition(state.position);
      setDuration(state.duration);
      const current = state.track_window?.current_track;
      if (current) {
        setTrack({
          id: current.id,
          name: current.name,
          artists: current.artists?.map((a) => a.name).join(", "),
          art: current.album?.images?.[0]?.url || current.album?.images?.[1]?.url || "",
        });
      }
    });
    player.addListener("initialization_error", ({ message }) => setStatus("Player error: " + message));
    player.addListener("authentication_error", ({ message }) => setStatus("Spotify authentication failed: " + message));
    player.addListener("account_error", ({ message }) =>
      setStatus("Playback needs Spotify Premium (" + message + "). The embed player below still works with a Premium web session."),
    );
    player.connect();
    playerRef.current = player;
    return () => {
      try {
        player.disconnect();
      } catch {}
      playerRef.current = null;
    };
  }, [sdkReady, !!tokens]);

  // 4. Fetch profile when signed in.
  useEffect(() => {
    if (!tokens) {
      setMe(null);
      return;
    }
    spotifyApi("/me")
      .then((profile) => setMe(profile))
      .catch(() => {});
  }, [tokens]);

  // 5. Keep progress moving while playing.
  useEffect(() => {
    if (paused || !playerRef.current) return;
    const timer = setInterval(() => {
      playerRef.current?.getCurrentState?.().then((state) => {
        if (state) setPosition(state.position);
      }).catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [paused]);

  function connect() {
    const id = clientId.trim();
    if (!id) return setStatus("Paste your Spotify app Client ID first.");
    localStorage.setItem(SPOTIFY_CLIENT_KEY, id);
    const verifier = randomString(64);
    const state = randomString(16);
    sessionStorage.setItem("lunar.spotify.verifier", verifier);
    sessionStorage.setItem("lunar.spotify.state", state);
    sha256Challenge(verifier).then((challenge) => {
      const url =
        "https://accounts.spotify.com/authorize?" +
        new URLSearchParams({
          client_id: id,
          response_type: "code",
          redirect_uri: redirectUri,
          state,
          scope: SPOTIFY_SCOPES,
          code_challenge_method: "S256",
          code_challenge: challenge,
        });
      location.href = url;
    });
  }

  function disconnect() {
    try {
      playerRef.current?.disconnect();
    } catch {}
    playerRef.current = null;
    localStorage.removeItem(SPOTIFY_TOKEN_KEY);
    tokensRef.current = null;
    setTokens(null);
    setDeviceId("");
    setSdkReady(false);
    setTrack(null);
    setMe(null);
    setStatus("Disconnected from Spotify.");
  }

  async function searchSpotify(event) {
    event?.preventDefault?.();
    if (!query.trim()) return;
    if (!tokensRef.current) {
      setStatus("Connect Spotify above to search and play full tracks. You can still open a track in the embed below.");
      return;
    }
    setStatus("Searching Spotify…");
    try {
      const data = await spotifyApi("/search?q=" + encodeURIComponent(query.trim()) + "&type=track&limit=12");
      const tracks = (data.tracks?.items || []).map((t) => ({
        id: t.id,
        uri: t.uri,
        name: t.name,
        artists: t.artists.map((a) => a.name).join(", "),
        album: t.album?.name,
        art: t.album?.images?.[1]?.url || t.album?.images?.[2]?.url || t.album?.images?.[0]?.url || "",
        duration: t.duration_ms,
        url: t.external_urls?.spotify,
      }));
      setResults(tracks);
      setStatus(tracks.length ? `${tracks.length} tracks found.` : "No tracks matched.");
    } catch (err) {
      setStatus("Search failed: " + err.message);
    }
  }

  async function playTrack(item) {
    setEmbedId(item.id);
    if (!tokensRef.current) {
      setStatus("Showing the Spotify embed for this track. Connect Spotify (Premium) to control full playback from LUNAR.");
      return;
    }
    try {
      if (!deviceId) {
        setStatus("The player is still starting. Waiting a moment and retrying…");
        await new Promise((r) => setTimeout(r, 1200));
      }
      await spotifyApi("/me/player/play" + (deviceId ? "?device_id=" + encodeURIComponent(deviceId) : ""), {
        method: "PUT",
        body: JSON.stringify({ uris: [item.uri] }),
      });
      setTrack({ id: item.id, name: item.name, artists: item.artists, art: item.art });
      setPaused(false);
      setStatus("Playing " + item.name + ".");
    } catch (err) {
      setStatus(
        "Playback failed: " + err.message + ". Make sure the Spotify account is Premium and a device is available; the embed below works as a fallback.",
      );
    }
  }

  async function togglePlay() {
    const player = playerRef.current;
    if (!player) return setStatus("Connect Spotify and wait for the player to become ready.");
    await player.togglePlay();
  }

  async function control(path, method = "POST") {
    try {
      await spotifyApi(path, { method });
      if (path.includes("next")) setPaused(false);
    } catch (err) {
      setStatus("Control failed: " + err.message);
    }
  }

  return (
    <div class="widget pro-music">
      <b>Spotify — full playback (Web Playback SDK)</b>
      {!tokens ? (
        <>
          <p>
            Full-length Spotify playback inside LUNAR uses Spotify's official Web Playback SDK with sign-in via PKCE.
            You need a Spotify <b>Premium</b> account and a free Spotify developer app (Client ID only — no secret).
          </p>
          <ol class="checklist">
            <li>Open <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">developer.spotify.com/dashboard</a> → Create app.</li>
            <li>
              Add this exact Redirect URI: <code class="clip">{redirectUri}</code> (copy it; a mismatch fails sign-in).
            </li>
            <li>Paste the app's Client ID below and press Connect Spotify.</li>
          </ol>
          <div class="row wrap">
            <input
              aria-label="Spotify Client ID"
              placeholder="Spotify Client ID"
              value={clientId}
              onInput={(e) => setClientId(e.currentTarget.value)}
              style="min-width:260px"
            />
            <button class="primary" onClick={connect}>Connect Spotify</button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(redirectUri);
                  setStatus("Redirect URI copied. Paste it into your Spotify app settings.");
                } catch {}
              }}
            >
              Copy redirect URI
            </button>
          </div>
        </>
      ) : (
        <>
          <div class="row wrap">
            <span class="badge">Spotify {me?.display_name ? "· " + me.display_name : "connected"}</span>
            <span class="badge">{deviceId ? "SDK player ready" : "SDK player starting…"}</span>
            <button onClick={disconnect}>Disconnect Spotify</button>
          </div>
          <form class="row wrap" onSubmit={searchSpotify}>
            <input
              type="search"
              aria-label="Search Spotify"
              placeholder="Search songs on Spotify"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
              style="min-width:220px;flex:1"
            />
            <button class="primary">Search</button>
          </form>
          <div class="track-list">
            {results.map((item) => (
              <button onClick={() => playTrack(item)}>
                {item.art && <img width="42" height="42" src={item.art} alt="" />}
                <span>
                  {item.name}
                  <br />
                  <small>{item.artists} · {ms(item.duration)}</small>
                </span>
                ▶
              </button>
            ))}
          </div>
        </>
      )}

      {tokens && deviceId && (
        <div class="player-bar">
          {track?.art && <img width="56" height="56" src={track.art} alt="" />}
          <div class="player-meta">
            <b>{track?.name || "Nothing playing"}</b>
            <small>{track?.artists || "Pick a track above"}</small>
            <progress max={duration || 1} value={Math.min(position, duration || 1)} />
            <small>{ms(position)} / {ms(duration)}</small>
          </div>
          <div class="row">
            <button onClick={() => control("/me/player/previous")} aria-label="Previous track">⏮</button>
            <button class="primary" onClick={togglePlay}>{paused ? "▶" : "❚❚"}</button>
            <button onClick={() => control("/me/player/next")} aria-label="Next track">⏭</button>
          </div>
        </div>
      )}
      <Status>{status}</Status>

      {embedId && (
        <div>
          <small>Spotify embed fallback (full tracks when this browser is signed in with Premium):</small>
          <iframe
            title="Spotify embed"
            style="width:100%;height:152px;border:0;border-radius:12px;margin-top:8px"
            src={"https://open.spotify.com/embed/track/" + embedId + "?utm_source=generator&theme=0"}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
          />
        </div>
      )}
    </div>
  );
}

/* ================= Apple Music (MusicKit JS v3 + embed fallback) ================= */

const APPLE_TOKEN_KEY = "lunar.apple.devtoken";

function loadAppleScript() {
  if (window.MusicKit) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve(!!window.MusicKit);
    };
    if (!document.getElementById("lunar-musickit")) {
      document.addEventListener("musickitloaded", finish, { once: true });
      const script = document.createElement("script");
      script.id = "lunar-musickit";
      script.src = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";
      script.async = true;
      script.onerror = finish;
      document.head.appendChild(script);
    }
    setTimeout(finish, 9000);
  });
}

export function AppleMusicFull() {
  const [developerToken, setDeveloperToken] = useState(() => localStorage.getItem(APPLE_TOKEN_KEY) || "");
  const [ready, setReady] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [embedSong, setEmbedSong] = useState("");
  const [now, setNow] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [preview, setPreview] = useState("");
  const musicRef = useRef(null);
  const previewAudio = useRef(null);

  function attach(music) {
    musicRef.current = music;
    setAuthorized(!!music.isAuthorized);
    music.addEventListener?.("nowPlayingItemDidChange", () => {
      const item = music.nowPlayingItem;
      setNow(item ? { name: item.title, artist: item.artistName, art: item.artworkURL || "" } : null);
    });
    music.addEventListener?.("playbackStateDidChange", () => {
      setPlaying(music.isPlaying);
    });
  }

  async function configure(tokenInput) {
    const token = String(tokenInput ?? developerToken).trim();
    if (!token) return setStatus("Paste an Apple Music developer token (JWT) first.");
    localStorage.setItem(APPLE_TOKEN_KEY, token);
    setStatus("Loading MusicKit…");
    const loaded = await loadAppleScript();
    if (!loaded || !window.MusicKit) return setStatus("MusicKit could not load. Check your network or content blocker.");
    try {
      const MusicKit = window.MusicKit;
      let music = MusicKit.getInstance?.();
      if (!music || !music.isAuthorized) {
        music = await MusicKit.configure({
          developerToken: token,
          app: { name: "LUNAR", build: "1.0.0" },
        });
      }
      attach(music);
      setReady(true);
      setStatus(
        music.isAuthorized
          ? "MusicKit ready and authorized. Full tracks play with an active Apple Music subscription."
          : "MusicKit ready. Press Authorize to sign in to Apple Music for full-length playback (otherwise previews play).",
      );
    } catch (error) {
      setStatus("MusicKit configuration failed: " + (error?.message || error) + ". A new token may be needed.");
    }
  }

  async function authorize() {
    const music = musicRef.current;
    if (!music) return setStatus("Configure MusicKit first.");
    try {
      setStatus("Opening Apple sign-in…");
      await music.authorize();
      setAuthorized(!!music.isAuthorized);
      setStatus(music.isAuthorized ? "Authorized. Full playback is available." : "Authorization was cancelled.");
    } catch (error) {
      setStatus("Authorization failed: " + (error?.message || error));
    }
  }

  async function searchApple(event) {
    event?.preventDefault?.();
    const term = query.trim();
    if (!term) return;
    setStatus("Searching Apple Music…");
    const music = musicRef.current;
    if (music && ready) {
      try {
        const response = await music.api.music("/v1/catalog/{{storefrontId}}/search", {
          term,
          types: "songs",
          limit: 12,
        });
        const items = response?.data?.results?.songs?.data || [];
        setResults(
          items.map((item) => ({
            id: item.id,
            name: item.attributes?.name,
            artist: item.attributes?.artistName,
            album: item.attributes?.albumName,
            art: (item.attributes?.artwork?.url || "").replace("{w}", "120").replace("{h}", "120"),
            duration: item.attributes?.durationInMillis,
            url: item.attributes?.url,
            preview: item.attributes?.previews?.[0]?.url || "",
          })),
        );
        setStatus(items.length ? `${items.length} songs found via MusicKit.` : "No songs found.");
        return;
      } catch (error) {
        setStatus("MusicKit search failed (" + (error?.message || error) + "). Falling back to the public iTunes catalog.");
      }
    }
    try {
      const response = await fetch(
        "https://itunes.apple.com/search?media=music&entity=song&limit=12&term=" + encodeURIComponent(term),
      );
      const data = await response.json();
      setResults(
        (data.results || []).map((item) => ({
          id: String(item.trackId),
          name: item.trackName,
          artist: item.artistName,
          album: item.collectionName,
          art: item.artworkUrl100 || item.artworkUrl60,
          duration: item.trackTimeMillis,
          url: item.trackViewUrl,
          preview: item.previewUrl || "",
        })),
      );
      setStatus(
        `Found ${data.results?.length || 0} songs. Add your developer token above for full MusicKit playback; previews and the Apple embed work now.`,
      );
    } catch (error) {
      setStatus("Search failed: " + error.message);
    }
  }

  async function playApple(item) {
    setEmbedSong(item.id);
    const music = musicRef.current;
    if (music && ready) {
      try {
        await music.setQueue({ song: item.id });
        await music.play();
        setNow({ name: item.name, artist: item.artist, art: item.art });
        setStatus(
          music.isAuthorized
            ? "Playing through MusicKit."
            : "Playing preview through MusicKit. Press Authorize to unlock full-length tracks.",
        );
        return;
      } catch (error) {
        setStatus("MusicKit playback failed (" + (error?.message || error) + "). Trying the preview player.");
      }
    }
    if (item.preview) {
      setPreview(item.preview);
      setNow({ name: item.name, artist: item.artist, art: item.art });
      setStatus("Playing the 30-second preview. Sign in above or use the Apple Music embed for full tracks.");
    } else {
      setStatus("No preview is published for this song. Use the Apple Music embed or open it in Apple Music.");
    }
  }

  async function toggleApple() {
    const music = musicRef.current;
    if (!music) {
      if (previewAudio.current) {
        if (previewAudio.current.paused) previewAudio.current.play();
        else previewAudio.current.pause();
      }
      return;
    }
    if (music.isPlaying) music.pause();
    else music.play();
  }

  return (
    <div class="widget pro-music">
      <b>Apple Music — full playback (MusicKit JS)</b>
      <p>
        Apple's official MusicKit player needs a developer token JWT (from your Apple Developer MusicKit key) and an
        Apple Music subscription for full tracks. Without a token, LUNAR falls back to the public iTunes catalog,
        previews and the official Apple Music embed.
      </p>
      <details open={!ready}>
        <summary>Developer token &amp; sign-in</summary>
        <div class="row wrap">
          <input
            type="password"
            aria-label="Apple Music developer token"
            placeholder="Apple Music developer token (JWT)"
            value={developerToken}
            onInput={(e) => setDeveloperToken(e.currentTarget.value)}
            style="min-width:260px;flex:1"
          />
          <button class="primary" onClick={() => configure()}>{ready ? "Reconfigure" : "Load MusicKit"}</button>
          {ready && !authorized && <button onClick={authorize}>Authorize Apple Music</button>}
          {authorized && <span class="badge">Authorized</span>}
          {ready && <span class="badge">MusicKit ready</span>}
        </div>
        <small>
          Create a MusicKit key in Apple Developer → Certificates, Identifiers &amp; Profiles → Keys, then sign a short
          ES256 JWT with your Team ID and Key ID. Keep the <code>.p8</code> private key out of this site.
        </small>
      </details>

      <form class="row wrap" onSubmit={searchApple}>
        <input
          type="search"
          aria-label="Search Apple Music"
          placeholder="Search songs or artists"
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
          style="min-width:220px;flex:1"
        />
        <button class="primary">Search</button>
      </form>

      {now && (
        <div class="player-bar">
          {now.art && <img width="56" height="56" src={now.art} alt="" />}
          <div class="player-meta">
            <b>{now.name}</b>
            <small>{now.artist}</small>
          </div>
          <div class="row">
            <button class="primary" onClick={toggleApple}>{playing ? "❚❚" : "▶"}</button>
            {musicRef.current && (
              <>
                <button onClick={() => musicRef.current?.skipToPrevious?.()} aria-label="Previous">⏮</button>
                <button onClick={() => musicRef.current?.skipToNext?.()} aria-label="Next">⏭</button>
              </>
            )}
          </div>
        </div>
      )}
      {preview && (
        <audio
          ref={previewAudio}
          src={preview}
          controls
          autoPlay
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          style="width:100%;margin-top:8px"
        />
      )}
      <Status>{status}</Status>

      <div class="track-list">
        {results.map((item) => (
          <button onClick={() => playApple(item)}>
            {item.art && <img width="42" height="42" src={item.art} alt="" />}
            <span>
              {item.name}
              <br />
              <small>{item.artist} · {item.album}</small>
            </span>
            ▶
          </button>
        ))}
      </div>
      {embedSong && (
        <div>
          <small>Apple Music embed (full tracks with an Apple Music subscription):</small>
          <iframe
            title="Apple Music embed"
            style="width:100%;height:175px;border:0;border-radius:12px;margin-top:8px"
            src={"https://embed.music.apple.com/us/song/" + embedSong}
            allow="autoplay *; encrypted-media *; fullscreen *"
            sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation"
          />
        </div>
      )}
    </div>
  );
}

export default function ProMusic() {
  const [provider, setProvider] = useState("spotify");
  return (
    <section class="pro-music-section">
      <h3>Full playback</h3>
      <div class="tab-bar">
        <button class={"tab-btn" + (provider === "spotify" ? " active" : "")} onClick={() => setProvider("spotify")}>
          Spotify
        </button>
        <button class={"tab-btn" + (provider === "apple" ? " active" : "")} onClick={() => setProvider("apple")}>
          Apple Music
        </button>
      </div>
      {provider === "spotify" ? <SpotifyFull /> : <AppleMusicFull />}
    </section>
  );
}
