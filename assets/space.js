/* Space between the lines: worked freeze-frame example, volume-vs-space scatter, reception map, table. */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const data = await (await fetch("../data/space_between_lines.json")).json();
  const S = data.summary, YARD = 0.9144;
  const ROLES = [["Midfielder", "Midfielders", "var(--s1)"], ["Attacking mid / winger", "Attacking mids & wingers", "var(--s2)"],
                 ["Forward", "Forwards", "var(--s3)"]];
  const roleColor = Object.fromEntries(ROLES.map(([k, , c]) => [k, c]));
  const byId = Object.fromEntries(data.players.map((p) => [p.id, p]));

  // ---- headline numbers and rule values from the data
  document.getElementById("s-matches").textContent = S.matches;
  document.getElementById("s-rec").textContent = fmt.n0(S.receptions);
  document.getElementById("s-bl").textContent = fmt.n0(S.betweenLines);
  document.getElementById("s-players").textContent = S.players;
  document.getElementById("r-behind").textContent = S.settings.minBehind;
  document.getElementById("r-ahead").textContent = `${S.settings.ahead[0]} to ${S.settings.ahead[1]}`;
  document.getElementById("r-space").textContent = S.settings.spaceM;
  document.getElementById("r-corr").textContent = S.possessionCorr.toFixed(2);

  function facts(ul, rows) {
    ul.replaceChildren(...rows.map(([v, l]) => {
      const li = Viz.el("li"); li.append(Viz.el("b", null, v), Viz.el("span", null, l)); return li;
    }));
  }

  // ================= worked example =================
  const ex = data.example;
  document.getElementById("ex-title").textContent = `${ex.player} receives between the lines`;
  document.getElementById("ex-sub").textContent = `${ex.match}, ${ex.competition}, ${ex.minute}th minute. ${ex.team} attack left to right.`;
  facts(document.getElementById("ex-facts"), [
    [String(ex.behind), "opponents behind him, taken out of the game"],
    [String(ex.ahead), "outfield opponents still between him and goal"],
    [`${ex.nearest.toFixed(1)} m`, "to the nearest opponent: in space"],
  ]);
  Viz.responsive(document.getElementById("example"), (W) => {
    const node = document.getElementById("example");
    const x0 = 30, { sx, sy, k, height } = Viz.pitchScales(W, x0, 120);
    node.replaceChildren();
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${height + 26}`).attr("width", W).attr("height", height + 26)
      .attr("role", "img").attr("aria-label", `Freeze frame: ${ex.player} receiving with ${ex.behind} opponents behind and ${ex.ahead} goal-side`);
    Viz.pitch(svg, sx, sy, { x0, x1: 120 });
    const clip = "exclip";
    svg.append("clipPath").attr("id", clip).append("rect").attr("x", sx(x0)).attr("y", sy(0)).attr("width", sx(120) - sx(x0)).attr("height", sy(80) - sy(0));
    const g = svg.append("g").attr("clip-path", `url(#${clip})`);
    g.append("path").attr("class", "view").attr("d", "M" + ex.visible.map(([x, y]) => `${sx(x)},${sy(y)}`).join("L") + "Z");
    // split line through the receiver
    g.append("line").attr("x1", sx(ex.x)).attr("x2", sx(ex.x)).attr("y1", sy(0)).attr("y2", sy(80)).attr("stroke", "var(--s2)").attr("stroke-width", 1).attr("stroke-opacity", 0.6);
    g.append("circle").attr("cx", sx(ex.x)).attr("cy", sy(ex.y)).attr("r", (ex.nearest / YARD) * k).attr("fill", "none")
      .attr("stroke", "var(--s2)").attr("stroke-width", 1.5);
    const r = Math.max(4.5, Math.min(7, W / 110));
    for (const p of ex.players) {
      if (p.actor) continue;
      const c = g.append("circle").attr("cx", sx(p.x)).attr("cy", sy(p.y)).attr("r", r);
      if (p.tm) c.attr("fill", "var(--s1)").attr("stroke", "var(--surface)").attr("stroke-width", 1.5);
      else if (p.x < ex.x || p.gk) c.attr("fill", "var(--surface)").attr("stroke", "var(--muted)").attr("stroke-width", 1.5);
      else c.attr("fill", "var(--ink)").attr("stroke", "var(--surface)").attr("stroke-width", 1.5);
      if (p.gk && !p.tm) g.append("text").attr("class", "label muted").attr("x", sx(p.x)).attr("y", sy(p.y) - r - 7).attr("text-anchor", "middle").text("GK");
    }
    g.append("circle").attr("cx", sx(ex.x)).attr("cy", sy(ex.y)).attr("r", r + 2).attr("fill", "var(--s2)").attr("stroke", "var(--surface)").attr("stroke-width", 2);
    svg.append("text").attr("class", "label").attr("x", sx(ex.x) + r + 8).attr("y", sy(ex.y) - r - 6).text(`${ex.nearest.toFixed(1)} m`);
    svg.append("text").attr("class", "arrow-note").attr("x", sx(ex.x) - 6).attr("y", height + 18).attr("text-anchor", "end").text(`← ${ex.behind} taken out`);
    svg.append("text").attr("class", "arrow-note").attr("x", sx(ex.x) + 6).attr("y", height + 18).text(`${ex.ahead} goal-side →`);
  });

  // ================= scatter =================
  const state = { role: "all", selected: data.players.find((p) => p.n === ex.player) || data.players[0] };
  const MIN_CHART = 10, FADE_BELOW = 20;   // receptions between the lines: below 10 the share in space is noise
  const median = (arr) => d3.median(arr);
  const medX = median(data.players.map((p) => p.p90)), medY = median(data.players.filter((p) => p.space != null).map((p) => p.space));

  const roleSeg = Viz.segmented(document.getElementById("role-seg"),
    [["all", "All"]].concat(ROLES.map(([k, l]) => [k, l])), "all", (v) => { state.role = v; refresh(); }, "Role");
  const legend = document.getElementById("scatter-legend");
  legend.replaceChildren(...ROLES.map(([, l, c]) => {
    const li = Viz.el("li"); const d = Viz.el("span", "dot"); d.style.background = c; li.append(d, l); return li;
  }));
  const search = document.getElementById("search"), list = document.getElementById("names");
  list.replaceChildren(...data.players.slice().sort((a, b) => a.n.localeCompare(b.n)).map((p) => {
    const o = document.createElement("option"); o.value = `${p.n} (${p.t})`; return o;
  }));
  search.addEventListener("change", () => {
    const p = data.players.find((q) => `${q.n} (${q.t})` === search.value || q.n === search.value);
    if (p) { if (state.role !== "all" && p.r !== state.role) { state.role = "all"; roleSeg.set("all"); } select(p, true); }
  });

  const visible = () => data.players.filter((p) => state.role === "all" || p.r === state.role);
  const scatterNode = document.getElementById("scatter");
  const redrawScatter = Viz.responsive(scatterNode, drawScatter);

  function drawScatter(W) {
    const charted = data.players.filter((p) => p.space != null && p.bl >= MIN_CHART);
    const pl = visible().filter((p) => p.space != null && p.bl >= MIN_CHART);
    const H = Math.round(Math.max(340, Math.min(540, W * 0.6)));
    const m = { t: 14, r: 18, b: 50, l: 54 };
    const x = d3.scaleLinear().domain([0, d3.max(charted, (p) => p.p90)]).nice().range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(charted, (p) => p.space) * 1.05]).nice().range([H - m.b, m.t]);
    const size = d3.scaleSqrt().domain([0, d3.max(data.players, (p) => p.bl)]).range([2.5, W < 500 ? 8 : 11]);
    scatterNode.replaceChildren();
    const svg = d3.select(scatterNode).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Receptions between the lines per 90 against share received in space");
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(8).tickSize(-(H - m.t - m.b)).tickFormat(""));
    svg.append("line").attr("class", "ref").attr("x1", x(medX)).attr("x2", x(medX)).attr("y1", m.t).attr("y2", H - m.b);
    svg.append("line").attr("class", "ref").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(medY)).attr("y2", y(medY));
    svg.append("text").attr("class", "arrow-note").attr("x", x(medX) + 5).attr("y", m.t + 10).text("median");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(8).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat(d3.format(".0%")).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", W - m.r).attr("y", H - 10).attr("text-anchor", "end").text("Receptions between the lines per 90 →");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${m.t}) rotate(-90)`).attr("text-anchor", "end").text("Share received in space →");

    const order = pl.slice().sort((a, b) => b.bl - a.bl);
    svg.append("g").selectAll("circle").data(order).join("circle")
      .attr("cx", (p) => x(p.p90)).attr("cy", (p) => y(p.space)).attr("r", (p) => size(p.bl))
      .attr("fill", (p) => roleColor[p.r]).attr("fill-opacity", (p) => (p.bl >= FADE_BELOW ? 0.9 : 0.35))
      .attr("stroke", "var(--surface)").attr("stroke-width", 1.5);
    const sel = state.selected && pl.includes(state.selected) ? state.selected : null;
    if (sel) svg.append("circle").attr("cx", x(sel.p90)).attr("cy", y(sel.space)).attr("r", size(sel.bl) + 5).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2);

    const ok = pl.filter((p) => p.bl >= FADE_BELOW);
    const topV = ok.slice().sort((a, b) => b.p90 - a.p90).slice(0, W < 500 ? 3 : 6);
    const topS = ok.filter((p) => p.bl >= 30).sort((a, b) => b.space - a.space).slice(0, W < 500 ? 2 : 4);
    const labelled = [...new Set([sel, ...topV, ...topS].filter(Boolean))];
    Viz.placeLabels(svg.append("g"), labelled.map((p) => ({ x: x(p.p90), y: y(p.space), r: size(p.bl), text: p.n })),
      { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b });

    const pts = pl.map((p) => [x(p.p90), y(p.space)]);
    const delaunay = d3.Delaunay.from(pts);
    const ring = svg.append("circle").attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 1.5).style("display", "none");
    const nearest = (e) => { const [mx, my] = d3.pointer(e); const i = delaunay.find(mx, my); return Math.hypot(pts[i][0] - mx, pts[i][1] - my) <= 28 ? i : null; };
    svg.on("pointermove", (e) => {
      const i = nearest(e);
      if (i == null) { ring.style("display", "none"); Viz.hideTip(); return; }
      const p = pl[i];
      ring.style("display", null).attr("cx", pts[i][0]).attr("cy", pts[i][1]).attr("r", size(p.bl) + 4);
      Viz.showTip(e.clientX, e.clientY, p.n, `${p.t} · ${p.r} · ${fmt.n0(p.m)} min`, [
        { value: p.p90.toFixed(1), label: "between the lines per 90", key: roleColor[p.r] },
        { value: fmt.pct(p.space), label: `in space (median ${p.spaceM.toFixed(1)} m)` },
        { value: fmt.pct(p.prog), label: "then moved the ball forward" },
        { value: String(p.bl), label: "receptions between the lines" },
      ]);
    }).on("pointerleave", () => { ring.style("display", "none"); Viz.hideTip(); })
      .on("click", (e) => { const i = nearest(e); if (i != null) select(pl[i], false); });
  }

  // ================= reception map =================
  const mapNode = document.getElementById("map");
  const redrawMap = Viz.responsive(mapNode, drawMap);
  function drawMap(W) {
    const p = state.selected;
    const recs = (data.receptions[p.id] || []);
    const x0 = 36, { sx, sy, k, height } = Viz.pitchScales(W, x0, 120);
    mapNode.replaceChildren();
    const svg = d3.select(mapNode).append("svg").attr("viewBox", `0 0 ${W} ${height}`).attr("width", W).attr("height", height)
      .attr("role", "img").attr("aria-label", `${p.n}: ${recs.length} receptions between the lines`);
    Viz.pitch(svg, sx, sy, { x0, x1: 120 });
    const r = Math.max(3.5, Math.min(5.5, W / 120));
    const g = svg.append("g");
    g.selectAll("circle").data(recs).join("circle")
      .attr("cx", (d) => sx(d[0])).attr("cy", (d) => sy(d[1])).attr("r", r)
      .attr("fill", (d) => (d[2] >= S.settings.spaceM ? "var(--s2)" : "var(--s1)"))
      .attr("stroke", (d) => (d[3] ? "var(--ink)" : "var(--surface)")).attr("stroke-width", (d) => (d[3] ? 1.6 : 1));
    g.selectAll("circle.hit").data(recs).join("circle").attr("class", "hit")
      .attr("cx", (d) => sx(d[0])).attr("cy", (d) => sy(d[1])).attr("r", 12).attr("fill", "transparent")
      .on("pointermove", (e, d) => Viz.showTip(e.clientX, e.clientY, p.n, null, [
        { value: `${d[2].toFixed(1)} m`, label: "to the nearest opponent" },
        { value: d[3] ? "Yes" : "No", label: "moved the ball 10m+ forward or shot" }]))
      .on("pointerleave", Viz.hideTip);
  }

  function select(p, scroll) {
    state.selected = p;
    search.value = `${p.n} (${p.t})`;
    refresh();
    if (scroll) mapNode.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function refresh() {
    const p = state.selected;
    document.getElementById("map-title").textContent = `Where ${p.n} received it`;
    facts(document.getElementById("map-facts"), [
      [`${p.n}`, `${p.t} · ${p.r}`],
      [p.p90.toFixed(1), `receptions between the lines per 90 (${p.bl} in ${fmt.n0(p.m)} minutes, ${p.g} matches)`],
      [fmt.pct(p.share), "of all his receptions"],
      [fmt.pct(p.space), `in space; median distance to the nearest opponent ${p.spaceM.toFixed(1)} m`],
      [fmt.pct(p.prog), "followed by a carry or pass 10m+ forward, or a shot"],
      [p.comp, "tournaments"],
    ]);
    const rows = visible().slice().sort((a, b) => b.p90 - a.p90);
    Viz.table(document.getElementById("table"), [
      { label: "Player", value: (r) => r.n }, { label: "Team", value: (r) => r.t }, { label: "Role", value: (r) => r.r },
      { label: "Min", num: true, value: (r) => fmt.n0(r.m) }, { label: "Between lines", num: true, value: (r) => String(r.bl) },
      { label: "Per 90", num: true, value: (r) => r.p90.toFixed(1) }, { label: "In space", num: true, value: (r) => fmt.pct(r.space) },
      { label: "Median space", num: true, value: (r) => (r.spaceM == null ? "–" : r.spaceM.toFixed(1) + " m") },
      { label: "Moved forward", num: true, value: (r) => fmt.pct(r.prog) },
    ], rows, { onClick: (r) => select(r, true), selected: (r) => r === state.selected });
    redrawScatter();
    redrawMap();
  }
  refresh();
})();
