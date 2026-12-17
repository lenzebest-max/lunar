import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { I, external } from "./main";

const KEY_STORE = "lunar.ai.gemini";
let puterPromise = null;

function loadPuter() {
  if (typeof window === "undefined") return Promise.reject(new Error("No browser."));
  if (window.puter?.ai?.chat) return Promise.resolve(window.puter);
  if (puterPromise) return puterPromise;
  puterPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js.puter.com/v2/";
    script.async = true;
    script.onload = () => {
      try {
        if (window.puter) window.puter.quiet = true;
      } catch {}
      if (window.puter?.ai?.chat) resolve(window.puter);
      else {
        puterPromise = null;
        reject(new Error("Puter AI did not initialize."));
      }
    };
    script.onerror = () => {
      puterPromise = null;
      reject(new Error("Could not load the free Puter AI script (network blocked)."));
    };
    document.head.appendChild(script);
  });
  return puterPromise;
}

function apiOrigin() {
  return /(^|\.)geography-notes\.top$/i.test(location.hostname)
    ? location.origin
    : "https://geography-notes.top";
}

async function uploadImage(dataUrl) {
  const response = await fetch(apiOrigin() + "/api/ai/upload", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ dataUrl }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Image upload failed (" + response.status + ").");
  return data.url;
}

async function askPollinations(prompt) {
  const response = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "openai-fast",
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data?.error?.message || "Pollinations AI is busy (" + response.status + ").");
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Pollinations returned an empty reply.");
  return String(text);
}

async function askPuter(prompt, images) {
  const puter = await loadPuter();
  const urls = [];
  for (const image of images) urls.push(await uploadImage(image.dataUrl));
  const media = urls.length === 0 ? undefined : urls.length === 1 ? urls[0] : urls;
  const model = urls.length ? "google/gemini-3.8-flash" : "openai/gpt-5.4-nano";
  let out;
  if (media) out = await puter.ai.chat(prompt, media, { model });
  else out = await puter.ai.chat(prompt, { model });
  if (typeof out === "string") return out.trim();
  const text = out?.message?.content ?? out?.text ?? out?.choices?.[0]?.message?.content;
  if (Array.isArray(text)) return text.map((part) => part?.text || "").join("").trim();
  if (text) return String(text).trim();
  return JSON.stringify(out).slice(0, 2000);
}

async function askGemini(prompt, images, key) {
  const parts = [{ text: prompt }];
  for (const image of images) {
    const match = String(image.dataUrl).match(/^data:(image\/[a-z0-9.+-]+);base64,(.*)$/i);
    if (!match) continue;
    parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
  }
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key.trim() },
      body: JSON.stringify({ contents: [{ parts }] }),
      signal: AbortSignal.timeout(60000),
    },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data?.error?.message || "Gemini request failed (" + response.status + ").");
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("");
  if (!text) throw new Error("Gemini returned an empty reply.");
  return text;
}

export default function AI() {
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("auto");
  const [geminiKey, setGeminiKey] = useState(() => {
    try {
      return localStorage.getItem(KEY_STORE) || "";
    } catch {
      return "";
    }
  });
  const listRef = useRef();
  const fileRef = useRef();

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, busy]);

  function saveGeminiKey(value) {
    setGeminiKey(value);
    try {
      localStorage.setItem(KEY_STORE, value);
    } catch {}
  }

  function addFiles(files) {
    const list = Array.from(files || []).filter((file) => /^image\//.test(file.type));
    if (!list.length) return;
    setError("");
    for (const file of list.slice(0, Math.max(0, 4 - images.length))) {
      if (file.size > 4_500_000) {
        setError(file.name + " is too large (max 4.5 MB).");
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setImages((old) =>
          old.length >= 4
            ? old
            : [...old, { id: Date.now() + Math.random(), name: file.name, dataUrl: String(reader.result) }],
        );
      };
      reader.readAsDataURL(file);
    }
  }

  async function send(event) {
    event?.preventDefault();
    const text = prompt.trim();
    if (!text && !images.length) return;
    if (busy) return;
    const attached = images;
    const question = text || "Describe these images in detail.";
    setMessages((old) => [
      ...old,
      { role: "user", text: question, images: attached.map((image) => image.dataUrl) },
    ]);
    setPrompt("");
    setImages([]);
    setError("");
    setBusy(true);
    try {
      let answer = "";
      let used = "";
      const canGemini = !!(geminiKey.trim() && (provider === "gemini" || provider === "auto"));
      if (provider === "gemini" && !geminiKey.trim())
        throw new Error("Add a free Gemini API key below, or switch to Auto / Free.");
      if (provider === "pollinations" && attached.length)
        throw new Error("Free Pollinations is text-only. Use Auto or Puter for image uploads.");
      const errors = [];
      if (provider === "puter" || (provider === "auto" && attached.length)) {
        try {
          answer = await askPuter(question, attached);
          used = "Puter AI (free)";
        } catch (err) {
          errors.push("Puter: " + (err?.message || err));
        }
      }
      if (!answer && (provider === "pollinations" || (provider === "auto" && !attached.length))) {
        try {
          answer = await askPollinations(question);
          used = "Pollinations AI (free)";
        } catch (err) {
          errors.push("Pollinations: " + (err?.message || err));
        }
      }
      if (!answer && canGemini) {
        try {
          answer = await askGemini(question, attached, geminiKey);
          used = "Gemini";
        } catch (err) {
          errors.push("Gemini: " + (err?.message || err));
        }
      }
      if (!answer && provider === "auto" && attached.length && !canGemini) {
        try {
          answer = await askPuter(question, []);
          used = "Puter AI (text, images unavailable)";
        } catch {}
      }
      if (!answer) throw new Error(errors.join(" · ") || "All AI providers are unavailable right now.");
      setMessages((old) => [...old, { role: "assistant", text: answer, provider: used }]);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="ai-page">
      <div class="ai-head">
        <div>
          <b>AI Assistant</b>
          <small>Free chat with image uploads — no API key needed (Puter may ask for a free sign-in on first use).</small>
        </div>
        <div class="row wrap">
          <select aria-label="AI provider" value={provider} onChange={(event) => setProvider(event.currentTarget.value)}>
            <option value="auto">Auto (free)</option>
            <option value="puter">Puter AI (free · images)</option>
            <option value="pollinations">Pollinations (free · text)</option>
            <option value="gemini">Gemini key</option>
          </select>
          <button type="button" onClick={() => external("https://duckduckgo.com/?q=DuckDuckGo+AI+Chat&ia=chat&duckai=1")}>
            Open free web AI ↗
          </button>
        </div>
      </div>

      <div class="ai-messages" ref={listRef} role="log" aria-live="polite">
        {!messages.length && (
          <div class="ai-welcome">
            <span class="ai-icon"><I n="Bot" size={30} /></span>
            <h3>Ask anything or upload an image</h3>
            <p>Type a question, attach up to 4 pictures, and get an answer. Free providers are used automatically.</p>
          </div>
        )}
        {messages.map((message, index) => (
          <div class={"ai-msg " + message.role} key={index}>
            <div class="ai-msg-role">{message.role === "user" ? "You" : message.provider || "AI"}</div>
            {message.images?.length > 0 && (
              <div class="ai-msg-images">
                {message.images.map((src, i) => <img key={i} src={src} alt="Uploaded attachment" />)}
              </div>
            )}
            <div class="ai-msg-text">{message.text}</div>
          </div>
        ))}
        {busy && <div class="ai-msg assistant"><div class="ai-msg-role">AI</div><div class="ai-msg-text ai-thinking">Thinking…</div></div>}
      </div>

      {error && <p class="ai-error" role="alert">{error}</p>}

      <form class="ai-composer" onSubmit={send}>
        {images.length > 0 && (
          <div class="ai-attachments">
            {images.map((image) => (
              <div class="ai-attachment" key={image.id}>
                <img src={image.dataUrl} alt={image.name} />
                <button
                  type="button"
                  aria-label={"Remove " + image.name}
                  onClick={() => setImages((old) => old.filter((item) => item.id !== image.id))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <div class="ai-input-row">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            aria-label="Upload images"
            style="display:none"
            onChange={(event) => {
              addFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
          <button type="button" class="ai-attach" aria-label="Attach images" title="Upload images" onClick={() => fileRef.current?.click()}>
            <I n="Plus" size={18} /> Image
          </button>
          <textarea
            aria-label="Ask AI"
            rows="1"
            placeholder="Ask anything… (Shift+Enter for a new line)"
            value={prompt}
            onInput={(event) => setPrompt(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send(event);
              }
            }}
          />
          <button type="submit" class="primary" disabled={busy || (!prompt.trim() && !images.length)}>
            {busy ? "…" : "Send"}
          </button>
        </div>
        <div class="ai-foot">
          <label>
            Optional free Gemini key
            <input
              type="password"
              aria-label="Optional Gemini API key"
              value={geminiKey}
              onInput={(event) => saveGeminiKey(event.currentTarget.value)}
              placeholder="Leave blank to use free providers"
            />
          </label>
          <small>Uploads are compressed to PNG/JPG/WEBP/GIF under 4.5 MB; temporary image links expire after 1 hour.</small>
        </div>
      </form>
    </div>
  );
}
