// Tester access keys are self-contained and verified in the browser with
// SHA-256, so a static build can hand out timed keys without a database.
// Format: LUNAR-<tier><expDays base36>-<nonce>-<checksum>
//   tier     T tester, B builder, O operator
//   expDays  days since the Unix epoch when the key stops working
//   checksum first 8 hex chars of SHA-256("LUNAR-TESTER-V1|tier|expDays|nonce")

export const TESTER_TIERS = {
  T: { id: "T", label: "Tester", level: 1, perks: ["Tester badge", "Early access tools", "Extended relay diagnostics"] },
  B: { id: "B", label: "Builder", level: 2, perks: ["Everything in Tester", "Mirror kit batch export", "Unlimited saved relay pool"] },
  O: { id: "O", label: "Operator", level: 3, perks: ["Everything in Builder", "Community server moderation tools", "Key batch generator"] },
};

const PREFIX = "LUNAR";
const VERSION = "LUNAR-TESTER-V1";
const DAY_MS = 86400000;

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes = 5) {
  const data = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(data);
  return [...data].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function epochDay(ms) {
  return Math.floor(ms / DAY_MS);
}

export async function generateTesterKey({ tier = "T", days = 30, now = Date.now(), nonce } = {}) {
  const tierId = String(tier).toUpperCase();
  if (!TESTER_TIERS[tierId]) throw new Error("Unknown tester tier");
  const expiryDay = epochDay(now) + Math.max(1, Math.min(3650, Math.floor(Number(days) || 30)));
  const exp = expiryDay.toString(36).padStart(4, "0").toUpperCase();
  const body = (nonce || randomHex(5)).toLowerCase().replace(/[^a-f0-9]/g, "").slice(0, 10).padEnd(6, "0").toUpperCase();
  const sig = (await sha256Hex(`${VERSION}|${tierId}|${exp}|${body}`)).slice(0, 8);
  return `${PREFIX}-${tierId}${exp}-${body}-${sig}`.toUpperCase();
}

export async function verifyTesterKey(input, now = Date.now()) {
  const key = String(input || "").trim().toUpperCase().replace(/\s+/g, "");
  const match = key.match(/^LUNAR-([TBO])([0-9A-Z]{4})-([0-9A-F]{4,10})-([0-9A-F]{8})$/);
  if (!match) return { valid: false, reason: "That does not look like a LUNAR tester key." };
  const [, tierId, exp, body, sig] = match;
  const expected = (await sha256Hex(`${VERSION}|${tierId}|${exp}|${body}`)).slice(0, 8).toUpperCase();
  if (sig !== expected) return { valid: false, reason: "Checksum mismatch. Check the key for typos." };
  const expiryDay = parseInt(exp, 36);
  const today = epochDay(now);
  const expiresAt = (expiryDay + 1) * DAY_MS;
  if (!Number.isFinite(expiryDay) || expiryDay < today)
    return { valid: false, reason: "This key has expired.", tier: tierId, expiresAt };
  return {
    valid: true,
    key,
    tier: tierId,
    tierLabel: TESTER_TIERS[tierId].label,
    perks: TESTER_TIERS[tierId].perks,
    expiresAt,
    daysLeft: expiryDay - today,
  };
}

export function testerFromUrl(href) {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
    return url.searchParams.get("tester") || hash.get("tester") || "";
  } catch {
    return "";
  }
}

export async function generateTesterBatch({ count = 5, tier = "T", days = 30, now = Date.now() } = {}) {
  const keys = [];
  for (let i = 0; i < Math.max(1, Math.min(100, count)); i++) {
    keys.push(await generateTesterKey({ tier, days, now }));
  }
  return keys;
}
