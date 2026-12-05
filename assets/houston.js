/* Houston Dynamo 2026 season review: results vs expected points, style strips, xG chain origins and explorer,
   chain involvement table, pass network, player pass maps, production by position slot and signing targets. */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const D = await (await fetch("../data/houston.json")).json();
  const HOU = D.squadId;
  const ABBR = { GOALKEEPER: "GK", CENTRAL_DEFENDER: "CB", LEFT_WINGBACK_DEFENDER: "LB", RIGHT_WINGBACK_DEFENDER: "RB",
                 DEFENSE_MIDFIELD: "DM", CENTRAL_MIDFIELD: "CM", ATTACKING_MIDFIELD: "AM", LEFT_WINGER: "LW",
                 RIGHT_WINGER: "RW", CENTER_FORWARD: "CF" };
  const POSNAME = { GK: "Goalkeeper", CB: "Centre back", LB: "Left back", RB: "Right back", DM: "Defensive midfielder",
                    CM: "Central midfielder", AM: "Attacking midfielder", LW: "Left winger", RW: "Right winger", CF: "Centre forward" };
  const short = (m) => m.replace("/90", " per 90").replace("Prog.", "Progressive");
  const dec = (m) => (m.startsWith("xT") ? 3 : m.startsWith("Passes completed") ? 1 : m.includes("%") ? 0 : 2);
  const val = (m, v) => (v == null ? "–" : m.includes("%") ? Math.round(v) + "%" : v.toFixed(dec(m)));
  const setText = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  const me = D.table.find((t) => t.id === HOU);
  const teamName = (id) => (D.table.find((t) => t.id === +id) || {}).n || id;
  const shortTeam = (n) => n.replace("Los Angeles FC", "LAFC").replace("Los Angeles Galaxy", "LA Galaxy").replace(/ FC$| SC$|^FC /, "");
  const dateFmt = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  // ---------------------------------------------------------------- headline numbers
  const cfSlot = D.slots.find((s) => s.pos === "CF");
  const cfNpxg = cfSlot && cfSlot.metrics.find((m) => m.m === "npxG/90");
  setText("updated", "updated " + new Date(D.updated + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  setText("h-pos", fmt.ord(D.ranks.pts));
  setText("h-xpos", fmt.ord(D.ranks.xPts));
  setText("s-pts", me.pts); setText("s-pts-l", `points, ${fmt.ord(D.ranks.pts)} of ${D.teams}`);
  setText("s-xpts", me.xpts.toFixed(1)); setText("s-xpts-l", `expected points, ${fmt.ord(D.ranks.xPts)}`);
  setText("s-open", D.origins.openPlay.toFixed(1)); setText("s-open-l", `open-play npxG, ${fmt.ord(D.origins.openPlayRank)}`);
  if (cfNpxg) { setText("s-cf", cfNpxg.v.toFixed(2)); setText("s-cf-l", `npxG per 90 from the striker slot, ${fmt.ord(cfNpxg.rank)}`); }
  const over = D.table.map((t) => ({ ...t, d: t.pts - t.xpts })).sort((a, b) => b.d - a.d);
  const overRank = over.findIndex((t) => t.id === HOU) + 1;
  const ahead = over.slice(0, overRank - 1).map((t) => shortTeam(t.n));
  setText("overperf", `Houston took ${(me.pts - me.xpts).toFixed(1)} points more than their chances were worth` +
    (ahead.length ? `. Only ${ahead.slice(0, -1).join(", ")}${ahead.length > 1 ? " and " : ""}${ahead[ahead.length - 1]} beat their expected points by more.` : ", more than any other team."));
  setText("similar", D.similar.map((s) => shortTeam(s.n).replace(/^LA Galaxy$/, "the LA Galaxy")).reduce((a, n, i, arr) => a + (i === 0 ? "" : i === arr.length - 1 ? " and " : ", ") + n, ""));
  const midRank = D.origins.rank[D.origins.labels.indexOf("Won in middle third")];
  setText("origin-note", `Set pieces gave Houston ${Math.round(D.origins.setPieceShare * 100)}% of their non-penalty xG (the median team: ` +
    `${Math.round(D.origins.setPieceShareMedian * 100)}%). Open play produced ${D.origins.openPlay.toFixed(1)}, ${fmt.ord(D.origins.openPlayRank)} in MLS, ` +
    (midRank === D.teams ? "and balls won in the middle third led to fewer expected goals than for any other team."
      : `and balls won in the middle third ranked ${fmt.ord(midRank)}.`));
  if (D.clusters) {
    const all = Object.values(D.clusters).flat().map((l) => l.replace(/ (2026|26\/27)$/, "").replace("Major League Soccer", "MLS"))
      .sort((x, y) => (x === "MLS" ? -1 : y === "MLS" ? 1 : x.localeCompare(y)));
    setText("league-list", all.slice(0, -1).join(", ") + " and " + all[all.length - 1]);
  }
  if (D.clusters) setText("cluster-peers", D.clusters[D.homeCluster].filter((l) => !l.startsWith("Major League Soccer"))
    .map((l) => l.replace(/ (2026|26\/27)$/, "")).join(", "));

  // shared: a simple linear chart frame
  function frame(node, W, H, m) {
    node.replaceChildren();
    return d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
  }
  const hover = (sel, tip) => sel.on("pointermove", (e, d) => tip(e, d)).on("pointerleave", () => Viz.hideTip());

  // ---------------------------------------------------------------- 1. points against expected points
  const resultsNode = document.getElementById("results");
  Viz.responsive(resultsNode, (W) => {
    const H = Math.round(Math.max(320, Math.min(480, W * 0.56))), m = { t: 14, r: 18, b: 46, l: 52 };
    const svg = frame(resultsNode, W, H, m);
    const lo = Math.floor(d3.min(D.table, (t) => Math.min(t.pts, t.xpts)) / 5) * 5, hi = Math.ceil(d3.max(D.table, (t) => Math.max(t.pts, t.xpts)) / 5) * 5;
    const x = d3.scaleLinear().domain([lo, hi]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([lo, hi]).range([H - m.b, m.t]);
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickSize(-(H - m.t - m.b)).tickFormat(""));
    svg.append("line").attr("class", "ref").attr("x1", x(lo)).attr("y1", y(lo)).attr("x2", x(hi)).attr("y2", y(hi)).attr("stroke-dasharray", "4 4");
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(6).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", W - m.r).attr("y", H - 10).attr("text-anchor", "end").text("Expected points →");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${m.t}) rotate(-90)`).attr("text-anchor", "end").text("Points →");
    if (W >= 560) svg.append("text").attr("class", "arrow-note").attr("x", x(lo) + 8).attr("y", m.t + 14).text("won more than their chances deserved");
    const order = D.table.slice().sort((a, b) => (a.id === HOU) - (b.id === HOU));
    hover(svg.append("g").selectAll("circle").data(order).join("circle")
      .attr("cx", (d) => x(d.xpts)).attr("cy", (d) => y(d.pts)).attr("r", (d) => (d.id === HOU ? 7.5 : 5))
      .attr("fill", (d) => (d.id === HOU ? "var(--s2)" : "var(--ctx)")).attr("stroke", "var(--surface)").attr("stroke-width", 1.5),
      (e, d) => Viz.showTip(e.clientX, e.clientY, d.n, `${fmt.ord(d.pos)} in the table`, [
        { value: String(d.pts), label: "points" }, { value: d.xpts.toFixed(1), label: "expected points" },
        { value: `${d.gf}–${d.ga}`, label: "goals for and against" }, { value: `${d.xg.toFixed(1)}–${d.xga.toFixed(1)}`, label: "xG for and against" }]));
    const lab = [me].concat(over.filter((t) => t.id !== HOU).slice(0, 2), over.slice(-2))
      .map((t) => ({ x: x(t.xpts), y: y(t.pts), r: t.id === HOU ? 8 : 5, text: shortTeam(t.n), cls: t.id === HOU ? null : "muted" }));
    Viz.placeLabels(svg.append("g"), lab, { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b });
  });

  // ---------------------------------------------------------------- 2. running points vs expected points
  const tlNode = document.getElementById("timeline");
  let cp = 0, cx = 0;
  const run = D.matches.map((g, i) => ({ ...g, i: i + 1, cp: (cp += g.pts), cx: (cx += g.xpts) }));
  Viz.responsive(tlNode, (W) => {
    const H = Math.round(Math.max(240, Math.min(340, W * 0.38))), m = { t: 14, r: 46, b: 40, l: 44 };
    const svg = frame(tlNode, W, H, m);
    const x = d3.scaleLinear().domain([0, run.length]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(run, (d) => Math.max(d.cp, d.cx))]).nice().range([H - m.b, m.t]);
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.min(10, run.length / 3)).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", W - m.r).attr("y", H - 8).attr("text-anchor", "end").text("Match →");
    const pts = [{ i: 0, cp: 0, cx: 0 }].concat(run);
    const line = (k) => d3.line().x((d) => x(d.i)).y((d) => y(d[k]));
    svg.append("path").attr("d", line("cx")(pts)).attr("fill", "none").attr("stroke", "var(--s1)").attr("stroke-width", 2.5);
    svg.append("path").attr("d", line("cp")(pts)).attr("fill", "none").attr("stroke", "var(--s2)").attr("stroke-width", 2.5);
    const last = run[run.length - 1];
    svg.append("text").attr("class", "label").attr("x", x(last.i) + 6).attr("y", y(last.cp)).attr("dominant-baseline", "central").text(last.cp);
    svg.append("text").attr("class", "label muted").attr("x", x(last.i) + 6).attr("y", y(last.cx)).attr("dominant-baseline", "central").text(last.cx.toFixed(1));
    const guide = svg.append("line").attr("class", "ref").attr("y1", m.t).attr("y2", H - m.b).style("display", "none");
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", H - m.t - m.b).attr("fill", "transparent")
      .on("pointermove", (e) => {
        const i = Math.max(1, Math.min(run.length, Math.round(x.invert(d3.pointer(e)[0]))));
        const g = run[i - 1];
        guide.style("display", null).attr("x1", x(i)).attr("x2", x(i));
        Viz.showTip(e.clientX, e.clientY, `${g.h ? "vs" : "at"} ${g.o}`, `${dateFmt(g.d)} · match ${g.i}`, [
          { value: `${g.gf}–${g.ga}`, label: `score, ${g.pts} point${g.pts === 1 ? "" : "s"}` },
          { value: `${g.xg.toFixed(2)}–${g.xga.toFixed(2)}`, label: `xG, ${g.xpts.toFixed(2)} expected points` },
          { value: `${g.cp} vs ${g.cx.toFixed(1)}`, label: "running points vs expected" }]);
      })
      .on("pointerleave", () => { guide.style("display", "none"); Viz.hideTip(); });
  });

  // ---------------------------------------------------------------- 3. style strips
  const STYLE_ENDS = { ppda: ["presses less", "presses more"], possession: ["less of the ball", "more of the ball"],
    passes_per_game: ["fewer passes", "more passes"], directness: ["patient", "direct"], speed: ["slower", "faster"], strength: ["weaker", "stronger"] };
  const styleNode = document.getElementById("style");
  Viz.responsive(styleNode, (W) => {
    const rowH = 84, m = { t: 6, r: 22, b: 0, l: 22 }, H = m.t + m.b + rowH * D.style.length;
    const svg = frame(styleNode, W, H, m);
    D.style.forEach((s, i) => {
      const g = svg.append("g").attr("transform", `translate(0,${m.t + i * rowH})`);
      const vals = Object.entries(s.values).map(([id, v]) => ({ id: +id, v }));
      const ext = d3.extent(vals, (d) => d.v);
      const x = d3.scaleLinear().domain(s.better === "low" ? [ext[1], ext[0]] : ext).range([m.l, W - m.r]);
      const ends = STYLE_ENDS[s.key] || ["", ""];
      g.append("text").attr("x", m.l).attr("y", 14).attr("font-weight", 650).attr("font-size", 14).attr("fill", "var(--ink)").text(s.label);
      const narrow = W < 560;
      g.append("text").attr("x", narrow ? W / 2 : W - m.r).attr("y", narrow ? 62 : 14).attr("text-anchor", narrow ? "middle" : "end")
        .attr("font-size", narrow ? 12 : 13).attr("font-weight", 650)
        .attr("fill", s.rank > D.teams * 0.8 || s.rank <= D.teams * 0.2 ? "var(--s2)" : "var(--muted)")
        .text(narrow ? `${fmt.ord(s.rank)} of ${vals.length}` : `Houston: ${fmt.ord(s.rank)} of ${vals.length}`);
      g.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", 40).attr("y2", 40).attr("stroke", "var(--grid)").attr("stroke-width", 6).attr("stroke-linecap", "round");
      g.append("text").attr("class", "arrow-note").attr("x", m.l).attr("y", 62).text("← " + ends[0]);
      g.append("text").attr("class", "arrow-note").attr("x", W - m.r).attr("y", 62).attr("text-anchor", "end").text(ends[1] + " →");
      const order = vals.sort((a, b) => (a.id === HOU) - (b.id === HOU));
      const f = s.key === "possession" ? (v) => Math.round(v * 100) + "%" : s.key === "passes_per_game" ? (v) => Math.round(v)
        : s.key === "strength" ? (v) => v.toFixed(2) : (v) => v.toFixed(2);
      hover(g.selectAll("circle").data(order).join("circle").attr("cx", (d) => x(d.v)).attr("cy", 40)
        .attr("r", (d) => (d.id === HOU ? 8 : 5)).attr("fill", (d) => (d.id === HOU ? "var(--s2)" : "var(--ctx)"))
        .attr("stroke", "var(--surface)").attr("stroke-width", 1.5),
        (e, d) => Viz.showTip(e.clientX, e.clientY, teamName(d.id), s.label, [{ value: f(d.v), label: "" }]));
    });
  });

  // ---------------------------------------------------------------- 4. chain origins
  const oNode = document.getElementById("origins");
  Viz.responsive(oNode, (W) => {
    const L = D.origins.labels, rowH = 46, m = { t: 8, r: 70, b: 8, l: Math.min(170, W * 0.36) }, H = m.t + m.b + rowH * L.length;
    const svg = frame(oNode, W, H, m);
    const x = d3.scaleLinear().domain([0, d3.max(D.origins.team.concat(D.origins.median))]).nice().range([m.l, W - m.r]);
    L.forEach((lab, i) => {
      const y0 = m.t + i * rowH;
      svg.append("text").attr("x", m.l - 10).attr("y", y0 + 17).attr("text-anchor", "end").attr("font-size", 13.5).attr("fill", "var(--ink)").text(lab);
      svg.append("text").attr("x", m.l - 10).attr("y", y0 + 33).attr("text-anchor", "end").attr("class", "arrow-note")
        .style("fill", D.origins.rank[i] > D.teams * 0.8 ? "var(--warn)" : null).text(`${fmt.ord(D.origins.rank[i])} in MLS`);
      [[D.origins.team[i], "var(--s2)", 4], [D.origins.median[i], "var(--ctx)", 22]].forEach(([v, c, dy]) => {
        svg.append("rect").attr("x", m.l).attr("y", y0 + dy).attr("width", Math.max(1, x(v) - m.l)).attr("height", 15).attr("rx", 3).attr("fill", c);
        svg.append("text").attr("x", x(v) + 6).attr("y", y0 + dy + 8).attr("dominant-baseline", "central").attr("font-size", 12.5)
          .attr("font-weight", c === "var(--s2)" ? 700 : 500).attr("fill", c === "var(--s2)" ? "var(--ink)" : "var(--muted)").text(v.toFixed(1));
      });
    });
  });

  // ---------------------------------------------------------------- 5. chain explorer
  const C = D.chains, chainState = { origin: "all", player: -1, show: "goals", focus: null };
  const pName = (i) => C.players[i];
  const involved = (c, p) => c.s.some((s) => s[5] === p);
  Viz.segmented(document.getElementById("origin-seg"), [["all", "All"]].concat(D.origins.labels.map((l) => [l, l.replace("Won in ", "")])),
    "all", (v) => { chainState.origin = v; chainState.focus = null; drawChains(); }, "How the chain started");
  Viz.segmented(document.getElementById("show-seg"), [["goals", "Goals"], ["big", "xG 0.2+"], ["all", "All"]], "goals",
    (v) => { chainState.show = v; chainState.focus = null; drawChains(); }, "Which chains");
  const psel = document.getElementById("player-select");
  const counts = C.players.map((_, i) => C.list.filter((c) => involved(c, i)).length);
  [[-1, "Everyone"]].concat(C.players.map((n, i) => [i, n]).filter(([i]) => counts[i] >= 5).sort((a, b) => counts[b[0]] - counts[a[0]]))
    .forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = v < 0 ? t : `${t} (${counts[v]})`; psel.appendChild(o); });
  psel.addEventListener("change", () => { chainState.player = +psel.value; chainState.focus = null; drawChains(); });
  const chainNode = document.getElementById("chains");
  const ACT = { p: "pass", c: "carry", s: "shot", w: "wins the ball" };
  function showSteps(c) {
    const list = document.getElementById("chain-steps");
    if (!c) { setText("steps-title", "Hover a shot"); setText("steps-sub", "The move behind it will appear here, step by step."); list.replaceChildren(); return; }
    setText("steps-title", `${c.h ? "vs" : "at"} ${c.o}, ${dateFmt(c.d)}`);
    setText("steps-sub", `${c.origin} · ${c.xg.toFixed(2)} xG${c.g ? " · goal" : ""}`);
    const items = [];
    c.s.forEach((s, i) => {
      const prev = items[items.length - 1];
      const text = s[0] === "s" ? `shot (${s[6].toFixed(2)} xG)${s[7] ? ", scores" : ""}` : s[0] === "p" && !s[6] ? "pass, not completed" : ACT[s[0]];
      if (prev && prev.p === s[5] && s[0] !== "s") { prev.acts.push(text); return; }
      items.push({ p: s[5], acts: [text] });
    });
    list.replaceChildren(...items.map((it) => {
      const li = Viz.el("li");
      li.append(Viz.el("b", null, pName(it.p)), Viz.el("span", null, it.acts.join(", then ")));
      return li;
    }));
  }
  function filtered() {
    return C.list.filter((c) => (chainState.origin === "all" || c.origin === chainState.origin)
      && (chainState.player < 0 || involved(c, chainState.player))
      && (chainState.show === "all" || (chainState.show === "goals" ? c.g > 0 : c.xg >= 0.2)));
  }
  let drawChains = () => {};
  Viz.responsive(chainNode, (W) => {
    drawChains = () => {
      const { sx, sy, k, height } = Viz.pitchScalesM(W);
      chainNode.replaceChildren();
      const svg = d3.select(chainNode).append("svg").attr("viewBox", `0 0 ${W} ${height}`).attr("width", W).attr("height", height)
        .attr("role", "img").attr("aria-label", "Houston's xG chains drawn on a pitch, attacking left to right");
      Viz.pitchM(svg, sx, sy);
      const list = filtered().slice().sort((a, b) => a.xg - b.xg);
      setText("chain-count", `${list.length} chain${list.length === 1 ? "" : "s"}, ${d3.sum(list, (c) => c.xg).toFixed(1)} xG, ${d3.sum(list, (c) => c.g)} goals. Houston attack left to right.`);
      const faint = list.length > 120 ? 0.16 : list.length > 40 ? 0.3 : 0.55;
      const layer = svg.append("g");
      const drawOne = (g, c, strong) => {
        c.s.forEach((s) => {
          if (s[0] === "w") { g.append("circle").attr("cx", sx(s[1])).attr("cy", sy(s[2])).attr("r", strong ? 4 : 2.2).attr("fill", "none").attr("stroke", "var(--s1)").attr("stroke-width", 1.5); return; }
          const line = g.append("line").attr("x1", sx(s[1])).attr("y1", sy(s[2])).attr("x2", sx(s[3])).attr("y2", sy(s[4]))
            .attr("stroke", s[0] === "s" ? (c.g ? "var(--s2)" : "var(--ink)") : "var(--s1)")
            .attr("stroke-width", strong ? 2.2 : 1.1).attr("stroke-linecap", "round");
          if (s[0] === "c") line.attr("stroke-dasharray", "3 3");
          if (s[0] === "p" && !s[6]) line.attr("stroke-dasharray", "1 3");
          if (s[0] === "s") line.attr("stroke-opacity", strong ? 0.9 : 0.5);
        });
      };
      list.forEach((c) => drawOne(layer.append("g").attr("opacity", faint), c, false));
      const focusLayer = svg.append("g");
      const shotOf = (c) => c.s.filter((s) => s[0] === "s").pop();
      const r = (c) => Math.max(2.5, Math.sqrt(c.xg) * 15) * Math.min(1, W / 700) + 1;
      const dots = svg.append("g").selectAll("circle").data(list.filter(shotOf)).join("circle")
        .attr("cx", (c) => sx(shotOf(c)[1])).attr("cy", (c) => sy(shotOf(c)[2])).attr("r", r)
        .attr("fill", (c) => (c.g ? "var(--s2)" : "var(--surface)")).attr("stroke", (c) => (c.g ? "var(--surface)" : "var(--ink)"))
        .attr("stroke-width", 1.2).style("cursor", "pointer");
      const focus = (c) => {
        focusLayer.selectAll("*").remove();
        layer.attr("opacity", c ? 0.35 : 1);
        if (c) drawOne(focusLayer, c, true);
        showSteps(c);
      };
      dots.on("pointerenter", (e, c) => { chainState.focus = c; focus(c); })
        .on("click", (e, c) => { chainState.focus = c; focus(c); });
      focus(chainState.focus && list.includes(chainState.focus) ? chainState.focus : null);
    };
    drawChains();
  });

  // ---------------------------------------------------------------- 6. chain involvement table
  Viz.table(document.getElementById("chain-table"), [
    { label: "Player", value: (d) => d.n },
    { label: "Position", value: (d) => POSNAME[ABBR[d.pos]] || d.pos },
    { label: "Min", num: true, value: (d) => fmt.n0(d.m) },
    { label: "Chains", num: true, value: (d) => String(d.chains) },
    { label: "xG chain /90", num: true, value: (d) => [d.chain.toFixed(2), `(${d.chainPct})`] },
    { label: "xG build-up /90", num: true, value: (d) => [d.build.toFixed(2), `(${d.buildPct})`] },
  ], D.chainPlayers, { onClick: (d) => {
    const i = C.players.indexOf(d.n);
    if (i >= 0) { psel.value = String(i); chainState.player = i; chainState.focus = null; drawChains(); chainNode.scrollIntoView({ behavior: "smooth", block: "center" }); }
  } });

  // ---------------------------------------------------------------- 7. pass network
  const N = D.network, netNode = document.getElementById("network");
  const top = N.edges.slice().sort((a, b) => b.pm - a.pm)[0];
  if (top) setText("network-note", `The busiest link was ${POSNAME[ABBR[top.a]].toLowerCase()} to ${POSNAME[ABBR[top.b]].toLowerCase()}: ` +
    `${top.pm.toFixed(0)} passes a match, only ${Math.round(top.prog * 100)}% of them progressive. Season totals over ${N.matches} matches.`);
  Viz.responsive(netNode, (W) => {
    const { sx, sy, k, height } = Viz.pitchScalesM(W);
    netNode.replaceChildren();
    const svg = d3.select(netNode).append("svg").attr("viewBox", `0 0 ${W} ${height}`).attr("width", W).attr("height", height)
      .attr("role", "img").attr("aria-label", "Houston pass network by position");
    Viz.pitchM(svg, sx, sy);
    const node = Object.fromEntries(N.nodes.map((n) => [n.pos, n]));
    const color = d3.scaleSequential(d3.interpolateRgb(Viz.token("--seq-lo"), Viz.token("--seq-hi"))).domain(d3.extent(N.edges, (e) => e.prog));
    const wid = d3.scaleLinear().domain([0, d3.max(N.edges, (e) => e.pm)]).range([1, Math.max(6, 14 * k / 6)]);
    const rad = d3.scaleSqrt().domain([0, d3.max(N.nodes, (n) => n.pm)]).range([4, Math.max(12, 26 * k / 6)]);
    const edges = svg.append("g").selectAll("line").data(N.edges.filter((e) => node[e.a] && node[e.b])).join("line")
      .attr("x1", (e) => sx(node[e.a].x)).attr("y1", (e) => sy(node[e.a].y)).attr("x2", (e) => sx(node[e.b].x)).attr("y2", (e) => sy(node[e.b].y))
      .attr("stroke", (e) => color(e.prog)).attr("stroke-width", (e) => wid(e.pm)).attr("stroke-linecap", "round").attr("opacity", 0.85);
    const nodes = svg.append("g").selectAll("g").data(N.nodes).join("g").attr("transform", (n) => `translate(${sx(n.x)},${sy(n.y)})`).style("cursor", "pointer");
    nodes.append("circle").attr("r", (n) => rad(n.pm)).attr("fill", "var(--surface)").attr("stroke", "var(--s1)").attr("stroke-width", 2);
    nodes.append("text").attr("text-anchor", "middle").attr("dominant-baseline", "central").attr("font-size", Math.max(9, Math.min(12, 11 * k / 6)))
      .attr("font-weight", 700).attr("fill", "var(--ink)").text((n) => ABBR[n.pos] || n.pos);
    nodes.on("pointermove", (e, n) => {
      edges.attr("opacity", (d) => (d.a === n.pos || d.b === n.pos ? 0.95 : 0.08));
      const mine = N.edges.filter((d) => d.a === n.pos || d.b === n.pos).sort((a, b) => b.pm - a.pm).slice(0, 4);
      Viz.showTip(e.clientX, e.clientY, POSNAME[ABBR[n.pos]] || n.pos, `${n.pm.toFixed(0)} passes per match`,
        mine.map((d) => ({ value: d.pm.toFixed(1), label: `with ${ABBR[d.a === n.pos ? d.b : d.a]}, ${Math.round(d.prog * 100)}% progressive` })));
    }).on("pointerleave", () => { edges.attr("opacity", 0.85); Viz.hideTip(); });
    svg.append("text").attr("class", "arrow-note").attr("x", sx(52.5)).attr("y", height - 2).attr("text-anchor", "end").text("Houston attacking →");
  });

  // ---------------------------------------------------------------- 8. player pass maps
  const pm = D.passMaps.filter((p) => p.p.length >= 10).sort((a, b) => b.prog90 - a.prog90);
  const pmSel = document.getElementById("pm-player");
  pm.forEach((p, i) => { const o = document.createElement("option"); o.value = i; o.textContent = `${p.n} (${ABBR[p.pos] || p.pos})`; pmSel.appendChild(o); });
  const pmNode = document.getElementById("passmap");
  let drawPm = () => {};
  Viz.responsive(pmNode, (W) => {
    drawPm = () => {
      const p = pm[+pmSel.value || 0];
      if (!p) return;
      const { sx, sy, height } = Viz.pitchScalesM(W);
      pmNode.replaceChildren();
      const svg = d3.select(pmNode).append("svg").attr("viewBox", `0 0 ${W} ${height}`).attr("width", W).attr("height", height)
        .attr("role", "img").attr("aria-label", `${p.n}: progressive passes`);
      Viz.pitchM(svg, sx, sy);
      const rows = p.p.slice().sort((a, b) => a[4] - b[4]);
      svg.append("g").selectAll("line").data(rows).join("line")
        .attr("x1", (d) => sx(d[0])).attr("y1", (d) => sy(d[1])).attr("x2", (d) => sx(d[2])).attr("y2", (d) => sy(d[3]))
        .attr("stroke", (d) => (d[4] ? "var(--s2)" : "var(--s1)")).attr("stroke-width", 1.3).attr("opacity", (d) => (d[4] ? 0.9 : 0.45));
      svg.append("g").selectAll("circle").data(rows).join("circle").attr("cx", (d) => sx(d[2])).attr("cy", (d) => sy(d[3])).attr("r", 2.2)
        .attr("fill", (d) => (d[4] ? "var(--s2)" : "var(--s1)"));
      setText("pm-title", `${p.n}: progressive passes`);
      const facts = document.getElementById("pm-facts");
      facts.replaceChildren(...[[p.prog90.toFixed(1), "completed progressive passes per 90"], [p.box90.toFixed(2), "completed passes into the box per 90"],
        [fmt.n0(p.m), `minutes, mostly as ${(POSNAME[ABBR[p.pos]] || p.pos).toLowerCase()}`]].map(([b, s]) => {
        const li = Viz.el("li"); li.append(Viz.el("b", null, b), Viz.el("span", null, s)); return li; }));
    };
    drawPm();
  });
  pmSel.addEventListener("change", () => drawPm());

  // ---------------------------------------------------------------- 9. production by position slot
  const slotNode = document.getElementById("slots");
  Viz.responsive(slotNode, (W) => {
    const rowH = 40, headH = 34, gap = 14, m = { l: Math.min(250, W * 0.42), r: 64 };
    const H = D.slots.reduce((h, s) => h + headH + rowH * s.metrics.length + gap, 0);
    const svg = frame(slotNode, W, H);
    let y0 = 0;
    D.slots.forEach((s) => {
      svg.append("text").attr("x", 0).attr("y", y0 + 20).attr("font-size", 15).attr("font-weight", 700).attr("fill", "var(--ink)").text(s.name);
      svg.append("text").attr("x", 0).attr("y", y0 + 20).attr("dx", s.name.length * 8.4 + 10).attr("class", "arrow-note")
        .text(W < 560 ? "" : s.players.map((p) => p.n).join(", "));
      y0 += headH;
      s.metrics.forEach((mt) => {
        const yc = y0 + rowH / 2;
        const bad = mt.rank > mt.teams * 0.8;
        svg.append("text").attr("x", 12).attr("y", yc).attr("dominant-baseline", "central").attr("font-size", 13).attr("fill", "var(--muted)")
          .text(short(mt.m).replace("Progressive passes into final third", W < 700 ? "Passes into final 3rd" : "Prog. passes into final third"));
        const x = d3.scaleLinear().domain(d3.extent(mt.all)).range([m.l, W - m.r]);
        svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", yc).attr("y2", yc).attr("stroke", "var(--grid)").attr("stroke-width", 5).attr("stroke-linecap", "round");
        svg.append("line").attr("x1", x(mt.median)).attr("x2", x(mt.median)).attr("y1", yc - 9).attr("y2", yc + 9).attr("stroke", "var(--axis)").attr("stroke-width", 1.5);
        svg.append("g").selectAll("circle").data(mt.all).join("circle").attr("cx", (v) => x(v)).attr("cy", yc).attr("r", 3.6).attr("fill", "var(--ctx)");
        const hx = x(mt.v);
        hover(svg.append("circle").datum(mt).attr("cx", hx).attr("cy", yc).attr("r", 7).attr("fill", "var(--s2)").attr("stroke", "var(--surface)").attr("stroke-width", 1.5),
          (e, d) => Viz.showTip(e.clientX, e.clientY, `Houston ${s.name.toLowerCase()}`, short(d.m), [
            { value: val(d.m, d.v), label: `${fmt.ord(d.rank)} of ${d.teams}` }, { value: val(d.m, d.median), label: "MLS median" },
            { value: fmt.n0(s.minutes), label: "minutes in the slot" }]));
        svg.append("text").attr("x", W).attr("y", yc).attr("text-anchor", "end").attr("dominant-baseline", "central").attr("font-size", 13)
          .attr("font-weight", 700).attr("fill", bad ? "var(--warn)" : "var(--ink)").text(`${fmt.ord(mt.rank)}`);
        y0 += rowH;
      });
      y0 += gap;
    });
  });

  // ---------------------------------------------------------------- 10. targets
  const T = D.targets;
  let slot = T[0] ? T[0].pos : null;
  if (T.length) Viz.segmented(document.getElementById("slot-seg"), T.map((t) => [t.pos, t.pos]), slot, (v) => { slot = v; drawTargets(); }, "Position");
  const tNode = document.getElementById("targets");
  let drawTargets = () => {};
  Viz.responsive(tNode, (W) => {
    drawTargets = () => {
      const t = T.find((d) => d.pos === slot);
      if (!t) return;
      setText("target-title", `${t.name}: ${short(t.x).toLowerCase().replace("xt", "xT").replace("npxg", "npxG")} against ${short(t.y).toLowerCase().replace("npxg", "npxG")}`);
      setText("target-sub", `Houston's slot ranked ${t.slot.map((s) => `${fmt.ord(s.rank)} of ${s.teams} for ${short(s.m).toLowerCase().replace("xt", "xT").replace("npxg", "npxG")}`).join(" and ")}. ` +
        "Both axes are percentiles inside the player's league cluster.");
      const H = Math.round(Math.max(320, Math.min(480, W * 0.6))), m = { t: 14, r: 16, b: 46, l: 50 };
      const svg = frame(tNode, W, H, m);
      const x = d3.scaleLinear().domain([0, 100]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, 100]).range([H - m.b, m.t]);
      svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(""));
      svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(5).tickSize(-(H - m.t - m.b)).tickFormat(""));
      svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(5).tickSizeOuter(0));
      svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSizeOuter(0));
      svg.append("text").attr("class", "axis-title").attr("x", W - m.r).attr("y", H - 10).attr("text-anchor", "end").text(short(t.x) + " percentile →");
      svg.append("text").attr("class", "axis-title").attr("transform", `translate(14,${m.t}) rotate(-90)`).attr("text-anchor", "end").text(short(t.y) + " percentile →");
      svg.append("g").selectAll("circle").data(t.context).join("circle").attr("cx", (d) => x(d[0])).attr("cy", (d) => y(d[1])).attr("r", 2.8).attr("fill", "var(--ctx)");
      const tip = (who) => (e, d) => Viz.showTip(e.clientX, e.clientY, d.n, `${d.c} · ${d.l}`, [
        { value: val(t.x, d.x), label: `${short(t.x)} · ${fmt.ord(d.px)} pct` }, { value: val(t.y, d.y), label: `${short(t.y)} · ${fmt.ord(d.py)} pct` },
        { value: d.a.toFixed(1), label: `years old · ${fmt.n0(d.m)} minutes` }].concat(who ? [{ value: who(d), label: "" }] : []));
      hover(svg.append("g").selectAll("circle").data(t.own.filter((d) => d.px != null && d.py != null)).join("circle")
        .attr("cx", (d) => x(d.px)).attr("cy", (d) => y(d.py)).attr("r", 6).attr("fill", "var(--s1)").attr("stroke", "var(--surface)").attr("stroke-width", 1.5),
        tip(() => "Houston"));
      hover(svg.append("g").selectAll("circle").data(t.list).join("circle")
        .attr("cx", (d) => x(d.px)).attr("cy", (d) => y(d.py)).attr("r", 6.5)
        .attr("fill", (d) => (d.tier === "Step up" ? "var(--surface)" : "var(--s2)")).attr("stroke", (d) => (d.tier === "Step up" ? "var(--s2)" : "var(--surface)"))
        .attr("stroke-width", 2), tip((d) => d.tier + (d.same ? " · in MLS" : "") + (d.u23 ? " · under 23" : "")));
      const items = t.list.map((d) => ({ x: x(d.px), y: y(d.py), r: 7, text: d.n.split(" ").slice(-1)[0] }))
        .concat(t.own.filter((d) => d.px != null).map((d) => ({ x: x(d.px), y: y(d.py), r: 6, text: d.n.split(" ").slice(-1)[0], cls: "muted" })));
      Viz.placeLabels(svg.append("g"), items, { x0: m.l, x1: W - m.r, y0: m.t, y1: H - m.b });
      Viz.table(document.getElementById("target-table"), [
        { label: "Player", value: (d) => d.n },
        { label: "Club", value: (d) => d.c },
        { label: "League", value: (d) => d.l.replace(/ (2026|26\/27)$/, "") },
        { label: "Age", num: true, value: (d) => d.a.toFixed(1) },
        { label: "Min", num: true, value: (d) => fmt.n0(d.m) },
        { label: short(t.x), num: true, value: (d) => [val(t.x, d.x), `(${d.px})`] },
        { label: short(t.y), num: true, value: (d) => [val(t.y, d.y), `(${d.py})`] },
        { label: "Notes", value: (d) => [d.tier, d.same ? "in MLS" : null, d.u23 ? "under 23" : null].filter(Boolean).join(" · ") },
      ], t.list);
    };
    drawTargets();
  });
})();
