/* Coaching Houston Dynamo: game state lines, the trap map and throw-ins. */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const D = await (await fetch("../data/coaching.json")).json();
  const HOU = String(D.squadId), $ = (id) => document.getElementById(id);
  const set = (id, v) => { $(id).textContent = v; };
  const pct = (v) => Math.round(v * 100) + "%";
  const facts = (id, rows) => $(id).replaceChildren(...rows.map(([b, t]) => { const li = Viz.el("li"); li.append(Viz.el("b", null, b), Viz.el("span", null, t)); return li; }));
  const team = (n) => n.replace("Los Angeles FC", "LAFC").replace(/ (FC|SC)$/, "");
  const svgIn = (node, W, H, label) => {
    node.replaceChildren();
    return d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", label);
  };
  const M = D.state.metrics, S = M.ppda.teams[HOU], own = D.throws.thirds[0];
  set("updated", "updated " + new Date(D.updated + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  set("s-trail", S[0].toFixed(1)); set("s-lead", S[2].toFixed(1)); set("s-high", D.trap.won.thirds[2].v.toFixed(1)); set("s-throw", pct(own.kept.v));
  set("n-matches", D.matches);

  // ---------------------------------------------------------------- game state
  const V = {
    ppda: { name: "Pressing", title: "Passes allowed per defensive action", flip: true, f: (v) => v.toFixed(1), up: "presses more",
            sub: "Higher on the chart means more pressing. Losing, Houston are in the pack. Level or ahead, they're bottom." },
    height: { name: "How high", title: "How far from their own goal they defend", f: (v) => v.toFixed(0) + "m", up: "defends higher",
              sub: "Average distance of tackles, interceptions and fouls from their own goal line." },
    xgd: { name: "Chances", title: "Chances for, minus chances against", f: (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2), up: "better chances than the opponent",
           sub: "Non-penalty xG difference per 90 minutes. Samples are small in each state, so read this one as a lean, not a verdict." },
  };
  let metric = "ppda";
  let drawState = () => {};
  Viz.segmented($("state-seg"), Object.entries(V).map(([k, v]) => [k, v.name]), metric, (k) => { metric = k; drawState(); }, "What to show");
  Viz.responsive($("state"), (W) => {
    drawState = () => {
      const v = V[metric], d = M[metric], H = Math.round(Math.max(330, Math.min(460, W * 0.5)));
      const small = W < 560, m = { t: 30, r: small ? 58 : 110, b: 34, l: small ? 34 : 60 };
      set("state-title", v.title); set("state-sub", v.sub);
      const svg = svgIn($("state"), W, H, v.title + " when losing, level and winning");
      const x = d3.scalePoint().domain([0, 1, 2]).range([m.l + 12, W - m.r]);
      const ext = d3.extent(Object.values(d.teams).flat());
      const y = d3.scaleLinear().domain(v.flip ? [ext[1], ext[0]] : ext).nice().range([H - m.b, m.t]);
      svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(""));
      svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSizeOuter(0).tickFormat((q) => (metric === "xgd" ? v.f(q).replace("0.00", "0") : q)));
      svg.append("text").attr("class", "axis-title").attr("x", m.l).attr("y", 14).text("↑ " + v.up);
      ["Losing", "Level", "Winning"].forEach((t, i) => svg.append("text").attr("x", x(i)).attr("y", H - 10).attr("text-anchor", "middle")
        .attr("font-size", 14).attr("font-weight", 600).attr("fill", "var(--ink)").text(t));
      const line = d3.line().x((q, i) => x(i)).y((q) => y(q));
      const others = Object.entries(d.teams).filter(([id]) => id !== HOU);
      const g = svg.append("g").selectAll("path").data(others).join("path").attr("d", ([, a]) => line(a)).attr("fill", "none").attr("stroke", "var(--ctx)").attr("stroke-width", 1.3).attr("stroke-opacity", 0.7);
      svg.append("path").attr("d", line(d.median)).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2).attr("stroke-dasharray", "5 4");
      const h = d.teams[HOU];
      svg.append("path").attr("d", line(h)).attr("fill", "none").attr("stroke", "var(--s2)").attr("stroke-width", 4).attr("stroke-linejoin", "round");
      h.forEach((q, i) => {
        svg.append("circle").attr("cx", x(i)).attr("cy", y(q)).attr("r", 6).attr("fill", "var(--s2)").attr("stroke", "var(--surface)").attr("stroke-width", 2);
        const below = metric === "ppda" ? i === 0 : false;
        svg.append("text").attr("class", "label").attr("x", x(i) + (i === 2 ? 12 : 0)).attr("y", y(q) + (i === 2 ? 5 : below ? 24 : 24)).attr("text-anchor", i === 2 ? "start" : "middle")
          .style("font-size", "14px").text(i === 2 && !small ? `Houston ${v.f(q)}` : v.f(q));
      });
      const my = y(d.median[2]);
      if (Math.abs(my - y(h[2])) > 16) svg.append("text").attr("class", "label muted").attr("x", x(2) + 12).attr("y", my + 4).text(small ? v.f(d.median[2]) : `Median ${v.f(d.median[2])}`);
      svg.on("pointermove", (e) => {
        const [px, py] = d3.pointer(e);
        let best = null, bd = 14;
        Object.entries(d.teams).forEach(([id, a]) => {
          const i = Math.max(0, Math.min(1, Math.floor((px - x(0)) / (x(1) - x(0))))), k = (px - x(i)) / (x(1) - x(0));
          const q = Math.abs(y(a[i]) + (y(a[i + 1]) - y(a[i])) * k - py);
          if (q < bd) { bd = q; best = id; }
        });
        g.attr("stroke", ([id]) => (id === best ? "var(--s1)" : "var(--ctx)")).attr("stroke-width", ([id]) => (id === best ? 3 : 1.3));
        if (!best) { Viz.hideTip(); return; }
        Viz.showTip(e.clientX, e.clientY, D.state.names[best], v.title, ["losing", "level", "winning"].map((t, i) => ({ value: v.f(d.teams[best][i]), label: t })));
      }).on("pointerleave", () => { Viz.hideTip(); g.attr("stroke", "var(--ctx)").attr("stroke-width", 1.3); });
    };
    drawState();
  });
  const L = D.leads, mn = D.state.minutes;
  set("state-note", `Time with equal numbers on the pitch: ${mn.map(fmt.n0).join(", ")} minutes losing, level and winning. Houston led in ${L.n} regular-season ` +
    `matches and dropped ${L.dropped} points from them (median team: ${fmt.n0(L.droppedMedian)}).`);

  // ---------------------------------------------------------------- trap map
  let side = "lost", drawTrap = () => {};
  const T3 = ["own third", "middle third", "final third"], CH = ["left", "centre", "right"];
  Viz.segmented($("trap-seg"), [["lost", "Houston lose it"], ["won", "Houston win it"]], side, (k) => { side = k; drawTrap(); }, "Lost or won");
  Viz.responsive($("trap"), (W) => {
    drawTrap = () => {
      const t = D.trap[side], lost = side === "lost", { sx, sy, k, height } = Viz.pitchScalesM(W);
      set("trap-title", lost ? "Where Houston give the ball away" : "Where Houston take the ball");
      set("trap-sub", "Balls " + (lost ? "lost" : "won") + " live per match in each zone, and Houston's rank for the most in MLS. Houston attack left to right.");
      const svg = svgIn($("trap"), W, height, $("trap-title").textContent);
      Viz.pitchM(svg, sx, sy);
      const bx = [-52.5, -17.5, 17.5, 52.5], by = [34, 13.84, -13.84, -34];
      const z = svg.append("g").selectAll("g").data(t.zones).join("g");
      z.append("rect").attr("x", (d) => sx(bx[d.x]) + 1).attr("y", (d) => sy(by[d.y]) + 1).attr("width", 35 * k - 2).attr("height", (d) => (by[d.y] - by[d.y + 1]) * k - 2)
        .attr("fill", (d) => (d.v >= d.median ? "var(--s2)" : "var(--s1)")).attr("fill-opacity", (d) => Math.min(0.5, 0.06 + Math.abs(d.v / d.median - 1) * 0.95));
      const dots = t.dots.slice().sort((a, b) => b[2] - a[2]);
      svg.append("g").selectAll("circle").data(dots).join("circle").attr("cx", (d) => sx(d[0])).attr("cy", (d) => sy(d[1])).attr("r", (d) => Math.max(2.5, Math.sqrt(d[2]) * 14 * Math.min(1, W / 640)))
        .attr("fill", (d) => (d[3] ? "var(--s2)" : "var(--ink)")).attr("fill-opacity", (d) => (d[3] ? 1 : 0.6)).attr("stroke", "var(--surface)").attr("stroke-width", 1.2)
        .on("pointermove", (e, d) => {
          e.stopPropagation();
          const when = new Date(d[6] + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
          Viz.showTip(e.clientX, e.clientY, lost ? d[4] : `Won from ${team(d[5])}`, `${lost ? "vs " + team(d[5]) + ", " : ""}${when}, minute ${d[7]}`,
            [{ value: d[2].toFixed(2), label: `xG within 15 seconds${d[3] ? ", scored" : ""}` }, { value: "", label: `Lost with a ${d[8]}${d[9] ? ", under pressure" : ""}` }]);
        }).on("pointerleave", () => Viz.hideTip());
      const big = W < 480 ? 15 : 21;
      z.each(function (d) {
        const g = d3.select(this), cx = sx(bx[d.x]) + 8, cy = sy(by[d.y]) + big + 3;
        svg.append("text").attr("class", "label").attr("x", cx).attr("y", cy).style("font-size", big + "px").text(d.v.toFixed(1));
        svg.append("text").attr("class", "label muted").attr("x", cx).attr("y", cy + (W < 480 ? 13 : 16)).style("font-size", W < 480 ? "10px" : "12px").text(fmt.ord(d.rank));
        g.select("rect").on("pointermove", (e) => Viz.showTip(e.clientX, e.clientY, `${T3[d.x][0].toUpperCase() + T3[d.x].slice(1)}, ${CH[d.y]}`, `${fmt.ord(d.rank)} most in MLS`, [
          { value: d.v.toFixed(1), label: "a match for Houston" }, { value: d.median.toFixed(1), label: "for the median team" },
          { value: d.xg.v.toFixed(1), label: `xG it led to all season (median ${d.xg.median.toFixed(1)})` }])).on("pointerleave", () => Viz.hideTip());
      });
      const th = t.thirds;
      facts("trap-facts", lost ? [
        [th[0].v.toFixed(1), `lost in their own third a match, ${fmt.ord(th[0].rank)} most in MLS (median ${th[0].median.toFixed(1)})`],
        [t.total.v.toFixed(0), `lost a match overall, the fewest in MLS. A patient, low-risk team gives the ball away less often`],
        [String(t.goals), "goals conceded within 15 seconds of losing it"],
        [pct(D.trap.recovered.v), `won straight back within 5 seconds, ${fmt.ord(D.trap.recovered.rank)} in MLS (median ${pct(D.trap.recovered.median)})`],
      ] : [
        [th[0].v.toFixed(1), `won in their own third a match, ${th[0].rank === 1 ? "the most" : fmt.ord(th[0].rank)} in MLS (median ${th[0].median.toFixed(1)})`],
        [th[1].v.toFixed(1), `won in the middle third, ${th[1].rank === D.teams ? "the fewest" : fmt.ord(th[1].rank)} in MLS (median ${th[1].median.toFixed(1)})`],
        [th[2].v.toFixed(1), `won in the final third, ${th[2].rank === D.teams ? "the fewest" : fmt.ord(th[2].rank)} in MLS (median ${th[2].median.toFixed(1)})`],
        [t.xg.v.toFixed(2), `xG a match within 15 seconds of winning it, ${fmt.ord(t.xg.rank)} in MLS (median ${t.xg.median.toFixed(2)})`],
      ]);
    };
    drawTrap();
  });

  const POS = { CENTRAL_DEFENDER: "Centre back", LEFT_WINGBACK_DEFENDER: "Left back", RIGHT_WINGBACK_DEFENDER: "Right back", DEFENSE_MIDFIELD: "Defensive midfielder",
                CENTRAL_MIDFIELD: "Central midfielder", ATTACKING_MIDFIELD: "Attacking midfielder", LEFT_WINGER: "Left winger", RIGHT_WINGER: "Right winger", CENTER_FORWARD: "Centre forward" };
  Viz.table($("press-table"), [
    { label: "Player", value: (d) => d.n }, { label: "Position", value: (d) => POS[d.pos] || d.pos },
    { label: "Loses it, not pressed", num: true, value: (d) => pct(d.calm) }, { label: "Loses it, pressed", num: true, value: (d) => pct(d.hot) },
    { label: "Percentile in position", num: true, value: (d) => String(d.pct) }, { label: "xG his losses led to", num: true, value: (d) => d.cost.toFixed(1) },
  ], D.trap.players);

  // ---------------------------------------------------------------- throw-ins
  const R = D.throws;
  let third = 0, drawThrows = () => {};
  Viz.segmented($("throw-seg"), R.thirds.map((t, i) => [String(i), t.name]), "0", (k) => { third = +k; drawThrows(); }, "Third of the pitch");
  Viz.responsive($("throws"), (W) => {
    drawThrows = () => {
      const t = R.thirds[third], { sx, sy, height } = Viz.pitchScalesM(W), rows = R.dots.filter((d) => d[5] === third);
      set("throw-title", `${t.name}: ${pct(t.kept.v)} kept`);
      set("throw-sub", `${fmt.ord(t.kept.rank)} in MLS, where the median team keeps ${pct(t.kept.median)}. Houston attack left to right.`);
      const svg = svgIn($("throws"), W, height, $("throw-title").textContent);
      Viz.pitchM(svg, sx, sy);
      const g = svg.append("g").selectAll("g").data(rows.sort((a, b) => b[4] - a[4])).join("g").attr("stroke", (d) => (d[4] ? "var(--s1)" : "var(--s2)")).attr("fill", (d) => (d[4] ? "var(--s1)" : "var(--s2)"));
      g.append("line").attr("x1", (d) => sx(d[0])).attr("y1", (d) => sy(d[1])).attr("x2", (d) => sx(d[2])).attr("y2", (d) => sy(d[3])).attr("stroke-width", 1.4).attr("stroke-opacity", 0.5);
      g.append("circle").attr("cx", (d) => sx(d[2])).attr("cy", (d) => sy(d[3])).attr("r", 2.6).attr("stroke", "none");
      facts("throw-facts", [
        [t.pm.v.toFixed(1), `a match from here, ${t.pm.rank === 1 ? "the most" : fmt.ord(t.pm.rank)} in MLS (median ${t.pm.median.toFixed(1)})`],
        [`${pct(t.fast)} or ${pct(t.slow)}`, "kept across MLS from here, when the throw is taken within 5 seconds or after more than 15"],
        [`${R.wait.v.toFixed(0)} seconds`, `is what a typical Houston throw takes, ${fmt.ord(R.wait.rank)} slowest in MLS (median ${R.wait.median.toFixed(0)})`],
        [pct(R.oppKept.v), `of opponents' throws are kept against Houston, ${fmt.ord(R.oppKept.rank)} most in MLS`],
      ]);
      Viz.table($("throw-table"), [
        { label: `From the ${t.name.toLowerCase()}`, value: (d) => d.name }, { label: "Houston throws", num: true, value: (d) => String(d.n) },
        { label: "Share of theirs", num: true, value: (d) => pct(d.share) }, { label: "Share across MLS", num: true, value: (d) => pct(d.leagueShare) },
        { label: "Houston keep", num: true, value: (d) => pct(d.kept) }, { label: "MLS keeps", num: true, value: (d) => pct(d.leagueKept) },
      ], t.dirs);
    };
    drawThrows();
  });
  const best = R.receivers[0], worst = R.receivers[R.receivers.length - 1];
  set("throw-note", `${best.n} is the target to look for: Houston keep ${pct(best.kept)} of the ${best.c} throws he receives, against ${pct(best.exp)} for similar throws across MLS. ` +
    `${worst.n} is at the other end, at ${pct(worst.kept)} against ${pct(worst.exp)}, from ${worst.c}. Those are small samples, so check them on video.`);
})();
