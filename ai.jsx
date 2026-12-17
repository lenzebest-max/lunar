import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { I, external } from "./main";

const KEY_STORE = "lunar.ai.gemini";
const CHATS_STORE = "lunar.ai.chats.v1";
let puterPromise = null;

const SUGGESTIONS = [
  { title: "Explain a topic", text: "Explain photosynthesis in simple terms with an example." },
  { title: "Describe an image", text: "Describe this image in detail and point out anything important." },
  { title: "Help with homework", text: "Help me understand this math problem step by step: " },
  { title: "Write study notes", text: "Make short, clear study notes about plate tectonics with key terms." },
];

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

function completionText(data) {
  let text = data?.choices?.[0]?.message?.content;
  if (Array.isArray(text)) text = text.map((part) => part?.text || part?.content || "").join("");
  return text ? String(text).trim() : "";
}

async function directFreeAI(url, model, prompt, imageUrls) {
  const content = imageUrls.length
    ? [
        { type: "text", text: prompt },
        ...imageUrls.map((src) => ({ type: "image_url", image_url: { url: src } })),
      ]
    : prompt;
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data?.error?.message || data?.error || "Free AI is busy (" + response.status + ").");
  const text = completionText(data);
  if (!text) throw new Error("Free AI returned an empty reply.");
  return text;
}

async function askFreeAI(prompt, images) {
  const imageUrls = [];
  for (const image of images) imageUrls.push(await uploadImage(image.dataUrl));
  let lastError = null;
  try {
    const response = await fetch(apiOrigin() + "/api/ai/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, imageUrls }),
      signal: AbortSignal.timeout(60000),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.text) return { text: data.text, provider: data.provider || "Free AI" };
    lastError = new Error(data.error || "Free AI is unavailable (" + response.status + ").");
  } catch (error) {
    lastError = error;
  }
  for (const [url, model, name] of [
    ["https://api.apiaifree.com/v1/chat/completions", "free-ai", "Free AI"],
    ["https://api.apillmfree.com/v1/chat/completions", "free-ai", "Free AI 2"],
  ]) {
    try {
      return { text: await directFreeAI(url, model, prompt, imageUrls), provider: name };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Free AI is unavailable right now.");
}

async function askPollinations(prompt) {
  let lastError = null;
  try {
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
    if (response.ok) {
      const text = data.choices?.[0]?.message?.content;
      if (text) return String(text);
    }
    lastError = new Error(
      data?.error?.message || "Pollinations AI is busy (" + response.status + ").",
    );
  } catch (error) {
    lastError = error;
  }
  // Simple GET endpoint is sometimes more reliable than the chat wrapper.
  try {
    const response = await fetch("https://text.pollinations.ai/" + encodeURIComponent(prompt), {
      signal: AbortSignal.timeout(45000),
    });
    const text = (await response.text()).trim();
    if (response.ok && text) return text;
  } catch (error) {
    lastError = error;
  }
  throw lastError instanceof Error ? lastError : new Error("Pollinations AI is unavailable.");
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

function newChat() {
  return {
    id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: "New chat",
    createdAt: Date.now(),
    messages: [],
  };
}

function loadChatStore() {
  try {
    const data = JSON.parse(localStorage.getItem(CHATS_STORE) || "null");
    if (data && Array.isArray(data.chats) && data.chats.length) {
      const chats = data.chats
        .filter((chat) => chat && chat.id && Array.isArray(chat.messages))
        .slice(0, 30);
      if (chats.length)
        return {
          chats,
          activeId: chats.some((chat) => chat.id === data.activeId) ? data.activeId : chats[0].id,
        };
    }
  } catch {}
  const chat = newChat();
  return { chats: [chat], activeId: chat.id };
}

function persistChats(store) {
  try {
    localStorage.setItem(CHATS_STORE, JSON.stringify(store));
  } catch {
    try {
      const slim = {
        ...store,
        chats: store.chats.map((chat) => ({
          ...chat,
          messages: chat.messages.map((message) => ({ ...message, images: undefined })),
        })),
      };
      localStorage.setItem(CHATS_STORE, JSON.stringify(slim));
    } catch {}
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderMarkdown(text) {
  let source = escapeHtml(text || "");
  const blocks = [];
  source = source.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    blocks.push(
      '<pre class="ai-code"><code>' + code.replace(/^\n|\n$/g, "") + "</code></pre>",
    );
    return "\u0000BLOCK" + (blocks.length - 1) + "\u0000";
  });
  source = source
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|\s)\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/^### (.+)$/gm, "<h4>$1</h4>")
    .replace(/^## (.+)$/gm, "<h3>$1</h3>")
    .replace(/^# (.+)$/gm, "<h3>$1</h3>")
    .replace(/^&gt; (.+)$/gm, "<blockquote>$1</blockquote>")
    .replace(/^\s*[-*] (.+)$/gm, "<li>$1</li>")
    .replace(/(<li>[\s\S]*?<\/li>)/g, "<ul>$1</ul>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\n/g, "<br>");
  source = source.replace(/\u0000BLOCK(\d+)\u0000/g, (_, index) => blocks[Number(index)] || "");
  return source;
}

function initialsLabel(provider) {
  if (!provider) return "Bri";
  if (/puter/i.test(provider)) return "P";
  if (/pollinations/i.test(provider)) return "P";
  if (/gemini/i.test(provider)) return "G";
  return "Bri";
}

export default function AI() {
  const [store, setStore] = useState(loadChatStore);
  const [prompt, setPrompt] = useState("");
  const [images, setImages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState("auto");
  const [sideOpen, setSideOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(-1);
  const [geminiKey, setGeminiKey] = useState(() => {
    try {
      return localStorage.getItem(KEY_STORE) || "";
    } catch {
      return "";
    }
  });
  const listRef = useRef();
  const fileRef = useRef();
  const textRef = useRef();
  const chats = store.chats;
  const active = chats.find((chat) => chat.id === store.activeId) || chats[0];
  const messages = active?.messages || [];

  useEffect(() => {
    persistChats(store);
  }, [store]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, busy, active?.id]);

  useEffect(() => {
    if (textRef.current) {
      textRef.current.style.height = "auto";
      textRef.current.style.height = Math.min(150, textRef.current.scrollHeight) + "px";
    }
  }, [prompt]);

  function saveGeminiKey(value) {
    setGeminiKey(value);
    try {
      localStorage.setItem(KEY_STORE, value);
    } catch {}
  }

  function updateActive(change) {
    setStore((old) => ({
      ...old,
      chats: old.chats.map((chat) =>
        chat.id === old.activeId ? { ...chat, ...change(chat), updatedAt: Date.now() } : chat,
      ),
    }));
  }

  function setMessages(change) {
    updateActive((chat) => ({
      messages: typeof change === "function" ? change(chat.messages || []) : change,
    }));
  }

  function startNewChat() {
    const chat = newChat();
    setStore((old) => ({ chats: [chat, ...old.chats].slice(0, 30), activeId: chat.id }));
    setPrompt("");
    setImages([]);
    setError("");
    setSideOpen(false);
    setTimeout(() => textRef.current?.focus(), 30);
  }

  function selectChat(id) {
    setStore((old) => ({ ...old, activeId: id }));
    setError("");
    setImages([]);
    setSideOpen(false);
  }

  function deleteChat(id) {
    setStore((old) => {
      const rest = old.chats.filter((chat) => chat.id !== id);
      if (!rest.length) {
        const chat = newChat();
        return { chats: [chat], activeId: chat.id };
      }
      return {
        chats: rest,
        activeId: old.activeId === id ? rest[0].id : old.activeId,
      };
    });
  }

  function addFiles(files) {
    const list = Array.from(files || []).filter((file) => /^image\//.test(file.type));
    if (!list.length) return;
    setError("");
    const room = Math.max(0, 4 - images.length);
    for (const file of list.slice(0, room)) {
      if (file.size > 4_500_000) {
        setError(file.name + " is too large (max 4.5 MB).");
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setImages((old) =>
          old.length >= 4
            ? old
            : [
                ...old,
                {
                  id: Date.now() + Math.random(),
                  name: file.name || "image.png",
                  size: file.size,
                  dataUrl: String(reader.result),
                },
              ],
        );
      };
      reader.readAsDataURL(file);
    }
  }

  async function runPrompt(question, attached) {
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
      if (provider === "auto" || provider === "free") {
        try {
          const result = await askFreeAI(question, attached);
          answer = result.text;
          used = result.provider;
        } catch (err) {
          errors.push("Free AI: " + (err?.message || err));
        }
      }
      if (!answer && provider === "puter") {
        try {
          answer = await askPuter(question, attached);
          used = "Puter AI";
        } catch (err) {
          errors.push("Puter: " + (err?.message || err));
        }
      }
      if (!answer && provider === "pollinations") {
        try {
          answer = await askPollinations(question);
          used = "Pollinations AI";
        } catch (err) {
          errors.push("Pollinations: " + (err?.message || err));
        }
      }
      if (!answer && provider === "auto" && attached.length) {
        try {
          answer = await askPuter(question, attached);
          used = "Puter AI";
        } catch (err) {
          errors.push("Puter: " + (err?.message || err));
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
      if (!answer && provider === "auto" && !canGemini) {
        try {
          answer = await askPuter(question, []);
          used = attached.length ? "Puter AI (text only)" : "Puter AI";
        } catch (err) {
          errors.push("Puter: " + (err?.message || err));
        }
      }
      if (!answer) throw new Error(errors.join(" Â· ") || "All AI providers are unavailable right now.");
      setMessages((old) => [
        ...old,
        { role: "assistant", text: answer, provider: used, time: Date.now() },
      ]);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setBusy(false);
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
      {
        role: "user",
        text: question,
        images: attached.map((image) => image.dataUrl),
        imageNames: attached.map((image) => image.name),
        time: Date.now(),
      },
    ]);
    updateActive((chat) => ({
      title:
        (chat.title && chat.title !== "New chat" ? chat.title : question).slice(0, 44) +
        (question.length > 44 ? "â€¦" : ""),
    }));
    setPrompt("");
    setImages([]);
    await runPrompt(question, attached);
  }

  async function regenerate() {
    if (busy) return;
    let lastUserIndex = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex === -1) return;
    const user = messages[lastUserIndex];
    const attached = (user.images || []).map((dataUrl, index) => ({
      id: index,
      name: user.imageNames?.[index] || "image.png",
      dataUrl,
    }));
    setMessages((old) => old.slice(0, lastUserIndex + 1));
    await runPrompt(user.text, attached);
  }

  async function copyMessage(text, index) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      setTimeout(() => setCopied((old) => (old === index ? -1 : old)), 1600);
    } catch {}
  }

  const providerLabel =
    provider === "puter"
      ? "Puter Â· free images"
      : provider === "pollinations"
        ? "Pollinations Â· free text"
        : provider === "gemini"
          ? "Gemini key"
          : "Auto Â· free";

  return (
    <div class={"ai-page ai-v2" + (sideOpen ? " ai-side-open" : "")}>
      <div class="ai-side" aria-label="AI chats">
        <button type="button" class="ai-new-chat" onClick={startNewChat}>
          <I n="Plus" size={17} /> New chat
        </button>
        <div class="ai-chat-list">
          {chats.map((chat) => (
            <div class={"ai-chat-item" + (chat.id === active?.id ? " active" : "")} key={chat.id}>
              <button type="button" onClick={() => selectChat(chat.id)} title={chat.title}>
                <I n="MessageCircle" size={15} />
                <span>{chat.title || "New chat"}</span>
              </button>
              <button
                type="button"
                class="ai-chat-del"
                aria-label={"Delete chat " + (chat.title || "New chat")}
                title="Delete chat"
                onClick={() => deleteChat(chat.id)}
              >
                Ã—
              </button>
            </div>
          ))}
        </div>
        <div class="ai-side-foot">
          <span class="ai-free-pill">Free Â· no key needed</span>
          <button type="button" onClick={() => external("https://duckduckgo.com/?q=DuckDuckGo+AI+Chat&ia=chat&duckai=1")}>
            Open web chat â†—
          </button>
        </div>
      </div>

      <div class="ai-main">
        <div class="ai-head">
          <button
            type="button"
            class="ai-menu-btn"
            aria-label="Toggle chat list"
            onClick={() => setSideOpen(!sideOpen)}
          >
            <I n="Menu" size={18} />
          </button>
          <div class="ai-head-title">
            <span class="ai-avatar-badge">
              <I n="AI" size={20} />
            </span>
            <div>
              <b>Bri</b>
              <small>{providerLabel} Â· image uploads supported</small>
            </div>
          </div>
          <div class="ai-head-actions">
            <label class="ai-provider-wrap">
              <span>Provider</span>
              <select
                aria-label="AI provider"
                value={provider}
                onChange={(event) => setProvider(event.currentTarget.value)}
              >
                <option value="auto">Auto Â· Free</option>
                <option value="puter">Puter AI Â· Free images</option>
                <option value="pollinations">Pollinations Â· Free text</option>
                <option value="gemini">Gemini key</option>
              </select>
            </label>
            <button type="button" class="ai-head-new" onClick={startNewChat} title="New chat">
              <I n="Plus" size={17} />
            </button>
          </div>
        </div>

        <div class="ai-messages" ref={listRef} role="log" aria-live="polite">
          {!messages.length && (
            <div class="ai-welcome">
              <span class="ai-welcome-icon">
                <I n="AI" size={32} />
              </span>
              <h2>How can I help you today?</h2>
              <p>Ask Bri anything, brainstorm ideas, study, or upload an image.</p>
              <div class="ai-suggestions">
                {SUGGESTIONS.map((item) => (
                  <button
                    type="button"
                    key={item.title}
                    onClick={() => {
                      setPrompt(item.text);
                      textRef.current?.focus();
                    }}
                  >
                    <b>{item.title}</b>
                    <span>{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message, index) => (
            <article class={"ai-msg " + message.role} key={index}>
              <div class="ai-msg-avatar" aria-hidden="true">
                {message.role === "user" ? "You" : initialsLabel(message.provider)}
              </div>
              <div class="ai-msg-body">
                <div class="ai-msg-meta">
                  <b>{message.role === "user" ? "You" : message.provider || "Bri"}</b>
                  {message.role === "assistant" && <span class="ai-msg-badge">Bri</span>}
                </div>
                {message.images?.length > 0 && (
                  <div class="ai-msg-images">
                    {message.images.map((src, i) => (
                      <a key={i} href={src} target="_blank" rel="noopener noreferrer">
                        <img src={src} alt={message.imageNames?.[i] || "Uploaded attachment"} />
                      </a>
                    ))}
                  </div>
                )}
                {message.role === "assistant" ? (
                  <div
                    class="ai-msg-text ai-markdown"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(message.text) }}
                  />
                ) : (
                  <div class="ai-msg-text">{message.text}</div>
                )}
                {message.role === "assistant" && (
                  <div class="ai-msg-actions">
                    <button type="button" onClick={() => copyMessage(message.text, index)}>
                      {copied === index ? "Copied!" : "Copy"}
                    </button>
                    {index === messages.length - 1 && (
                      <button type="button" onClick={regenerate} disabled={busy}>
                        Regenerate
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
          {busy && (
            <article class="ai-msg assistant">
              <div class="ai-msg-avatar" aria-hidden="true">B</div>
              <div class="ai-msg-body">
                <div class="ai-msg-meta">
                  <b>Bri</b>
                  <span class="ai-msg-badge">Bri</span>
                </div>
                <div class="ai-msg-text ai-thinking">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            </article>
          )}
        </div>

        {error && <p class="ai-error" role="alert">{error}</p>}

        <form
          class={"ai-composer" + (dragging ? " dragging" : "")}
          onSubmit={send}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            addFiles(event.dataTransfer.files);
          }}
        >
          {images.length > 0 && (
            <div class="ai-attachments">
              {images.map((image) => (
                <div class="ai-attachment" key={image.id}>
                  <img src={image.dataUrl} alt={image.name} />
                  <span>{image.name}</span>
                  <button
                    type="button"
                    aria-label={"Remove " + image.name}
                    onClick={() => setImages((old) => old.filter((item) => item.id !== image.id))}
                  >
                    Ã—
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
            <button
              type="button"
              class="ai-attach"
              aria-label="Attach images"
              title="Upload images (or paste / drag & drop)"
              onClick={() => fileRef.current?.click()}
            >
              <I n="Plus" size={18} />
              <span>Image</span>
            </button>
            <textarea
              ref={textRef}
              aria-label="Ask AI"
              rows="1"
              placeholder="Message Bri…"
              value={prompt}
              onInput={(event) => setPrompt(event.currentTarget.value)}
              onPaste={(event) => {
                const files = Array.from(event.clipboardData?.files || []).filter((file) =>
                  /^image\//.test(file.type),
                );
                if (files.length) {
                  event.preventDefault();
                  addFiles(files);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send(event);
                }
              }}
            />
            <button
              type="submit"
              class="ai-send"
              aria-label="Send message"
              disabled={busy || (!prompt.trim() && !images.length)}
            >
              {busy ? <span class="ai-spinner" /> : <I n="Send" size={18} />}
            </button>
          </div>
          <div class="ai-foot">
            <label class="ai-key">
              <span>Optional Gemini key</span>
              <input
                type="password"
                aria-label="Optional Gemini API key"
                value={geminiKey}
                onInput={(event) => saveGeminiKey(event.currentTarget.value)}
                placeholder="Leave blank for free providers"
              />
            </label>
            <small>
              {dragging
                ? "Drop images to attach"
                : "Paste or drag images here Â· PNG/JPG/WEBP/GIF under 4.5 MB Â· temp links expire in 1h"}
            </small>
          </div>
        </form>
      </div>
    </div>
  );
}

