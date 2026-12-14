import { h, Fragment } from "preact";
import { useState, useEffect } from "preact/hooks";
export default function Account({ p, update, file }) {
  let [client, C] = useState(),
    [user, U] = useState(),
    [msg, M] = useState("");
  let url = import.meta.env.VITE_SUPABASE_URL,
    key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  useEffect(() => {
    if (url && key)
      import("@supabase/supabase-js").then(({ createClient }) => {
        let c = createClient(url, key, {
          auth: { storageKey: "lunar.session", flowType: "pkce" },
        });
        C(c);
        c.auth.getUser().then((r) => U(r.data.user));
      });
  }, []);
  if (!client) return null;
  async function sync(action) {
    let table = client.from("profiles"),
      result;
    if (action === "save") {
      let { history, views, ...prefs } = p;
      result = await table.upsert({ id: user.id, prefs });
    }
    if (action === "load") {
      result = await table.select("prefs").eq("id", user.id).single();
      if (result.data) update(result.data.prefs);
    }
    if (action === "delete") {
      if (!confirm("Permanently delete your cloud account?")) return;
      result = await client.rpc("delete_self");
      if (!result.error) {
        await client.auth.signOut({ scope: "local" });
        U(null);
      }
    }
    M(result.error?.message || "Done");
  }
  return (
    <>
      <h3>Account</h3>
      {user ? (
        <>
          <input
            placeholder="Username"
            value={p.username || ""}
            onInput={(e) => update({ username: e.target.value })}
          />
          <input
            type="file"
            accept="image/*"
            onChange={(e) => file(e, (avatar) => update({ avatar }))}
          />
          {p.avatar && <img width="56" src={p.avatar} />}
          <p>
            Save or restore bookmarks, layout, settings and game stats.
            Restoring replaces these local values.
          </p>
          {["save", "load", "delete"].map((x) => (
            <button onClick={() => sync(x)}>{x} cloud</button>
          ))}
          <button
            onClick={async () => {
              await client.auth.signOut();
              U(null);
            }}
          >
            Sign out
          </button>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            let { error } = await client.auth.signInWithOtp({
              email: e.target.elements.email.value,
              options: { emailRedirectTo: location.origin + location.pathname },
            });
            M(error?.message || "Check your email");
          }}
        >
          <input type="email" name="email" required />
          <button>Send magic link</button>
        </form>
      )}
      <p>{msg}</p>
    </>
  );
}
