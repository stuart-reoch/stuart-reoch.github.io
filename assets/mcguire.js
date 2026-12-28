/* Duncan McGuire: where the goals went, goals against xG, minutes, shots, receiving zones and his team-mates. */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const data = await (await fetch("../data/mcguire.json")).json();
  const [O1, O2, H] = data.spells, spells = data.spells, games = data.games, F = data.finishing, Y = data.years;
  const years = Object.keys(Y);
  const $ = (id) => document.getElementById(id);
  const signed = (v, d = 1) => { const s = Math.abs(v).toFixed(d); return (+s === 0 ? "" : v < 0 ? "−" : "+") + s; };
  const day = (s) => new Date(s + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const surname = (n) => n.split(" ").slice(-1)[0];
  const opp = (g) => g.o.replace(/ (FC|SC|CF)$/, "").replace("Real Salt Lake City", "Real Salt Lake");
  const vs = (g) => `${g.h ? "v" : "at"} ${opp(g)}`;

  // ---- headline numbers from the data
  $("updated").textContent = "updated " + day(data.updated);
  $("s-over").textContent = signed(Y[2023].over);
  $("s-since").textContent = signed(d3.sum(years.slice(1), (y) => Y[y].over));
  $("s-shots").textContent = `${fmt.n1(O2.shots)} to ${fmt.n1(H.shots)}`;
  $("s-box").textContent = fmt.n1(H.recbox);
  $("s-box-l").textContent = `times per 90 he gets the ball in the box, ${data.league.recboxBelow ? fmt.ord(data.league.recboxBelow + 1) + " lowest" : "the lowest"} of ${data.league.n} MLS strikers`;
  $("m-mates").textContent = data.mateMinutes;
  $("m-pool").textContent = data.poolMinutes;
  const y23 = Y[2023];
  $("placement").textContent = `In 2023, about ${Math.round(y23.psxg - y23.xgTotal)} of the ${Math.round(y23.over)} extra goals came from where he put his shots, ` +
    `and ${Math.round(y23.goals - y23.psxg)} from goalkeepers saving fewer than usual.`;

  const svgIn = (node, W, Ht, label) => {
    node.replaceChildren();
    return d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${Ht}`).attr("width", W).attr("height", Ht).attr("role", "img").attr("aria-label", label);
  };
  const column = (x, y0, y1, w, r = 4) => {   // square at the baseline, rounded at the data end
    const k = Math.min(r, w / 2, Math.abs(y0 - y1));
    return `M${x},${y0}V${y1 + k}Q${x},${y1} ${x + k},${y1}H${x + w - k}Q${x + w},${y1} ${x + w},${y1 + k}V${y0}Z`;
  };

  // ================= where the goals went =================
  Viz.responsive($("split"), (W) => {
    const s = data.split, narrow = W < 560;
    const a = s.before + s.minutes, b = a + s.finishing;
    const rows = [
      { t: "2023 and 2024", sub: `${fmt.n0(s.minBefore)} minutes`, x0: 0, x1: s.before, v: fmt.n0(s.before), c: "var(--s1)" },
      { t: "Played less", sub: `${fmt.n0(s.minBefore - s.minAfter)} fewer minutes`, x0: a, x1: s.before, v: signed(s.minutes), c: "var(--ctx)" },
      { t: "Finishing back to normal", sub: "close to his xG", x0: b, x1: a, v: signed(s.finishing), c: "var(--ctx)" },
      { t: "Fewer chances", sub: "mostly at Houston", x0: s.after, x1: b, v: signed(s.chances), c: "var(--ctx)" },
      { t: "2025 and 2026", sub: `${fmt.n0(s.minAfter)} minutes`, x0: 0, x1: s.after, v: fmt.n0(s.after), c: "var(--s2)" }];
    const l = narrow ? 0 : 210, rh = narrow ? 58 : 50, bar = 22, top = narrow ? 22 : (rh - bar) / 2, Ht = rows.length * rh + 4;
    const x = d3.scaleLinear().domain([0, s.before]).range([l, W - 48]);
    const svg = svgIn($("split"), W, Ht, `Goals fell from ${s.before} to ${s.after}: ${signed(s.minutes)} from playing less, ${signed(s.finishing)} from finishing and ${signed(s.chances)} from fewer chances`);
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (d, i) => `translate(0,${i * rh})`);
    if (!narrow) g.filter((d, i) => i < rows.length - 1).append("line").attr("class", "ref").attr("y1", top + bar).attr("y2", rh + top)
      .attr("x1", (d, i) => x(i === 0 ? d.x1 : d.x0)).attr("x2", (d, i) => x(i === 0 ? d.x1 : d.x0));
    g.append("rect").attr("x", (d) => x(d.x0)).attr("y", top).attr("width", (d) => x(d.x1) - x(d.x0)).attr("height", bar).attr("rx", 3).attr("fill", (d) => d.c);
    g.append("text").attr("x", (d) => x(d.x1) + 8).attr("y", top + bar / 2).attr("dominant-baseline", "central").attr("font-size", 15).attr("font-weight", 600).attr("fill", "var(--ink)").text((d) => d.v);
    const t = g.append("text").attr("x", 0).attr("y", narrow ? 14 : top + 7).attr("fill", "var(--ink)").attr("font-size", 14.5).attr("font-weight", 600).text((d) => d.t);
    if (narrow) t.append("tspan").attr("dx", 8).attr("font-weight", 400).attr("font-size", 13).attr("fill", "var(--muted)").text((d) => d.sub);
    else g.append("text").attr("x", 0).attr("y", top + 25).attr("fill", "var(--muted)").attr("font-size", 13).text((d) => d.sub);
  });

  // ================= goals against expected goals =================
  const totalMin = d3.sum(games, (g) => g.m);
  let run = 0;
  const seasons = years.map((y) => { const m = d3.sum(games.filter((g) => g.d.startsWith(y)), (g) => g.m); return { y, x0: run, x1: (run += m) }; });
  const steps = [];
  { let g = 0, e = 0; data.shots.forEach((s) => { g += s.g; e += s.xg; steps.push({ ...s, goals: g, exp: e }); }); }
  // the shots are rounded, so scale their running total to the exact season sum
  const exact = d3.sum(years, (y) => Y[y].xgTotal), k = exact / steps[steps.length - 1].exp;
  steps.forEach((s) => { s.exp *= k; });
  const end = steps[steps.length - 1];

  Viz.responsive($("cum"), (W) => {
    const narrow = W < 560, m = { t: 48, r: narrow ? 44 : 104, b: 40, l: 30 }, Ht = narrow ? 320 : 400;
    const x = d3.scaleLinear().domain([0, totalMin]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, 32]).range([Ht - m.b, m.t]);
    const svg = svgIn($("cum"), W, Ht, `McGuire's running goals and expected goals. He has ${end.goals} goals from ${end.exp.toFixed(1)} expected.`);
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 10, 20, 30]).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 10, 20, 30]).tickSize(0).tickPadding(8)).select(".domain").remove();
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 3 : 6).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 4).attr("text-anchor", "middle").text("MLS minutes played");
    seasons.forEach((s, i) => {
      if (i) svg.append("line").attr("class", "ref").attr("x1", x(s.x0)).attr("x2", x(s.x0)).attr("y1", m.t - 34).attr("y2", Ht - m.b);
      svg.append("text").attr("x", x(s.x0) + (narrow ? 4 : 6)).attr("y", 24).attr("font-size", narrow ? 12 : 13).attr("fill", "var(--muted)").text(s.y);
      svg.append("text").attr("x", x(s.x0) + (narrow ? 4 : 6)).attr("y", 42).attr("font-size", narrow ? 14 : 15).attr("font-weight", 600).attr("fill", "var(--ink)").text(signed(Y[s.y].over));
    });
    const pts = [{ t: 0, goals: 0, exp: 0 }, ...steps, { ...end, t: totalMin }];
    const line = (key) => d3.line().curve(d3.curveStepAfter).x((d) => x(d.t)).y((d) => y(d[key]))(pts);
    svg.append("path").attr("d", d3.area().curve(d3.curveStepAfter).x((d) => x(d.t)).y0((d) => y(d.exp)).y1((d) => y(d.goals))(pts)).attr("fill", "var(--s2)").attr("opacity", .1);
    svg.append("path").attr("d", line("exp")).attr("fill", "none").attr("stroke", "var(--s1)").attr("stroke-width", 2).attr("stroke-linejoin", "round");
    svg.append("path").attr("d", line("goals")).attr("fill", "none").attr("stroke", "var(--s2)").attr("stroke-width", 2.5).attr("stroke-linejoin", "round");
    [["goals", fmt.n0(end.goals), "goals"], ["exp", fmt.n1(end.exp), "expected"]].forEach(([key, v, l]) => {
      const t = svg.append("text").attr("x", W - m.r + 8).attr("y", y(end[key])).attr("dominant-baseline", "central").attr("font-size", 15).attr("font-weight", 600).attr("fill", "var(--ink)").text(v);
      if (!narrow) t.append("tspan").attr("dx", 5).attr("font-size", 13).attr("font-weight", 400).attr("fill", "var(--muted)").text(l);
    });
    const cur = svg.append("g").style("display", "none");
    cur.append("line").attr("stroke", "var(--muted)").attr("y1", m.t).attr("y2", Ht - m.b);
    const dots = ["goals", "exp"].map((key, i) => cur.append("circle").attr("r", 5).attr("fill", i ? "var(--s1)" : "var(--s2)").attr("stroke", "var(--surface)").attr("stroke-width", 2));
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", Ht - m.t - m.b).attr("fill", "transparent")
      .on("pointermove", (e) => {
        const t = x.invert(d3.pointer(e)[0]), i = d3.bisector((d) => d.t).right(pts, t) - 1, p = pts[Math.max(0, i)];
        cur.style("display", null).select("line").attr("x1", x(t)).attr("x2", x(t));
        dots[0].attr("cx", x(t)).attr("cy", y(p.goals)); dots[1].attr("cx", x(t)).attr("cy", y(p.exp));
        Viz.showTip(e.clientX, e.clientY, `After ${fmt.n0(t)} minutes`, p.i == null ? null : `Last shot: ${vs(games[p.i])}, ${day(games[p.i].d)}`,
          [{ value: fmt.n0(p.goals), label: "goals", key: "var(--s2)" }, { value: fmt.n1(p.exp), label: "expected goals", key: "var(--s1)" }, { value: signed(p.goals - p.exp), label: "above expected" }]);
      })
      .on("pointerleave", () => { cur.style("display", "none"); Viz.hideTip(); });
  });

  // ================= does finishing carry over? =================
  $("pair-facts").replaceChildren(...[
    [`1 in ${Math.round(1 / y23.atLeast / 100) * 100}`, `The odds of an average finisher scoring ${y23.goals} or more from McGuire's 2023 chances.`],
    [fmt.n2(F.r), "How strongly finishing above expected carries over to the next season, where 0 is not at all and 1 is perfectly."],
    [fmt.n2(F.rxg), "The same test for expected goals. Getting chances is the part that lasts."],
    [signed(F.hotNext), `The average, a year later, of the ${F.hot} players who beat their xG by four or more in 2023.`],
  ].map(([v, t]) => { const li = Viz.el("li"); li.append(Viz.el("b", null, v), Viz.el("span", null, t)); return li; }));

  Viz.responsive($("pairs"), (W) => {
    const m = { t: 10, r: 12, b: 44, l: 44 }, Ht = Math.min(440, Math.max(300, W * .78)), dom = [-6.5, 12.5];
    const x = d3.scaleLinear().domain(dom).range([m.l, W - m.r]), y = d3.scaleLinear().domain(dom).range([Ht - m.b, m.t]);
    const svg = svgIn($("pairs"), W, Ht, `Goals above expected one season against the next for ${F.n} pairs of seasons. There is almost no relationship.`);
    const tv = [-5, 0, 5, 10], tf = (v) => signed(v, 0);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).tickValues(tv).tickFormat(tf).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues(tv).tickFormat(tf).tickSizeOuter(0));
    svg.append("line").attr("class", "ref").attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", Ht - m.b);
    svg.append("line").attr("class", "ref").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(0)).attr("y2", y(0));
    svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 6).attr("text-anchor", "middle").text("Goals above expected, one season");
    svg.append("text").attr("class", "axis-title").attr("transform", `translate(12,${(m.t + Ht - m.b) / 2}) rotate(-90)`).attr("text-anchor", "middle").text("The next season");
    svg.append("g").selectAll("circle").data(F.pairs).join("circle").attr("cx", (d) => x(d[0])).attr("cy", (d) => y(d[1])).attr("r", 4).attr("fill", "var(--ctx)").attr("fill-opacity", .75).attr("stroke", "var(--surface)").attr("stroke-width", 1);
    const mine = F.me.map(([s, a, b]) => ({ a, b, t: `${2023 + s} to ${2024 + s}` }));
    svg.append("g").selectAll("circle").data(mine).join("circle").attr("cx", (d) => x(d.a)).attr("cy", (d) => y(d.b)).attr("r", 7.5).attr("fill", "var(--s2)").attr("stroke", "var(--surface)").attr("stroke-width", 2)
      .on("pointermove", (e, d) => Viz.showTip(e.clientX, e.clientY, "McGuire", d.t, [{ value: signed(d.a), label: "above expected" }, { value: signed(d.b), label: "the next season" }])).on("pointerleave", Viz.hideTip);
    const d = mine[0];
    svg.append("text").attr("class", "label").attr("x", x(d.a)).attr("y", y(d.b) - 15).attr("text-anchor", "middle").text(W < 420 ? "McGuire, 2023" : "McGuire, 2023 to 2024");
  });

  // ================= minutes, match by match =================
  const sub = (from) => { const g = games.filter((q) => q.m && q.s >= from[0] && q.s <= from[1]); return d3.sum(g.filter((q) => !q.st), (q) => q.m) / d3.sum(g, (q) => q.m); };
  const rate = (st) => { const g = games.filter((q) => q.m && q.st === st); return d3.sum(g, (q) => q.xg) / d3.sum(g, (q) => q.m) * 90; };
  $("sub-note").textContent = `Substitute minutes rose from ${fmt.pct(sub([0, 0]))} of his total in 2023–24 to ${fmt.pct(sub([1, 2]))} since. That doesn't explain the lower scoring rate, though: ` +
    `across the four seasons he has had more expected goals per 90 off the bench (${fmt.n2(rate(0))}) than as a starter (${fmt.n2(rate(1))}).`;

  Viz.responsive($("games"), (W) => {
    const narrow = W < 640, m = { t: 40, r: 6, b: 26, l: 30 }, Ht = narrow ? 240 : 280, date = (s) => new Date(s + "T12:00:00Z");
    const x = d3.scaleUtc().domain([date("2023-02-10"), date("2026-12-20")]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, 126]).range([Ht - m.b, m.t]);
    const svg = svgIn($("games"), W, Ht, "Minutes played in every match since 2023, with the Olympics, two operations and the move to Houston marked");
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 45, 90]).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, 45, 90]).tickSize(0).tickPadding(6)).select(".domain").remove();
    const ax = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`);
    ax.append("path").attr("d", `M${m.l},0H${W - m.r}`);
    years.forEach((yr) => ax.append("text").attr("x", x(date(`${yr}-07-05`))).attr("y", 18).attr("text-anchor", "middle").attr("fill", "var(--muted)").attr("font-size", 12).text(yr));
    const marks = [["2024-07-24", "Olympics", "end"], ["2024-12-13", "Shoulder surgery", "start"], ["2025-06-06", "Second surgery", "start"], ["2026-07-10", "Joins Houston", "start"]];
    if (narrow) {   // one label over both operations, which sit too close together for two
      marks[1][1] = marks[2][1] = ""; marks[3] = ["2026-07-10", "Houston", "end"];
      svg.append("text").attr("x", (x(date("2024-12-13")) + x(date("2025-06-06"))) / 2).attr("y", 12).attr("text-anchor", "middle").attr("font-size", 11.5).attr("font-weight", 600).attr("fill", "var(--ink)").text("Surgeries");
    }
    marks.forEach(([d, t, a]) => {
      const X = x(date(d)), row = 28;
      svg.append("line").attr("stroke", "var(--muted)").attr("stroke-width", 1).attr("x1", X).attr("x2", X).attr("y1", row - 11).attr("y2", Ht - m.b);
      svg.append("text").attr("x", X + (a === "end" ? -5 : 5)).attr("y", row).attr("text-anchor", a).attr("font-size", narrow ? 11.5 : 13).attr("font-weight", 600).attr("fill", "var(--ink)").text(t);
    });
    const w = Math.max(1.4, Math.min(5, (W - m.l - m.r) / 230)), base = Ht - m.b;
    const g = svg.append("g").selectAll("g").data(games).join("g").attr("transform", (d) => `translate(${x(date(d.d))},0)`);
    g.append("path").attr("d", (d) => column(-w / 2, base, d.m ? y(d.m) : base - 4, w, 1.5)).attr("fill", (d) => (!d.m ? "var(--ctx)" : d.s === 2 ? "var(--s2)" : "var(--s1)")).attr("fill-opacity", (d) => (d.m && !d.st ? .45 : 1));
    g.filter((d) => d.g > 0).append("circle").attr("cy", (d) => y(d.m) - 7).attr("r", narrow ? 1.9 : 2.8).attr("fill", "var(--ink)");
    const times = games.map((d) => x(date(d.d)));
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", base - m.t).attr("fill", "transparent")
      .on("pointermove", (e) => {
        const i = d3.leastIndex(times, (t) => Math.abs(t - d3.pointer(e)[0])), d = games[i];
        g.attr("opacity", (q, j) => (j === i ? 1 : .55));
        Viz.showTip(e.clientX, e.clientY, `${d.s === 2 ? "Houston" : "Orlando"} ${vs(d)}`, day(d.d), d.m ? [{ value: String(d.m), label: d.st ? "minutes, started" : "minutes, came on" }, { value: String(d.g), label: d.g === 1 ? "goal" : "goals" },
          { value: String(d.n), label: `shot${d.n === 1 ? "" : "s"}, ${d.xg.toFixed(2)} xG` }] : [{ value: "Didn't play" }]);
      })
      .on("pointerleave", () => { g.attr("opacity", 1); Viz.hideTip(); });
  });

  // ================= every shot =================
  $("chances-sub").textContent = `His chances at Houston are as good as before, but he gets less than a third as many. He went without a shot in ${H.blank} of his ${H.apps} Houston matches, against ${O2.blank} of ${O2.apps} in 2025–26 at Orlando.`;
  let at = 0;
  const bands = spells.map((s, i) => { const v = d3.sum(games.filter((g) => g.s === i), (g) => g.m); return { ...s, x0: at, x1: (at += v), v }; });
  Viz.responsive($("shots"), (W) => {
    const narrow = W < 640, m = { t: narrow ? 58 : 50, r: 8, b: 40, l: 36 }, Ht = narrow ? 300 : 340;
    const x = d3.scaleLinear().domain([0, totalMin]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, .7]).range([Ht - m.b, m.t]);
    const svg = svgIn($("shots"), W, Ht, `All ${steps.length} of McGuire's shots by minutes played: ${bands.map((b) => `${b.shotsTotal} for ${b.label}`).join(", ")}`);
    svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, .25, .5]).tickSize(-(W - m.l - m.r)).tickFormat(""));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).tickValues([0, .25, .5]).tickFormat(d3.format(".2f")).tickSize(0).tickPadding(6)).select(".domain").remove();
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 3 : 6).tickSizeOuter(0));
    svg.append("text").attr("class", "axis-title").attr("x", (m.l + W - m.r) / 2).attr("y", Ht - 4).attr("text-anchor", "middle").text("MLS minutes played");
    svg.append("text").attr("class", "axis-title").attr("x", 0).attr("y", m.t - 2).text("xG");
    bands.forEach((b, i) => {
      if (i) svg.append("line").attr("class", "ref").attr("x1", x(b.x0)).attr("x2", x(b.x0)).attr("y1", 2).attr("y2", Ht - m.b);
      const last = narrow && i === 2, X = last ? W : i ? x(b.x0) + 6 : m.l, T = svg.append("text").attr("text-anchor", last ? "end" : "start").attr("font-size", narrow ? 11 : 14).attr("font-weight", 600).attr("fill", "var(--ink)");
      if (narrow) b.label.split(" ").forEach((t, j) => T.append("tspan").attr("x", X).attr("y", 12 + j * 14).text(t)); else T.attr("x", X).attr("y", 14).text(b.label);
      svg.append("text").attr("text-anchor", last ? "end" : "start").attr("x", X).attr("y", narrow ? 41 : 32).attr("font-size", narrow ? 11 : 13).attr("fill", "var(--muted)").text(narrow ? `${b.shotsTotal} shots` : `${b.shotsTotal} shots, 1 every ${Math.round(b.v / b.shotsTotal)} min`);
    });
    const g = svg.append("g").selectAll("g").data(steps).join("g").attr("transform", (d) => `translate(${x(d.t)},0)`), r = narrow ? 3 : 4.5;
    g.append("line").attr("y1", y(0)).attr("y2", (d) => y(d.xg)).attr("stroke", (d) => (d.g ? "var(--s2)" : "var(--axis)")).attr("stroke-width", 1.5);
    g.append("circle").attr("cy", (d) => y(d.xg)).attr("r", (d) => (d.g ? r + 1 : r)).attr("fill", (d) => (d.g ? "var(--s2)" : "var(--surface)")).attr("stroke", (d) => (d.g ? "var(--surface)" : "var(--muted)")).attr("stroke-width", 1.5);
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", Ht - m.t - m.b).attr("fill", "transparent")
      .on("pointermove", (e) => {
        const [px, py] = d3.pointer(e), i = d3.leastIndex(steps, (d) => Math.hypot(x(d.t) - px, (y(d.xg) - py) * .6)), d = steps[i], q = games[d.i];
        g.attr("opacity", (_, j) => (j === i ? 1 : .4));
        Viz.showTip(e.clientX, e.clientY, d.g ? "Goal" : "No goal", `${vs(q)}, ${day(q.d)}, minute ${d.c}`, [{ value: d.xg.toFixed(2), label: "xG" }]);
      })
      .on("pointerleave", () => { g.attr("opacity", 1); Viz.hideTip(); });
  });

  // ================= small bar charts: Orlando, Orlando, Houston =================
  function minis(host, specs) {
    host.replaceChildren();
    specs.forEach(({ t, f, d, ref }) => {
      const box = host.appendChild(Viz.el("div")), node = Viz.el("div", "viz"), v = spells.map(f), top = Math.max(...v, ref || 0);
      box.append(Viz.el("h4", null, t), node);
      Viz.responsive(node, (W) => {
        const Ht = ref ? 204 : 178, y = d3.scaleLinear().domain([0, top]).range([Ht - 40, 24]), x = d3.scaleBand().domain([0, 1, 2]).range([0, W]).padding(.44), w = Math.min(46, x.bandwidth());
        const svg = svgIn(node, W, Ht, `${t}: ${spells.map((s, i) => `${s.label} ${d(v[i])}`).join(", ")}${ref ? `. MLS striker average ${d(ref)}` : ""}`);
        const g = svg.selectAll("g").data(v).join("g").attr("transform", (_, i) => `translate(${x(i) + x.bandwidth() / 2},0)`);
        svg.append("line").attr("stroke", "var(--axis)").attr("x2", W).attr("y1", y(0)).attr("y2", y(0));
        g.append("path").attr("d", (q) => column(-w / 2, y(0), y(q), w)).attr("fill", (_, i) => (i === 2 ? "var(--s2)" : "var(--s1)"));
        const under = (q) => ref && y(q) > y(ref) && y(q) - 22 < y(ref);   // squeeze the number in below the dashed line
        g.append("text").attr("y", (q) => y(q) - (under(q) ? 4.5 : 7)).attr("text-anchor", "middle").attr("font-size", 14.5).attr("font-weight", 600).attr("fill", "var(--ink)").text(d);
        const tight = W < 200, mid = (x(0) + x(1) + x.bandwidth()) / 2;
        if (tight) [["Orlando", mid], ["Houston", x(2) + x.bandwidth() / 2]].forEach(([q, X]) => svg.append("text").attr("x", X).attr("y", Ht - 24).attr("text-anchor", "middle").attr("font-size", 12.5).attr("fill", "var(--muted)").text(q));
        g.selectAll(".x").data((_, i) => (tight ? ["", spells[i].label.split(" ")[1].replace(/^20(?=\d\d–)/, "")] : spells[i].label.split(" "))).join("text").attr("y", (_, j) => Ht - 24 + j * 15).attr("text-anchor", "middle").attr("font-size", 12.5).attr("fill", "var(--muted)").text((q) => q);
        if (ref) {
          svg.append("line").attr("stroke", "var(--muted)").attr("stroke-width", 1.5).attr("stroke-dasharray", "6 4").attr("x2", W).attr("y1", y(ref)).attr("y2", y(ref));
          svg.append("text").attr("x", W).attr("y", y(ref) - 6).attr("text-anchor", "end").attr("font-size", 12).attr("fill", "var(--muted)").text(`MLS ${d(ref)}`);
        }
      });
    });
  }
  minis($("chance-bars"), [
    { t: "Shots per 90", f: (s) => s.shots, d: fmt.n2 }, { t: "Quality, xG per shot", f: (s) => s.xgshot, d: fmt.n2 },
    { t: "Big chances per 90", f: (s) => s.big / s.min * 90, d: fmt.n2 }, { t: "Total xG per 90", f: (s) => s.xg, d: fmt.n2 }]);
  const all = data.league.all;
  minis($("carry-bars"), [
    { t: "Carries", f: (s) => s.carries, d: fmt.n1, ref: all.carries }, { t: "Metres carried", f: (s) => s.carrym, d: fmt.n0, ref: all.carrym },
    { t: "Progressive carries", f: (s) => s.prog, d: fmt.n2, ref: all.prog }, { t: "Carries into the box", f: (s) => s.carrybox, d: fmt.n2, ref: all.carrybox }]);

  // ================= receiving zones =================
  $("where-sub").textContent = `His average receiving position has dropped from ${Math.round(O1.recx)} metres past halfway to ${Math.round(O2.recx)} and now ${Math.round(H.recx)}. ` +
    `Only ${data.league.recxBelow} of the other ${data.league.n - 1} regular MLS strikers in 2026 receive the ball deeper, and none gets it in the box less often.`;
  const XB = [-52.5, 0, 17.5, 36, 52.5], YB = [-34, -20.16, 20.16, 34], AREA = [["own half", "the first 17 metres past halfway", "the edge of the box and just beyond", "level with the box"], ["right", "centre", "left"]];
  const vmax = d3.max(spells, (s) => d3.max(s.zones.flat()));
  let pick = 2;
  const redrawZones = Viz.responsive($("zones"), (W) => {
    const narrow = W < 640, show = narrow ? [pick] : [0, 1, 2], gap = 28, w = narrow ? Math.min(W, 340) : (W - gap * 2) / 3, kx = (w - 4) / 68, h = 105 * kx + 4, top = 48;
    $("pitch-pick").hidden = !narrow;
    const svg = svgIn($("zones"), W, h + top, spells.map((s) => `${s.label}: receives ${s.recbox.toFixed(1)} passes in the box per 90, average position ${Math.round(s.recx)} metres past halfway`).join(". "));
    show.forEach((si, n) => {
      const s = spells[si], g = svg.append("g").attr("transform", `translate(${narrow ? (W - w) / 2 : n * (w + gap)},${top})`);
      const px = (yy) => 2 + (34 - yy) * kx, py = (xx) => 2 + (52.5 - xx) * kx;
      g.append("text").attr("y", -28).attr("font-size", 15).attr("font-weight", 600).attr("fill", "var(--ink)").text(s.label);
      g.append("text").attr("y", -10).attr("font-size", 13).attr("fill", "var(--muted)").text(`Average ${Math.round(s.recx)} m past halfway`);
      g.append("rect").attr("class", "pitch-bg").attr("x", px(34)).attr("y", py(52.5)).attr("width", 68 * kx).attr("height", 105 * kx);
      s.zones.forEach((row, i) => row.forEach((v, j) => {
        g.append("rect").attr("x", px(YB[j + 1]) + 1).attr("y", py(XB[i + 1]) + 1).attr("width", (YB[j + 1] - YB[j]) * kx - 2).attr("height", (XB[i + 1] - XB[i]) * kx - 2).attr("fill", "var(--s1)").attr("fill-opacity", .05 + .6 * v / vmax)
          .on("pointermove", (e) => Viz.showTip(e.clientX, e.clientY, i === 3 && j === 1 ? "In the box" : `${AREA[1][j][0].toUpperCase()}${AREA[1][j].slice(1)}, ${AREA[0][i]}`, s.label, [{ value: v.toFixed(1), label: "passes received per 90" }, { value: fmt.pct(s.zoneShare[i][j]), label: "of all he received" }]))
          .on("pointerleave", Viz.hideTip);
      }));
      const L = (d) => g.append("path").attr("d", d).attr("fill", "none").attr("stroke", "var(--muted)").attr("stroke-opacity", .55).attr("pointer-events", "none");
      const box = (a, b, c) => `M${px(c)},${py(a)}V${py(b)}H${px(-c)}V${py(a)}`;
      L(`M${px(34)},${py(52.5)}H${px(-34)}V${py(-52.5)}H${px(34)}Z`); L(`M${px(34)},${py(0)}H${px(-34)}`); [1, -1].forEach((d) => { L(box(52.5 * d, 36 * d, 20.16)); L(box(52.5 * d, 47 * d, 9.16)); });
      s.zones.forEach((row, i) => row.forEach((v, j) => {
        const c = i === 0 ? -22 : i === 1 ? 3.9 : (XB[i] + XB[i + 1]) / 2 - (i === 3 ? 2 : 0);
        g.append("text").attr("x", px((YB[j] + YB[j + 1]) / 2)).attr("y", py(c)).attr("text-anchor", "middle").attr("dominant-baseline", "central").attr("font-size", j === 1 ? 17 : 13).attr("font-weight", 600).attr("fill", "var(--ink)").attr("pointer-events", "none").text(v.toFixed(1));
      }));
      g.append("line").attr("x1", px(34) - 2).attr("x2", px(-34) + 2).attr("y1", py(s.recx)).attr("y2", py(s.recx)).attr("stroke", "var(--s2)").attr("stroke-width", 3).attr("pointer-events", "none");
    });
  });
  Viz.segmented($("pitch-pick"), spells.map((s, i) => [String(i), s.label]), "2", (v) => { pick = +v; redrawZones(); }, "Choose a spell");

  // ================= team-mates =================
  const n2 = fmt.n2, n1 = fmt.n1, METRICS = {
    xg: { t: "xG", h: "Expected goals per 90", f: n2, note: () => `From Orlando to Houston, the other strikers' average falls by ${n2(O2.others.xg - H.others.xg)} and McGuire's by ${n2(O2.xg - H.xg)}.` },
    shots: { t: "Shots", h: "Shots per 90", f: n2, note: () => `This is where he falls furthest behind. The others go from ${n1(O2.others.shots)} at Orlando to ${n1(H.others.shots)} at Houston, McGuire from ${n1(O2.shots)} to ${n1(H.shots)}.` },
    recbox: { t: "In the box", h: "Passes received in the box per 90", f: n2, note: () => `The others drop by ${n1(O2.others.recbox - H.others.recbox)}, McGuire by ${n1(O2.recbox - H.recbox)}. Ponce still got the ball in the box ${n1(H.mates.find((q) => q.n.includes("Ponce")).recbox)} times per 90.` },
    recx: { t: "How high", h: "Average receiving position, metres past halfway", f: n1, note: () => "Receiving deep is how Houston play. All their strikers average between 6 and 10 metres past halfway." },
    prog: { t: "Carrying", h: "Progressive carries per 90", f: n2, note: () => "In 2023–24 he carried forward about as much as Orlando's other out-and-out strikers. Since then he has been bottom at both clubs." },
    over: { t: "Finishing", h: "Goals above expected", f: signed, note: () => "Totals, not rates. In 2023–24 nobody else at Orlando was close." } };
  let metric = "xg";
  Viz.segmented($("metric-seg"), Object.entries(METRICS).map(([v, q]) => [v, q.t]), metric, (v) => { metric = v; redrawMates(); }, "Compare strikers by");
  const redrawMates = Viz.responsive($("mates"), (W) => {
    const M = METRICS[metric], narrow = W < 640, m = { l: narrow ? 6 : 190, r: 14, b: 26 }, rh = narrow ? 128 : 104, Ht = rh * 3 + m.b;
    $("mates-title").textContent = M.h; $("mates-note").textContent = M.note();
    const vals = spells.flatMap((s) => [s[metric], ...s.mates.map((q) => q[metric]), metric === "over" ? 0 : s.league[metric]]), lo = Math.min(0, d3.min(vals)), hi = d3.max(vals);
    const x = d3.scaleLinear().domain([lo - (lo < 0 ? .6 : 0), hi * 1.04]).range([m.l + 8, W - m.r]);
    const svg = svgIn($("mates"), W, Ht, spells.map((s) => `${s.label}: McGuire ${M.f(s[metric])}${metric === "over" ? "" : `, other strikers ${M.f(s.others[metric])}`}`).join(". "));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ht - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : 8).tickSizeOuter(0));
    spells.forEach((s, i) => {
      const y0 = i * rh, cy = y0 + (narrow ? 84 : 52), g = svg.append("g");
      if (i) g.append("line").attr("stroke", "var(--grid)").attr("x2", W).attr("y1", y0).attr("y2", y0);
      const text = metric === "over" ? `McGuire ${M.f(s[metric])}` : `McGuire ${M.f(s[metric])}, others ${M.f(s.others[metric])}`;
      g.append("text").attr("x", 0).attr("y", narrow ? y0 + 20 : cy - 8).attr("font-size", 14.5).attr("font-weight", 600).attr("fill", "var(--ink)").text(s.label);
      g.append("text").attr("x", narrow ? W - 2 : 0).attr("text-anchor", narrow ? "end" : "start").attr("y", narrow ? y0 + 20 : cy + 12).attr("font-size", 13).attr("fill", "var(--muted)").text(text);
      g.append("line").attr("stroke", "var(--axis)").attr("x1", x.range()[0] - 8).attr("x2", W - m.r).attr("y1", cy).attr("y2", cy);
      const avg = metric === "over" ? 0 : s.league[metric];
      g.append("line").attr("stroke", "var(--muted)").attr("stroke-width", 1.5).attr("stroke-dasharray", "5 4").attr("x1", x(avg)).attr("x2", x(avg)).attr("y1", cy - 34).attr("y2", cy + 34);
      const dots = [...s.mates.map((q) => ({ n: q.n, v: q[metric], min: q.min })), { n: "Duncan McGuire", v: s[metric], min: s.min, me: true }];
      g.selectAll("circle").data(dots).join("circle").attr("cx", (d) => x(d.v)).attr("cy", cy).attr("r", (d) => (d.me ? 9 : 7)).attr("fill", (d) => (d.me ? "var(--s2)" : "var(--s1)")).attr("stroke", "var(--surface)").attr("stroke-width", 2)
        .on("pointermove", (e, d) => Viz.showTip(e.clientX, e.clientY, d.n, `${s.label}, ${fmt.n0(d.min)} minutes`, [{ value: M.f(d.v), label: M.h[0].toLowerCase() + M.h.slice(1) }])).on("pointerleave", Viz.hideTip);
      const off = [[0, -1], [0, 1], [0, -2.2], [0, 2.2], [.6, -1], [-.6, -1], [.6, 1], [-.6, 1], [.8, -2.2], [-.8, -2.2], [.8, 2.2], [-.8, 2.2]];
      Viz.placeLabels(g, dots.sort((a, b) => !!b.me - !!a.me || b.min - a.min).map((d) => ({ x: x(d.v), y: cy, r: 7, text: surname(d.n) })), { x0: m.l - 6, x1: W, y0: y0 + (narrow ? 26 : 2), y1: y0 + rh }, { offsets: off, avoid: [] });
    });
  });
  const rows = spells.flatMap((s) => [{ ...s, n: "Duncan McGuire", label: s.label, me: true }, ...s.mates.map((q) => ({ ...q, label: s.label })), { ...s.others, n: "All others", label: s.label }, { ...s.league, n: "MLS average", label: s.label, min: null, goals: null, over: null }]);
  Viz.table($("mates-table"), [
    { label: "Spell", value: (r) => r.label }, { label: "Striker", value: (r) => r.n }, { label: "Minutes", num: true, value: (r) => fmt.n0(r.min) }, { label: "Goals", num: true, value: (r) => fmt.n0(r.goals) },
    { label: "Above expected", num: true, value: (r) => (r.over == null ? "–" : signed(r.over)) }, { label: "xG per 90", num: true, value: (r) => n2(r.xg) }, { label: "Shots per 90", num: true, value: (r) => n2(r.shots) },
    { label: "Received in box per 90", num: true, value: (r) => n2(r.recbox) }, { label: "Metres past halfway", num: true, value: (r) => n1(r.recx) }, { label: "Progressive carries per 90", num: true, value: (r) => n2(r.prog) }], rows, { selected: (r) => r.me });

  // ================= phones: a tap shows what hovering shows =================
  let tapped = null;
  const clear = () => { if (tapped) tapped.dispatchEvent(new PointerEvent("pointerleave")); tapped = null; Viz.hideTip(); };
  document.addEventListener("click", (e) => {
    if (e.pointerType !== "touch") return;
    clear();
    if (!e.target.closest(".viz svg")) return;
    tapped = e.target;
    tapped.dispatchEvent(new PointerEvent("pointermove", { clientX: e.clientX, clientY: e.clientY, bubbles: true }));
  });
  window.addEventListener("scroll", () => tapped && clear(), { passive: true });
})();
