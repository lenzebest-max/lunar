/* LUNAR Quizlet Match auto-solver (console script / bookmarklet).
   Works on quizlet.com match & micromatch: reads the loaded set terms when
   available and clicks each matching pair in order; otherwise uses a
   memory-based brute-force solver over the visible tiles. */
(function () {
  if (window.__lunarQuizletBot) {
    window.__lunarQuizletBot.toggle();
    return;
  }
  const state = { enabled: false, busy: false, status: "Ready", delay: 90, timer: null };
  const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
  const visible = (el) => {
    try {
      return !!(el && el.isConnected && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
    } catch {
      return false;
    }
  };
  function getTerms() {
    try {
      const q = window.Quizlet;
      const data = q && (q.matchModeData || (q.matchMode && q.matchMode.data));
      if (data && Array.isArray(data.terms)) {
        return data.terms
          .map((t) => [norm(t.word), norm(t.definition)])
          .filter((pair) => pair[0] && pair[1]);
      }
    } catch {}
    return [];
  }
  function clickEl(el) {
    if (!el) return;
    try {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse" }));
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerType: "mouse" }));
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      el.click();
    } catch {
      try {
        el.click();
      } catch {}
    }
  }
  function clickableAncestor(node) {
    let el = node;
    for (let i = 0; i < 6 && el && el.parentElement; i++) {
      const tag = el.tagName;
      const cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || "");
      if (
        tag === "BUTTON" ||
        tag === "A" ||
        el.getAttribute("role") === "button" ||
        el.hasAttribute("tabindex") ||
        /Tile|tile|Card|card|Button|button/.test(cls)
      ) {
        return el;
      }
      el = el.parentElement;
    }
    return node.parentElement || node;
  }
  function findByText(text) {
    const target = norm(text);
    if (!target) return null;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    let loose = null;
    while ((node = walker.nextNode())) {
      if (panel && panel.contains(node)) continue;
      if (!norm(node.nodeValue)) continue;
      const value = norm(node.nodeValue);
      if (value === target) {
        const el = clickableAncestor(node.parentElement);
        if (visible(el)) return el;
      }
      if (!loose && value.includes(target) && value.length <= target.length + 24) {
        const el = clickableAncestor(node.parentElement);
        if (visible(el)) loose = el;
      }
    }
    return loose;
  }
  function textOf(el) {
    return norm(el && (el.innerText || el.textContent));
  }
  function findVisibleTiles() {
    const preferred = [
      ...document.querySelectorAll(
        '[class*="MatchModeQuestionGridTile"], [data-testid*="match-tile"], [class*="MatchTile"], [class*="match-tile"]',
      ),
    ].filter((el) => visible(el) && textOf(el).length > 0 && textOf(el).length < 180);
    let nodes = preferred;
    if (!nodes.length) {
      nodes = [...document.querySelectorAll('button, [role="button"], [tabindex]')].filter((el) => {
        if (!visible(el)) return false;
        const text = textOf(el);
        return text.length > 0 && text.length < 140 && el.getBoundingClientRect().width < 520;
      });
    }
    // Keep outermost matching tiles and remove nested duplicates.
    const dedup = [];
    for (const el of nodes) {
      if (panel && panel.contains(el)) continue;
      if (dedup.some((other) => other === el || other.contains(el) || el.contains(other))) continue;
      dedup.push(el);
    }
    return dedup;
  }
  async function solveWithTerms() {
    const terms = getTerms();
    if (!terms.length) return false;
    let solved = 0;
    for (const [word, definition] of terms) {
      if (!state.enabled) return true;
      const a = findByText(word);
      const b = findByText(definition);
      if (!a || !b || a === b) continue;
      clickEl(a);
      await new Promise((resolve) => setTimeout(resolve, state.delay));
      clickEl(b);
      solved++;
      state.status = "Solving with set terms... " + solved + " matched";
      await new Promise((resolve) => setTimeout(resolve, Math.max(120, state.delay + 40)));
    }
    return solved > 0;
  }
  async function solveBruteForce() {
    // Memory brute-force: try pairs and remember mismatches.
    const failed = new Map();
    let clicks = 0;
    for (let round = 0; round < 120 && state.enabled; round++) {
      const tiles = findVisibleTiles();
      if (tiles.length < 2) break;
      const a = tiles[0];
      const aText = textOf(a);
      const block = failed.get(a) || new Set();
      let b = null;
      for (let i = 1; i < tiles.length; i++) {
        const candidate = tiles[i];
        if (block.has(candidate) || textOf(candidate) === aText) continue;
        b = candidate;
        break;
      }
      if (!b) {
        // This tile has tried everything currently visible; wait briefly and refresh.
        await new Promise((resolve) => setTimeout(resolve, 350));
        continue;
      }
      clickEl(a);
      await new Promise((resolve) => setTimeout(resolve, state.delay));
      clickEl(b);
      clicks++;
      state.status = "Solving... " + clicks + " attempts";
      await new Promise((resolve) => setTimeout(resolve, 170));
      const matched = !visible(a) || !visible(b);
      if (matched) {
        failed.delete(a);
        failed.delete(b);
      } else {
        if (!failed.has(a)) failed.set(a, new Set());
        if (!failed.has(b)) failed.set(b, new Set());
        failed.get(a).add(b);
        failed.get(b).add(a);
      }
    }
  }
  async function runLoop() {
    if (state.busy || !state.enabled) return;
    state.busy = true;
    try {
      const usedTerms = await solveWithTerms();
      if (!usedTerms && state.enabled) await solveBruteForce();
      if (state.enabled) state.status = "Waiting for cards...";
    } catch (error) {
      state.status = "Error: " + (error && error.message ? error.message : error);
    } finally {
      state.busy = false;
    }
  }
  const panel = document.createElement("div");
  panel.id = "lunar-quizlet-panel";
  panel.innerHTML =
    '<div style="font-weight:800;font-size:13px;margin-bottom:6px">LUNAR Quizlet Match Bot</div>' +
    '<div id="lq-status" style="font-size:11px;opacity:.85;margin-bottom:8px;line-height:1.35">Ready</div>' +
    '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' +
    '<button id="lq-toggle" style="padding:6px 10px;border-radius:8px;border:0;background:#7c3aed;color:#fff;font-weight:700;cursor:pointer">Start auto-solve</button>' +
    '<label style="font-size:11px;display:flex;gap:4px;align-items:center">Delay <input id="lq-delay" type="number" min="30" max="800" value="90" style="width:54px;padding:3px;border-radius:5px;border:1px solid #555;background:#111;color:#fff"></label>' +
    "</div>";
  panel.style.cssText =
    "position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:12px 13px;border-radius:12px;background:rgba(15,18,28,.96);color:#f1f5ff;font:12px/1.4 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.16);min-width:210px";
  document.body.appendChild(panel);
  const statusEl = panel.querySelector("#lq-status");
  const toggleBtn = panel.querySelector("#lq-toggle");
  const delayInput = panel.querySelector("#lq-delay");
  function render() {
    statusEl.textContent = state.enabled ? state.status : "Stopped — " + state.status;
    toggleBtn.textContent = state.enabled ? "Stop auto-solve" : "Start auto-solve";
    toggleBtn.style.background = state.enabled ? "#dc2626" : "#7c3aed";
  }
  function loop() {
    if (!state.enabled) return;
    render();
    runLoop().then(() => {
      if (state.enabled) state.timer = setTimeout(loop, 650);
    });
  }
  window.__lunarQuizletBot = {
    toggle() {
      state.enabled = !state.enabled;
      if (state.enabled) {
        state.delay = Math.max(30, Math.min(800, Number(delayInput.value) || 90));
        state.status = "Starting...";
        loop();
      } else {
        clearTimeout(state.timer);
        state.status = "Stopped";
      }
      render();
    },
  };
  delayInput.addEventListener("change", () => {
    state.delay = Math.max(30, Math.min(800, Number(delayInput.value) || 90));
  });
  toggleBtn.addEventListener("click", () => window.__lunarQuizletBot.toggle());
  render();
})();
