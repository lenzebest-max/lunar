import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { I } from "./main";

const STORE = "lunar.chat.v1";
const COLORS = ["#5865f2", "#3ba55c", "#8a5200", "#ed4245", "#eb459e", "#00a8fc", "#7040b8"];
const AUTHOR_COLORS = ["#c9cdfb", "#57f287", "#faa61a", "#ff8080", "#ff8fe0", "#5fd0ff", "#d0a6ff"];
const EMOJI = ["😀", "😂", "🥹", "😎", "🥳", "🤖", "🌙", "✨", "🔥", "❤️", "👍", "👀", "💀", "🎉", "🎮", "🎄", "🎁", "⛄", "🍕", "☕"];
const REACTIONS = ["👍", "🔥", "😂", "❤️"];
const CHANNELS = [
  {
    id: "announcements",
    name: "announcements",
    category: "Information",
    topic: "LUNAR news, new features and relay status",
    locked: true,
  },
  {
    id: "forums",
    name: "forums",
    category: "Information",
    topic: "Long-form ideas, guides and walkthroughs",
  },
  {
    id: "general",
    name: "general",
    category: "Community",
    topic: "Hang out and talk about anything",
  },
  {
    id: "games",
    name: "games",
    category: "Community",
    topic: "Share games, scores and lobbies",
  },
  {
    id: "design",
    name: "design",
    category: "Creative",
    topic: "Themes, winter art and UI ideas",
  },
  {
    id: "music",
    name: "music",
    category: "Creative",
    topic: "Now playing, playlists and live radio",
  },
  {
    id: "proxies",
    name: "proxies",
    category: "Help & Tech",
    topic: "Free relays, status and troubleshooting",
  },
  {
    id: "help",
    name: "help",
    category: "Help & Tech",
    topic: "Ask questions about LUNAR",
  },
];
const CATEGORIES = ["Information", "Community", "Creative", "Help & Tech"];
const PRESENCE = [
  { name: "Luna", role: "Owner", status: "online", bot: true },
  { name: "Orbit", role: "Moderator", status: "online" },
  { name: "Nova", role: "Relay ops", status: "idle" },
  { name: "Echo", role: "Artist", status: "dnd" },
];

function seedMessages() {
  const now = Date.now();
  return {
    general: [
      {
        id: "seed-1",
        author: "Luna",
        color: COLORS[0],
        text: "Welcome to **LUNAR Chat**! Messages sync across open LUNAR tabs. Try `**bold**`, `*italic*`, `code`, @mentions and reactions.",
        time: now - 1000 * 60 * 14,
      },
      {
        id: "seed-2",
        author: "Orbit",
        color: COLORS[1],
        text: "Tip: press **Ctrl+K** to jump anywhere. Try typing `snow` or `santa` on the home page for winter easter eggs. ❄️",
        time: now - 1000 * 60 * 9,
      },
    ],
    games: [
      {
        id: "seed-3",
        author: "Luna",
        color: COLORS[0],
        text: "Over 1,500 games live in the library. Use **Play embedded** or open them in an `about:blank` tab. 🎮",
        time: now - 1000 * 60 * 22,
      },
    ],
    music: [
      {
        id: "seed-6",
        author: "Nova",
        color: COLORS[3],
        text: "Open **Movies & Music** for free films, live concerts and radio — no Spotify or Apple account needed. 🎧",
        time: now - 1000 * 60 * 31,
      },
    ],
    proxies: [
      {
        id: "seed-4",
        author: "Luna",
        color: COLORS[0],
        text: "Proxy Forge is 100% free. Press **Generate 12 working proxies** to get verified links on 12 `geography-notes.top` hosts.",
        time: now - 1000 * 60 * 18,
      },
    ],
    help: [
      {
        id: "seed-5",
        author: "Luna",
        color: COLORS[0],
        text: "Need a hand? Ask here. Tip: **Escape** goes home and **Ctrl+K** opens navigation.",
        time: now - 1000 * 60 * 30,
      },
    ],
  };
}

function readStore() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE) || "null");
    if (data && data.messages && typeof data.messages === "object")
      return { name: String(data.name || ""), messages: data.messages };
  } catch {}
  return { name: "", messages: seedMessages() };
}

function writeStore(data) {
  try {
    localStorage.setItem(STORE, JSON.stringify(data));
  } catch {}
}

function nameHash(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 31) + name.charCodeAt(i)) >>> 0;
  return hash;
}
const avatarColor = (name) => COLORS[nameHash(name) % COLORS.length];
const authorColor = (name) => AUTHOR_COLORS[nameHash(name) % AUTHOR_COLORS.length];
function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return parts.map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "L";
}
function formatTime(time) {
  try {
    return new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}
function dayLabel(time) {
  const date = new Date(time), today = new Date();
  if (date.toDateString() === today.toDateString()) return "Today";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function formatMessage(text) {
  let html = escapeHtml(text);
  html = html.replace(/```([\s\S]*?)```/g, (_, code) => `<pre class="chat-codeblock">${code.trim()}</pre>`);
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  html = html.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  html = html.replace(/(https?:\/\/[^\s<]+)/g, (url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);
  html = html.replace(/@([A-Za-z0-9_-]{2,24})/g, '<span class="chat-mention">@$1</span>');
  return html;
}

export default function Chat() {
  const [data, setData] = useState(readStore);
  const [channel, setChannel] = useState("general");
  const [text, setText] = useState("");
  const [emoji, setEmoji] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [membersOpen, setMembersOpen] = useState(true);
  const [query, setQuery] = useState("");
  const listRef = useRef();
  const textRef = useRef();
  const bus = useRef(null);
  const name = data.name || "Lunar Guest";

  function commit(next) {
    setData(next);
    writeStore(next);
    try {
      bus.current?.postMessage({ type: "chat", data: next });
    } catch {}
  }

  function updateName(value) {
    const clean = String(value || "").trim().slice(0, 32);
    if (!clean || clean === data.name) return;
    commit({ ...data, name: clean });
  }
  function askName() {
    const next = window.prompt("Display name", name);
    if (next != null) updateName(next);
  }

  useEffect(() => {
    try {
      bus.current = new BroadcastChannel("lunar-chat");
      bus.current.onmessage = (event) => {
        if (event.data?.type === "chat" && event.data.data?.messages) setData(event.data.data);
      };
    } catch {}
    function onStorage(event) {
      if (event.key === STORE) setData(readStore());
    }
    addEventListener("storage", onStorage);
    return () => {
      removeEventListener("storage", onStorage);
      try {
        bus.current?.close();
      } catch {}
    };
  }, []);

  const active = CHANNELS.find((item) => item.id === channel) || CHANNELS[0];
  const messages = Array.isArray(data.messages[active.id]) ? data.messages[active.id] : [];
  const visibleMessages = query.trim()
    ? messages.filter((m) => (m.author + " " + m.text).toLowerCase().includes(query.trim().toLowerCase()))
    : messages;
  const onlineMembers = [
    { name, role: "You", status: "online", self: true },
    ...PRESENCE,
  ];

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [channel, data.messages, membersOpen]);

  function send(event) {
    event?.preventDefault();
    const value = text.trim();
    if (!value) return;
    const message = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      author: name,
      color: avatarColor(name),
      text: value.slice(0, 2000),
      time: Date.now(),
      ...(replyTo
        ? { replyTo: { id: replyTo.id, author: replyTo.author, text: String(replyTo.text || "").slice(0, 90) } }
        : {}),
    };
    commit({
      ...data,
      messages: { ...data.messages, [active.id]: [...messages, message] },
    });
    setText("");
    setEmoji(false);
    setReplyTo(null);
  }

  function patchMessage(messageId, change) {
    commit({
      ...data,
      messages: {
        ...data.messages,
        [active.id]: messages.map((m) => (m.id === messageId ? { ...m, ...change(m) } : m)),
      },
    });
  }

  function toggleReaction(message, emojiChar) {
    const current = message.reactions?.[emojiChar] || [];
    const has = current.includes(name);
    const nextAudience = has ? current.filter((person) => person !== name) : [...current, name];
    patchMessage(message.id, (m) => {
      const reactions = { ...(m.reactions || {}) };
      if (nextAudience.length) reactions[emojiChar] = nextAudience;
      else delete reactions[emojiChar];
      return { reactions };
    });
  }

  function removeMessage(messageId) {
    commit({
      ...data,
      messages: { ...data.messages, [active.id]: messages.filter((m) => m.id !== messageId) },
    });
  }

  function insertEmoji(value) {
    setText((old) => old + value);
    setEmoji(false);
    textRef.current?.focus();
  }

  function mention(memberName) {
    setText((old) => (old ? old + " " : "") + "@" + memberName + " ");
    textRef.current?.focus();
  }

  return (
    <div class={"chat-shell" + (membersOpen ? "" : " members-hidden")}>
      <div class="chat-servers" aria-label="Servers">
        <button
          type="button"
          class="chat-server active"
          title="LUNAR Hub"
          aria-label="LUNAR Hub"
          onClick={() => setChannel("general")}
        >
          <I n="Chat" size={22} />
        </button>
        <span class="chat-server-sep" />
        {PRESENCE.slice(0, 3).map((member, index) => (
          <button
            type="button"
            class="chat-server"
            title={member.name + "'s study group"}
            onClick={() => setChannel(index === 0 ? "general" : index === 1 ? "games" : "music")}
          >
            <i>{member.name[0]}</i>
            <span class="presence-dot online" />
          </button>
        ))}
        <button
          type="button"
          class="chat-server add"
          title="Add a server (decorative)"
          onClick={() => window.alert("LUNAR Hub is local. Open a second tab to chat live across tabs.")}
        >
          <I n="Plus" size={18} />
        </button>
      </div>

      <div class="chat-sidebar">
        <button type="button" class="chat-server-head" onClick={() => setChannel("general")}>
          <div>
            <b>LUNAR Hub</b>
            <small>Community · local &amp; synced tabs</small>
          </div>
          <I n="ChevronDown" size={16} />
        </button>
        <div class="chat-channel-scroll">
          <div class="chat-channels">
            {CATEGORIES.map((category) => (
              <Fragment key={category}>
                <div class="chat-category">
                  <span>
                    <I n="ChevronDown" size={11} /> {category}
                  </span>
                </div>
                {CHANNELS.filter((item) => item.category === category).map((item) => (
                  <button
                    type="button"
                    class={(active.id === item.id ? "active" : "") + (item.locked ? " locked" : "")}
                    aria-current={active.id === item.id ? "page" : undefined}
                    onClick={() => setChannel(item.id)}
                  >
                    <I n={item.locked ? "LockKeyhole" : "Hash"} size={16} />
                    <span>{item.name}</span>
                    {item.id === "general" && <em class="chat-unread">2</em>}
                  </button>
                ))}
              </Fragment>
            ))}
          </div>
        </div>
        <div class="chat-user">
          <span class="chat-avatar" style={{ background: avatarColor(name) }}>
            {initials(name)}
          </span>
          <div class="chat-user-text">
            <b>{name}</b>
            <small>
              <span class="presence-dot online" /> Online
            </small>
          </div>
          <button type="button" title="Change display name" aria-label="Change display name" onClick={askName}>
            <I n="Settings" size={16} />
          </button>
        </div>
      </div>

      <div class="chat-main">
        <div class="chat-head">
          <I n={active.locked ? "LockKeyhole" : "Hash"} size={21} />
          <div class="chat-head-text">
            <b>{active.name}</b>
            <small>{active.topic}</small>
          </div>
          <form class="chat-search" onSubmit={(event) => event.preventDefault()}>
            <input
              type="search"
              aria-label="Search messages"
              placeholder="Search"
              value={query}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </form>
          <button
            type="button"
            class="chat-head-btn"
            title="Toggle member list"
            onClick={() => setMembersOpen(!membersOpen)}
          >
            <I n="Users" size={19} />
          </button>
          <select
            class="chat-mobile-channels"
            aria-label="Channel"
            value={active.id}
            onChange={(event) => setChannel(event.target.value)}
          >
            {CHANNELS.map((item) => (
              <option value={item.id}>#{item.name}</option>
            ))}
          </select>
          <button type="button" class="chat-name-btn" title="Change display name" aria-label="Change display name" onClick={askName}>
            {name}
          </button>
        </div>

        <div class="chat-messages" ref={listRef} role="log" aria-live="polite">
          <div class="chat-welcome">
            <span class="chat-welcome-icon">
              <I n={active.locked ? "LockKeyhole" : "Hash"} size={30} />
            </span>
            <h3>Welcome to #{active.name}!</h3>
            <p>
              This is the start of the #{active.name} channel. {active.topic}. Messages sync live across open LUNAR
              tabs.
            </p>
          </div>
          {visibleMessages.map((message, index) => {
            const previous = visibleMessages[index - 1];
            const grouped =
              previous &&
              !query.trim() &&
              previous.author === message.author &&
              message.time - previous.time < 5 * 60 * 1000 &&
              dayLabel(previous.time) === dayLabel(message.time) &&
              !message.replyTo;
            const newDay = !previous || dayLabel(previous.time) !== dayLabel(message.time);
            const reactions = Object.entries(message.reactions || {});
            return (
              <Fragment key={message.id || index}>
                {newDay && (
                  <div class="chat-day">
                    <span>{dayLabel(message.time)}</span>
                  </div>
                )}
                <div class={"chat-msg " + (grouped ? "grouped" : "")}>
                  {!grouped ? (
                    <span class="chat-avatar" style={{ background: message.color || avatarColor(message.author) }}>
                      {initials(message.author)}
                    </span>
                  ) : (
                    <span class="chat-msg-time">{formatTime(message.time)}</span>
                  )}
                  <div class="chat-body">
                    {!grouped && (
                      <div class="chat-line">
                        <b style={{ color: authorColor(message.author) }}>{message.author}</b>
                        {message.author === "Luna" && <span class="chat-role-bot">BOT</span>}
                        <small>{formatTime(message.time)}</small>
                      </div>
                    )}
                    {message.replyTo && (
                      <div class="chat-reply-preview">
                        <span class="chat-reply-line" />
                        <b>{message.replyTo.author}</b>
                        <span>{String(message.replyTo.text || "").slice(0, 80)}</span>
                      </div>
                    )}
                    <div
                      class="chat-text"
                      dangerouslySetInnerHTML={{ __html: formatMessage(message.text) }}
                    />
                    {reactions.length > 0 && (
                      <div class="chat-reactions">
                        {reactions.map(([emojiChar, audience]) => (
                          <button
                            type="button"
                            class={"chat-reaction" + (audience.includes(name) ? " mine" : "")}
                            title={audience.join(", ")}
                            onClick={() => toggleReaction(message, emojiChar)}
                          >
                            {emojiChar} <span>{audience.length}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div class="chat-actions" role="group" aria-label={"Actions for message from " + message.author}>
                    {REACTIONS.map((emojiChar) => (
                      <button
                        type="button"
                        title={"React " + emojiChar}
                        onClick={() => toggleReaction(message, emojiChar)}
                      >
                        {emojiChar}
                      </button>
                    ))}
                    <button
                      type="button"
                      title="Reply"
                      onClick={() => {
                        setReplyTo(message);
                        textRef.current?.focus();
                      }}
                    >
                      ↩
                    </button>
                    {message.author === name && (
                      <button type="button" title="Delete message" onClick={() => removeMessage(message.id)}>
                        🗑
                      </button>
                    )}
                  </div>
                </div>
              </Fragment>
            );
          })}
          {!visibleMessages.length && query.trim() && <p class="chat-empty">No messages match “{query}”.</p>}
        </div>

        <form class="chat-form" onSubmit={send}>
          {replyTo && (
            <div class="chat-reply-bar">
              <span>
                Replying to <b>{replyTo.author}</b>
              </span>
              <button type="button" onClick={() => setReplyTo(null)}>Cancel</button>
            </div>
          )}
          {emoji && (
            <div class="chat-emojis" role="group" aria-label="Emoji">
              {EMOJI.map((item) => (
                <button type="button" aria-label={"Insert " + item} onClick={() => insertEmoji(item)}>
                  {item}
                </button>
              ))}
            </div>
          )}
          <div class="chat-composer">
            <button type="button" class="chat-plus" aria-label="Toggle emoji picker" onClick={() => setEmoji(!emoji)}>
              <I n="Plus" size={20} />
            </button>
            <textarea
              ref={textRef}
              aria-label={"Message #" + active.name}
              rows="1"
              placeholder={"Message #" + active.name}
              value={text}
              onInput={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  send(event);
                }
              }}
            />
            <button type="button" class="chat-emoji-btn" aria-label="Emoji picker" onClick={() => setEmoji(!emoji)}>
              <I n="Smile" size={20} />
            </button>
            <button type="submit" class="chat-send" aria-label="Send message" disabled={!text.trim()}>
              <I n="Send" size={18} />
            </button>
          </div>
          <small class="chat-hint">
            <b>Enter</b> to send · <b>Shift+Enter</b> new line · markdown, links, @mentions and reactions supported
          </small>
        </form>
      </div>

      {membersOpen && (
        <div class="chat-members">
          <small>Online — {onlineMembers.length}</small>
          <div class="chat-member-group">Members</div>
          {onlineMembers.map((member) => (
            <button type="button" class="chat-member" onClick={() => mention(member.name)} title={"Mention @" + member.name}>
              <span class="chat-avatar small" style={{ background: avatarColor(member.name) }}>
                {initials(member.name)}
                <i class={"presence-dot " + member.status} />
              </span>
              <div>
                <b style={{ color: member.self ? "#fff" : authorColor(member.name) }}>
                  {member.name}
                  {member.self && <span class="chat-you">YOU</span>}
                </b>
                <small>{member.bot ? "🤖 " : ""}{member.role}</small>
              </div>
            </button>
          ))}
          <div class="chat-member-group">Offline — 1</div>
          <div class="chat-member offline">
            <span class="chat-avatar small" style={{ background: "#555" }}>?</span>
            <div><b>Guest</b><small>Offline</small></div>
          </div>
          <small class="chat-tip">
            Chat is stored on this device and syncs across open LUNAR tabs. Click a member to mention them.
          </small>
        </div>
      )}
    </div>
  );
}
