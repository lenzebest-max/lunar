import { h, Fragment } from "preact";
import { useState } from "preact/hooks";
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
        <p>Saved on this device. Reloading signs you out.</p>
        <div class="row wrap">
          <button
            onClick={async () => {
              try {
                await account.flush();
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
              if (confirm("Delete this local profile and all its data?")) {
                account.remove();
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
          let { account, prefs } = await unlock(
            f.get("username"),
            f.get("password"),
            create,
            defaults,
          );
          enter(account, prefs);
        } catch (err) {
          M(err.message);
        } finally {
          wait(false);
        }
      }}
    >
      <p>
        {create
          ? "Create an encrypted profile with just a username and password"
          : "Sign in with your username and password"}{" "}
        — no email, no verification, no internet needed. Profiles stay on this
        device. Clearing site data deletes profiles. There is no password
        recovery.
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
