/* Anatomy of a press: tracking replay, regain rate by zone, simple breakdowns, team scatter. */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const data = await (await fetch("../data/pressing.json")).json();
  const S = data.summary, R = data.replay;
  const pct = (v) => Math.round(v * 100) + "%";
  const seq = () => d3.interpolateLab(Viz.token("--seq-lo"), Viz.token("--seq-hi"));
  const redraws = [];

  // ---- headline numbers
  const zone = Object.fromEntries(data.zones.map((z) => [z.zone, z]));
  document.getElementById("s-chains").textContent = fmt.n0(S.chains);
  document.getElementById("s-matches").textContent = S.matches;
  document.getElementById("s-regain").textContent = pct(S.regain);
  document.getElementById("s-disrupt").textContent = pct(S.wonBack - S.regain);
  document.getElementById("s-zone").textContent = `${pct(zone["Final third"].regain)} vs ${pct(zone["Own half, middle third"].regain)}`;
  document.getElementById("s-corr").textContent = `r = ${S.heightCorr.toFixed(2)}`;
  document.getElementById("vol-corr").textContent = S.volumeCorr.toFixed(2);

  // ================= replay =================
  const N = R.frames.length, F0 = R.frames[0].f;
  const endFrame = d3.max(R.steps, (s) => s.f1);
  const TYPE = { counter_press: "counter press", recovery_press: "recovery press", pressing: "press", pressure: "pressure", other: "engagement" };
  document.getElementById("replay-sub").textContent =
    `${R.team} away at ${R.opponent}, ${R.minute}th minute (final score ${R.match}). ${R.players_involved} players, ` +
    `${R.steps.length} engagements, ball won back ${R.seconds.toFixed(1)} seconds after the first. Replayed from SkillCorner's tracking.`;
  document.getElementById("lg-press").textContent = `${R.team} (pressing)`;
  document.getElementById("lg-poss").textContent = `${R.opponent} (in possession)`;
  document.getElementById("steps-title").textContent = `${R.team}'s press, step by step`;

  const stepsEl = document.getElementById("steps");
  const stepItems = R.steps.map((s, i) => {
    const li = Viz.el("li");
    li.append(Viz.el("b", null, `${Math.max(0, (s.f0 - F0) / R.fps).toFixed(1)}s · ${s.player}`),
      Viz.el("span", null, `${TYPE[s.type] || s.type} on ${s.target}`));
    li.style.transition = "opacity .15s";
    stepsEl.appendChild(li);
    return li;
  });
  const endLi = Viz.el("li");
  endLi.append(Viz.el("b", null, `${((endFrame - F0) / R.fps).toFixed(1)}s · ball won back`), Viz.el("span", null, `${R.team} regain possession`));
  stepsEl.appendChild(endLi);

  const state = { t: 0, playing: false, speed: 1, last: 0 };
  const playBtn = document.getElementById("play"), scrub = document.getElementById("scrub"), clock = document.getElementById("clock");
  scrub.max = N - 1;
  Viz.segmented(document.getElementById("speed-seg"), [["1", "1×"], ["0.5", "½×"]], "1", (v) => { state.speed = +v; }, "Playback speed");
  const node = document.getElementById("replay");
  let layer = null, sx, sy, r;

  Viz.responsive(node, (W) => {
    const sc = Viz.pitchScalesM(W, R.pitch[0], R.pitch[1]);
    sx = sc.sx; sy = sc.sy;
    r = Math.max(4.5, Math.min(8, W / 90));
    node.replaceChildren();
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${sc.height + 20}`).attr("width", W).attr("height", sc.height + 20)
      .attr("role", "img").attr("aria-label", `Replay of ${R.team}'s pressing chain against ${R.opponent}`);
    Viz.pitchM(svg, sx, sy, R.pitch[0], R.pitch[1]);
    svg.append("text").attr("class", "arrow-note").attr("x", sx(0)).attr("y", sc.height + 14).attr("text-anchor", "middle").text(`${R.team} attacking →`);
    layer = svg.append("g");
    layer.append("g").attr("class", "links");
    layer.append("g").attr("class", "players");
    layer.append("circle").attr("class", "ball").attr("r", Math.max(3, r * 0.5)).attr("fill", "var(--ink)").attr("stroke", "var(--surface)").attr("stroke-width", 1.5);
    layer.append("text").attr("class", "label banner").attr("x", sx(-R.pitch[0] / 2) + 10).attr("y", sy(R.pitch[1] / 2) + 18)
      .attr("text-anchor", "start").style("font-size", "14px");
    render(state.t);
  });

  function lerp(a, b, u) { return a && b ? [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] : a || b; }

  function render(t) {
    if (!layer) return;
    const i = Math.min(Math.floor(t), N - 1), u = t - i, A = R.frames[i], B = R.frames[Math.min(i + 1, N - 1)];
    const fr = A.f + (B.f - A.f) * u;
    const pos = R.roster.map((p, k) => lerp(A.p[k], B.p[k], u));
    const ball = lerp(A.b, B.b, u);
    const active = new Set(R.steps.filter((s) => fr >= s.f0 && fr <= s.f1 + 3).map((s) => s.pid));
    const data = R.roster.map((p, k) => Object.assign({}, p, { xy: pos[k] })).filter((d) => d.xy);
    const g = layer.select("g.players").selectAll("g.pl").data(data, (d) => d.id).join((enter) => {
      const e = enter.append("g").attr("class", "pl");
      e.append("circle").attr("class", "ring").attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2);
      e.append("circle").attr("class", "body").attr("stroke", "var(--surface)").attr("stroke-width", 1.5);
      e.append("text").attr("text-anchor", "middle").attr("dominant-baseline", "central").attr("fill", "#fff").attr("font-weight", 700);
      return e;
    });
    g.attr("transform", (d) => `translate(${sx(d.xy[0])},${sy(d.xy[1])})`);
    g.select("circle.body").attr("r", r).attr("fill", (d) => (d.pressing ? "var(--s2)" : "var(--s1)"));
    g.select("circle.ring").attr("r", r + 4).style("display", (d) => (active.has(d.id) ? null : "none"));
    g.select("text").attr("font-size", r >= 6.5 ? 8.5 : 0).text((d) => d.number);
    const links = ball ? R.roster.map((p, k) => (active.has(p.id) && pos[k] ? { id: p.id, xy: pos[k] } : null)).filter(Boolean) : [];
    layer.select("g.links").selectAll("line").data(links, (d) => d.id).join("line")
      .attr("x1", (d) => sx(d.xy[0])).attr("y1", (d) => sy(d.xy[1])).attr("x2", sx(ball[0])).attr("y2", sy(ball[1]))
      .attr("stroke", "var(--s2)").attr("stroke-width", 1.5).attr("stroke-opacity", 0.8);
    if (ball) layer.select("circle.ball").attr("cx", sx(ball[0])).attr("cy", sy(ball[1]));
    const lostIt = R.steps[0].type === "counter_press" ? `${R.team} have just lost the ball` : "";
    layer.select("text.banner").text(fr >= endFrame ? `Ball won back after ${R.seconds.toFixed(1)}s` : fr < R.steps[0].f0 ? lostIt : "");
    stepItems.forEach((li, k) => { const s = R.steps[k]; li.style.opacity = fr >= s.f0 ? 1 : 0.35; li.style.fontWeight = active.has(s.pid) && fr <= s.f1 + 3 && fr >= s.f0 ? 700 : 400; });
    endLi.style.opacity = fr >= endFrame ? 1 : 0.35;
    clock.textContent = ((fr - F0) / R.fps).toFixed(1) + "s";
    scrub.value = t;
  }

  function setPlaying(on) {
    state.playing = on;
    playBtn.textContent = on ? "❚❚ Pause" : "▶ Play";
    playBtn.setAttribute("aria-label", on ? "Pause" : "Play");
    if (on) { state.last = performance.now(); requestAnimationFrame(tick); }
  }
  function tick(now) {
    if (!state.playing) return;
    state.t += ((now - state.last) / 1000) * R.fps * state.speed;
    state.last = now;
    if (state.t >= N - 1) { state.t = N - 1; render(state.t); setPlaying(false); return; }
    render(state.t);
    requestAnimationFrame(tick);
  }
  playBtn.addEventListener("click", () => { if (!state.playing && state.t >= N - 1) state.t = 0; setPlaying(!state.playing); });
  scrub.addEventListener("input", () => { setPlaying(false); state.t = +scrub.value; render(state.t); });
  // play once when the replay first scrolls into view (not for readers who prefer reduced motion)
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); setPlaying(true); } }, { threshold: 0.6 });
    io.observe(node);
  }

  // ================= zones =================
  redraws.push(Viz.responsive(document.getElementById("zones"), (W) => {
    const el = document.getElementById("zones");
    const { sx, sy, height } = Viz.pitchScalesM(W);
    el.replaceChildren();
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${height + 20}`).attr("width", W).attr("height", height + 20)
      .attr("role", "img").attr("aria-label", "Regain rate of pressing chains by starting zone");
    Viz.pitchM(svg, sx, sy);
    const color = d3.scaleSequential(seq()).domain(d3.extent(data.zones, (z) => z.regain));
    const bands = svg.append("g").selectAll("g").data(data.zones).join("g");
    bands.append("rect").attr("x", (z) => sx(z.x0)).attr("y", sy(34)).attr("width", (z) => sx(z.x1) - sx(z.x0)).attr("height", sy(-34) - sy(34))
      .attr("fill", (z) => color(z.regain)).attr("fill-opacity", 0.28);
    svg.append("g").selectAll("circle").data(data.starts).join("circle")
      .attr("cx", (d) => sx(d[0])).attr("cy", (d) => sy(d[1])).attr("r", W < 500 ? 1.4 : 2)
      .attr("fill", (d) => (d[2] ? "var(--s2)" : "var(--muted)")).attr("fill-opacity", (d) => (d[2] ? 0.9 : 0.35));
    Viz.pitchM(svg.append("g"), sx, sy).select("rect").remove();   // redraw lines on top of the shading
    const big = W < 500 ? 15 : 22;
    bands.append("text").attr("class", "label").attr("x", (z) => (sx(z.x0) + sx(z.x1)) / 2).attr("y", sy(34) + big + 6)
      .attr("text-anchor", "middle").style("font-size", big + "px").text((z) => pct(z.regain));
    bands.append("text").attr("class", "label muted").attr("x", (z) => (sx(z.x0) + sx(z.x1)) / 2).attr("y", sy(34) + big + 22)
      .attr("text-anchor", "middle").text((z) => (W < 500 ? `n=${z.chains}` : `of ${fmt.n0(z.chains)} chains`));
    bands.append("rect").attr("x", (z) => sx(z.x0)).attr("y", sy(34)).attr("width", (z) => sx(z.x1) - sx(z.x0)).attr("height", sy(-34) - sy(34))
      .attr("fill", "transparent")
      .on("pointermove", (e, z) => Viz.showTip(e.clientX, e.clientY, z.zone, `${fmt.n0(z.chains)} pressing chains started here`, [
        { value: pct(z.regain), label: "won the ball back (regain)" }, { value: pct(z.wonBack), label: "regain or ball knocked loose" }]))
      .on("pointerleave", Viz.hideTip);
    svg.append("text").attr("class", "arrow-note").attr("x", sx(0)).attr("y", height + 14).attr("text-anchor", "middle").text("pressing team attacking →");
  }));

  // ================= columns =================
  function columns(id, rows, label) {
    redraws.push(Viz.responsive(document.getElementById(id), (W) => {
      const el = document.getElementById(id);
      const H = 230, m = { t: 26, r: 8, b: 44, l: 8 };
      const x = d3.scaleBand().domain(rows.map((d) => d.k)).range([m.l, W - m.r]).padding(0.3);
      const y = d3.scaleLinear().domain([0, 0.5]).range([H - m.b, m.t]);
      const bw = Math.min(24, x.bandwidth());
      el.replaceChildren();
      const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", label);
      svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", "var(--axis)");
      svg.append("line").attr("class", "ref").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(S.regain)).attr("y2", y(S.regain));
      const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (d) => `translate(${x(d.k) + x.bandwidth() / 2},0)`);
      g.append("path").attr("fill", "var(--s1)").attr("d", (d) => {
        const x0 = -bw / 2, x1 = bw / 2, top = y(d.regain), base = y(0), rr = Math.min(4, base - top);
        return `M${x0},${base}V${top + rr}Q${x0},${top} ${x0 + rr},${top}H${x1 - rr}Q${x1},${top} ${x1},${top + rr}V${base}Z`;
      });
      g.append("text").attr("y", (d) => y(d.regain) - 7).attr("text-anchor", "middle").attr("font-size", 13).attr("font-weight", 700).attr("fill", "var(--ink)").text((d) => pct(d.regain));
      g.append("text").attr("y", H - m.b + 17).attr("text-anchor", "middle").attr("font-size", 12.5).attr("fill", "var(--ink)").text((d) => d.k);
      g.append("text").attr("y", H - m.b + 32).attr("text-anchor", "middle").attr("font-size", 11.5).attr("fill", "var(--muted)").text((d) => `n=${fmt.n0(d.chains)}`);
      g.append("rect").attr("x", -x.bandwidth() / 2).attr("y", m.t).attr("width", x.bandwidth()).attr("height", H - m.t).attr("fill", "transparent")
        .on("pointermove", (e, d) => Viz.showTip(e.clientX, e.clientY, d.k, `${fmt.n0(d.chains)} chains`, [{ value: pct(d.regain), label: "won the ball back" }]))
        .on("pointerleave", Viz.hideTip);
    }));
  }
  columns("by-players", data.players.map((d) => Object.assign({}, d, { k: d.k === "1" ? "1 player" : d.k })), "Regain rate by number of players involved");
  columns("by-phase", data.phase, "Regain rate by defensive phase");

  // ================= teams =================
  redraws.push(Viz.responsive(document.getElementById("teams"), (W) => {
    const el = document.getElementById("teams");
    const T = data.teams;
    const H = Math.round(Math.max(320, Math.min(480, W * 0.55)));
    const m = { t: 16, r: 20, b: 50, l: 56 };
    const x = d3.scaleLinear().domain(d3.extent(T, (d) => d.height)).nice().range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0.1, 0.5]).range([H - m.b, m.t]);
    const size = d3.scaleSqrt().domain([0, d3.max(T, (d) => d.c)]).range([0, W < 500 ? 11 : 16]);
    el.replaceChildren();
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Team press height against regain rate");
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(7).tickSize(-(H - m.t - m.b)).tickFormat(""));
    // least-squares trend line, weighted equally by team
    const mx = d3.mean(T, (d) => d.height), my = d3.mean(T, (d) => d.regain);
    const b = d3.sum(T, (d) => (d.height - mx) * (d.regain - my)) / d3.sum(T, (d) => (d.height - mx) ** 2);
    const [xa, xb] = x.domain();
    svg.append("line").attr("x1", x(xa)).attr("x2", x(xb)).attr("y1", y(my + b * (xa - mx))).attr("y2", y(my + b * (xb - mx)))
      .attr("stroke", "var(--axis)").attr("stroke-width", 2);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(7).tickFormat((v) => v + "m").tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".0%")).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", W - m.r).attr("y", H - 10).attr("text-anchor", "end").text("Median press start, metres into the opponent's half →");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${m.t}) rotate(-90)`).attr("text-anchor", "end").text("Pressing chains that win the ball back →");
    svg.append("g").selectAll("circle").data(T.slice().sort((a, b) => b.c - a.c)).join("circle")
      .attr("cx", (d) => x(d.height)).attr("cy", (d) => y(d.regain)).attr("r", (d) => size(d.c))
      .attr("fill", "var(--s1)").attr("fill-opacity", 0.85).attr("stroke", "var(--surface)").attr("stroke-width", 2);
    Viz.placeLabels(svg.append("g"), T.slice().sort((a, b) => b.c - a.c).map((d) => ({ x: x(d.height), y: y(d.regain), r: size(d.c), text: d.t })),
      { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b });
    const pts = T.map((d) => [x(d.height), y(d.regain)]);
    const del = d3.Delaunay.from(pts);
    svg.on("pointermove", (e) => {
      const [px, py] = d3.pointer(e), i = del.find(px, py);
      if (Math.hypot(pts[i][0] - px, pts[i][1] - py) > 30) { Viz.hideTip(); return; }
      const d = T[i];
      Viz.showTip(e.clientX, e.clientY, d.t, `${d.m} match${d.m > 1 ? "es" : ""} · ${d.c} pressing chains`, [
        { value: pct(d.regain), label: "won the ball back" },
        { value: `${d.height > 0 ? "+" : ""}${d.height.toFixed(1)} m`, label: "median press start" },
        { value: d.per100.toFixed(1), label: "chains per 100 opposition phases" },
        { value: pct(d.high), label: "started from a high block" }]);
    }).on("pointerleave", Viz.hideTip);
  }));
  Viz.table(document.getElementById("team-table"), [
    { label: "Team", value: (d) => d.t }, { label: "Matches", num: true, value: (d) => String(d.m) },
    { label: "Chains", num: true, value: (d) => String(d.c) }, { label: "Per 100 opp. phases", num: true, value: (d) => d.per100.toFixed(1) },
    { label: "Median start", num: true, value: (d) => d.height.toFixed(1) + " m" }, { label: "High block", num: true, value: (d) => pct(d.high) },
    { label: "Regain", num: true, value: (d) => pct(d.regain) }, { label: "Regain or loose", num: true, value: (d) => pct(d.wonBack) },
  ], data.teams.slice().sort((a, b) => b.regain - a.regain));

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => redraws.forEach((f) => f()));
})();
