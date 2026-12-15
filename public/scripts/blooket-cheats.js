/* LUNAR Blooket tools — paste into the DevTools console while a Blooket game is open.
 *
 * Includes:
 *   - Set gold (Gold Quest and any mode that keeps gold/gold2 in game state)
 *   - Every answer correct (marks every option right in your local copy)
 *   - Auto answer (clicks the correct option each question)
 *   - Highlight answers (green/red outlines while a question is open)
 *
 * This script only touches the page you paste it into. Gold changes are also
 * sent to the live game so the host sees the same value.
 */
(() => {
  if (window.__lunarBlooket) {
    window.__lunarBlooket.stop();
    delete window.__lunarBlooket;
  }

  const LUNAR_PINK = "#ff6fd8";
  const answerMode = { auto: false, highlight: false, advance: true };
  let timer = null;

  function findOwner() {
    function walk(node = document.querySelector("body>div")) {
      if (!node) return null;
      const first = Object.values(node)[1];
      if (first?.children?.[0]?._owner?.stateNode) return node;
      return walk(node.querySelector(":scope>div"));
    }
    const root = walk();
    if (!root) throw new Error("Open a Blooket game first (no game state found).");
    const fiber = Object.values(root)[1].children[0]._owner;
    return { fiber, stateNode: fiber.stateNode || fiber };
  }

  function getState() {
    return findOwner().stateNode;
  }

  function setStatus(text, bad) {
    const el = document.querySelector("#lunar-blooket-status");
    if (el) {
      el.textContent = text;
      el.style.color = bad ? "#ff8b8b" : "#b9ffd9";
    }
  }

  function currentQuestion(state) {
    return state?.state?.question || state?.props?.client?.question || null;
  }

  function correctIndices(question) {
    const answers = question?.answers || [];
    const correct = question?.correctAnswers || [];
    return answers
      .map((answer, i) => (correct.includes(answer) ? i : -1))
      .filter((i) => i >= 0);
  }

  /* ---------- Gold ---------- */

  function setGold(amount) {
    const state = getState();
    const value = Math.max(0, Math.floor(Number(amount) || 0));
    state.setState({ gold: value, gold2: value });
    const client = state.props?.client;
    if (client?.name) {
      try {
        const controller = state.props.liveGameController;
        if (controller?.setVal) {
          controller.setVal({
            path: "c/" + client.name,
            val: { b: client.blook, g: value },
          });
        } else if (state.props.firebase?.setVal && state.memoizedProps?.client?.hostId) {
          const props = state.memoizedProps;
          props.firebase.setVal({
            id: props.client.hostId,
            path: "c/" + props.client.name,
            val: { b: props.client.blook, g: value },
          });
        }
      } catch (error) {
        console.warn("Gold was set locally, but the live sync was refused:", error.message);
      }
    }
    setStatus("Gold set to " + value.toLocaleString());
    if (answerMode.highlight) paintAnswers(state);
  }

  /* ---------- Answers ---------- */

  function everyAnswerCorrect() {
    const state = getState();
    const fix = (list) =>
      (list || []).map((question) => ({
        ...question,
        correctAnswers: question.answers ? [...question.answers] : question.correctAnswers,
      }));
    if (state.freeQuestions) state.freeQuestions = fix(state.freeQuestions);
    if (state.questions) state.questions = fix(state.questions);
    if (state.props?.client?.questions)
      state.props.client.questions = fix(state.props.client.questions);
    try {
      if (typeof state.forceUpdate === "function") state.forceUpdate();
    } catch {}
    setStatus("Every option is now marked correct in this tab.");
  }

  function paintAnswers(state) {
    const question = state ? currentQuestion(state) : null;
    if (!question) return;
    const right = new Set(correctIndices(question));
    const boxes = [...document.querySelectorAll('[class*="answerContainer"]')];
    boxes.forEach((box, i) => {
      if (!answerMode.highlight) {
        box.style.outline = "";
        box.style.outlineOffset = "";
        return;
      }
      box.style.outline = "3px solid " + (right.has(i) ? "#19c37d" : "#ff5c6c");
      box.style.outlineOffset = "-2px";
    });
  }

  function tick() {
    let state;
    try {
      state = getState();
    } catch {
      return;
    }
    const clientQuestion = state.props?.client?.question;
    const stateQuestion = state.state?.question;
    const question = stateQuestion || clientQuestion;
    if (!question) {
      paintAnswers(state);
      return;
    }
    const stage = state.state?.stage;
    const feedback = state.state?.feedback;
    if (stage === "feedback" || feedback) {
      if (answerMode.auto && answerMode.advance) {
        const next = document.querySelector('[class*="feedback"]')?.firstElementChild;
        if (next && !next.disabled) next.click();
      }
      paintAnswers(state);
      return;
    }
    const right = correctIndices(question);
    if (answerMode.highlight) paintAnswers(state);

    if (answerMode.auto && right.length) {
      if (question.qType === "typing") {
        const wrapper = document.querySelector("[class*='typingAnswerWrapper']");
        const answerBox = wrapper ? Object.values(wrapper)[1]?.children?._owner?.stateNode : null;
        if (answerBox?.sendAnswer) answerBox.sendAnswer(question.answers[right[0]]);
      } else {
        const boxes = [...document.querySelectorAll('[class*="answerContainer"]')];
        // Multi-select questions accept every correct box; single select takes the first.
        const targets = question.qType === "multi" ? right : [right[0]];
        for (const index of targets) boxes[index]?.click?.();
      }
    }
  }

  function startLoop() {
    if (timer) clearInterval(timer);
    timer = setInterval(tick, 220);
  }

  /* ---------- Panel ---------- */

  const panel = document.createElement("div");
  panel.id = "lunar-blooket";
  panel.style.cssText = [
    "position:fixed", "right:18px", "bottom:18px", "z-index:2147483647", "width:252px",
    "padding:14px", "border-radius:16px", "background:#101018", "color:#f4f4f8",
    "font:13px/1.4 system-ui,sans-serif", "box-shadow:0 12px 40px rgba(0,0,0,.5)",
    "border:1px solid rgba(255,111,216,.45)",
  ].join(";");
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
      <b style="color:${LUNAR_PINK};letter-spacing:.04em">LUNAR · Blooket</b>
      <button data-x title="Close" style="background:none;border:0;color:#aaa;font-size:16px;cursor:pointer">×</button>
    </div>
    <div style="display:grid;gap:7px">
      <button data-gold style="padding:8px;border-radius:9px;border:0;background:${LUNAR_PINK};color:#180018;font-weight:700;cursor:pointer">Set gold…</button>
      <button data-correct style="padding:8px;border-radius:9px;border:0;background:#2a2a3a;color:#fff;cursor:pointer">Every answer correct</button>
      <button data-auto style="padding:8px;border-radius:9px;border:0;background:#2a2a3a;color:#fff;cursor:pointer">Auto answer: off</button>
      <button data-highlight style="padding:8px;border-radius:9px;border:0;background:#2a2a3a;color:#fff;cursor:pointer">Highlight answers: off</button>
    </div>
    <div id="lunar-blooket-status" style="margin-top:9px;min-height:18px;color:#b9ffd9">Ready.</div>
  `;
  document.body.appendChild(panel);
  const autoBtn = panel.querySelector("[data-auto]");
  const hiBtn = panel.querySelector("[data-highlight]");

  panel.querySelector("[data-x]").onclick = () => {
    window.__lunarBlooket?.stop();
    panel.remove();
  };
  panel.querySelector("[data-gold]").onclick = () => {
    try {
      const value = prompt("How much gold?");
      if (value !== null) setGold(value);
    } catch (error) {
      setStatus(error.message, true);
    }
  };
  panel.querySelector("[data-correct]").onclick = () => {
    try {
      everyAnswerCorrect();
      panel.querySelector("[data-correct]").textContent = "Every answer correct ✓";
    } catch (error) {
      setStatus(error.message, true);
    }
  };
  autoBtn.onclick = () => {
    answerMode.auto = !answerMode.auto;
    autoBtn.textContent = "Auto answer: " + (answerMode.auto ? "on" : "off");
    autoBtn.style.background = answerMode.auto ? "#19c37d" : "#2a2a3a";
    autoBtn.style.color = answerMode.auto ? "#042414" : "#fff";
    setStatus(answerMode.auto ? "Auto answer running." : "Auto answer stopped.");
  };
  hiBtn.onclick = () => {
    answerMode.highlight = !answerMode.highlight;
    hiBtn.textContent = "Highlight answers: " + (answerMode.highlight ? "on" : "off");
    hiBtn.style.background = answerMode.highlight ? "#19c37d" : "#2a2a3a";
    hiBtn.style.color = answerMode.highlight ? "#042414" : "#fff";
    if (!answerMode.highlight) {
      document.querySelectorAll('[class*="answerContainer"]').forEach((box) => {
        box.style.outline = "";
      });
    }
  };

  window.__lunarBlooket = {
    setGold,
    everyAnswerCorrect,
    getState,
    stop() {
      answerMode.auto = false;
      answerMode.highlight = false;
      if (timer) clearInterval(timer);
      timer = null;
      document.querySelectorAll('[class*="answerContainer"]').forEach((box) => {
        box.style.outline = "";
      });
    },
  };
  startLoop();
  console.log("LUNAR Blooket tools ready. Use the panel in the bottom-right corner.");
})();
