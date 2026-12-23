// Access keys are issued and verified by the Study Cloud Worker. Only the
// holder of the owner key can generate Tester, Builder or Operator keys.

export const TESTER_TIERS = {
  T: { id: "T", label: "Tester", level: 1, perks: ["Tester badge", "Early access tools", "Extended relay diagnostics"] },
  B: { id: "B", label: "Builder", level: 2, perks: ["Everything in Tester", "Mirror kit batch export", "Unlimited saved host pool"] },
  O: { id: "O", label: "Operator", level: 3, perks: ["Everything in Builder", "Community server moderation tools", "Key batch generator"] },
};

export function keyApiBases() {
  const bases = ["https://geography-notes.top", "https://study-notes-portal.wisp-server-workers.workers.dev"];
  try {
    const host = location.hostname;
    if (/^(localhost|127\.0\.0\.1)$/.test(host)) return [""];
    if (/(^|\.)geography-notes\.top$/i.test(host) || host === "study-notes-portal.wisp-server-workers.workers.dev")
      return [location.origin, ...bases].filter((value, index, list) => value && list.indexOf(value) === index);
  } catch {}
  return bases;
}

export function normalizeAccessKey(value) {
  return String(value || "").trim().replace(/\s+/g, "").toUpperCase();
}

export async function verifyTesterKey(input) {
  const key = normalizeAccessKey(input);
  if (!key) return { valid: false, reason: "Enter an access key." };
  for (const base of keyApiBases()) {
    try {
      const response = await fetch(
        base + "/api/keys/verify?key=" + encodeURIComponent(key),
        { cache: "no-store", signal: AbortSignal.timeout(6000) },
      );
      const type = response.headers.get("content-type") || "";
      if (!type.includes("application/json")) continue;
      const data = await response.json().catch(() => null);
      if (!data) continue;
      return data.valid ? { ...data, key } : { valid: false, reason: data.reason || "Invalid access key." };
    } catch {}
  }
  return { valid: false, reason: "Key service is unavailable right now. Try again in a moment." };
}

export function testerFromUrl(href) {
  try {
    let url = new URL(href),
      hash = new URLSearchParams(url.hash.replace(/^#/, ""));
    return url.searchParams.get("tester") || hash.get("tester") || "";
  } catch {
    return "";
  }
}

// Kept only for older imports; generation now happens on the Worker and
// requires the owner key session.
export async function generateTesterKey() {
  throw new Error("Access keys are issued by the owner from Study Tools.");
}

export async function generateTesterBatch() {
  throw new Error("Access keys are issued by the owner from Study Tools.");
}
