import { h, Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { I } from "./main";

const STORE = "lunar.chat.v1";
const COLORS = [
  "#4752c4",
  "#2d7d46",
  "#8a5200",
  "#b83236",
  "#b02a75",
  "#0077b3",
  "#7040b8",
];
const AUTHOR_COLORS = [
  "#8b9bff",
  "#57f287",
  "#ffc46b",
  "#ff8080",
  "#ff8fe0",
  "#5fd0ff",
  "#d0a6ff",
];
const EMOJI = ["😀", "😂", "🔥", "🚀", "🌙", "👀", "💯", "🎮", "🛡️", "✨"];
const CHANNELS = [
  ...["announcements","forums","design","music"].map(id=>({id,name:id,icon:"Chat",topic:"Local community ? "+id})),
  {
    id: "general",
    name: "general",
    icon: "Chat",
    topic: "Hang out and talk about anything",
  },
  {
    id: "games",
    name: "games",
    icon: "Games",
    topic: "Share games, scores and lobbies",
  },
  {
    id: "proxies",
    name: "proxies",
    icon: "Shield",
    topic: "Free relays, status and troubleshooting",
  },
  {
    id: "help",
    name: "help",
    icon: "Search",
    topic: "Ask questions about LUNAR",
  },
];

function seedMessages() {
  let now = Date.now();
  return {
    general: [
      {
        id: "seed-1",
        author: "Luna",
        color: COLORS[0],
        text: "Welcome to LUNAR Chat! Messages are saved on this device and sync across open LUNAR tabs. Pick a channel and say hi.",
        time: now - 1000 * 60 * 14,
      },
      {
        id: "seed-2",
        author: "Orbit",
        color: COLORS[1],
        text: "Tip: press Ctrl+K to jump anywhere with the new navigation menu.",
        time: now - 1000 * 60 * 9,
      },
    ],
    games: [
      {
        id: "seed-3",
        author: "Luna",
        color: COLORS[0],
        text: "Over 1,500 games live in the library. Share your favorites and high scores here.",
        time: now - 1000 * 60 * 22,
      },
    ],
    proxies: [
      {
        id: "seed-4",
        author: "Luna",
        color: COLORS[0],
        text: "Proxy Forge is 100% free and needs no API key. Press “Find & activate free proxy” to test the built-in relays.",
        time: now - 1000 * 60 * 18,
      },
    ],
    help: [
      {
        id: "seed-5",
        author: "Luna",
        color: COLORS[0],
        text: "Need a hand? Ask here. Tip: Escape goes home and Alt+H opens the panic screen.",
        time: now - 1000 * 60 * 30,
      },
    ],
  };
}

function readStore() {
  try {
    let data = JSON.parse(localStorage.getItem(STORE) || "null");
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
  for (let i = 0; i < name.length; i++)
    hash = (Math.imul(hash, 31) + name.charCodeAt(i)) >>> 0;
  return hash;
}

function avatarColor(name) {
  return COLORS[nameHash(name) % COLORS.length];
}

function authorColor(name) {
  return AUTHOR_COLORS[nameHash(name) % AUTHOR_COLORS.length];
}

function initials(name) {
  let parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return (
    parts
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "L"
  );
}

function formatTime(time) {
  try {
    return new Date(time).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function dayLabel(time) {
  let date = new Date(time),
    today = new Date();
  if (date.toDateString() === today.toDateString()) return "Today";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export default function Chat() {
  let [data, setData] = useState(readStore),
    [channel, setChannel] = useState("general"),
    [text, setText] = useState(""),
    [emoji, setEmoji] = useState(false),
    listRef = useRef(),
    bus = useRef(null),
    name = data.name || "Lunar Guest";

  function commit(next) {
    setData(next);
    writeStore(next);
    try {
      bus.current?.postMessage({ type: "chat", data: next });
    } catch {}
  }

  function updateName(value) {
    let clean = String(value || "").trim().slice(0, 32);
    if (!clean || clean === data.name) return;
    commit({ ...data, name: clean });
  }

  function askName() {
    let next = window.prompt("Display name", name);
    if (next != null) updateName(next);
  }

  useEffect(() => {
    try {
      bus.current = new BroadcastChannel("lunar-chat");
      bus.current.onmessage = (event) => {
        if (event.data?.type === "chat" && event.data.data?.messages)
          setData(event.data.data);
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

  let active =
      CHANNELS.find((item) => item.id === channel) || CHANNELS[0],
    messages = Array.isArray(data.messages[active.id])
      ? data.messages[active.id]
      : [];

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [channel, data.messages]);

  function send(event) {
    event?.preventDefault();
    let value = text.trim();
    if (!value) return;
    let message = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      author: name,
      color: avatarColor(name),
      text: value.slice(0, 2000),
      time: Date.now(),
    };
    commit({
      ...data,
      messages: {
        ...data.messages,
        [active.id]: [...messages, message],
      },
    });
    setText("");
    setEmoji(false);
  }

  return (
    <div class="chat-shell">
      <div class="chat-servers" aria-label="Chat channels">
        <button
          type="button"
          class={"chat-server " + (active.id === "general" ? "active" : "")}
          title="LUNAR Hub"
          aria-label="LUNAR Hub"
          onClick={() => setChannel("general")}
        >
          <I n="Chat" size={21} />
        </button>
        <span class="chat-server-sep" />
        {CHANNELS.map((item) => (
          <button
            type="button"
            class={"chat-server " + (active.id === item.id ? "active" : "")}
            title={"#" + item.name}
            aria-label={"#" + item.name}
            onClick={() => setChannel(item.id)}
          >
            <i>#</i>
          </button>
        ))}
        <button
          type="button"
          class="chat-server add"
          title="Local chat · open a second tab to sync"
          aria-label="Chat info"
          onClick={askName}
        >
          <I n="Plus" size={18} />
        </button>
      </div>

      <div class="chat-sidebar">
        <div class="chat-server-head">
          <b>LUNAR Hub</b>
          <small>local · synced tabs</small>
        </div>
        <div class="chat-category">Text channels</div>
        <div class="chat-channels">
          {CHANNELS.map((item) => (
            <button
              type="button"
              class={active.id === item.id ? "active" : ""}
              aria-current={active.id === item.id ? "page" : undefined}
              onClick={() => setChannel(item.id)}
            >
              <I n="Hash" size={16} />
              <span>{item.name}</span>
            </button>
          ))}
        </div>
        <div class="chat-user">
          <span
            class="chat-avatar"
            style={{ background: avatarColor(name) }}
          >
            {initials(name)}
          </span>
          <div>
            <b>{name}</b>
            <small>Online</small>
          </div>
          <button
            type="button"
            title="Change display name"
            aria-label="Change display name"
            onClick={askName}
          >
            <I n="Settings" size={15} />
          </button>
        </div>
      </div>

      <div class="chat-main">
        <div class="chat-head">
          <I n="Hash" size={21} />
          <div>
            <b>{active.name}</b>
            <small>{active.topic}</small>
          </div>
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
          <button
            type="button"
            class="chat-name-btn"
            title="Change display name"
            aria-label="Change display name"
            onClick={askName}
          >
            {name}
          </button>
        </div>

        <div class="chat-messages" ref={listRef} role="log" aria-live="polite">
          <div class="chat-welcome">
            <span class="chat-welcome-icon">
              <I n="Hash" size={28} />
            </span>
            <h3>Welcome to #{active.name}</h3>
            <p>
              {active.topic}. Messages stay in this browser and sync live across
              open LUNAR tabs.
            </p>
          </div>
          {messages.map((message, index) => {
            let previous = messages[index - 1],
              grouped =
                previous &&
                previous.author === message.author &&
                message.time - previous.time < 5 * 60 * 1000 &&
                dayLabel(previous.time) === dayLabel(message.time),
              newDay =
                !previous || dayLabel(previous.time) !== dayLabel(message.time);
            return (
              <Fragment key={message.id || index}>
                {newDay && (
                  <div class="chat-day">
                    <span>{dayLabel(message.time)}</span>
                  </div>
                )}
                <div class={"chat-msg " + (grouped ? "grouped" : "")}>
                  {!grouped && (
                    <span
                      class="chat-avatar"
                      style={{
                        background:
                          message.color || avatarColor(message.author),
                      }}
                    >
                      {initials(message.author)}
                    </span>
                  )}
                  <div class="chat-body">
                    {!grouped && (
                      <div class="chat-line">
                        <b style={{ color: authorColor(message.author) }}>
                          {message.author}
                        </b>
                        <small>{formatTime(message.time)}</small>
                      </div>
                    )}
                    <p>{message.text}</p>
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>

        <form class="chat-form" onSubmit={send}>
          {emoji && (
            <div class="chat-emojis" role="group" aria-label="Emoji">
              {EMOJI.map((item) => (
                <button
                  type="button"
                  aria-label={"Insert " + item}
                  onClick={() => {
                    setText((value) => value + item);
                    setEmoji(false);
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            class="chat-plus"
            aria-label="Toggle emoji picker"
            onClick={() => setEmoji(!emoji)}
          >
            <I n="Plus" size={20} />
          </button>
          <textarea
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
          <button
            type="button"
            class="chat-emoji-btn"
            aria-label="Emoji picker"
            onClick={() => setEmoji(!emoji)}
          >
            <I n="Smile" size={19} />
          </button>
          <button
            type="submit"
            class="chat-send"
            aria-label="Send message"
            disabled={!text.trim()}
          >
            <I n="Send" size={18} />
          </button>
        </form>
      </div>

      <div class="chat-members">
        <small>Online — 1</small>
        <div class="chat-member">
          <span
            class="chat-avatar small"
            style={{ background: avatarColor(name) }}
          >
            {initials(name)}
          </span>
          <div>
            <b>{name}</b>
            <small>LUNAR member</small>
          </div>
        </div>
        <small class="chat-tip">
          Open LUNAR in a second tab to chat live across tabs. No account or API
          key needed.
        </small>
      </div>
    </div>
  );
}
