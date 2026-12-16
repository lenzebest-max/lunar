import { h, Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  ADDON_TEMPLATES,
  ADDON_TYPES,
  addonFromJson,
  addonToJson,
  applyAddons,
  buildCosmeticPreview,
  buildWidgetDoc,
  loadAddons,
  reviewIssueUrl,
  saveAddons,
} from "./addons.mjs";

function uid() {
  return "addon-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function downloadText(text, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export default function AddonStudio() {
  const [installed, setInstalled] = useState(loadAddons);
  const [editingId, setEditingId] = useState("");
  const [name, setName] = useState(ADDON_TEMPLATES.cosmetic.name);
  const [type, setType] = useState("cosmetic");
  const [description, setDescription] = useState(ADDON_TEMPLATES.cosmetic.description);
  const [code, setCode] = useState(ADDON_TEMPLATES.cosmetic.code);
  const [message, setMessage] = useState("");
  const fileRef = useRef();
  const [previewKey, setPreviewKey] = useState(0);

  const draft = useMemo(
    () => ({ id: editingId || "draft", name: name.trim() || "Untitled add-on", type, description, code }),
    [editingId, name, type, description, code],
  );
  const previewDoc = type === "cosmetic" ? buildCosmeticPreview(draft) : buildWidgetDoc(draft);

  useEffect(() => {
    applyAddons(installed);
  }, []);

  function commit(list, note) {
    setInstalled(list);
    saveAddons(list);
    if (note) setMessage(note);
  }

  function useTemplate(kind) {
    const tpl = ADDON_TEMPLATES[kind];
    setEditingId("");
    setName(tpl.name);
    setType(tpl.type);
    setDescription(tpl.description);
    setCode(tpl.code);
    setPreviewKey((n) => n + 1);
    setMessage("Loaded the " + (ADDON_TYPES[kind]?.label || kind) + " template. Edit the code and press Save & install.");
  }

  function saveDraft() {
    if (!name.trim()) return setMessage("Give your add-on a name first.");
    if (!code.trim()) return setMessage("Add some code before saving.");
    if (editingId) {
      const next = installed.map((a) =>
        a.id === editingId ? { ...a, name: name.trim(), type, description, code, enabled: true, updatedAt: Date.now() } : a,
      );
      commit(next, "Updated and enabled “" + name.trim() + "”.");
      return;
    }
    const addon = {
      id: uid(),
      name: name.trim().slice(0, 60),
      type,
      description: description.trim().slice(0, 220),
      code: code.slice(0, 60000),
      author: "You",
      enabled: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    commit([addon, ...installed], "Installed “" + addon.name + "”. " + (type === "cosmetic" ? "The CSS is now live across LUNAR." : "Enabled widgets show on your Home page."));
    setEditingId(addon.id);
  }

  function toggle(id) {
    commit(
      installed.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
    );
  }

  function remove(id) {
    const target = installed.find((a) => a.id === id);
    commit(installed.filter((a) => a.id !== id), "Removed “" + (target?.name || "add-on") + "”.");
    if (editingId === id) setEditingId("");
  }

  function edit(addon) {
    setEditingId(addon.id);
    setName(addon.name);
    setType(addon.type);
    setDescription(addon.description || "");
    setCode(addon.code || "");
    setPreviewKey((n) => n + 1);
    setMessage("Editing “" + addon.name + "”. Press Save & install to update.");
  }

  async function submit(addon) {
    const url = reviewIssueUrl(addon);
    window.open(url, "_blank", "noopener,noreferrer");
    try {
      await navigator.clipboard.writeText(addonToJson(addon));
      setMessage("Opened a GitHub issue for “" + addon.name + "” and copied its JSON. If it is good enough, it gets added to the built-in library.");
    } catch {
      setMessage("Opened a GitHub issue for “" + addon.name + "”. Submit it there for review.");
    }
  }

  function importJson(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    file.text()
      .then((text) => {
        const parsed = addonFromJson(text);
        const addon = { ...parsed, id: uid(), enabled: true, createdAt: Date.now(), updatedAt: Date.now() };
        commit([addon, ...installed], "Imported “" + addon.name + "” and enabled it.");
        edit(addon);
      })
      .catch((error) => setMessage("Import failed: " + error.message));
    event.currentTarget.value = "";
  }

  const activeWidgets = installed.filter((a) => a.enabled && a.type !== "cosmetic");

  return (
    <div class="addon-studio">
      <p>
        Build your own <b>cosmetics</b> (CSS themes applied across LUNAR), <b>widgets</b> or full mini-apps
        with HTML, CSS and JavaScript. Add-ons run locally in a sandbox. If an add-on is good enough,
        submit it and it can be added to the built-in library.
      </p>
      <div class="row wrap">
        <span class="badge">Template: Cosmetic CSS</span>
        <button type="button" onClick={() => useTemplate("cosmetic")}>Cosmetic CSS template</button>
        <button type="button" onClick={() => useTemplate("widget")}>Widget template</button>
        <button type="button" onClick={() => useTemplate("feature")}>Feature app template</button>
      </div>

      <div class="addon-grid">
        <div class="addon-editor">
          <div class="row wrap">
            <label>
              Add-on name
              <input
                aria-label="Add-on name"
                maxLength={60}
                value={name}
                onInput={(e) => setName(e.currentTarget.value)}
              />
            </label>
            <label>
              Type
              <select
                aria-label="Add-on type"
                value={type}
                onChange={(e) => {
                  setType(e.currentTarget.value);
                  setPreviewKey((n) => n + 1);
                }}
              >
                {Object.values(ADDON_TYPES).map((t) => (
                  <option value={t.id}>{t.label}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Description
            <input
              aria-label="Add-on description"
              maxLength={220}
              placeholder="What does it do?"
              value={description}
              onInput={(e) => setDescription(e.currentTarget.value)}
            />
          </label>
          <label>
            {type === "cosmetic" ? "CSS code" : "HTML + CSS + JS code"}
            <textarea
              aria-label="Add-on code"
              class="addon-code"
              spellcheck={false}
              rows="15"
              value={code}
              onInput={(e) => setCode(e.currentTarget.value)}
            />
          </label>
          <div class="row wrap">
            <button type="button" class="primary" onClick={saveDraft}>
              {editingId ? "Update & enable" : "Save & install"}
            </button>
            <button type="button" onClick={() => setPreviewKey((n) => n + 1)}>Refresh preview</button>
            <button
              type="button"
              onClick={() => {
                setEditingId("");
                setName("");
                setDescription("");
                setCode("");
                setMessage("");
              }}
            >
              New blank add-on
            </button>
            <button type="button" onClick={() => fileRef.current?.click()}>Import JSON</button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importJson} />
          </div>
          <p role="status" class="addon-message">{message}</p>
        </div>

        <div class="addon-preview-wrap">
          <div class="row wrap">
            <b>Live preview</b>
            <span class="badge">{ADDON_TYPES[type]?.label}</span>
          </div>
          <iframe
            key={previewKey}
            class="addon-preview"
            title="Add-on preview"
            sandbox="allow-scripts allow-forms allow-modals allow-popups"
            srcDoc={previewDoc}
          />
          <small>
            {type === "cosmetic"
              ? "Cosmetic add-ons are plain CSS. When enabled, this CSS is injected into LUNAR everywhere."
              : "Widgets and features run in a sandboxed iframe. They cannot read LUNAR data unless you give them data yourself."}
          </small>
        </div>
      </div>

      <h3>Your add-ons ({installed.length})</h3>
      {!installed.length && <p>No add-ons installed yet. Start from a template above.</p>}
      <div class="addon-list">
        {installed.map((addon) => (
          <div class={"addon-card" + (addon.enabled ? " enabled" : "")}>
            <div class="addon-card-head">
              <b>{addon.name}</b>
              <span class="badge">{ADDON_TYPES[addon.type]?.label || addon.type}</span>
              <span class="badge">{addon.enabled ? "Enabled" : "Disabled"}</span>
            </div>
            {addon.description && <small>{addon.description}</small>}
            <div class="row wrap">
              <button type="button" onClick={() => toggle(addon.id)}>
                {addon.enabled ? "Disable" : "Enable"}
              </button>
              <button type="button" onClick={() => edit(addon)}>Edit</button>
              <button type="button" onClick={() => submit(addon)}>Submit for review ↗</button>
              <button type="button" onClick={() => downloadText(addonToJson(addon), addon.name.replace(/[^\w-]+/g, "-") + ".addon.json")}>
                Export JSON
              </button>
              <button type="button" onClick={() => remove(addon.id)}>Delete</button>
            </div>
          </div>
        ))}
      </div>

      {activeWidgets.length > 0 && (
        <>
          <h3>Active home widgets</h3>
          <div class="addon-widget-grid">
            {activeWidgets.map((addon) => (
              <div class="addon-widget-card">
                <b>{addon.name}</b>
                <iframe
                  class="addon-widget-frame"
                  title={addon.name}
                  sandbox="allow-scripts allow-forms allow-modals allow-popups"
                  srcDoc={buildWidgetDoc(addon)}
                />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
