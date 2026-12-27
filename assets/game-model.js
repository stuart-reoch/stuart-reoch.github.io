/* Same team, three games: game state, trap map and throw-ins for any MLS team. The team is in the address (?team=houston). */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const $ = (id) => document.getElementById(id);
  const set = (id, v) => { $(id).textContent = v; };
  const pct = (v) => Math.round(v * 100) + "%";
  const facts = (id, rows) => $(id).replaceChildren(...rows.map(([b, t]) => { const li = Viz.el("li"); li.append(Viz.el("b", null, b), Viz.el("span", null, t)); return li; }));
  const svgIn = (node, W, H, label) => {
    node.replaceChildren();
    return d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H).attr("role", "img").attr("aria-label", label);
  };
  const fail = (msg) => { $("load-error").textContent = msg; $("load-error").hidden = !msg; };
  const get = async (f, retry = true) => {      // one quiet retry, so a dropped connection doesn't reach the reader
    try { const r = await fetch(`../data/game-model/${f}.json`); if (!r.ok) throw new Error(f); return await r.json(); }
    catch (err) { if (!retry) throw err; await new Promise((ok) => setTimeout(ok, 500)); return get(f, false); }
  };

  let L;
  try { L = await get("league"); } catch (err) { fail("The data didn't load. Check your connection and refresh the page."); return; }
  const N = L.teams.length, team = new Map(L.teams.map((t) => [t.id, t]));
  const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f.]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  /* "the most in MLS", "the 3rd fewest in MLS", or mid-table; rank 1 = most */
  const place = (r, hi = "most", lo = "fewest") => {
    const [k, w] = r <= N / 2 ? [r, hi] : [N + 1 - r, lo];
    return k > 12 ? "mid-table in MLS" : k === 1 ? `the ${w} in MLS` : `the ${fmt.ord(k)} ${w} in MLS`;
  };
  const pressing = (r) => place(r, "least pressing", "most pressing");
  set("updated", "updated " + new Date(L.updated + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));

  let D, T, ID;                       // the team on show: its data, short name and id
  let drawState = () => {}, drawTrap = () => {}, drawThrows = () => {};

  // ---------------------------------------------------------------- game state
  const V = {
    ppda: { name: "Pressing", title: "Passes allowed per defensive action", flip: true, f: (v) => v.toFixed(1), up: "presses more",
            sub: () => { const r = D.state.ppda.rank.map((q) => fmt.ord(N + 1 - q)); return `Higher on the chart means more pressing. ${T} rank ${r[0]} for pressing when they're losing, ${r[1]} when it's level and ${r[2]} when they're winning.`; } },
    height: { name: "How high", title: "How far from their own goal they defend", f: (v) => v.toFixed(0) + "m", up: "defends higher",
              sub: () => {
                const h = D.state.height.v, m = L.metrics.height.median, d = Math.round(h[0] - h[2]);
                return `Average distance of tackles, interceptions and fouls from their own goal line. ${T} are ${Math.abs(d)}m ${d >= 0 ? "deeper" : "higher"} winning than losing. For the median team it's ${Math.round(m[0] - m[2])}m deeper.`;
              } },
    xgd: { name: "Chances", title: "Chances for, minus chances against", f: (v) => (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toFixed(2), up: "better chances than the opponent",
           sub: () => "Non-penalty xG difference per 90 minutes. This is the least steady of the three measures, so read it as a lean, not a verdict." },
  };
  let metric = "ppda";
  function setupState() {
    Viz.segmented($("state-seg"), Object.entries(V).map(([k, v]) => [k, v.name]), metric, (k) => { metric = k; drawState(); }, "What to show");
    Viz.responsive($("state"), (W) => {
      drawState = () => {
        const v = V[metric], d = L.metrics[metric], H = Math.round(Math.max(330, Math.min(460, W * 0.5))), me = String(ID);
        const small = W < 560, m = { t: 30, r: small ? 58 : Math.max(110, 58 + T.length * 7.6), b: 34, l: small ? 34 : 60 };
        set("state-title", v.title); set("state-sub", v.sub());
        const svg = svgIn($("state"), W, H, `${v.title} when losing, level and winning. ${T}: ${d.teams[me].map(v.f).join(", ")}. Median team: ${d.median.map(v.f).join(", ")}.`);
        const x = d3.scalePoint().domain([0, 1, 2]).range([m.l + 12, W - m.r]);
        const ext = d3.extent(Object.values(d.teams).flat());
        const y = d3.scaleLinear().domain(v.flip ? [ext[1], ext[0]] : ext).nice().range([H - m.b, m.t]);
        svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(""));
        svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSizeOuter(0).tickFormat((q) => (metric === "xgd" ? v.f(q).replace("0.00", "0") : q)));
        svg.append("text").attr("class", "axis-title").attr("x", m.l).attr("y", 14).text("\u2191 " + v.up);
        ["Losing", "Level", "Winning"].forEach((t, i) => svg.append("text").attr("x", x(i)).attr("y", H - 10).attr("text-anchor", "middle")
          .attr("font-size", 14).attr("font-weight", 600).attr("fill", "var(--ink)").text(t));
        const line = d3.line().x((q, i) => x(i)).y((q) => y(q));
        const g = svg.append("g").selectAll("path").data(Object.entries(d.teams).filter(([id]) => id !== me)).join("path").attr("d", ([, a]) => line(a))
          .attr("fill", "none").attr("stroke", "var(--ctx)").attr("stroke-width", 1.3).attr("stroke-opacity", 0.7);
        svg.append("path").attr("d", line(d.median)).attr("fill", "none").attr("stroke", "var(--ink)").attr("stroke-width", 2).attr("stroke-dasharray", "5 4");
        const h = d.teams[me], p = h.map((q) => y(q));
        svg.append("path").attr("d", line(h)).attr("fill", "none").attr("stroke", "var(--s2)").attr("stroke-width", 4).attr("stroke-linejoin", "round");
        h.forEach((q, i) => {
          svg.append("circle").attr("cx", x(i)).attr("cy", p[i]).attr("r", 6).attr("fill", "var(--s2)").attr("stroke", "var(--surface)").attr("stroke-width", 2);
          const under = q !== d.median[i] && p[i] > y(d.median[i]) && p[i] < H - m.b - 26;   // keep the figure clear of the median line
          svg.append("text").attr("class", "label").attr("x", x(i) + (i === 2 ? 12 : 0)).attr("y", p[i] + (i === 2 ? 5 : under ? 24 : -13)).attr("text-anchor", i === 2 ? "start" : "middle")
            .style("font-size", "14px").text(i === 2 && !small ? `${T} ${v.f(q)}` : v.f(q));
        });
        const my = y(d.median[2]);
        if (Math.abs(my - p[2]) > 16) svg.append("text").attr("class", "label muted").attr("x", x(2) + 12).attr("y", my + 4).text(small ? v.f(d.median[2]) : `Median ${v.f(d.median[2])}`);
        let best = null;
        const reset = () => { best = null; Viz.hideTip(); svg.style("cursor", null); g.attr("stroke", "var(--ctx)").attr("stroke-width", 1.3); };
        svg.on("pointermove", (e) => {
          const [px, py] = d3.pointer(e), i = px < x(1) ? 0 : 1, k = (px - x(i)) / (x(1) - x(0));
          let bd = 14;
          best = null;
          if (px > x(0) - 14 && px < x(2) + 14) Object.entries(d.teams).forEach(([id, a]) => {
            const q = Math.abs(y(a[i]) + (y(a[i + 1]) - y(a[i])) * k - py);
            if (q < bd) { bd = q; best = id; }
          });
          if (!best) { reset(); return; }
          g.attr("stroke", ([id]) => (id === best ? "var(--s1)" : "var(--ctx)")).attr("stroke-width", ([id]) => (id === best ? 3 : 1.3));
          svg.style("cursor", best === me ? null : "pointer");
          Viz.showTip(e.clientX, e.clientY, team.get(+best).n, v.title, ["losing", "level", "winning"].map((t, j) => ({ value: v.f(d.teams[best][j]), label: t })));
        }).on("pointerleave", reset)
          .on("click", (e) => { if (e.pointerType !== "touch" && best && best !== me) { const id = +best; reset(); show(id); } });
      };
      drawState();
    });
  }

  // ---------------------------------------------------------------- trap map
  let side = "lost";
  const T3 = ["Own third", "Middle third", "Final third"], CH = ["left", "centre", "right"];
  function setupTrap() {
    Viz.segmented($("trap-seg"), [["lost", "Ball lost"], ["won", "Ball won"]], side, (k) => { side = k; drawTrap(); }, "Lost or won");
    Viz.responsive($("trap"), (W) => {
      drawTrap = () => {
        const t = D.trap[side], lost = side === "lost", { sx, sy, k, height } = Viz.pitchScalesM(W);
        set("trap-title", lost ? `Where ${T} give the ball away` : `Where ${T} take the ball`);
        set("trap-sub", `Balls ${lost ? "lost" : "won"} live per match in each zone, with the team's rank in MLS (1st is the most). ${T} attack left to right.`);
        const svg = svgIn($("trap"), W, height, $("trap-title").textContent);
        Viz.pitchM(svg, sx, sy);
        const bx = [-52.5, -17.5, 17.5, 52.5], by = [34, 13.84, -13.84, -34];
        const z = svg.append("g").selectAll("g").data(t.zones).join("g");
        z.append("rect").attr("x", (d) => sx(bx[d.x]) + 1).attr("y", (d) => sy(by[d.y]) + 1).attr("width", 35 * k - 2).attr("height", (d) => (by[d.y] - by[d.y + 1]) * k - 2)
          .attr("fill", (d) => (d.v >= d.median ? "var(--s2)" : "var(--s1)")).attr("fill-opacity", (d) => Math.min(0.5, 0.06 + Math.abs(d.v / d.median - 1) * 0.95));
        svg.append("g").selectAll("circle").data(t.dots.slice().sort((a, b) => b[2] - a[2])).join("circle").attr("cx", (d) => sx(d[0])).attr("cy", (d) => sy(d[1]))
          .attr("r", (d) => Math.max(2.5, Math.sqrt(d[2]) * 14 * Math.min(1, W / 640)))
          .attr("fill", (d) => (d[3] ? "var(--s2)" : "var(--ink)")).attr("fill-opacity", (d) => (d[3] ? 1 : 0.6)).attr("stroke", "var(--surface)").attr("stroke-width", 1.2)
          .on("pointermove", (e, d) => {
            e.stopPropagation();
            const when = new Date(d[6] + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }), opp = team.get(d[5]).s;
            Viz.showTip(e.clientX, e.clientY, lost ? d[4] || T : `Won from ${opp}`, `${lost ? "vs " + opp + ", " : ""}${when}, minute ${d[7]}`,
              [{ value: d[2].toFixed(2), label: `xG within 15 seconds${d[3] ? ", scored" : ""}` }, { value: "", label: `Lost with a ${d[8]}${d[9] ? ", under pressure" : ""}` }]);
          }).on("pointerleave", () => Viz.hideTip());
        const big = W < 480 ? 15 : 21;
        z.each(function (d) {
          const cx = sx(bx[d.x]) + 8, cy = sy(by[d.y]) + big + 3;
          svg.append("text").attr("class", "label").attr("x", cx).attr("y", cy).style("font-size", big + "px").text(d.v.toFixed(1));
          svg.append("text").attr("class", "label muted").attr("x", cx).attr("y", cy + (W < 480 ? 13 : 16)).style("font-size", W < 480 ? "10px" : "12px").text(fmt.ord(d.rank));
          d3.select(this).select("rect").on("pointermove", (e) => Viz.showTip(e.clientX, e.clientY, `${T3[d.x]}, ${CH[d.y]}`, `Ranks ${fmt.ord(d.rank)} in MLS, where 1st is the most`, [
            { value: d.v.toFixed(1), label: `a match for ${T}` }, { value: d.median.toFixed(1), label: "for the median team" },
            { value: d.xg.v.toFixed(1), label: `xG it led to all season (median ${d.xg.median.toFixed(1)})` }])).on("pointerleave", () => Viz.hideTip());
        });
        const th = t.thirds, rec = D.trap.recovered, med = (q, f) => `(median ${f(q.median)})`, f1 = (v) => v.toFixed(1);
        facts("trap-facts", lost ? [
          [f1(th[0].v), `lost in their own third a match, ${place(th[0].rank)} ${med(th[0], f1)}`],
          [t.total.v.toFixed(0), `lost a match overall, ${place(t.total.rank)}`],
          [String(t.goals), `${t.goals === 1 ? "goal" : "goals"} conceded within 15 seconds of losing it`],
          [pct(rec.v), `won straight back within 5 seconds, ${place(rec.rank, "highest", "lowest")} ${med(rec, pct)}`],
        ] : [
          ...th.map((q, i) => [f1(q.v), `won in ${["their own", "the middle", "the final"][i]} third a match, ${place(q.rank)} ${med(q, f1)}`]),
          [t.xg.v.toFixed(2), `xG a match within 15 seconds of winning it, ${place(t.xg.rank, "highest", "lowest")} ${med(t.xg, (v) => v.toFixed(2))}`],
        ]);
      };
      drawTrap();
    });
  }

  const POS = { CENTRAL_DEFENDER: "Centre back", LEFT_WINGBACK_DEFENDER: "Left back", RIGHT_WINGBACK_DEFENDER: "Right back", DEFENSE_MIDFIELD: "Defensive midfielder",
                CENTRAL_MIDFIELD: "Central midfielder", ATTACKING_MIDFIELD: "Attacking midfielder", LEFT_WINGER: "Left winger", RIGHT_WINGER: "Right winger", CENTER_FORWARD: "Centre forward" };

  // ---------------------------------------------------------------- throw-ins
  let third = 0;
  function setupThrows() {
    Viz.segmented($("throw-seg"), D.throws.thirds.map((t, i) => [String(i), t.name]), "0", (k) => { third = +k; drawThrows(); }, "Third of the pitch");
    Viz.responsive($("throws"), (W) => {
      drawThrows = () => {
        const R = D.throws, t = R.thirds[third], { sx, sy, height } = Viz.pitchScalesM(W), rows = R.dots.filter((d) => d[5] === third);
        const col = (d) => (d[4] ? "var(--s1)" : "var(--s2)");
        set("throw-title", `${t.name}: ${pct(t.kept.v)} kept`);
        set("throw-sub", `That's ${place(t.kept.rank, "highest", "lowest")}. The median team keeps ${pct(t.kept.median)}. ${T} attack left to right.`);
        const svg = svgIn($("throws"), W, height, $("throw-title").textContent);
        Viz.pitchM(svg, sx, sy);
        const g = svg.append("g").selectAll("g").data(rows.sort((a, b) => b[4] - a[4])).join("g").attr("stroke", col).attr("fill", col);
        g.append("line").attr("x1", (d) => sx(d[0])).attr("y1", (d) => sy(d[1])).attr("x2", (d) => sx(d[2])).attr("y2", (d) => sy(d[3])).attr("stroke-width", 1.4).attr("stroke-opacity", 0.5);
        g.append("circle").attr("cx", (d) => sx(d[2])).attr("cy", (d) => sy(d[3])).attr("r", 2.6).attr("stroke", "none");
        facts("throw-facts", [
          [t.pm.v.toFixed(1), `a match from here, ${place(t.pm.rank)} (median ${t.pm.median.toFixed(1)})`],
          [`${R.wait.v.toFixed(0)} seconds`, `is how long a typical ${T} throw takes, ${place(R.wait.rank, "slowest", "quickest")} (median ${R.wait.median.toFixed(0)})`],
          [pct(R.oppKept.v), `of opponents' throws are kept against ${T}, ${place(R.oppKept.rank, "highest", "lowest")}`],
          [`${pct(t.fast)} or ${pct(t.slow)}`, "kept across MLS from here, when the throw is taken within 5 seconds or after more than 15"],
        ]);
        const p = (v) => (v == null ? "\u2013" : pct(v));
        Viz.table($("throw-table"), [
          { label: `From the ${t.name.toLowerCase()}`, value: (d) => d.name }, { label: `${T} throws`, num: true, value: (d) => String(d.n) },
          { label: "Share of theirs", num: true, value: (d) => p(d.share) }, { label: "Share across MLS", num: true, value: (d) => p(d.leagueShare) },
          { label: `${T} keep`, num: true, value: (d) => p(d.kept) }, { label: "MLS keeps", num: true, value: (d) => p(d.leagueKept) },
        ], t.dirs);
      };
      drawThrows();
    });
  }
  function receivers() {
    const r = D.throws.receivers, gap = (q) => q.kept - q.exp, best = r[0], worst = r[r.length - 1], out = [];
    if (best && gap(best) >= 0.03) out.push(`${best.n} is the target to look for: ${T} keep ${pct(best.kept)} of the ${best.c} throws sent there, against ${pct(best.exp)} for similar throws across MLS.`);
    if (worst && gap(worst) <= -0.03) out.push(`Throws to ${worst.n} do worse than most: ${pct(worst.kept)} kept from ${worst.c}, against ${pct(worst.exp)}.`);
    if (out.length) out.push("These are small samples, so check them on video.");
    return out.join(" ");
  }

  // ---------------------------------------------------------------- everything that changes with the team
  function fill() {
    const s = D.state, own = D.throws.thirds[0], high = D.trap.won.thirds[2], w = D.leads, mn = s.minutes;
    document.title = `${T}: same team, three games | Stuart Reoch`;
    document.querySelectorAll("[data-team]").forEach((e) => { e.textContent = T; });
    set("headline", D.notes.headline);
    $("stats").replaceChildren(...[
      [s.ppda.v[0].toFixed(1), `passes allowed per defensive action when losing, ${pressing(s.ppda.rank[0])}`],
      [s.ppda.v[2].toFixed(1), `when winning, ${pressing(s.ppda.rank[2])}`],
      [high.v.toFixed(1), `balls won live in the final third a match, ${place(high.rank)}`],
      [pct(own.kept.v), `of throw-ins in their own third kept, ${place(own.kept.rank, "highest", "lowest")}`],
    ].map(([b, t]) => { const d = Viz.el("div", "stat"); d.append(Viz.el("b", null, b), Viz.el("span", null, t)); return d; }));
    $("points").replaceChildren(...D.notes.points.map((q) => { const p = Viz.el("p"); p.append(Viz.el("b", null, q.h), " " + q.t); return p; }));
    const thin = ["behind", null, "ahead"].map((t, i) => (t && mn[i] < 600 ? `${T} were ${t} for only ${fmt.n0(mn[i])} minutes, so read that end of the line with care.` : "")).filter(Boolean).join(" ");
    set("state-note", `Time with equal numbers on the pitch: ${mn.map(fmt.n0).join(", ")} minutes losing, level and winning. ${thin} ${T} led in ${w.n} regular-season ` +
      `matches and dropped ${w.dropped} points from them (median team: ${fmt.n0(w.median)}).`);
    set("throw-total", Math.round(D.throws.total.v)); set("throw-note", receivers());
    Viz.table($("press-table"), [
      { label: "Player", value: (d) => [d.n, POS[d.pos] || d.pos] }, { label: "Position", value: (d) => POS[d.pos] || d.pos },
      { label: "Loses it, not pressed", num: true, value: (d) => pct(d.calm) }, { label: "Loses it, pressed", num: true, value: (d) => pct(d.hot) },
      { label: "Percentile in position", num: true, value: (d) => String(d.pct) }, { label: "xG the losses led to", num: true, value: (d) => d.cost.toFixed(1) },
    ], D.trap.players);
  }

  // ---------------------------------------------------------------- picking a team
  const picks = [$("team"), $("team-bar")], cache = new Map(), sync = (id) => picks.forEach((s) => { s.value = String(id); });
  const listed = L.teams.slice().sort((a, b) => a.s.localeCompare(b.s));
  picks.forEach((s) => {
    s.append(...listed.map((t) => { const o = Viz.el("option", null, t.s); o.value = t.id; return o; }));
    s.addEventListener("change", () => show(+s.value));
  });
  let wanted = null;
  async function show(id, first) {
    wanted = id; sync(id); fail("");
    let d = cache.get(id);
    if (!d) {
      try { d = await get(id); cache.set(id, d); } catch (err) {
        if (wanted !== id) return;
        fail(`${team.get(id).s} didn't load. Check your connection and try again.`);
        if (ID) { wanted = ID; sync(ID); }
        return;
      }
    }
    if (wanted !== id) return;        // a later pick won
    // hold the section being read in place while the text above it changes length
    const held = first ? null : [...document.querySelectorAll("main section")].filter((s) => s.getBoundingClientRect().top < 200).pop();
    const before = held && held.getBoundingClientRect().top;
    const start = !D;
    D = d; ID = id; T = team.get(id).s;
    Viz.hideTip();
    fill();
    if (start) { setupState(); setupTrap(); setupThrows(); } else { drawState(); drawTrap(); drawThrows(); }
    if (held) scrollBy({ top: held.getBoundingClientRect().top - before, behavior: "instant" });
    if (!first) { const u = new URL(location.href); u.searchParams.set("team", slug(T)); history.replaceState(null, "", u); }
  }
  // the second picker joins the contents bar once the first has scrolled away
  new IntersectionObserver(([e]) => { $("team-bar").hidden = e.isIntersecting || e.boundingClientRect.top > 0; }, { rootMargin: "-64px 0px 0px" }).observe($("team"));

  const ask = new URLSearchParams(location.search).get("team"), hit = ask && L.teams.find((t) => slug(t.s) === slug(ask) || String(t.id) === ask);
  await show(hit ? hit.id : L.default, true);
  if (location.hash.length > 1 && $(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView();
})();
