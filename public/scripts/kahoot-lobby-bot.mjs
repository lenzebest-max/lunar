#!/usr/bin/env node
// LUNAR Kahoot lobby bot — joins a live Kahoot game with one or more players.
// Zero dependencies on Node 22+ (built-in fetch + WebSocket).
//
//   node kahoot-lobby-bot.mjs --pin 123456 --bots 6
//   node kahoot-lobby-bot.mjs --pin 123456 --bots 10 --answer random --delay 1200
//   node kahoot-lobby-bot.mjs --pin 123456 --bots 1 --answer-key 0,2,1,3
//
// Options:
//   --pin <number>        Kahoot game PIN (required)
//   --bots <n>            Number of players to join (default 1)
//   --name <prefix>       Name prefix; each bot becomes "<prefix> 1", "<prefix> 2"...
//   --answer <0|1|2|3|random|cycle>  Answer choice (default random)
//   --answer-key <list>   Comma-separated choices per question, e.g. 0,2,1,3
//   --delay <ms>          Delay before each answer (default 900ms)
//   --jitter <ms>         Random extra delay 0..jitter (default 700ms)
//   --join-delay <ms>     Gap between bot joins (default 350ms)
//   --duration <sec>      Leave after this many seconds (default: until quiz ends)
//   --verbose             Log every server event

const args = parseArgs(process.argv.slice(2));
const PIN = String(args.pin || "").trim();
if (!/^\d{4,10}$/.test(PIN)) {
  console.error("Usage: node kahoot-lobby-bot.mjs --pin <game pin> [--bots 5] [--answer random]");
  process.exit(1);
}
const BOTS = clampInt(args.bots, 1, 200, 1);
const PREFIX = String(args.name || "StudyBot").slice(0, 24);
const ANSWER = String(args.answer ?? "random").toLowerCase();
const ANSWER_KEY = args["answer-key"]
  ? String(args["answer-key"]).split(",").map((x) => Number(x.trim()))
  : null;
const DELAY = clampInt(args.delay, 0, 60000, 900);
const JITTER = clampInt(args.jitter, 0, 10000, 700);
const JOIN_DELAY = clampInt(args["join-delay"], 0, 10000, 350);
const DURATION = args.duration ? clampInt(args.duration, 1, 86400, 0) * 1000 : 0;
const VERBOSE = !!args.verbose;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (bot, ...parts) => console.log(`[bot ${String(bot).padStart(2, "0")}]`, ...parts);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else out[key] = true;
  }
  return out;
}
function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/* ---------- Session token + challenge solving ---------- */

async function requestSession(pin) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(`https://kahoot.it/reserve/session/${pin}/?${Date.now()}`, {
        headers: {
          "User-Agent": UA,
          Origin: "https://kahoot.it",
          Referer: "https://kahoot.it/",
          Accept: "*/*",
          "Accept-Language": "en-US,en;q=0.8",
        },
        cache: "no-store",
      });
      const headerToken = response.headers.get("x-kahoot-session-token");
      if (!headerToken) throw new Error(`No session token (HTTP ${response.status}); is the PIN live?`);
      const body = await response.json();
      if (!body.challenge) throw new Error("Session response has no challenge");
      const decoded = Buffer.from(headerToken, "base64").toString("binary");
      const solved = solveChallenge(body.challenge);
      return {
        wsToken: concatTokens(decoded, solved),
        settings: body.game_options || body,
        raw: body,
      };
    } catch (error) {
      lastError = error;
      if (attempt < 4) await sleep(900 * attempt);
    }
  }
  throw lastError;
}

// The challenge is a small JS function that returns a rotation; the official
// web client evaluates it the same way (only in this local process).
function solveChallenge(challenge) {
  let source = String(challenge);
  source = source.replace(/(\u0009|\u2003)/gm, "");
  source = source.replace(/this /gm, "this");
  source = source.replace(/ *\. */gm, ".");
  source = source.replace(/ *\( */gm, "(");
  source = source.replace(/ *\) */gm, ")");
  source = source.replace("console.", "");
  source = source.replace("this.angular.isObject(offset)", "true");
  source = source.replace("this.angular.isString(offset)", "true");
  source = source.replace("this.angular.isDate(offset)", "true");
  source = source.replace("this.angular.isArray(offset)", "true");
  const prelude = `var _ = { replace: function () { var a = arguments; return a[0].replace(a[1], a[2]); } }; var log = function () {}; return `;
  const fn = Function(prelude + source)();
  const result = fn().toString();
  if (!result) throw new Error("Challenge solver returned an empty token");
  return result;
}

function concatTokens(headerToken, challengeToken) {
  let token = "";
  for (let i = 0; i < headerToken.length; i++) {
    const a = headerToken.charCodeAt(i);
    const b = challengeToken.charCodeAt(i % challengeToken.length);
    token += String.fromCharCode(a ^ b);
  }
  return token;
}

/* ---------- One bot ---------- */

class KahootBot {
  constructor(index, name) {
    this.index = index;
    this.name = name;
    this.pin = PIN;
    this.ws = null;
    this.clientId = "";
    this.playerCid = "";
    this.messageId = 0;
    this.joined = false;
    this.loginSent = false;
    this.questionIndex = 0;
    this.answeredFor = -1;
    this.closed = false;
    this.wsToken = "";
    this.settings = null;
  }

  send(message) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    message.id = String(++this.messageId);
    this.ws.send(JSON.stringify([message]));
    if (VERBOSE) log(this.index, "SEND", JSON.stringify(message).slice(0, 240));
    return true;
  }

  async start() {
    const session = await requestSession(this.pin);
    this.wsToken = session.wsToken;
    this.settings = session.settings;
    const url = `wss://kahoot.it/cometd/${this.pin}/${this.wsToken}`;
    const Socket = globalThis.WebSocket;
    if (!Socket) throw new Error("Node 22+ is required for the built-in WebSocket");
    await new Promise((resolve, reject) => {
      let settled = false;
      const ws = new Socket(url);
      this.ws = ws;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      ws.addEventListener("open", () => {
        this.send({
          version: "1.0",
          minimumVersion: "1.0",
          channel: "/meta/handshake",
          supportedConnectionTypes: ["websocket", "long-polling"],
          advice: { interval: 0, timeout: 60000 },
          ext: { ack: true, timesync: { l: 0, o: 0, tc: Date.now() } },
        });
      });
      ws.addEventListener("error", () => {
        if (!settled) fail(new Error("WebSocket connection failed"));
      });
      ws.addEventListener("close", () => {
        this.closed = true;
        if (!settled) fail(new Error("WebSocket closed before join"));
        else if (this.joined) log(this.index, "disconnected", this.name);
      });
      ws.addEventListener("message", (event) => {
        let messages;
        try {
          messages = JSON.parse(String(event.data));
        } catch {
          return;
        }
        for (const message of Array.isArray(messages) ? messages : [messages]) {
          try {
            this.handle(message, () => {
              if (!settled) {
                settled = true;
                resolve();
              }
            });
          } catch (error) {
            log(this.index, "handler error:", error.message);
          }
        }
      });
      setTimeout(() => fail(new Error("Timed out waiting for Kahoot handshake")), 20000);
    });
  }

  handle(message, onJoin) {
    if (VERBOSE) log(this.index, "RECV", JSON.stringify(message).slice(0, 240));
    const channel = message.channel;

    if (channel === "/meta/handshake") {
      if (!message.clientId) throw new Error("Handshake rejected: " + JSON.stringify(message.error || message));
      this.clientId = message.clientId;
      const ts = message.ext?.timesync || { tc: Date.now(), ts: Date.now(), p: 0 };
      const l = Math.round((Date.now() - ts.tc - (ts.p || 0)) / 2);
      const o = (ts.ts || ts.tc) - ts.tc - l;
      this.send({
        channel: "/meta/connect",
        clientId: this.clientId,
        advice: { timeout: 0 },
        ext: { ack: 0, timesync: { l, o, tc: Date.now() } },
      });
      return;
    }

    if (channel === "/meta/connect") {
      // Keep the long-poll cometd session alive.
      if (message.ext) {
        this.send({
          channel: "/meta/connect",
          clientId: this.clientId,
          ext: { ack: message.ext.ack ?? 0, timesync: { l: 0, o: 0, tc: Date.now() } },
        });
      }
      if (!this.joined && !this.loginSent && message.advice?.reconnect === "retry") {
        this.loginSent = true;
        this.send({
          channel: "/service/controller",
          clientId: this.clientId,
          data: {
            gameid: this.pin,
            host: "kahoot.it",
            name: this.name,
            type: "login",
            content: JSON.stringify({
              device: { userAgent: UA, screen: { width: 1920, height: 1080 } },
            }),
          },
          ext: {},
        });
      }
      return;
    }

    if (channel === "/service/controller" && message.data) {
      const data = message.data;
      if (data.type === "loginResponse") {
        if (data.error) {
          log(this.index, "join failed:", data.description || data.error);
          this.ws?.close();
          return;
        }
        this.playerCid = data.cid;
        this.joined = true;
        log(this.index, "joined as", JSON.stringify(this.name), "- waiting for questions");
        onJoin();
      }
      return;
    }

    if (channel === "/service/status" && message.data?.status === "LOCKED") {
      log(this.index, "lobby locked");
      return;
    }

    if (channel !== "/service/player" || !message.data) return;
    const id = message.data.id;
    let payload = {};
    try {
      payload = message.data.content ? JSON.parse(message.data.content) : {};
    } catch {}

    if (id === 2) this.onQuestionStart(payload);
    else if (id === 9) {
      log(this.index, "quiz started", payload.quizType ? `(${payload.quizType})` : "");
      this.questionIndex = 0;
    } else if (id === 10) {
      log(this.index, "removed from game (kicked or session ended)");
      this.ws?.close();
    } else if (id === 8 || id === 15 || id === 14) {
      // Quiz end markers vary between Kahoot versions.
      if (payload.quizEnded || id === 15) log(this.index, "quiz ended");
    }
  }

  onQuestionStart(payload) {
    const questionIndex = Number.isFinite(payload.questionIndex) ? payload.questionIndex : this.questionIndex;
    this.questionIndex = questionIndex + 1;
    if (this.answeredFor === questionIndex) return;
    this.answeredFor = questionIndex;
    const type = payload.gameBlockType || "quiz";
    const counts = payload.quizQuestionAnswers || [];
    const choices = Number(counts[questionIndex] ?? 4) || 4;
    const wait = DELAY + Math.floor(Math.random() * (JITTER + 1));
    setTimeout(() => {
      if (this.closed) return;
      let choice;
      if (ANSWER_KEY && Number.isFinite(ANSWER_KEY[questionIndex])) choice = ANSWER_KEY[questionIndex];
      else if (ANSWER === "random") choice = Math.floor(Math.random() * choices);
      else if (ANSWER === "cycle") choice = questionIndex % choices;
      else choice = Math.max(0, Math.min(choices - 1, Number.parseInt(ANSWER, 10) || 0));
      this.answer(questionIndex, type, choice);
    }, wait);
  }

  answer(questionIndex, type, choice) {
    const content = { questionIndex, meta: { lag: 30 }, type };
    if (type === "multiple_select_quiz" || type === "multiple_select_poll") {
      content.choice = [choice];
    } else if (type === "jumble") {
      content.choice = [0, 1, 2, 3];
    } else if (type === "word_cloud" || type === "open_ended") {
      content.choice = ["LUNAR", "study", "quiz", "yes"][questionIndex % 4];
      content.text = content.choice;
    } else {
      content.choice = Number(choice);
    }
    this.send({
      channel: "/service/controller",
      clientId: this.clientId,
      data: {
        gameid: this.pin,
        host: "kahoot.it",
        id: 45,
        type: "message",
        content: JSON.stringify(content),
      },
      ext: {},
    });
    log(this.index, `answered Q${questionIndex + 1} with choice ${JSON.stringify(content.choice)}`);
  }

  leave() {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.send({
      channel: "/meta/disconnect",
      clientId: this.clientId,
      ext: { timesync: Date.now() },
    });
    setTimeout(() => this.ws?.close(), 400);
  }
}

/* ---------- Run ---------- */

const bots = [];
console.log(`LUNAR Kahoot bot: pin ${PIN}, ${BOTS} player(s), answer=${ANSWER_KEY ? "answer-key" : ANSWER}, delay=${DELAY}ms (+0..${JITTER}ms)`);

for (let i = 1; i <= BOTS; i++) {
  const bot = new KahootBot(i, `${PREFIX} ${i}`);
  bots.push(bot);
  try {
    await bot.start();
  } catch (error) {
    log(i, "could not join:", error.message);
  }
  if (i < BOTS) await sleep(JOIN_DELAY);
}

const joined = bots.filter((b) => b.joined).length;
console.log(`\n${joined}/${BOTS} bots joined the lobby. Press Ctrl+C to leave.`);

let leaving = false;
function leaveAll(code = 0) {
  if (leaving) return;
  leaving = true;
  for (const bot of bots) bot.leave();
  setTimeout(() => process.exit(code), 700);
}
process.on("SIGINT", () => leaveAll(0));
process.on("SIGTERM", () => leaveAll(0));
if (DURATION) setTimeout(() => { console.log("Duration reached, leaving."); leaveAll(0); }, DURATION);
