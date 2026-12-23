// Deploys the built LUNAR app + same-origin relay to every clean mirror:
//   - Workers under *.wisp-server-workers.workers.dev (wrangler.alt.toml)
//   - Cloudflare Pages projects under *.pages.dev (static dist + _worker.js)
// Each mirror is a full copy of the app and relay/API on its own hostname.
//
// Usage: node deploy-mirrors.mjs [--workers] [--pages] [--skip-build]
import { cpSync, mkdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CLEAN_APP_HOSTS } from "./net.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
const wantWorkers = args.has("--workers") || !args.has("--pages");
const wantPages = args.has("--pages") || !args.has("--workers");
const skipBuild = args.has("--skip-build");
const require = createRequire(import.meta.url);

const WORKER_HOSTS = CLEAN_APP_HOSTS.filter(
  (host) => host.endsWith(".wisp-server-workers.workers.dev") && host !== "study-notes-portal.wisp-server-workers.workers.dev",
);
const PAGES_HOSTS = CLEAN_APP_HOSTS.filter((host) => host.endsWith(".pages.dev"));
const ACCOUNT_ID = "4f1e3af13c09068fd31f765a4693f128";
const KV_ID = "ddd7b46ed8fd41e19b6c510181b0e907";

function run(cmd, cmdArgs, options = {}) {
  console.log("\n$ " + cmd + " " + cmdArgs.join(" "));
  const result = spawnSync(cmd, cmdArgs, {
    cwd: options.cwd || here,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf8",
    shell: process.platform === "win32",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (result.status !== 0) {
    if (options.capture) {
      process.stderr.write(result.stdout || "");
      process.stderr.write(result.stderr || "");
    }
    throw new Error(cmd + " " + cmdArgs.join(" ") + " failed with " + result.status);
  }
  return result;
}

function buildSite() {
  if (skipBuild) return;
  run("npm", ["run", "build"], { cwd: here });
}

function preparePagesDir() {
  const out = path.join(here, "dist-pages");
  rmSync(out, { recursive: true, force: true });
  cpSync(path.join(here, "dist"), out, { recursive: true });
  // Pages advanced mode: one bundled _worker.js next to the static assets.
  run(
    "npx",
    [
      "esbuild",
      "site-worker.mjs",
      "--bundle",
      "--format=esm",
      "--platform=neutral",
      "--target=es2022",
      "--outfile=" + path.join(out, "_worker.js"),
      "--log-level=warning",
    ],
    { cwd: here },
  );
  console.log("Prepared dist-pages with bundled _worker.js");
}

function wranglerOauthToken() {
  const configPath = path.join(
    os.homedir(),
    "AppData",
    "Roaming",
    "xdg.config",
    ".wrangler",
    "config",
    "default.toml",
  );
  if (!existsSync(configPath)) return "";
  const match = readFileSync(configPath, "utf8").match(/^oauth_token\s*=\s*"([^"]+)"/m);
  return match ? match[1] : "";
}

async function bindPagesKv(project) {
  const token = wranglerOauthToken();
  if (!token) return false;
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/pages/projects/${project}`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({
      deployment_configs: {
        production: { kv_namespaces: { LUNAR_SERVERS: { namespace_id: KV_ID } } },
      },
    }),
  });
  if (!response.ok) {
    console.warn("KV bind failed for", project, response.status, (await response.text()).slice(0, 200));
    return false;
  }
  return true;
}

async function deployWorkers() {
  for (const host of WORKER_HOSTS) {
    const name = host.slice(0, host.indexOf(".wisp-server-workers.workers.dev"));
    run("npx", ["wrangler", "deploy", "-c", "wrangler.alt.toml", "--name", name], { cwd: here });
  }
}

async function deployPages() {
  for (const host of PAGES_HOSTS) {
    const project = host.slice(0, host.indexOf(".pages.dev"));
    await bindPagesKv(project);
    // Run from a neutral directory so the repo's wrangler.toml (a Workers
    // config) does not confuse `wrangler pages deploy`.
    const neutral = path.join(os.tmpdir(), "lunar-pages-deploy");
    mkdirSync(neutral, { recursive: true });
    run(
      "npx",
      [
        "wrangler",
        "pages",
        "deploy",
        path.join(here, "dist-pages"),
        "--project-name",
        project,
        "--branch",
        "main",
        "--commit-dirty=true",
      ],
      { cwd: neutral },
    );
  }
}

if (wantWorkers || wantPages) buildSite();
if (wantPages) preparePagesDir();
if (wantWorkers) await deployWorkers();
if (wantPages) await deployPages();
console.log("\nMirror deployment complete.");
