// Cloud account helpers shared by the Sign in page, Home auto-restore and Chat.
// Accounts and preferences live in the relay Worker KV so signing in with the
// same username/password loads customization on every proxy domain/device.
const ACCOUNT_KEY = "lunar.account.auth.v1";
const CHAT_KEY = "lunar.chat.auth.v1";
const API_BASES = [
  "https://geography-notes.top",
  "https://study-notes-portal.wisp-server-workers.workers.dev",
];
let cachedBase = "";

function apiBases() {
  const host = location.hostname;
  if (/^(localhost|127\.0\.0\.1)$/.test(host)) return [""];
  if (
    /(^|\.)geography-notes\.top$/i.test(host) ||
    host === "study-notes-portal.wisp-server-workers.workers.dev"
  )
    return [location.origin, ...API_BASES].filter(
      (value, index, list) => value && list.indexOf(value) === index,
    );
  return API_BASES;
}

export function readCloudAuth() {
  try {
    const data = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null");
    if (data?.token && data?.name) return data;
  } catch {}
  return null;
}

export function writeCloudAuth(auth) {
  try {
    if (auth?.token && auth?.name) {
      const value = JSON.stringify({ token: auth.token, name: auth.name });
      localStorage.setItem(ACCOUNT_KEY, value);
      localStorage.setItem(CHAT_KEY, value);
    } else {
      localStorage.removeItem(ACCOUNT_KEY);
      localStorage.removeItem(CHAT_KEY);
    }
  } catch {}
}

export function readAnyAuth() {
  try {
    const chat = JSON.parse(localStorage.getItem(CHAT_KEY) || "null");
    if (chat?.token && chat?.name) return chat;
  } catch {}
  return readCloudAuth();
}

export async function findCloudBase(force = false) {
  if (cachedBase && !force) return cachedBase;
  for (const base of apiBases()) {
    try {
      const response = await fetch(base + "/api/chat/health", {
        signal: AbortSignal.timeout(4500),
      });
      const type = response.headers.get("content-type") || "";
      const data = type.includes("application/json") ? await response.json() : null;
      if (response.ok && data?.ok && data?.accounts) {
        cachedBase = base;
        return base;
      }
    } catch {}
  }
  return "";
}

export async function cloudRequest(base, path, options = {}) {
  const response = await fetch(base + path, {
    method: options.method || "GET",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(options.timeout || 12000),
  });
  const type = response.headers.get("content-type") || "";
  if (!type.includes("application/json"))
    throw new Error("LUNAR Cloud is unavailable right now.");
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "Request failed (" + response.status + ").");
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function cloudAuthRequest(mode, name, password) {
  const base = await findCloudBase(true);
  if (!base) throw new Error("LUNAR Cloud is unreachable. Try again when online.");
  const data = await cloudRequest(
    base,
    mode === "create" ? "/api/account/register" : "/api/account/login",
    { method: "POST", body: { name, password } },
  );
  const auth = { token: data.token, name: data.name };
  writeCloudAuth(auth);
  return auth;
}

let activeCloud = null;
let lastPrefsJson = "";

function flushActiveCloud(keepalive = true) {
  if (!activeCloud || !cachedBase) return;
  try {
    const body = JSON.stringify({ token: activeCloud.token, prefs: activeCloud.latest });
    if (body.length > 1_500_000) return;
    fetch(cachedBase + "/api/account/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive,
    }).catch(() => {});
  } catch {}
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => flushActiveCloud(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushActiveCloud(true);
  });
}

export function makeCloudAccount(auth) {
  let timer = null;
  let latest = null;
  let pending = Promise.resolve();
  let deleted = false;
  lastPrefsJson = "";
  async function push() {
    if (deleted || !latest) return;
    const base = await findCloudBase();
    if (!base) throw new Error("LUNAR Cloud is unreachable.");
    await cloudRequest(base, "/api/account/profile", {
      method: "POST",
      body: { token: auth.token, prefs: latest },
      timeout: 20000,
    });
  }
  const handle = {
    name: auth.name,
    cloud: true,
    token: auth.token,
    get latest() {
      return latest;
    },
    set latest(value) {
      latest = value;
    },
    save(prefs) {
      latest = prefs;
      activeCloud = handle;
      try {
        const encoded = JSON.stringify(prefs);
        if (encoded === lastPrefsJson) return Promise.resolve();
        lastPrefsJson = encoded;
      } catch {}
      if (timer) clearTimeout(timer);
      pending = new Promise((resolve, reject) => {
        timer = setTimeout(async () => {
          timer = null;
          try {
            await push();
            resolve();
          } catch (error) {
            reject(error);
          }
        }, 300);
      });
      // Avoid unhandled rejection when the UI does not await every debounce.
      pending.catch(() => {});
      return pending;
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        await push();
      } else {
        await pending;
      }
    },
    remove() {
      deleted = true;
      if (timer) clearTimeout(timer);
      timer = null;
      const base = cachedBase || "";
      if (base)
        fetch(base + "/api/account/logout", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: auth.token }),
        }).catch(() => {});
      writeCloudAuth(null);
    },
    signOut() {
      deleted = true;
      if (timer) clearTimeout(timer);
      timer = null;
      const base = cachedBase || "";
      if (base)
        fetch(base + "/api/account/logout", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: auth.token }),
        }).catch(() => {});
      writeCloudAuth(null);
    },
  };
  return handle;
}

export async function loadCloudPrefs(auth) {
  const base = await findCloudBase();
  if (!base) return null;
  const data = await cloudRequest(
    base,
    "/api/account/profile?token=" + encodeURIComponent(auth.token),
  );
  return data.prefs && typeof data.prefs === "object" ? data.prefs : null;
}

const ANON_KEY = "lunar.anon.v1";
const ANON_WORDS = [
  "Study",
  "Notes",
  "Quiz",
  "Atlas",
  "River",
  "Maple",
  "Cloud",
  "Books",
  "Learn",
  "Focus",
  "Campus",
  "Science",
];

function randomDigits(count) {
  const bytes = new Uint32Array(count);
  crypto.getRandomValues(bytes);
  return [...bytes].map((n) => String(n % 10)).join("");
}

export function generateAnonymousCredentials() {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  const word = ANON_WORDS[bytes[0] % ANON_WORDS.length];
  const name = word + String(bytes[1] % 10000).padStart(4, "0");
  const password = randomDigits(12);
  return { name, password };
}

export function readAnonymousCredentials() {
  try {
    const data = JSON.parse(localStorage.getItem(ANON_KEY) || "null");
    if (data?.name && data?.password) return data;
  } catch {}
  return null;
}

// First visit after the reset gets a fresh anonymous account with a random
// study-style username and a long numeric password. No personal details.
export async function ensureAnonymousAccount() {
  if (readCloudAuth()) return null;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(ANON_KEY) || "null");
  } catch {}
  if (saved?.done) return null;
  if (!saved?.name || !saved?.password) {
    saved = { ...generateAnonymousCredentials(), done: false };
    try {
      localStorage.setItem(ANON_KEY, JSON.stringify(saved));
    } catch {}
  }
  try {
    const base = await findCloudBase(true);
    if (!base) return null;
    let auth;
    try {
      auth = await cloudAuthRequest("create", saved.name, saved.password);
    } catch (error) {
      // Rare username collision: generate a new anonymous identity once.
      if (error?.status === 409) {
        saved = { ...generateAnonymousCredentials(), done: false };
        localStorage.setItem(ANON_KEY, JSON.stringify(saved));
        auth = await cloudAuthRequest("create", saved.name, saved.password);
      } else throw error;
    }
    try {
      localStorage.setItem(ANON_KEY, JSON.stringify({ ...saved, done: true }));
    } catch {}
    return { account: makeCloudAccount(auth), prefs: null, credentials: saved };
  } catch {
    return null;
  }
}

export async function restoreCloudAccount() {
  const saved = readCloudAuth();
  if (!saved) return null;
  try {
    const base = await findCloudBase();
    if (!base) return null;
    const me = await cloudRequest(
      base,
      "/api/account/me?token=" + encodeURIComponent(saved.token),
    );
    const prefs = await loadCloudPrefs(saved);
    const auth = { token: saved.token, name: me.name };
    writeCloudAuth(auth);
    return { account: makeCloudAccount(auth), prefs };
  } catch {
    return null;
  }
}
