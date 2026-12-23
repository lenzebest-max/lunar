// In-browser Kahoot lobby bots. No install or terminal: session tokens come
// from the LUNAR Worker and each bot's CometD socket is proxied through it.
import { API_BASES } from "./game-launch.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function socketText(data) {
  if (typeof data === "string") return data;
  if (typeof Blob !== "undefined" && data instanceof Blob) return await data.text();
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  if (ArrayBuffer.isView(data))
    return new TextDecoder().decode(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  return String(data);
}

export function solveChallenge(challenge) {
  let source = String(challenge || "").trim();
  if (!source) throw new Error("Kahoot returned an empty challenge.");

  // Current Kahoot challenges define decode.call(this, 'message') and an
  // offset arithmetic expression. Parse those directly and derive the key
  // exactly like the challenge's decode function does.
  const messageMatch = source.match(
    /decode\.call\(\s*(?:this|window|globalThis)\s*,\s*(['"])([^'"]+)\1\s*\)/,
  );
  const offsetMatch = source.match(/offset\s*=\s*([^;]+);/);
  const formulaChallenge =
    /_\s*\.\s*replace\s*\(/.test(source) ||
    /%\s*77\b/.test(source) ||
    /%\s*77\)/.test(source);
  if (messageMatch && offsetMatch && formulaChallenge) {
    const message = messageMatch[2];
    const expr = offsetMatch[1].replace(/\s+/g, "");
    if (/^[0-9+*()\-]+$/.test(expr)) {
      try {
        const offset = Function('"use strict";return (' + expr + ");")();
        if (Number.isFinite(offset)) {
          let key = "";
          for (let position = 0; position < message.length; position++) {
            key += String.fromCharCode(
              ((message.charCodeAt(position) * position + offset) % 77) + 48,
            );
          }
          if (key) return key;
        }
      } catch {}
    }
  }

  // Fallback for older challenge shapes that return a function/string when
  // evaluated. Keep the helper prelude so angular/log checks are harmless.
  let cleaned = source
    .replace(/(\u0009|\u2003)/gm, "")
    .replace(/console\./g, "")
    .replace(/this\.angular\.is(?:Object|String|Date|Array)\(offset\)/g, "true");
  const prelude =
    "var _ = { replace: function (s, re, fn) { return String(s).replace(re, fn); } };" +
    "var log = function () {};" +
    "var angular = { isObject: function(){return true;}, isString: function(){return true;}, isDate: function(){return true;}, isArray: function(){return true;} };";
  try {
    let result = Function(prelude + "\n" + cleaned)();
    if (typeof result === "function") {
      result = result.call({
        angular: {
          isObject: () => true,
          isString: () => true,
          isDate: () => true,
          isArray: () => true,
        },
      });
    }
    if (typeof result === "string" && result) return result;
    if (result && typeof result.toString === "function") {
      const text = result.toString();
      if (text && text !== "[object Object]") return text;
    }
  } catch {}
  if (messageMatch) {
    const message = messageMatch[2];
    try {
      const decoded = Function(
        prelude +
          "\n" +
          cleaned +
          "\nreturn typeof decode === 'function' ? decode.call({angular: angular}, " +
          JSON.stringify(message) +
          ") : '';",
      )();
      if (typeof decoded === "string" && decoded) return decoded;
    } catch {}
  }
  throw new Error("Could not solve the Kahoot session challenge.");
}

export function concatTokens(headerToken, challengeToken) {
  const bytes = Uint8Array.from(atob(headerToken), (c) => c.charCodeAt(0));
  const decoded = new TextDecoder().decode(bytes);
  let token = "";
  for (let i = 0; i < decoded.length; i++) {
    token += String.fromCharCode(
      decoded.charCodeAt(i) ^ challengeToken.charCodeAt(i % challengeToken.length),
    );
  }
  return token;
}

async function requestSession(pin, base) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(base + "/api/kahoot/session?pin=" + encodeURIComponent(pin), {
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Session request failed (" + response.status + ")");
    if (!data.challenge || !data.headerToken) throw new Error("Kahoot did not return a session.");
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export class BrowserKahootBot {
  constructor({ pin, name, answer = "random", answerKey = null, delay = 900, jitter = 700, onEvent }) {
    this.pin = String(pin);
    this.name = name;
    this.answerMode = String(answer || "random").toLowerCase();
    this.answerKey = answerKey;
    this.delay = delay;
    this.jitter = jitter;
    this.onEvent = onEvent || (() => {});
    this.index = 0;
    this.ws = null;
    this.apiBase = "";
    this.clientId = "";
    this.playerCid = "";
    this.messageId = 0;
    this.joined = false;
    this.loginSent = false;
    this.connectedOnce = false;
    this.readySent = false;
    this.lastAck = 0;
    this.lastBlockIndex = 0;
    this.questions = new Map();
    this.closed = false;
    this.stopped = false;
    this.questionIndex = 0;
    this.answeredFor = -1;
    this.timers = new Set();
    this.failPending = null;
    this.joinPending = null;
  }

  emit(message, kind = "info") {
    this.onEvent({ bot: this.index, name: this.name, message, kind });
  }

  send(message) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    message.id = String(++this.messageId);
    this.ws.send(JSON.stringify([message]));
    return true;
  }

  later(fn, ms) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.stopped) fn();
    }, ms);
    this.timers.add(timer);
    return timer;
  }

  async start() {
    let session = null;
    let lastError = null;
    for (const base of API_BASES) {
      try {
        session = await requestSession(this.pin, base);
        this.apiBase = base;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!session) throw new Error(lastError?.message || "Could not get a Kahoot session.");

    const wsToken = concatTokens(session.headerToken, solveChallenge(session.challenge));
    const wsBase = this.apiBase.replace(/^http/i, "ws");
    const candidates = [
      // 1) Our Worker WebSocket proxy (same-origin, survives most networks)
      `${wsBase}/api/kahoot/ws?pin=${encodeURIComponent(this.pin)}&token=${encodeURIComponent(wsToken)}`,
      // 2) Direct Kahoot socket fallback if the Worker proxy is blocked/down
      `wss://kahoot.it/cometd/${encodeURIComponent(this.pin)}/${encodeURIComponent(wsToken)}`,
    ];
    let lastSocketError = null;
    for (const url of candidates) {
      try {
        await this.connectSocket(url, 11000);
        return;
      } catch (error) {
        lastSocketError = error;
        try {
          this.ws?.close();
        } catch {}
        this.ws = null;
        this.clientId = "";
        this.messageId = 0;
        this.joined = false;
        this.loginSent = false;
        this.connectedOnce = false;
        this.readySent = false;
        this.closed = false;
        this.failPending = null;
        this.joinPending = null;
      }
    }
    throw lastSocketError || new Error("Could not connect to the Kahoot lobby socket.");
  }

  connectSocket(url, timeoutMs = 11000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      const ws = new WebSocket(url);
      this.ws = ws;
      const clear = () => {
        if (timer) clearTimeout(timer);
        timer = null;
      };
      const fail = (error) => {
        if (settled) return;
        settled = true;
        clear();
        this.failPending = null;
        this.joinPending = null;
        try {
          ws.close();
        } catch {}
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      const onJoin = () => {
        if (!settled) {
          settled = true;
          clear();
          this.failPending = null;
          this.joinPending = null;
          resolve();
        }
      };
      this.failPending = fail;
      this.joinPending = onJoin;
      ws.addEventListener("open", () => {
        if (this.stopped) return ws.close();
        this.send({
          version: "1.0",
          minimumVersion: "1.0",
          channel: "/meta/handshake",
          supportedConnectionTypes: ["websocket", "long-polling", "callback-polling"],
          advice: { interval: 0, timeout: 60000 },
          ext: { ack: true, timesync: { l: 0, o: 0, tc: Date.now() } },
        });
      });
      ws.addEventListener("error", () => {
        if (!settled) fail(new Error("Socket connection failed."));
      });
      ws.addEventListener("close", (event) => {
        this.closed = true;
        if (!settled) {
          fail(
            new Error(
              "Socket closed before joining" +
                (event?.code ? " (" + event.code + ")" : "") +
                ".",
            ),
          );
        } else if (this.joined && !this.stopped) this.emit("Disconnected from the lobby.", "warn");
      });
      ws.addEventListener("message", async (event) => {
        let messages;
        try {
          messages = JSON.parse(await socketText(event.data));
        } catch {
          return;
        }
        for (const message of Array.isArray(messages) ? messages : [messages]) {
          try {
            this.handle(message, onJoin);
          } catch (error) {
            this.emit("Handler error: " + (error?.message || error), "warn");
            fail(error);
          }
        }
      });
      timer = setTimeout(() => {
        if (!settled) fail(new Error("Timed out waiting for the Kahoot handshake."));
      }, timeoutMs);
    });
  }

  sendLogin() {
    if (this.loginSent || this.joined || this.stopped) return;
    this.loginSent = true;
    this.send({
      channel: "/service/controller",
      clientId: this.clientId,
      data: {
        gameid: this.pin,
        host: "kahoot.it",
        name: this.name,
        type: "login",
        content: "{}",
      },
      ext: {},
    });
  }

  handle(message, onJoin) {
    const channel = message.channel;
    if (channel === "/meta/handshake") {
      if (message.successful === false || !message.clientId) {
        const error = new Error(
          "Handshake rejected" + (message.error ? ": " + message.error : "."),
        );
        this.failPending?.(error);
        throw error;
      }
      this.clientId = message.clientId;
      const ts = message.ext?.timesync || { tc: Date.now(), ts: Date.now(), p: 0 };
      const l = Math.round((Date.now() - ts.tc - (ts.p || 0)) / 2);
      const o = (ts.ts || ts.tc) - ts.tc - l;
      this.send({
        channel: "/meta/connect",
        connectionType: "websocket",
        clientId: this.clientId,
        advice: { timeout: 0 },
        ext: { ack: 0, timesync: { l, o, tc: Date.now() } },
      });
      return;
    }

    if (channel === "/meta/connect") {
      const nextAck = (message.ext?.ack ?? this.lastAck ?? 0) + 1;
      this.lastAck = nextAck;
      this.send({
        channel: "/meta/connect",
        connectionType: "websocket",
        clientId: this.clientId,
        ext: { ack: nextAck, timesync: { l: 0, o: 0, tc: Date.now() } },
      });
      if (!this.connectedOnce) {
        this.connectedOnce = true;
        this.sendLogin();
        this.send({
          channel: "/meta/subscribe",
          clientId: this.clientId,
          subscription: `/audience-questions/approved/${this.pin}`,
          ext: { timesync: { tc: Date.now(), l: 0, o: 0 } },
        });
        if (!this.readySent) {
          this.readySent = true;
          this.send({
            channel: "/service/controller",
            clientId: this.clientId,
            data: {
              gameid: this.pin,
              type: "message",
              host: "kahoot.it",
              id: 16,
              content: JSON.stringify({ usingNamerator: false }),
            },
            ext: {},
          });
        }
      }
      return;
    }

    if (channel === "/service/controller" && message.data) {
      const data = message.data;
      if (data.error) {
        const error = new Error(data.description || data.error || "Join rejected.");
        this.emit("Join failed: " + error.message, "error");
        this.failPending?.(error);
        this.ws?.close();
        return;
      }
      if (data.cid && !this.joined) {
        this.playerCid = data.cid;
        this.joined = true;
        this.emit("Joined the lobby.", "joined");
        if (!this.readySent) {
          this.readySent = true;
          this.send({
            channel: "/service/controller",
            clientId: this.clientId,
            data: {
              gameid: this.pin,
              type: "message",
              host: "kahoot.it",
              id: 16,
              content: JSON.stringify({ usingNamerator: false }),
            },
            ext: {},
          });
        }
        (onJoin || this.joinPending)?.();
        return;
      }
      if (data.type === "loginResponse" && !data.cid) {
        const error = new Error("Kahoot did not return a player id.");
        this.emit("Join failed: " + error.message, "error");
        this.failPending?.(error);
        this.ws?.close();
      }
      return;
    }

    if (channel === "/service/status" && message.data) {
      if (message.data.status === "LOCKED") this.emit("Lobby is locked.", "warn");
      return;
    }

    if (channel !== "/service/player" || !message.data) return;
    const id = message.data.id;
    let payload = {};
    try {
      payload = message.data.content ? JSON.parse(message.data.content) : {};
    } catch {}
    if (payload.type === "leaderboard" || payload.type === "gameOver") {
      if (payload.type === "gameOver") this.emit("Quiz ended.", "info");
      return;
    }
    if (id === 1) {
      const index = Number(payload.gameBlockIndex ?? payload.questionIndex ?? this.lastBlockIndex);
      if (Number.isFinite(index)) {
        this.lastBlockIndex = index;
        this.questions.set(index, payload);
      }
      return;
    }
    if (id === 2) {
      const index = Number(payload.gameBlockIndex ?? payload.questionIndex ?? this.lastBlockIndex);
      const questionIndex = Number.isFinite(index) ? index : this.questionIndex;
      this.lastBlockIndex = questionIndex;
      const saved = this.questions.get(questionIndex) || {};
      this.onQuestionStart({ ...saved, ...payload }, questionIndex);
      return;
    }
    if (id === 9) {
      this.questionIndex = 0;
      this.lastBlockIndex = 0;
      this.questions.clear();
      const first = payload.firstGameBlockData;
      if (first && typeof first === "object") {
        const firstIndex = Number(first.gameBlockIndex ?? first.questionIndex ?? 0);
        if (Number.isFinite(firstIndex))
          this.questions.set(firstIndex, {
            ...first,
            gameBlockIndex: firstIndex,
            type: first.type || "quiz",
          });
      }
      this.emit("Quiz started.", "info");
    } else if (id === 10) {
      this.emit("Removed from game (kicked or quiz ended).", "warn");
      this.ws?.close();
    } else if (id === 15) {
      this.emit("Quiz ended.", "info");
    }
  }

  onQuestionStart(payload, index) {
    const questionIndex = Number.isFinite(Number(index))
      ? Number(index)
      : Number.isFinite(payload.questionIndex)
        ? payload.questionIndex
        : this.questionIndex;
    this.questionIndex = questionIndex + 1;
    const type = payload.type || payload.gameBlockType || "quiz";
    if (["content", "leaderboard", "gameOver", "startQuiz"].includes(type)) return;
    if (this.answeredFor === questionIndex) return;
    this.answeredFor = questionIndex;
    const counts = payload.quizQuestionAnswers || [];
    const choices =
      Number(
        payload.numberOfChoices ??
          counts[questionIndex] ??
          (Array.isArray(payload.choices) ? payload.choices.length : NaN),
      ) || 4;
    const wait = this.delay + Math.floor(Math.random() * (this.jitter + 1));
    this.later(() => {
      let choice;
      if (this.answerKey && Number.isFinite(this.answerKey[questionIndex])) choice = this.answerKey[questionIndex];
      else if (this.answerMode === "correct" || this.answerMode === "random")
        choice = Math.floor(Math.random() * choices);
      else if (this.answerMode === "cycle") choice = questionIndex % choices;
      else choice = Math.max(0, Math.min(choices - 1, Number.parseInt(this.answerMode, 10) || 0));
      this.answer(questionIndex, type, choice, payload);
    }, wait);
  }

  correctChoices(payload = {}) {
    const out = [];
    const list = Array.isArray(payload.choices) ? payload.choices : [];
    list.forEach((item, index) => {
      if (
        item &&
        typeof item === "object" &&
        (item.correct === true || item.isCorrect === true || item.correct === 1)
      )
        out.push(index);
    });
    if (!out.length) {
      const direct = payload.correctChoices ?? payload.correctChoice;
      if (Array.isArray(direct)) {
        for (const value of direct) {
          const n = Number(value);
          if (Number.isFinite(n)) out.push(n);
        }
      } else if (
        direct !== undefined &&
        direct !== null &&
        direct !== "" &&
        typeof direct !== "boolean" &&
        Number.isFinite(Number(direct))
      ) {
        out.push(Number(direct));
      }
    }
    return [...new Set(out.filter((n) => Number.isFinite(n) && n >= 0))];
  }

  answer(questionIndex, type, choice, payload = {}) {
    const content = { questionIndex, meta: { lag: 30 }, type };
    const wantsCorrect = this.answerMode === "correct";
    const correct = wantsCorrect ? this.correctChoices(payload) : [];
    const numeric = (value) =>
      value !== undefined &&
      value !== null &&
      value !== "" &&
      typeof value !== "boolean" &&
      Number.isFinite(Number(value))
        ? Number(value)
        : null;
    let shown = choice;
    if (type === "multiple_select_quiz" || type === "multiple_select_poll") {
      content.choice = wantsCorrect && correct.length ? correct : [choice];
      shown = content.choice;
    } else if (type === "jumble") {
      const total = Math.max(2, Math.min(8, Number(payload.numberOfChoices) || payload.choices?.length || 4));
      let order =
        wantsCorrect && Array.isArray(payload.correctOrder)
          ? payload.correctOrder.map(Number).filter(Number.isFinite)
          : wantsCorrect && Array.isArray(payload.correctChoices)
            ? payload.correctChoices.map(Number).filter(Number.isFinite)
            : null;
      if ((!order || order.length !== total) && wantsCorrect && Array.isArray(payload.choices)) {
        const ranked = payload.choices
          .map((item, index) => ({
            index,
            order: numeric(item?.correctOrder ?? item?.correctPosition ?? item?.position),
          }))
          .filter((entry) => entry.order !== null);
        if (ranked.length === total)
          order = ranked.sort((a, b) => a.order - b.order).map((entry) => entry.index);
      }
      content.choice = order?.length ? order : Array.from({ length: total }, (_, i) => i);
      shown = content.choice;
    } else if (type === "slider") {
      const min = Number(payload.minRange ?? 0),
        max = Number(payload.maxRange ?? 100),
        step = Math.max(1, Number(payload.step) || 1);
      const mid = Math.round((min + max) / 2 / step) * step;
      const exact = wantsCorrect
        ? numeric(payload.correctValue ?? payload.correctAnswer ?? payload.correct ?? payload.answer)
        : null;
      content.choice = exact !== null ? Math.max(min, Math.min(max, exact)) : Math.max(min, Math.min(max, mid));
      shown = content.choice;
    } else if (type === "word_cloud" || type === "open_ended") {
      const candidates =
        payload.acceptableAnswers || payload.correctTexts || payload.correctAnswers;
      let text =
        wantsCorrect && Array.isArray(candidates) && candidates.length
          ? String(
              typeof candidates[0] === "string"
                ? candidates[0]
                : candidates[0]?.text || candidates[0]?.answer || "",
            )
          : "";
      if (!text) text = ["study notes", "review", "quiz", "yes"][questionIndex % 4];
      content.text = text;
      if (type === "word_cloud") content.choice = text;
      shown = text;
    } else {
      if (wantsCorrect && correct.length) content.choice = correct[0];
      else content.choice = Number(choice);
      shown = content.choice;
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
    this.emit(`Answered Q${questionIndex + 1} (${JSON.stringify(shown)}).`, "answer");
  }

  leave() {
    this.stopped = true;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    if (!this.ws || this.ws.readyState !== 1) return;
    this.send({
      channel: "/meta/disconnect",
      clientId: this.clientId,
      ext: { timesync: Date.now() },
    });
    setTimeout(() => {
      try {
        this.ws?.close();
      } catch {}
    }, 350);
  }
}

// Orchestrates a lobby of bots. Returns { stop(), done }.
export function launchLobbyBots(options) {
  const {
    pin,
    count = 5,
    prefix = "StudyBot",
    answer = "random",
    answerKey = null,
    delay = 900,
    jitter = 700,
    joinDelay = 350,
    onEvent = () => {},
  } = options;
  let stopped = false;
  const bots = [];
  const done = (async () => {
    const total = Math.max(1, Math.min(200, Number(count) || 1));
    onEvent({ bot: 0, name: "lobby", message: `Starting ${total} bot(s) for PIN ${pin}…`, kind: "system" });
    for (let i = 1; i <= total && !stopped; i++) {
      const bot = new BrowserKahootBot({
        pin,
        name: `${prefix} ${i}`,
        answer,
        answerKey,
        delay,
        jitter,
        onEvent: (event) => onEvent({ ...event, bot: i }),
      });
      bot.index = i;
      bots.push(bot);
      try {
        await bot.start();
      } catch (error) {
        onEvent({ bot: i, name: bot.name, message: "Could not join: " + (error?.message || error), kind: "error" });
        onEvent({ bot: i, name: bot.name, message: "This can happen if the PIN is wrong, the lobby is full or the host uses Kahoot's bot check.", kind: "error" });
      }
      if (i < total && !stopped) await sleep(joinDelay);
    }
    const joined = bots.filter((bot) => bot.joined).length;
    onEvent({
      bot: 0,
      name: "lobby",
      message: stopped ? "Stopped." : `${joined}/${total} bots joined. They will answer every question automatically.`,
      kind: "system",
    });
  })();
  return {
    stop() {
      stopped = true;
      for (const bot of bots) bot.leave();
    },
    done,
  };
}
