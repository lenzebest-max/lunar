// In-browser Kahoot lobby bots. No install or terminal: session tokens come
// from the LUNAR Worker and each bot's CometD socket is proxied through it.
import { API_BASES } from "./game-launch.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  const prelude =
    "var _ = { replace: function () { var a = arguments; return a[0].replace(a[1], a[2]); } }; var log = function () {}; return ";
  const fn = Function(prelude + source)();
  const result = fn().toString();
  if (!result) throw new Error("Challenge solver returned an empty token");
  return result;
}

function concatTokens(headerToken, challengeToken) {
  const decoded = atob(headerToken);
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
    this.closed = false;
    this.stopped = false;
    this.questionIndex = 0;
    this.answeredFor = -1;
    this.timers = new Set();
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
    const url = `${wsBase}/api/kahoot/ws?pin=${encodeURIComponent(this.pin)}&token=${encodeURIComponent(wsToken)}`;

    await new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(url);
      this.ws = ws;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      const onJoin = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      ws.addEventListener("open", () => {
        if (this.stopped) return ws.close();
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
        if (!settled) fail(new Error("Socket connection failed."));
      });
      ws.addEventListener("close", () => {
        this.closed = true;
        if (!settled) fail(new Error("Socket closed before joining."));
        else if (this.joined && !this.stopped) this.emit("Disconnected from the lobby.", "warn");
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
            this.handle(message, onJoin);
          } catch (error) {
            this.emit("Handler error: " + error.message, "warn");
          }
        }
      });
      this.later(() => fail(new Error("Timed out waiting for the Kahoot handshake.")), 20000);
    });
  }

  handle(message, onJoin) {
    const channel = message.channel;
    if (channel === "/meta/handshake") {
      if (!message.clientId) throw new Error("Handshake rejected.");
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
              device: { userAgent: navigator.userAgent, screen: { width: 1920, height: 1080 } },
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
          this.emit("Join failed: " + (data.description || data.error), "error");
          this.ws?.close();
          return;
        }
        this.playerCid = data.cid;
        this.joined = true;
        this.emit("Joined the lobby.", "joined");
        onJoin();
      }
      return;
    }

    if (channel === "/service/status" && message.data?.status === "LOCKED") {
      this.emit("Lobby is locked.", "warn");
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
      this.questionIndex = 0;
      this.emit("Quiz started.", "info");
    } else if (id === 10) {
      this.emit("Removed from game (kicked or quiz ended).", "warn");
      this.ws?.close();
    } else if (id === 15) {
      this.emit("Quiz ended.", "info");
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
    const wait = this.delay + Math.floor(Math.random() * (this.jitter + 1));
    this.later(() => {
      let choice;
      if (this.answerKey && Number.isFinite(this.answerKey[questionIndex])) choice = this.answerKey[questionIndex];
      else if (this.answerMode === "random") choice = Math.floor(Math.random() * choices);
      else if (this.answerMode === "cycle") choice = questionIndex % choices;
      else choice = Math.max(0, Math.min(choices - 1, Number.parseInt(this.answerMode, 10) || 0));
      this.answer(questionIndex, type, choice);
    }, wait);
  }

  answer(questionIndex, type, choice) {
    const content = { questionIndex, meta: { lag: 30 }, type };
    if (type === "multiple_select_quiz" || type === "multiple_select_poll") content.choice = [choice];
    else if (type === "jumble") content.choice = [0, 1, 2, 3];
    else if (type === "word_cloud" || type === "open_ended") {
      content.choice = ["LUNAR", "study", "quiz", "yes"][questionIndex % 4];
      content.text = content.choice;
    } else content.choice = Number(choice);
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
    this.emit(`Answered Q${questionIndex + 1} (${JSON.stringify(content.choice)}).`, "answer");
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
