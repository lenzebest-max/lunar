// Resolves every game in public/directory.json to its playable build and writes
// public/direct-games.json. Run with `node direct-games.mjs` after refreshing
// the directory. Poki entries store the game's embed wrapper (resolved on
// demand by the Worker /api/game endpoint to a signed, current game build);
// TwoPlayerGames entries store the game file URL directly.
import fs from "node:fs";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const directory = JSON.parse(fs.readFileSync(new URL("./public/directory.json", import.meta.url), "utf8"));
const OUT = new URL("./public/direct-games.json", import.meta.url);

function extractPokiEmbed(html) {
  const m = html.match(/window\.INITIAL_STATE\s*=\s*JSON\.parse\("((?:\\.|[^"\\])*)"\)/);
  if (!m) return null;
  let state;
  try {
    state = JSON.parse(JSON.parse('"' + m[1] + '"'));
  } catch {
    return null;
  }
  const queries = state?.api?.queries || {};
  for (const [key, value] of Object.entries(queries)) {
    if (!key.startsWith("getGame({") || !value?.data) continue;
    const d = value.data;
    let content = d.file?.content || d.mobile_file?.content || d.content || "";
    if (content.startsWith("//")) content = "https:" + content;
    if (!/^https?:\/\//.test(content)) return null;
    return { url: content, title: d.title, externally: !!d.externally_hosted };
  }
  return null;
}

async function fetchText(url, tries = 3) {
  let lastError;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", Accept: "text/html,*/*" },
          redirect: "follow",
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.text();
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      lastError = error;
      if (attempt < tries) await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastError;
}

async function resolveGame(game) {
  let url;
  try {
    url = new URL(game.url);
  } catch {
    return null;
  }
  if (url.hostname === "poki.com" || url.hostname.endsWith(".poki.com")) {
    const html = await fetchText(url.href);
    const embed = extractPokiEmbed(html);
    if (embed) return { type: "poki", url: embed.url, title: embed.title || game.name };
    return null;
  }
  if (url.hostname.endsWith("twoplayergames.org")) {
    const html = await fetchText(url.href);
    const direct = html.match(/https:\/\/files\.twoplayergames\.org\/[^"'\s<>]+?index\.html/)?.[0];
    if (direct) return { type: "direct", url: direct, title: game.name };
    // Fall back to the game frame, which redirects itself only when top-level.
    return { type: "direct", url: "https://www.twoplayergames.org/gameframe/" + url.pathname.split("/").pop(), title: game.name };
  }
  return null;
}

const games = {};
let done = 0,
  failed = 0;
const queue = directory.slice();
const CONCURRENCY = 14;
const started = Date.now();
async function worker() {
  while (queue.length) {
    const game = queue.shift();
    const index = ++done;
    try {
      const result = await resolveGame(game);
      if (result) games[game.id] = result;
      else failed++;
    } catch (error) {
      failed++;
      if (failed <= 10) console.warn("failed", game.id, game.url, String(error.message || error).slice(0, 100));
    }
    if (index % 100 === 0) console.log(`${index}/${directory.length} resolved (${Object.keys(games).length} ok, ${failed} failed, ${Math.round((Date.now() - started) / 1000)}s)`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
fs.writeFileSync(
  OUT,
  JSON.stringify(
    {
      generated: new Date().toISOString(),
      count: Object.keys(games).length,
      games,
    },
    null,
    1,
  ),
);
console.log(`Wrote ${Object.keys(games).length}/${directory.length} direct games (${failed} failed) in ${Math.round((Date.now() - started) / 1000)}s`);
