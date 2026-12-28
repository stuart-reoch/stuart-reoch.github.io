/* Shared helpers for the interactive project pages (needs D3 v7).
   Colours come from CSS custom properties in style.css, so charts follow the light/dark theme. */
(function () {
  "use strict";

  // ---------- tooltip (one per page; text is set with textContent because labels are data) ----------
  const tip = document.createElement("div");
  tip.className = "tooltip";
  tip.setAttribute("role", "status");
  tip.setAttribute("aria-live", "polite");
  document.body.appendChild(tip);

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  /** rows: [{value, label, key}] - value is bold, label muted, key an optional colour stroke.
      extra: an optional DOM node (e.g. a small chart) shown under the rows. */
  function showTip(clientX, clientY, title, sub, rows, extra) {
    tip.replaceChildren();
    tip.appendChild(el("div", "tt-title", title));
    if (sub) tip.appendChild(el("div", "tt-sub", sub));
    for (const r of rows || []) {
      const line = el("div", "tt-row");
      if (r.key) { const k = el("span", "tt-key"); k.style.background = r.key; line.appendChild(k); }
      line.appendChild(el("b", null, r.value));
      if (r.label) line.appendChild(el("span", null, r.label));
      tip.appendChild(line);
    }
    if (extra) tip.appendChild(extra);
    tip.style.opacity = 1;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = clientX + 14, y = clientY + 14;
    if (x + w > window.innerWidth - 8) x = clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = clientY - h - 14;
    tip.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
  }
  function hideTip() { tip.style.opacity = 0; }

  // ---------- touch: a tap shows what hovering shows ----------
  // A touch ends with pointerleave, which clears the chart again, so the hover is replayed once the finger lifts.
  // It stays until the next tap or a scroll. Small dots are hard to hit, so the points around the tap are tried too.
  let touch = false, held = [], heldAt = 0;
  const NEARBY = [[0, 0]].concat(...[3, 6, 9, 12, 15].map((r) => d3.range(r * 2).map((i) => [r * Math.cos(i * Math.PI / r), r * Math.sin(i * Math.PI / r)])));   // nearest first, about 3px apart
  function release() {
    held.forEach((n) => n.dispatchEvent(new PointerEvent("pointerleave")));
    held = [];
    hideTip();
  }
  function replayHover(x0, y0) {
    release();
    for (const [dx, dy] of NEARBY) {
      const at = { clientX: x0 + dx, clientY: y0 + dy }, node = document.elementFromPoint(at.clientX, at.clientY);
      if (!node || !node.closest("svg")) continue;
      node.dispatchEvent(new PointerEvent("pointermove", { ...at, bubbles: true }));
      if (tip.style.opacity !== "1") continue;
      // enter and leave don't bubble, so send them to everything between the shape and its chart
      for (let n = node; n; n = n.localName === "svg" ? null : n.parentElement) held.push(n);
      held.forEach((n) => n.dispatchEvent(new PointerEvent("pointerenter", at)));
      heldAt = window.scrollY;
      return;
    }
  }
  document.addEventListener("pointerdown", (e) => { touch = e.pointerType === "touch"; }, true);
  document.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "touch") return;
    if (e.target.closest("svg")) setTimeout(replayHover, 0, e.clientX, e.clientY); else release();
  });
  // a scroll event can arrive late, just after a tap, so a tapped chart only lets go once the page has moved
  window.addEventListener("scroll", () => { if (!held.length || Math.abs(window.scrollY - heldAt) > 8) release(); }, { passive: true });

  // ---------- tokens ----------
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ---------- segmented control ----------
  function segmented(container, options, value, onChange, ariaLabel) {
    const wrap = el("div", "seg");
    wrap.setAttribute("role", "group");
    if (ariaLabel) wrap.setAttribute("aria-label", ariaLabel);
    const buttons = options.map(([val, text]) => {
      const b = el("button", null, text);
      b.type = "button";
      b.dataset.value = val;
      b.setAttribute("aria-pressed", String(val === value));
      b.addEventListener("click", () => { set(val); onChange(val); });
      wrap.appendChild(b);
      return b;
    });
    function set(val) { buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.value === String(val)))); }
    container.appendChild(wrap);
    return { set };
  }

  // ---------- responsive render: calls draw(width) now and whenever the container resizes ----------
  function responsive(node, draw) {
    let last = 0, raf = 0;
    const run = () => {
      const w = Math.round(node.clientWidth);
      if (w && w !== last) { last = w; draw(w); }
    };
    new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(run); }).observe(node);
    run();
    return () => { last = 0; run(); };   // force a redraw
  }

  // ---------- greedy label placement: tries positions around each point, skips labels that would collide ----------
  function placeLabels(g, items, bounds, opts = {}) {
    const placed = (opts.avoid || []).slice();   // boxes {x0,y0,x1,y1}
    const fs = opts.fontSize || 12, pad = 2;
    const offsets = opts.offsets || [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]];
    for (const it of items) {
      const w = it.text.length * fs * 0.58 + 4, h = fs + 2;
      const r = (it.r || 5) + 4;
      for (const [dx, dy] of offsets) {
        const cx = it.x + dx * (r + w / 2), cy = it.y + dy * (r + h / 2);
        const box = { x0: cx - w / 2 - pad, x1: cx + w / 2 + pad, y0: cy - h / 2 - pad, y1: cy + h / 2 + pad };
        if (box.x0 < bounds.x0 || box.x1 > bounds.x1 || box.y0 < bounds.y0 || box.y1 > bounds.y1) continue;
        if (placed.some((p) => !(box.x1 < p.x0 || box.x0 > p.x1 || box.y1 < p.y0 || box.y0 > p.y1))) continue;
        placed.push(box);
        g.append("text").attr("class", "label" + (it.cls ? " " + it.cls : ""))
          .attr("x", cx).attr("y", cy).attr("text-anchor", "middle").attr("dominant-baseline", "central").text(it.text);
        break;
      }
    }
  }

  // ---------- football pitch in StatsBomb yards (120 x 80, y down), equal x/y scale ----------
  function pitch(g, sx, sy, opts = {}) {
    const p = g.append("g").attr("class", "pitch");
    const x0 = opts.x0 != null ? opts.x0 : 0, x1 = opts.x1 != null ? opts.x1 : 120;
    p.append("rect").attr("class", "pitch-bg").attr("x", sx(x0)).attr("y", sy(0))
      .attr("width", sx(x1) - sx(x0)).attr("height", sy(80) - sy(0));
    const L = (pts) => "M" + pts.map(([x, y]) => `${sx(x)},${sy(y)}`).join("L");
    const k = sx(1) - sx(0);
    const lines = [
      [[0, 0], [120, 0], [120, 80], [0, 80], [0, 0]], [[60, 0], [60, 80]],
      [[0, 18], [18, 18], [18, 62], [0, 62]], [[120, 18], [102, 18], [102, 62], [120, 62]],
      [[0, 30], [6, 30], [6, 50], [0, 50]], [[120, 30], [114, 30], [114, 50], [120, 50]],
      [[0, 36], [-1.6, 36], [-1.6, 44], [0, 44]], [[120, 36], [121.6, 36], [121.6, 44], [120, 44]],
    ];
    const clipId = "clip" + Math.random().toString(36).slice(2, 8);
    p.append("clipPath").attr("id", clipId).append("rect")
      .attr("x", sx(x0) - 2 * k).attr("y", sy(0) - 2 * k).attr("width", sx(x1) - sx(x0) + 4 * k).attr("height", sy(80) - sy(0) + 4 * k);
    const c = p.append("g").attr("clip-path", `url(#${clipId})`);
    lines.forEach((pts) => c.append("path").attr("d", L(pts)));
    c.append("circle").attr("class", "line").attr("cx", sx(60)).attr("cy", sy(40)).attr("r", 10 * k);
    c.append("path").attr("d", `M${sx(18)},${sy(32)} A${10 * k},${10 * k} 0 0 1 ${sx(18)},${sy(48)}`);
    c.append("path").attr("d", `M${sx(102)},${sy(32)} A${10 * k},${10 * k} 0 0 0 ${sx(102)},${sy(48)}`);
    [[12, 40], [108, 40], [60, 40]].forEach(([x, y]) => c.append("circle").attr("class", "spot").attr("cx", sx(x)).attr("cy", sy(y)).attr("r", 1.6));
    return p;
  }

  /** scales for a pitch of the given x-range drawn `width` px wide (y always 0-80) */
  function pitchScales(width, x0 = 0, x1 = 120, pad = 6) {
    const k = (width - 2 * pad) / (x1 - x0);
    const sx = (x) => pad + (x - x0) * k;
    const sy = (y) => pad + y * k;
    return { sx, sy, k, height: 80 * k + 2 * pad };
  }

  // ---------- metric pitch (SkillCorner: metres from the centre spot, y up), equal x/y scale ----------
  function pitchScalesM(width, L = 105, W = 68, pad = 6) {
    const k = (width - 2 * pad) / L;
    return { sx: (x) => pad + (x + L / 2) * k, sy: (y) => pad + (W / 2 - y) * k, k, height: W * k + 2 * pad };
  }
  function pitchM(g, sx, sy, L = 105, W = 68) {
    const p = g.append("g").attr("class", "pitch");
    const hx = L / 2, hy = W / 2, k = sx(1) - sx(0);
    p.append("rect").attr("class", "pitch-bg").attr("x", sx(-hx)).attr("y", sy(hy)).attr("width", L * k).attr("height", W * k);
    const P = (pts) => "M" + pts.map(([x, y]) => `${sx(x)},${sy(y)}`).join("L");
    const box = (d, w, s) => [[s * hx, w / 2], [s * (hx - d), w / 2], [s * (hx - d), -w / 2], [s * hx, -w / 2]];
    [[[-hx, hy], [hx, hy], [hx, -hy], [-hx, -hy], [-hx, hy]], [[0, hy], [0, -hy]],
     box(16.5, 40.32, 1), box(16.5, 40.32, -1), box(5.5, 18.32, 1), box(5.5, 18.32, -1),
     [[hx, 3.66], [hx + 1.5, 3.66], [hx + 1.5, -3.66], [hx, -3.66]], [[-hx, 3.66], [-hx - 1.5, 3.66], [-hx - 1.5, -3.66], [-hx, -3.66]]]
      .forEach((pts) => p.append("path").attr("d", P(pts)));
    p.append("circle").attr("class", "line").attr("cx", sx(0)).attr("cy", sy(0)).attr("r", 9.15 * k);
    const a = Math.sqrt(9.15 * 9.15 - 5.5 * 5.5);   // arc meets the box edge 5.5m beyond the spot
    p.append("path").attr("d", `M${sx(hx - 16.5)},${sy(a)} A${9.15 * k},${9.15 * k} 0 0 0 ${sx(hx - 16.5)},${sy(-a)}`);
    p.append("path").attr("d", `M${sx(-hx + 16.5)},${sy(a)} A${9.15 * k},${9.15 * k} 0 0 1 ${sx(-hx + 16.5)},${sy(-a)}`);
    [[hx - 11, 0], [-hx + 11, 0], [0, 0]].forEach(([x, y]) => p.append("circle").attr("class", "spot").attr("cx", sx(x)).attr("cy", sy(y)).attr("r", 1.6));
    return p;
  }

  // ---------- formatting ----------
  const fmt = {
    n0: (v) => (v == null ? "–" : Math.round(v).toLocaleString("en-GB")),
    n1: (v) => (v == null ? "–" : v.toFixed(1)),
    n2: (v) => (v == null ? "–" : v.toFixed(2)),
    n3: (v) => (v == null ? "–" : v.toFixed(3)),
    pct: (v) => (v == null ? "–" : Math.round(v * 100) + "%"),
    ord: (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); },
  };

  /** build a <table class="data"> from column specs [{label, num, value(row), cls}] */
  function table(container, cols, rows, opts = {}) {
    const wrap = el("div", "table-wrap");
    const t = el("table", "data");
    const thead = el("thead"), trh = el("tr");
    cols.forEach((c) => { const th = el("th", c.num ? "num" : null, c.label); th.scope = "col"; trh.appendChild(th); });
    thead.appendChild(trh);
    const tbody = el("tbody");
    rows.forEach((r) => {
      const tr = el("tr", opts.onClick ? "clickable" : null);
      if (opts.selected && opts.selected(r)) tr.classList.add("sel");
      cols.forEach((c) => {
        const td = el("td", c.num ? "num" : null);
        const v = c.value(r);
        if (Array.isArray(v)) { td.appendChild(document.createTextNode(v[0] + " ")); td.appendChild(el("span", "pct", v[1])); }
        else td.textContent = v;
        tr.appendChild(td);
      });
      if (opts.onClick) {
        tr.tabIndex = 0;
        tr.addEventListener("click", () => opts.onClick(r));
        tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); opts.onClick(r); } });
      }
      tbody.appendChild(tr);
    });
    t.append(thead, tbody);
    wrap.appendChild(t);
    container.replaceChildren(wrap);
  }

  window.Viz = { showTip, hideTip, isTouch: () => touch, token, segmented, responsive, placeLabels, pitch, pitchScales, pitchM, pitchScalesM, fmt, table, el };
})();
