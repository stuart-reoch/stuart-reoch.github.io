/* Under-23 shortlists by position: scatter per position x cluster, search, shortlist tables. */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const data = await (await fetch("../data/u23.json")).json();
  const byKey = Object.fromEntries(data.positions.map((p) => [p.key, p]));
  const finKey = Object.fromEntries((data.finishing || []).map((p) => [p.key, p]));
  const clusters = Object.keys(data.clusters).map(Number);

  // ---- state, kept in the URL hash so a view can be shared (#pos=CF&cluster=1&view=finishing)
  const hash = new URLSearchParams(location.hash.slice(1));
  const state = {
    pos: byKey[hash.get("pos")] ? hash.get("pos") : "RB",
    cluster: clusters.includes(+hash.get("cluster")) ? +hash.get("cluster") : clusters[0],
    view: hash.get("view") === "finishing" ? "finishing" : "profile",
    selected: null,
  };
  const current = () => (state.view === "finishing" && finKey[state.pos] ? finKey[state.pos] : byKey[state.pos]);

  // ---- headline numbers from the data, so they stay right after each refresh
  const total = (k) => data.positions.reduce((s, p) => s + p[k], 0);
  const leagues = Object.values(data.clusters).flat().length;
  document.getElementById("h-short").textContent = total("shortlisted");
  document.getElementById("s-short").textContent = total("shortlisted");
  document.getElementById("s-qual").textContent = fmt.n0(total("qualifying"));
  document.getElementById("s-leagues").textContent = leagues;
  document.getElementById("s-clusters").textContent = clusters.length;
  if (data.minShots) document.getElementById("min-shots").textContent = data.minShots;
  if (data.finishingModel) {
    const kb = data.finishingModel.kByComponent;
    [["k-sel", kb.selection], ["k-fin", Math.round(data.finishingModel.k / 10) * 10], ["k-plc", Math.round(kb.placement / 5) * 5],
     ["k-acc", Math.round(kb.accuracy / 10) * 10]].forEach(([id, v]) => { const n = document.getElementById(id); if (n) n.textContent = v; });
  }
  document.getElementById("updated").textContent =
    "updated " + new Date(data.updated + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  // ---- metric formatting
  const isPct = (m) => m.includes("%");
  const decimals = (m) => (m.startsWith("xT") ? 3 : m.startsWith("Passes completed") ? 1 : 2);
  const signed = (v, dp) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(dp);
  const fmtVal = (m, v) => (v == null ? "–" : isPct(m) ? Math.round(v) + "%" : v.toFixed(decimals(m)));
  const short = (m) => m === "Above-average finisher %" ? "Chance he's an above-average finisher"
    : m.replace("/90", " per 90").replace("Prog.", "Progressive");
  const lcFirst = (s) => s[0].toLowerCase() + s.slice(1);
  const shotData = (d) => (data.shots && data.shots[state.pos] && data.shots[state.pos][d.id]) || null;
  const card = (d) => (shotData(d) && shotData(d).f) || {};
  // Ranking: the weaker of the two percentiles; in the finishing view, skill-adjusted shot value (his chances
  // valued at his estimated finishing skill, so neither a lucky nor an unlucky season moves it much)
  const rank = (P) => (P.yAbs ? (d) => (card(d).adj != null ? card(d).adj : -1) : (d) => Math.min(d.px, d.py));
  const pBar = data.finishingModel ? data.finishingModel.pBar : 70;

  // ---- controls
  const posSeg = Viz.segmented(document.getElementById("pos-seg"), data.positions.map((p) => [p.key, p.key]), state.pos,
    (v) => { state.pos = v; state.selected = null; update(); }, "Position");
  const viewWrap = document.getElementById("view-wrap");
  const viewSeg = Viz.segmented(document.getElementById("view-seg"), [["profile", "Profile"], ["finishing", "Finishing"]], state.view,
    (v) => { state.view = v; state.selected = null; update(); }, "View");
  const clSeg = Viz.segmented(document.getElementById("cl-seg"), clusters.map((c) => [String(c), String(c)]), String(state.cluster),
    (v) => { state.cluster = +v; update(); }, "League cluster");
  const search = document.getElementById("search");
  const list = document.getElementById("names");
  const label = (d) => `${d.n} (${d.c})`;
  search.addEventListener("change", () => {
    const d = current().players.find((p) => label(p) === search.value || p.n === search.value);
    if (d) select(d);
  });

  function select(d) {
    state.selected = d;
    state.cluster = d.k;
    update();
    document.getElementById("scatter").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // ---- chart
  const node = document.getElementById("scatter");
  const redraw = Viz.responsive(node, draw);

  function draw(W) {
    const P = current(), c = state.cluster;
    const named = P.players.filter((d) => d.k === c);
    const ctx = P.context.filter((d) => d[0] === c);
    const [lx, ly] = P.lines[c];
    const H = Math.round(Math.max(340, Math.min(560, W * 0.62)));
    const m = { t: 16, r: 16, b: 50, l: 58 };

    const xs = named.map((d) => d.x).concat(ctx.map((d) => d[1]));
    const ys = named.map((d) => d.y).concat(ctx.map((d) => d[2]));
    const x = d3.scaleLinear().domain(d3.extent(xs)).nice().range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain(P.yAbs ? [0, 100] : d3.extent(ys)).nice().range([H - m.b, m.t]);

    node.replaceChildren();
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", `${P.name}, cluster ${c}: ${P.x} against ${P.y}`);

    const yFmt = isPct(P.y) ? (v) => v + "%" : null;
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(6).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(W < 500 ? 4 : 7).tickSize(-(H - m.t - m.b)).tickFormat(""));

    // shortlist zone: both metrics at or above the cluster's 70th percentile (finishing view: npxG at the
    // 70th percentile and a fixed bar on the chance he's an above-average finisher)
    svg.append("rect").attr("class", "zone").attr("x", x(lx)).attr("y", m.t)
      .attr("width", Math.max(0, W - m.r - x(lx))).attr("height", Math.max(0, y(ly) - m.t));
    svg.append("line").attr("class", "ref").attr("x1", x(lx)).attr("x2", x(lx)).attr("y1", m.t).attr("y2", H - m.b);
    svg.append("line").attr("class", "ref").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(ly)).attr("y2", y(ly));
    svg.append("text").attr("class", "zone-label").attr("x", W - m.r - 6).attr("y", m.t + 14).attr("text-anchor", "end")
      .text(!P.yAbs ? `both ≥ ${data.threshold}th percentile`
        : W < 560 ? `≥ ${data.threshold}th pct · ≥ ${pBar}% chance`
        : `npxG ≥ ${data.threshold}th pct · ≥ ${pBar}% chance he's above average`);

    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(W < 500 ? 4 : 7).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat(yFmt).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", W - m.r).attr("y", H - 10).attr("text-anchor", "end").text(short(P.x) + " →");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${m.t}) rotate(-90)`).attr("text-anchor", "end").text(short(P.y) + " →");

    const surface = "var(--surface)";
    svg.append("g").selectAll("circle").data(ctx).join("circle")
      .attr("cx", (d) => x(d[1])).attr("cy", (d) => y(d[2])).attr("r", 2.8).attr("fill", "var(--ctx)");
    const order = named.slice().sort((a, b) => a.s - b.s);   // shortlisted drawn on top
    svg.append("g").selectAll("circle").data(order).join("circle")
      .attr("cx", (d) => x(d.x)).attr("cy", (d) => y(d.y)).attr("r", (d) => (d.s ? 6 : 4.5))
      .attr("fill", (d) => (d.s ? "var(--s2)" : "var(--s1)")).attr("stroke", surface).attr("stroke-width", 2);

    // selected player ring + labels: the selected player first, then the best-balanced shortlisted players
    const sel = state.selected && named.find((d) => d.n === state.selected.n && d.c === state.selected.c);
    if (sel) svg.append("circle").attr("cx", x(sel.x)).attr("cy", y(sel.y)).attr("r", 11).attr("fill", "none")
      .attr("stroke", "var(--ink)").attr("stroke-width", 2);
    const key = rank(P);
    const top = named.filter((d) => d.s).sort((a, b) => key(b) - key(a)).slice(0, W < 500 ? 3 : 6);
    const items = (sel ? [sel] : []).concat(top.filter((d) => d !== sel))
      .map((d) => ({ x: x(d.x), y: y(d.y), r: d === sel ? 11 : 6, text: d.n }));
    Viz.placeLabels(svg.append("g"), items, { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b });

    // hover: nearest named player within 28px (Delaunay), with a ring that follows
    const pts = named.map((d) => [x(d.x), y(d.y)]);
    const delaunay = pts.length ? d3.Delaunay.from(pts) : null;
    const ring = svg.append("circle").attr("r", 9).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 1.5).style("display", "none");
    const nearest = (e) => {
      if (!delaunay) return null;
      const [mx, my] = d3.pointer(e);
      const i = delaunay.find(mx, my);
      return Math.hypot(pts[i][0] - mx, pts[i][1] - my) <= 28 ? i : null;
    };
    svg.on("pointermove", (e) => {
      const i = nearest(e);
      if (i == null) { ring.style("display", "none"); Viz.hideTip(); return; }
      const d = named[i];
      ring.style("display", null).attr("cx", pts[i][0]).attr("cy", pts[i][1]);
      const rows = [
        { value: fmtVal(P.x, d.x), label: `${short(P.x)} · ${fmt.ord(d.px)} pct` },
        { value: fmtVal(P.y, d.y), label: P.yAbs ? lcFirst(short(P.y)) : `${short(P.y)} · ${fmt.ord(d.py)} pct` },
        { value: d.a.toFixed(1), label: `years old · ${fmt.n0(d.m)} minutes` },
      ];
      if (d.sh != null) rows.push({ value: String(d.sh), label: `non-penalty shots · ${Math.round(d.ot)}% on target` });
      rows.push({ value: d.s ? "Shortlisted" : P.yAbs ? "Not shortlisted" : `Weaker metric: ${fmt.ord(Math.min(d.px, d.py))} pct`, label: "" });
      const sd = shotData(d);
      let extra = null;
      if (sd) {
        extra = Viz.el("div");
        if (sd.f) extra.appendChild(finishingCard(sd.f, !P.yAbs));   // the finishing view already shows the chance above
        extra.appendChild(goalMap(sd));
      }
      Viz.showTip(e.clientX, e.clientY, d.n, `${d.c} · ${d.l}`, rows, extra);
    }).on("pointerleave", () => { ring.style("display", "none"); Viz.hideTip(); })
      .on("click", (e) => { const i = nearest(e); if (i != null) { state.selected = named[i]; update(false); } });
  }

  // ---- finishing card for the tooltip. First his skill with luck stripped out (what the shortlist uses), then
  // this season as it happened, with the goals won or lost split four ways
  function finishingCard(f, showChance) {
    const wrap = Viz.el("div", "tt-goal");
    const row = (value, label) => {
      const line = Viz.el("div", "tt-row");
      line.append(Viz.el("b", null, value), Viz.el("span", null, label));
      wrap.appendChild(line);
    };
    wrap.appendChild(Viz.el("div", "tt-sub", "Skill, with luck stripped out"));
    if (f.sk != null) {
      row(f.adj.toFixed(2), `skill-adjusted shot value per 90 · ${fmt.ord(f.adjp)} pct`);
      if (showChance) row(f.p + "%", "chance he's an above-average finisher");
      row(signed(f.sk, 1), `finishing goals per 100 shots vs his league (80% range ${signed(f.lo, 1)} to ${signed(f.hi, 1)})`);
    } else {
      row("–", `needs ${data.minShots}+ shots to estimate (${f.n} so far)`);
    }
    wrap.appendChild(Viz.el("div", "tt-sub", "This season, luck included"));
    row(f.sv.toFixed(2), `shot value per 90 (post-shot xG) · ${fmt.ord(f.svp)} pct`);
    const parts = [["Shot selection", f.sel], ["Accuracy", f.acc], ["Placement", f.plc], ["Keeper & luck", f.luck]];
    const total = parts.reduce((s, p) => s + p[1], 0);
    row(signed(total, 1), `goals vs an average shooter with his ${f.n} shots:`);
    const W = 240, rh = 15, lw = 92, H = parts.length * rh + 4;
    const lim = Math.max(1, d3.max(parts, (p) => Math.abs(p[1])));
    const x = d3.scaleLinear().domain([-lim, lim]).range([lw, W - 34]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
    svg.append("line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", H).attr("stroke", "var(--axis)");
    parts.forEach(([name, v], i) => {
      const y = 2 + i * rh;
      svg.append("text").attr("x", 0).attr("y", y + rh / 2).attr("dominant-baseline", "central").attr("font-size", 11)
        .attr("fill", "var(--muted)").text(name);
      svg.append("rect").attr("x", Math.min(x(0), x(v))).attr("y", y + 3).attr("width", Math.abs(x(v) - x(0)))
        .attr("height", rh - 6).attr("rx", 2).attr("fill", i === 3 ? "var(--ctx)" : "var(--s1)");   // luck: not skill
      svg.append("text").attr("x", v >= 0 ? x(v) + 4 : x(0) + 4).attr("y", y + rh / 2).attr("dominant-baseline", "central")
        .attr("font-size", 11).attr("font-weight", 600).attr("fill", "var(--ink)").text(signed(v, 1));
    });
    wrap.appendChild(svg.node());
    wrap.appendChild(Viz.el("div", "tt-note", "Keeper & luck (grey) is left out of the skill numbers."));
    return wrap;
  }

  // ---- goal-mouth map for the tooltip: where each non-penalty shot crossed the goal line, shooter's view
  // (Impect y > 0 is the shooter's left, so it's drawn on the left). Goal 7.32m x 2.44m.
  function goalMap(m) {
    const k = 23, Y = 5, Z = 3.1, pad = 7;   // shows 5m either side of centre; wider misses sit at the edge
    const W = 2 * Y * k + 2 * pad, H = Z * k + 2 * pad;
    const sx = (y) => pad + (Y - Math.max(-Y, Math.min(Y, y))) * k;
    const sy = (z) => pad + (Z - Math.max(0, Math.min(Z, z))) * k;
    const wrap = Viz.el("div", "tt-goal");
    wrap.appendChild(Viz.el("div", "tt-sub", "Where his shots crossed the goal line (shooter's view)"));
    const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
    svg.append("line").attr("x1", 0).attr("x2", W).attr("y1", sy(0)).attr("y2", sy(0)).attr("stroke", "var(--axis)").attr("stroke-width", 1.5);
    svg.append("path").attr("d", `M${sx(3.66)},${sy(0)}V${sy(2.44)}H${sx(-3.66)}V${sy(0)}`)
      .attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2.5);
    const order = m.p.slice().sort((a, b) => b[2] - a[2]);   // goals drawn last, on top
    svg.append("g").selectAll("circle").data(order).join("circle")
      .attr("cx", (p) => sx(p[0])).attr("cy", (p) => sy(p[1])).attr("r", 3.4)
      .attr("fill", (p) => (p[2] === 0 ? "var(--s2)" : p[2] === 1 ? "var(--s1)" : "none"))
      .attr("stroke", (p) => (p[2] === 2 ? "var(--muted)" : "var(--surface)")).attr("stroke-width", (p) => (p[2] === 2 ? 1.3 : 1));
    wrap.appendChild(svg.node());
    const n = (o) => m.p.filter((p) => p[2] === o).length;
    const legend = Viz.el("div", "tt-legend");
    [["var(--s2)", true, `${n(0)} goal${n(0) === 1 ? "" : "s"}`], ["var(--s1)", true, `${n(1)} saved`], ["var(--muted)", false, `${n(2)} off target`]]
      .forEach(([c, filled, text]) => {
        const item = Viz.el("span");
        const dot = Viz.el("i");
        dot.style.cssText = filled ? `background:${c}` : `border:1.3px solid ${c}`;
        item.append(dot, document.createTextNode(text));
        legend.appendChild(item);
      });
    if (m.b) legend.appendChild(Viz.el("span", null, `${m.b} blocked (not shown)`));
    wrap.appendChild(legend);
    return wrap;
  }

  // ---- text, tables, search list
  function update(scroll) {
    if (!finKey[state.pos]) state.view = "profile";
    const P = current(), c = state.cluster, fin = P !== byKey[state.pos];
    posSeg.set(state.pos);
    clSeg.set(String(c));
    viewSeg.set(state.view);
    viewWrap.hidden = !finKey[state.pos];
    history.replaceState(null, "", `#pos=${state.pos}&cluster=${c}${fin ? "&view=finishing" : ""}`);
    const named = P.players.filter((d) => d.k === c);
    const nCtx = P.context.filter((d) => d[0] === c).length;
    const lc = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);   // keeps "xT", "npxG"
    document.getElementById("chart-title").textContent =
      `${P.name}${fin ? " (finishing)" : ""}: ${lc(short(P.x))} against ${lc(short(P.y))}`;
    document.getElementById("chart-sub").textContent =
      `Cluster ${c} (${data.clusters[c].join(", ")}). ${nCtx + named.length} qualifying players` +
      (fin ? ` with ${data.minShots}+ non-penalty shots` : "") +
      `, ${named.length} under 23, ${named.filter((d) => d.s).length} shortlisted. ` +
      (!P.yAbs ? `Lines mark the cluster's ${data.threshold}th percentile on each metric.`
        : `The vertical line is the cluster's ${data.threshold}th percentile for npxG; the horizontal line is a ${pBar}% chance` +
          ` he finishes better than his league's average. That chance comes from accuracy and placement only, each shrunk by` +
          ` how much his shot count can tell us, with keeper saves and luck taken out. A big season on few shots won't clear it.`);
    document.getElementById("zone-legend").textContent = P.yAbs
      ? `npxG at or above the cluster's ${data.threshold}th percentile and at least a ${pBar}% chance he's an above-average finisher`
      : `Both metrics at or above the cluster's ${data.threshold}th percentile`;
    document.getElementById("short-legend").textContent = P.yAbs
      ? "Shortlisted under-23 (gets chances and is likely a genuinely good finisher)"
      : `Shortlisted under-23 (both metrics at or above the ${data.threshold}th percentile)`;
    document.getElementById("short-sub").textContent = P.yAbs
      ? "Every cluster, sorted by skill-adjusted shot value per 90: his chances valued at his estimated finishing skill, so a lucky or unlucky season barely moves it. Select a row to find the player on the chart."
      : "Every cluster, sorted by the weaker of the two percentiles, so balanced profiles rise to the top. Select a row to find the player on the chart.";

    list.replaceChildren(...P.players.slice().sort((a, b) => a.n.localeCompare(b.n)).map((d) => {
      const o = document.createElement("option"); o.value = label(d); return o;
    }));
    if (!state.selected) search.value = "";

    const cols = [
      { label: "Player", value: (d) => d.n },
      { label: "Club", value: (d) => d.c },
      { label: "League", value: (d) => d.l },
      { label: "Cl.", num: true, value: (d) => String(d.k) },
      { label: "Age", num: true, value: (d) => d.a.toFixed(1) },
      { label: "Min", num: true, value: (d) => fmt.n0(d.m) },
      { label: short(P.x), num: true, value: (d) => [fmtVal(P.x, d.x), `(${d.px})`] },
      { label: P.yAbs ? "Chance above avg." : short(P.y), num: true, value: (d) => (P.yAbs ? fmtVal(P.y, d.y) : [fmtVal(P.y, d.y), `(${d.py})`]) },
    ];
    if (fin) cols.push({ label: "Skill-adj. value /90", num: true,
                         value: (d) => (card(d).adj != null ? [card(d).adj.toFixed(2), `(${card(d).adjp})`] : "–") },
                       { label: "Skill /100 shots", num: true, value: (d) => (card(d).sk != null ? signed(card(d).sk, 1) : "–") },
                       { label: "Shots", num: true, value: (d) => String(d.sh) });
    const isSel = (d) => state.selected && d.n === state.selected.n && d.c === state.selected.c;
    const key = rank(P);
    const sl = P.players.filter((d) => d.s).sort((a, b) => key(b) - key(a));
    document.getElementById("short-title").textContent = `${P.name}${fin ? " (finishing)" : ""}: ${sl.length} shortlisted under-23${sl.length === 1 ? "" : "s"}`;
    Viz.table(document.getElementById("short-table"), cols, sl, { onClick: select, selected: isSel });
    const all = named.slice().sort((a, b) => key(b) - key(a));
    document.getElementById("all-summary").textContent = `All ${all.length} under-23s in cluster ${c} (table view of the chart)`;
    Viz.table(document.getElementById("all-table"), cols, all, { onClick: select, selected: isSel });
    redraw();
  }
  update();
})();
