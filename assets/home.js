/* Home page pitch: a dot for every player screened, placed by position. Shortlisted under-23s are orange; hover or tap
   one to see who he is and open him in the shortlist. */
(function () {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---- hero pitch
  const canvas = document.getElementById("pitch");
  if (!canvas || !canvas.getContext) return;
  const card = canvas.parentElement;
  const tip = document.getElementById("pitch-tip");
  const ctx = canvas.getContext("2d");

  // where each position's players sit (fractions of the pitch, attacking left to right; the left flank is at the top):
  // centre x, centre y, spread x, spread y
  const ZONES = {
    CB: [0.15, 0.5, 0.035, 0.12], LB: [0.27, 0.15, 0.05, 0.05], RB: [0.27, 0.85, 0.05, 0.05], DM: [0.39, 0.5, 0.04, 0.1],
    AM: [0.6, 0.5, 0.04, 0.1], LW: [0.72, 0.15, 0.05, 0.05], RW: [0.72, 0.85, 0.05, 0.05], CF: [0.85, 0.5, 0.035, 0.09],
  };
  const NAMES = { RB: "Right back", CB: "Centre back", LB: "Left back", DM: "Defensive midfielder", AM: "Attacking midfielder",
                  LW: "Left winger", RW: "Right winger", CF: "Centre forward" };

  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
  const easeOut = (k) => 1 - Math.pow(1 - k, 3);
  const easeBack = (k) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);

  let dots = [], stars = [], labels = [];
  let W = 0, H = 0, dpr = 1, M = 0, R = 1.5, RS = 4;
  let layer = null;            // pitch + every dot, drawn once the intro has finished
  let introDone = false, hover = null, hideTimer = 0;

  const css = (name) => getComputedStyle(card).getPropertyValue(name).trim();
  const px = (f) => M + f * (W - 2 * M);
  const py = (f) => M + f * (H - 2 * M);

  function build(data) {
    seed = 11; dots = []; stars = []; labels = [];
    for (const p of data.positions) {
      const z = ZONES[p.key];
      if (!z) continue;
      const place = () => [clamp(z[0] + gauss() * z[2], 0.02, 0.98), clamp(z[1] + gauss() * z[3], 0.03, 0.97)];
      const short = p.players;
      for (let i = 0; i < p.qualifying - short.length; i++) {
        const [x, y] = place();
        dots.push({ x, y, delay: x * 650 + rnd() * 450 });
      }
      short.forEach((d) => {
        const [x, y] = place();
        stars.push({ x, y, delay: 1150 + rnd() * 900, pos: p.key, p: d });
      });
      labels.push({ text: p.key, x: z[0], y: z[1] + (z[1] < 0.3 ? -1 : z[1] > 0.7 ? 1 : -1) * (z[3] * 2.6 + 0.04) });
    }
  }

  function size() {
    const r = card.getBoundingClientRect();
    W = r.width; H = r.height; dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    M = Math.round(W * 0.04);
    R = Math.max(1.1, W / 420); RS = Math.max(3.4, W / 150);
    layer = null;
  }

  function drawPitch(c) {
    const line = css("--turf-line");
    c.fillStyle = css("--turf"); c.fillRect(0, 0, W, H);
        c.strokeStyle = line; c.lineWidth = Math.max(1.2, W / 380);
    const L = (x0, y0, x1, y1) => c.strokeRect(px(x0), py(y0), px(x1) - px(x0), py(y1) - py(y0));
    L(0, 0, 1, 1);
    c.beginPath(); c.moveTo(px(0.5), py(0)); c.lineTo(px(0.5), py(1)); c.stroke();
    c.beginPath(); c.arc(px(0.5), py(0.5), (9.15 / 68) * (H - 2 * M), 0, 2 * Math.PI); c.stroke();
    const bx = 16.5 / 105, by = 40.3 / 68, sx = 5.5 / 105, sy = 18.3 / 68;
    L(0, 0.5 - by / 2, bx, 0.5 + by / 2); L(1 - bx, 0.5 - by / 2, 1, 0.5 + by / 2);
    L(0, 0.5 - sy / 2, sx, 0.5 + sy / 2); L(1 - sx, 0.5 - sy / 2, 1, 0.5 + sy / 2);
    c.fillStyle = line;
    [[0.5, 0.5], [11 / 105, 0.5], [1 - 11 / 105, 0.5]].forEach(([x, y]) => { c.beginPath(); c.arc(px(x), py(y), c.lineWidth * 1.4, 0, 2 * Math.PI); c.fill(); });
    c.font = `600 ${Math.max(10, W / 52)}px "Schibsted Grotesk", sans-serif`;
    c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "rgba(255,255,255,.6)";
    labels.forEach((l) => c.fillText(l.text, px(l.x), py(clamp(l.y, 0.04, 0.96))));
  }

  function drawDots(c, t) {
    c.fillStyle = css("--turf-dot");
    c.beginPath();
    for (const d of dots) {
      const k = t == null ? 1 : clamp((t - d.delay) / 380, 0, 1);
      if (k <= 0) continue;
      const r = R * easeOut(k), x = px(d.x), y = py(d.y);
      c.moveTo(x + r, y); c.arc(x, y, r, 0, 2 * Math.PI);
    }
    c.fill();
  }

  function drawStars(c, t) {
    const orange = css("--star");
    for (const s of stars) {
      const k = t == null ? 1 : clamp((t - s.delay) / 420, 0, 1);
      if (k <= 0) continue;
      const x = px(s.x), y = py(s.y);
      c.fillStyle = orange; c.strokeStyle = css("--turf"); c.lineWidth = 1.5;
      c.beginPath(); c.arc(x, y, RS * Math.max(0, easeBack(k)), 0, 2 * Math.PI); c.fill(); c.stroke();
    }
  }

  function bake() {
    layer = document.createElement("canvas");
    layer.width = canvas.width; layer.height = canvas.height;
    const c = layer.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPitch(c); drawDots(c, null); drawStars(c, null);
  }

  // the finished pitch, plus the player being pointed at
  function render(now) {
    if (!layer) bake();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const orange = css("--star");
    if (hover) {
      const x = px(hover.x), y = py(hover.y);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, RS + 5, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = orange; ctx.beginPath(); ctx.arc(x, y, RS + 2.5, 0, 2 * Math.PI); ctx.fill();
    }
  }

  function intro() {
    if (reduce) { introDone = true; render(performance.now()); return; }
    const t0 = performance.now();
    const ctxDraw = (now) => {
      const t = Math.max(0, now - t0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawPitch(ctx); drawDots(ctx, t); drawStars(ctx, t);
      if (t < 2700) requestAnimationFrame(ctxDraw);
      else { introDone = true; render(performance.now()); }
    };
    requestAnimationFrame(ctxDraw);
  }

  // ---- hover / tap: name the nearest shortlisted player, link to him in the shortlist
  function nearest(e) {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 22;
    for (const s of stars) {
      const d = Math.hypot(px(s.x) - mx, py(s.y) - my);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  const link = (s) => `projects/u23-by-position.html#pos=${s.pos}&cluster=${s.p.k}&player=${s.p.id}`;

  function showTip(s) {
    clearTimeout(hideTimer);
    if (hover === s && !tip.hidden) return;
    hover = s;
    const d = s.p;
    tip.replaceChildren();
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; return n; };
    tip.append(el("div", "tip-name", d.n), el("div", "tip-meta", `${NAMES[s.pos]} · ${Math.floor(d.a)} years old`),
               el("div", "tip-meta", `${d.c} · ${d.l}`));
    const a = el("a", null, "Open in the shortlist");
    a.href = link(s);
    tip.append(a);
    tip.hidden = false;
    // above the dot when there's room (it may spill a little past the pitch), otherwise below; never off the sides
    const tw = tip.offsetWidth, th = tip.offsetHeight, y = py(s.y);
    const above = y - RS - 12 - th > -48;
    tip.style.left = `${clamp(px(s.x), tw / 2 - 16, W - tw / 2 + 16)}px`;
    tip.style.top = `${above ? y - RS - 12 : y + RS + 12}px`;
    tip.style.transform = above ? "translate(-50%, -100%)" : "translate(-50%, 0)";
    canvas.classList.add("pointing");
    render(performance.now());
  }
  function hideTip() {
    hideTimer = setTimeout(() => {
      hover = null; tip.hidden = true; canvas.classList.remove("pointing");
      if (introDone) render(performance.now());
    }, 250);
  }

  canvas.addEventListener("pointermove", (e) => {
    if (!introDone || e.pointerType === "touch") return;
    const s = nearest(e);
    if (s) showTip(s); else if (hover) hideTip();
  });
  canvas.addEventListener("pointerleave", () => { if (hover) hideTip(); });
  canvas.addEventListener("pointerdown", (e) => {
    if (!introDone) return;
    const s = nearest(e);
    if (e.pointerType === "touch") { if (s) showTip(s); else if (hover) hideTip(); return; }
    if (s) location.href = link(s);
  });
  tip.addEventListener("pointerenter", () => clearTimeout(hideTimer));
  tip.addEventListener("pointerleave", hideTip);

  // ---- go: draw the empty pitch straight away, then the players once the data is in
  size();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawPitch(ctx);
  fetch("data/home.json").then((r) => r.json()).then((data) => {
    build(data);
    document.querySelectorAll("[data-n]").forEach((n) => { n.textContent = data[n.dataset.n].toLocaleString("en-US"); });
    intro();
  }).catch(() => { introDone = true; });

  let resizeTimer = 0;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const r = card.getBoundingClientRect();
      if (Math.abs(r.width - W) < 1 && Math.abs(r.height - H) < 1) return;
      size(); hover = null; tip.hidden = true;
      if (introDone) render(performance.now()); else { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawPitch(ctx); }
    }, 120);
  }).observe(card);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { layer = null; if (introDone) render(performance.now()); });
})();
