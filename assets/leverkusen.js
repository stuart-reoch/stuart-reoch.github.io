/* Leverkusen 2023/24: match-by-match dumbbells, pass network by position, player bars, line-breaking pass map. */
(async function () {
  "use strict";
  const { fmt } = Viz;
  const data = await (await fetch("../data/leverkusen.json")).json();
  const S = data.summary, L = S.leverkusen, O = S.opponents;
  const MIN_EDGE = 6;
  const surname = (n) => n.split(" ").slice(-1)[0];
  const dateFmt = (s) => new Date(s + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const SHORT = { "Borussia Mönchengladbach": "Gladbach", "Eintracht Frankfurt": "Frankfurt", "FSV Mainz 05": "Mainz",
                  "FC Heidenheim": "Heidenheim", "Werder Bremen": "Bremen", "Borussia Dortmund": "Dortmund", "Bayern Munich": "Bayern" };
  const opp = (d) => SHORT[d.opp] || d.opp;
  // score from Leverkusen's side, e.g. "W 3-0"
  const result = (d) => {
    const [h, a] = d.score.split("-").map(Number), [f, ag] = d.home ? [h, a] : [a, h];
    return `${f > ag ? "W" : f < ag ? "L" : "D"} ${f}-${ag}`;
  };

  // ---- headline numbers from the data
  document.getElementById("h-lev").textContent = fmt.n0(L.bypassed);
  document.getElementById("s-byp").textContent = `${fmt.n0(L.bypassed)} vs ${fmt.n0(O.bypassed)}`;
  document.getElementById("s-three").textContent = `${Math.round(L.threePlus)} vs ${Math.round(O.threePlus)}`;
  document.getElementById("s-out").textContent = `${S.outBypassed} of ${S.framedMatches}`;
  document.getElementById("s-per").textContent = `${L.perPass.toFixed(2)} vs ${O.perPass.toFixed(2)}`;
  document.getElementById("m-framed").textContent = S.framedMatches;
  document.getElementById("min-edge").textContent = MIN_EDGE;
  const rwb = data.network.edges.find((e) => (e.a === "RCB" && e.b === "RWB") || (e.a === "RWB" && e.b === "RCB"));
  if (rwb) document.getElementById("n-rwb").textContent = rwb.perPass.toFixed(1);

  const seq = () => d3.interpolateLab(Viz.token("--seq-lo"), Viz.token("--seq-hi"));
  const redraws = [];

  // ================= match by match =================
  redraws.push(Viz.responsive(document.getElementById("matches"), (W) => {
    const node = document.getElementById("matches");
    const rows = data.perMatch;
    const narrow = W < 560;
    const m = { t: 26, r: 18, b: 34, l: narrow ? 112 : 210 }, rh = 22;
    const H = m.t + m.b + rows.length * rh;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => Math.max(d.lev, d.opp_b))]).nice().range([m.l, W - m.r]);
    const y = (i) => m.t + i * rh + rh / 2;
    node.replaceChildren();
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Opponents taken out per match, Leverkusen against each opponent");
    const nt = narrow ? 3 : 8;
    svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(nt).tickSize(-(H - m.t - m.b)).tickFormat(""));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(nt).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${m.t - 6})`).call(d3.axisTop(x).ticks(nt).tickSizeOuter(0));
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (d, i) => `translate(0,${y(i)})`);
    g.append("rect").attr("x", 0).attr("y", -rh / 2).attr("width", W).attr("height", rh).attr("fill", "transparent");
    g.append("line").attr("x1", (d) => x(Math.min(d.lev, d.opp_b))).attr("x2", (d) => x(Math.max(d.lev, d.opp_b)))
      .attr("stroke", "var(--axis)").attr("stroke-width", 2);
    g.append("circle").attr("cx", (d) => x(d.opp_b)).attr("r", 5).attr("fill", "var(--muted)").attr("stroke", "var(--surface)").attr("stroke-width", 2);
    g.append("circle").attr("cx", (d) => x(d.lev)).attr("r", 5.5).attr("fill", "var(--s1)").attr("stroke", "var(--surface)").attr("stroke-width", 2);
    g.append("text").attr("class", "axis-label").attr("x", m.l - 10).attr("text-anchor", "end").attr("dominant-baseline", "central")
      .attr("fill", "var(--ink)").attr("font-size", narrow ? 11.5 : 12.5)
      .text((d) => narrow ? `${opp(d)} ${d.home ? "(H)" : "(A)"}` : `${dateFmt(d.date)} · ${opp(d)} ${d.home ? "(H)" : "(A)"} · ${result(d)}`);
    g.on("pointermove", (e, d) => Viz.showTip(e.clientX, e.clientY, `${d.home ? "Leverkusen" : d.opp} ${d.score} ${d.home ? d.opp : "Leverkusen"}`,
      dateFmt(d.date) + ", Bundesliga 2023/24", [
        { value: fmt.n0(d.lev), label: "taken out by Leverkusen", key: "var(--s1)" },
        { value: fmt.n0(d.opp_b), label: `taken out by ${d.opp}`, key: "var(--muted)" }]))
      .on("pointerleave", Viz.hideTip);
  }));

  // ================= pass network =================
  const nodes = data.network.nodes, byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const edges = data.network.edges.filter((e) => e.passes >= MIN_EDGE && byId[e.a] && byId[e.b]);
  redraws.push(Viz.responsive(document.getElementById("network"), (W) => {
    const node = document.getElementById("network");
    const { sx, sy, height } = Viz.pitchScales(W, 0, 120);
    node.replaceChildren();
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${height + 22}`).attr("width", W).attr("height", height + 22)
      .attr("role", "img").attr("aria-label", "Leverkusen pass network by position, 2023/24");
    Viz.pitch(svg, sx, sy);
    svg.append("text").attr("class", "arrow-note").attr("x", sx(60)).attr("y", height + 16).attr("text-anchor", "middle").text("attacking direction →");
    const color = d3.scaleSequential(seq()).domain(d3.extent(edges, (e) => e.perPass));
    const width = d3.scaleLinear().domain(d3.extent(edges, (e) => e.passes)).range([1.5, W < 560 ? 6 : 10]);
    const rad = d3.scaleSqrt().domain([0, d3.max(nodes, (n) => n.passes)]).range([0, W < 560 ? 13 : 22]);
    const eg = svg.append("g").selectAll("line").data(edges.slice().sort((a, b) => b.passes - a.passes)).join("line")
      .attr("x1", (e) => sx(byId[e.a].x)).attr("y1", (e) => sy(byId[e.a].y)).attr("x2", (e) => sx(byId[e.b].x)).attr("y2", (e) => sy(byId[e.b].y))
      .attr("stroke", (e) => color(e.perPass)).attr("stroke-width", (e) => width(e.passes)).attr("stroke-linecap", "round");
    // wider invisible hit lines for the edge tooltip
    svg.append("g").selectAll("line").data(edges).join("line")
      .attr("x1", (e) => sx(byId[e.a].x)).attr("y1", (e) => sy(byId[e.a].y)).attr("x2", (e) => sx(byId[e.b].x)).attr("y2", (e) => sy(byId[e.b].y))
      .attr("stroke", "transparent").attr("stroke-width", 16)
      .on("pointermove", (ev, e) => Viz.showTip(ev.clientX, ev.clientY, `${e.a} ↔ ${e.b}`, null, [
        { value: e.passes.toFixed(1), label: "completed passes per match" },
        { value: e.perPass.toFixed(2), label: "opponents taken out per pass" }]))
      .on("pointerleave", Viz.hideTip);
    const ng = svg.append("g").selectAll("g").data(nodes).join("g").attr("transform", (n) => `translate(${sx(n.x)},${sy(n.y)})`);
    ng.append("circle").attr("r", (n) => Math.max(9, rad(n.passes))).attr("fill", "var(--surface)").attr("stroke", "var(--s1)").attr("stroke-width", 2.5);
    ng.append("text").attr("text-anchor", "middle").attr("dominant-baseline", "central").attr("font-size", W < 560 ? 9 : 11)
      .attr("font-weight", 700).attr("fill", "var(--ink)").text((n) => n.id);
    const who = (n) => (n.players[0].share < 0.6 && n.players[1] ? `${surname(n.players[0].n)}/${surname(n.players[1].n)}` : surname(n.players[0].n));
    if (W >= 420) ng.append("text").attr("class", "label muted").attr("y", (n) => Math.max(9, rad(n.passes)) + 11)
      .attr("text-anchor", "middle").text(who);
    ng.style("cursor", "default")
      .on("pointerenter", (ev, n) => eg.attr("stroke-opacity", (e) => (e.a === n.id || e.b === n.id ? 1 : 0.12)))
      .on("pointermove", (ev, n) => Viz.showTip(ev.clientX, ev.clientY, n.pos, n.players.map((p) => `${p.n} ${Math.round(p.share * 100)}%`).join(" · "), [
        { value: n.passes.toFixed(1), label: "completed passes per match from this position" }]))
      .on("pointerleave", () => { eg.attr("stroke-opacity", 1); Viz.hideTip(); });
  }));

  // ================= players =================
  redraws.push(Viz.responsive(document.getElementById("players"), (W) => {
    const node = document.getElementById("players");
    const rows = data.players;
    const narrow = W < 560;
    const m = { t: 8, r: 46, b: 30, l: narrow ? 96 : 150 }, rh = 26, bar = 16;
    const H = m.t + m.b + rows.length * rh;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.own + d.oppHalf)]).nice().range([m.l, W - m.r]);
    node.replaceChildren();
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Opponents taken out per 90 by player");
    svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(narrow ? 4 : 8).tickSize(-(H - m.t - m.b)).tickFormat(""));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(narrow ? 4 : 8).tickSizeOuter(0));
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (d, i) => `translate(0,${m.t + i * rh + (rh - bar) / 2})`);
    // own half from the baseline (square), opponent half on top with a 2px surface gap and a rounded data end
    g.append("rect").attr("x", x(0)).attr("width", (d) => Math.max(0, x(d.own) - x(0) - 1)).attr("height", bar).attr("fill", "var(--s1)");
    g.append("path").attr("fill", "var(--s2)").attr("d", (d) => {
      const x0 = x(d.own) + 1, x1 = x(d.own + d.oppHalf), r = Math.min(4, Math.max(0, x1 - x0));
      return `M${x0},0H${x1 - r}Q${x1},0 ${x1},${r}V${bar - r}Q${x1},${bar} ${x1 - r},${bar}H${x0}Z`;
    });
    g.append("text").attr("x", (d) => x(d.own + d.oppHalf) + 6).attr("y", bar / 2).attr("dominant-baseline", "central")
      .attr("font-size", 12).attr("fill", "var(--ink)").attr("font-weight", 600).text((d) => Math.round(d.own + d.oppHalf));
    g.append("text").attr("x", m.l - 8).attr("y", bar / 2).attr("text-anchor", "end").attr("dominant-baseline", "central")
      .attr("font-size", 12.5).attr("fill", "var(--ink)").text((d) => (narrow ? surname(d.n) : d.n));
    g.append("rect").attr("x", 0).attr("y", -(rh - bar) / 2).attr("width", W).attr("height", rh).attr("fill", "transparent")
      .on("pointermove", (e, d) => Viz.showTip(e.clientX, e.clientY, d.n, `${fmt.n0(d.m)} minutes · ${d.passes.toFixed(1)} completed passes per 90`, [
        { value: d.own.toFixed(1), label: "taken out per 90 from his own half", key: "var(--s1)" },
        { value: d.oppHalf.toFixed(1), label: "from the opponent's half", key: "var(--s2)" }]))
      .on("pointerleave", Viz.hideTip);
  }));

  // ================= line-breaking pass map =================
  const counts = d3.rollup(data.breaks, (v) => v.length, (b) => b[0]);
  const options = [[-2, `All players (${data.breaks.length})`]].concat(
    data.players.map((p, i) => [i, `${p.n} (${counts.get(i) || 0})`]).filter(([i]) => (counts.get(i) || 0) >= 20)
      .sort((a, b) => (counts.get(b[0]) || 0) - (counts.get(a[0]) || 0)));
  const sel = document.getElementById("who");
  sel.replaceChildren(...options.map(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; return o; }));
  sel.value = options[1] ? String(options[1][0]) : "-2";
  const redrawMap = Viz.responsive(document.getElementById("passmap"), drawMap);
  redraws.push(redrawMap);
  sel.addEventListener("change", redrawMap);

  function drawMap(W) {
    const node = document.getElementById("passmap");
    const who = +sel.value;
    const passes = data.breaks.filter((b) => who === -2 || b[0] === who);
    const name = who === -2 ? "Leverkusen" : data.players[who].n;
    document.getElementById("map-title").textContent = `${name}: line-breaking passes from their own half`;
    document.getElementById("map-sub").textContent =
      `${passes.length} completed passes from inside their own half that took out 3+ opponents, ` +
      `${(d3.mean(passes, (b) => b[5]) || 0).toFixed(1)} on average. Hover or tap a pass for details.`;
    const { sx, sy, height } = Viz.pitchScales(W || node.clientWidth, 0, 120);
    const Wd = W || node.clientWidth;
    node.replaceChildren();
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${Wd} ${height + 22}`).attr("width", Wd).attr("height", height + 22)
      .attr("role", "img").attr("aria-label", `${name}: ${passes.length} line-breaking passes from their own half`);
    Viz.pitch(svg, sx, sy);
    svg.append("text").attr("class", "arrow-note").attr("x", sx(60)).attr("y", height + 16).attr("text-anchor", "middle").text("attacking direction →");
    const color = d3.scaleSequential(seq()).domain([3, 7]).clamp(true);
    const op = who === -2 ? 0.35 : 0.75;
    const sorted = passes.slice().sort((a, b) => a[5] - b[5]);
    svg.append("g").selectAll("line").data(sorted).join("line")
      .attr("x1", (b) => sx(b[1])).attr("y1", (b) => sy(b[2])).attr("x2", (b) => sx(b[3])).attr("y2", (b) => sy(b[4]))
      .attr("stroke", (b) => color(b[5])).attr("stroke-width", who === -2 ? 1 : 1.6).attr("stroke-opacity", op).attr("stroke-linecap", "round");
    svg.append("g").selectAll("circle").data(sorted).join("circle")
      .attr("cx", (b) => sx(b[3])).attr("cy", (b) => sy(b[4])).attr("r", who === -2 ? 1.6 : 2.6).attr("fill", "var(--ink)").attr("fill-opacity", who === -2 ? 0.5 : 0.85);
    if (who !== -2) {
      svg.append("g").selectAll("line").data(sorted).join("line")
        .attr("x1", (b) => sx(b[1])).attr("y1", (b) => sy(b[2])).attr("x2", (b) => sx(b[3])).attr("y2", (b) => sy(b[4]))
        .attr("stroke", "transparent").attr("stroke-width", 10)
        .on("pointermove", (e, b) => Viz.showTip(e.clientX, e.clientY, name, null, [
          { value: String(b[5]), label: "opponents taken out" },
          { value: `${Math.round(Math.hypot(b[3] - b[1], b[4] - b[2]) * 0.9144)} m`, label: "pass length" }]))
        .on("pointerleave", Viz.hideTip);
    }
  }

  // re-colour when the OS theme changes (sequential colours are read from CSS tokens)
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => redraws.forEach((r) => r()));
})();
