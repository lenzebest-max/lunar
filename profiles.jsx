import { h, Fragment } from "preact";
import { useState } from "preact/hooks";
import {
  cloudAuthRequest,
  findCloudBase,
  generateAnonymousCredentials,
  loadCloudPrefs,
  makeCloudAccount,
  readAnonymousCredentials,
  writeCloudAuth,
} from "./cloud-account.mjs";
const encode = new TextEncoder();
function pack(data) {
  let b = new Uint8Array(data),
    s = "";
  for (let i = 0; i < b.length; i += 8192)
    s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
function unpack(s) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
async function unlock(name, pass, create, defaults) {
  let path = "lunar.user." + name.toLowerCase(),
    saved = localStorage.getItem(path);
  if (create && saved)
    throw Error("That name is already registered on this device.");
  let row = saved ? JSON.parse(saved) : null,
    salt = row ? unpack(row.salt) : random(16);
  let material = await crypto.subtle.importKey(
    "raw",
    encode.encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  let key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  let prefs = { ...defaults },
    additionalData = encode.encode(path);
  if (!create) {
    try {
      let data = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: unpack(row.iv), additionalData },
        key,
        unpack(row.data),
      );
      prefs = { ...defaults, ...JSON.parse(new TextDecoder().decode(data)) };
      prefs.history = prefs.history.filter(
        (x) => Date.now() - x.time < prefs.days * 86400000,
      );
    } catch {
      throw Error("Incorrect username or password on this device.");
    }
  }
  let version = 0,
    pending = Promise.resolve(),
    deleted = false;
  let account = {
    name,
    save(p) {
      let i = ++version,
        iv = random(12);
      pending = crypto.subtle
        .encrypt(
          { name: "AES-GCM", iv, additionalData },
          key,
          encode.encode(JSON.stringify(p)),
        )
        .then((data) => {
          if (i === version && !deleted)
            localStorage.setItem(
              path,
              JSON.stringify({
                salt: pack(salt),
                iv: pack(iv),
                data: pack(data),
              }),
            );
        });
      return pending;
    },
    flush: () => pending,
    remove() {
      deleted = true;
      localStorage.removeItem(path);
    },
  };
  if (create) await account.save(prefs);
  return { account, prefs };
}
export default function Profiles({
  account,
  enter,
  leave,
  defaults,
  p,
  update,
  file,
}) {
  let [create, mode] = useState(false),
    [busy, wait] = useState(false),
    [message, M] = useState("");
  if (account)
    return (
      <>
        <h3>Signed in as {account.name}</h3>
        {p.avatar && <img alt="Profile" src={p.avatar} width="72" />}
        <label>
          Profile picture{" "}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => file(e, (avatar) => update({ avatar }))}
          />
        </label>
        <p>
          {account.cloud
            ? "Synced with LUNAR Cloud — customization, theme, bookmarks and chats load on every mirror domain and device when you sign in."
            : "Saved on this device. Reloading signs you out."}
        </p>
        {(() => {
          const anon = readAnonymousCredentials();
          if (!anon || anon.name !== account.name) return null;
          return (
            <div class="anon-card">
              <small>Anonymous account — keep these to sign in on another device</small>
              <div>
                <span>Username</span>
                <b>{anon.name}</b>
              </div>
              <div>
                <span>Password</span>
                <b>{anon.password}</b>
              </div>
            </div>
          );
        })()}
        <div class="row wrap">
          <button
            onClick={async () => {
              try {
                await account.flush?.();
                if (account.cloud) {
                  account.signOut?.();
                  writeCloudAuth(null);
                }
                leave();
              } catch {
                M("Unable to save. Free some storage and try again.");
              }
            }}
          >
            Sign out
          </button>
          <button
            onClick={() => {
              if (confirm("Delete this profile and all its synced data?")) {
                account.remove();
                writeCloudAuth(null);
                leave();
              }
            }}
          >
            Delete profile
          </button>
        </div>
        {message}
      </>
    );
  return (
    <form
      class="login"
      onSubmit={async (e) => {
        e.preventDefault();
        let f = new FormData(e.target);
        wait(true);
        M("");
        try {
          let username = String(f.get("username") || "").trim();
          let password = String(f.get("password") || "");
          let cloudBase = await findCloudBase();
          if (cloudBase) {
            let auth = await cloudAuthRequest(create ? "create" : "login", username, password);
            let saved = await loadCloudPrefs(auth);
            let account = makeCloudAccount(auth);
            let prefs = saved ? { ...defaults, ...saved } : { ...defaults, ...(p || {}) };
            enter(account, prefs);
          } else {
            let { account, prefs } = await unlock(
              username,
              password,
              create,
              defaults,
            );
            enter(account, prefs);
          }
        } catch (err) {
          M(err.message);
        } finally {
          wait(false);
        }
      }}
    >
      <p>
        {create
          ? "Create a LUNAR Cloud account with just a username and password"
          : "Sign in with your username and password"}{" "}
        — no email needed. Your customization, theme, bookmarks and chats sync
        through LUNAR Cloud across different domains and devices.
      </p>
      <label>
        Username
        <input
          required
          autoComplete="username"
          name="username"
          pattern="[A-Za-z0-9_]{2,24}"
          title="2 to 24 letters, digits or underscores"
          placeholder="Username"
        />
      </label>
      <label>
        Password
        <input
          required
          type="password"
          name="password"
          minLength={3}
          autoComplete={create ? "new-password" : "current-password"}
          placeholder="Password"
        />
      </label>
      <button class="primary" disabled={busy}>
        {busy ? "Please wait…" : create ? "Create profile" : "Sign in"}
      </button>
      <button
        type="button"
        onClick={(event) => {
          const form = event.currentTarget.closest("form");
          const anon = generateAnonymousCredentials();
          if (form?.username) form.username.value = anon.name;
          if (form?.password) form.password.value = anon.password;
          if (!create) mode(true);
          M("Random anonymous username and 12-digit password filled in. Press Create profile to save it.");
        }}
      >
        Use anonymous random account
      </button>
      <button
        type="button"
        onClick={() => {
          mode(!create);
          M("");
        }}
      >
        {create ? "Already have a profile? Sign in" : "Create account"}
      </button>
      <p role="alert">{message}</p>
    </form>
  );
}
