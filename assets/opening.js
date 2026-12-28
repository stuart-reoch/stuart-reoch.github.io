/* The homepage's opening: six famous goals, each drawn as the path the ball really took (data/goals.json, built from
   StatsBomb open data by code/opendata/sb_goals.py).

   The path is a belt: straight lines between the players, wrapped around each one like a pulley, so its stripes always
   run parallel. High passes lift off the pitch, carries ripple (the wavy line of a coach's whiteboard), and opponents who
   were beaten are pegs the ribbon winds around. Plain WebGL 2, no libraries. */
(function () {
  "use strict";
  const hero = document.getElementById("opening");
  if (!hero) return;
  const canvas = hero.querySelector("canvas");
  const $ = (s) => hero.querySelector(s);
  const picks = [...hero.querySelectorAll("[data-goal]")];
  const pauseBtn = $("[data-pause]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let still = motion.matches;

  // the header is see-through while the opening is on screen
  const onOpening = () => document.body.classList.toggle("on-opening", scrollY < hero.offsetHeight - 64);
  addEventListener("scroll", onOpening, { passive: true });
  onOpening();

  // ---------- colours: bg, ink, the ribbon from its centre outwards [colour, outer edge], discs [fill, number]
  const LOOK = {
    "carlos-alberto": { bg: "#ffc91f", ink: "#07382a", us: ["#07382a", "#ffc91f"], them: ["#1f6fd0", "#ffffff"], ring: ["#00843d", "#ffffff", "#0b4fb3"],
      band: [["#0b4fb3", 0.16], ["#ffffff", 0.32], ["#00843d", 0.54], ["#ffffff", 0.68], ["#00843d", 0.9]] },
    neeskens: { bg: "#ff6a13", ink: "#1c0b02", us: ["#1c0b02", "#ff6a13"], them: ["#ffffff", "#1c0b02"], ring: ["#1c0b02", "#ffffff", "#1c0b02"],
      band: [["#1c0b02", 0.18], ["#ffffff", 0.38], ["#1c0b02", 0.56], ["#ffffff", 0.74], ["#1c0b02", 0.9]] },
    maradona: { bg: "#1d44c9", ink: "#ffffff", us: ["#ffffff", "#1d44c9"], them: ["#ff4b3e", "#ffffff"], ring: ["#ffffff", "#7fd0ff", "#ffcb3d"],
      band: [["#ffcb3d", 0.18], ["#1d44c9", 0.32], ["#ffffff", 0.52], ["#1d44c9", 0.64], ["#7fd0ff", 0.9]] },
    vieira: { bg: "#e2142d", ink: "#ffffff", us: ["#ffffff", "#e2142d"], them: ["#131c4b", "#ffffff"], ring: ["#ffffff", "#131c4b", "#ffc94d"],
      band: [["#ffc94d", 0.16], ["#131c4b", 0.36], ["#ffffff", 0.58], ["#e2142d", 0.7], ["#ffffff", 0.9]] },
    toone: { bg: "#eef1f7", ink: "#14204f", us: ["#14204f", "#ffffff"], them: ["#1b1b1b", "#ffffff"], ring: ["#e5173f", "#14204f", "#1fb8c9"],
      band: [["#1fb8c9", 0.18], ["#eef1f7", 0.32], ["#e5173f", 0.54], ["#eef1f7", 0.66], ["#14204f", 0.9]] },
    "di-maria": { bg: "#74c2f3", ink: "#0a2352", us: ["#0a2352", "#ffffff"], them: ["#1b2a6b", "#ffffff"], ring: ["#ffffff", "#ffc23c", "#0a2352"],
      band: [["#ffc23c", 0.18], ["#0a2352", 0.34], ["#ffffff", 0.6], ["#74c2f3", 0.7], ["#ffffff", 0.9]] },
  };
  const SHAPE = { neeskens: { hw: 1.5, r: 1.4 } };       // sixteen short passes need a slimmer ribbon
  const HOLD = 6;                                          // seconds a finished goal stays up before the next one

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  // ---------- the path

  /* Push touches apart just enough for the ribbon to pass between them. */
  function spread(nodes, near, far) {
    const p = nodes.map((n) => ({ ...n }));
    for (let it = 0; it < 60; it++) {
      for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
        const want = j === i + 1 ? near : far;
        let dx = p[j].x - p[i].x, dy = p[j].y - p[i].y, d = Math.hypot(dx, dy);
        if (d >= want) continue;
        if (d < 0.01) { dx = 1; dy = 0.3; d = 1; }
        const k = (want - d) / d / 4;
        p[i].x -= dx * k; p[i].y -= dy * k; p[j].x += dx * k; p[j].y += dy * k;
      }
    }
    return p;
  }

  /* The straight run that leaves circle a and meets circle b; sa, sb = +1 anticlockwise, -1 clockwise. */
  function tangent(a, b, sa, sb) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), ra = a.rho * sa, rb = b.rho * sb;
    if (Math.abs(rb - ra) > d) return null;
    const th = Math.atan2(dy, dx) - Math.asin((rb - ra) / d), nx = -Math.sin(th), ny = Math.cos(th);
    const p = [a.x - nx * ra, a.y - ny * ra], q = [b.x - nx * rb, b.y - ny * rb];
    return { th, p, q, len: Math.hypot(q[0] - p[0], q[1] - p[1]) };
  }
  const turn = (from, to, s) => ((s * (to - from)) % TAU + TAU) % TAU;

  /* Which way round each player? The shortest belt, avoiding long loops (dynamic programming over the two choices). */
  function belt(c) {
    let best = new Map();
    for (const s0 of [1, -1]) for (const s1 of [1, -1]) {
      const t = tangent(c[0], c[1], s0, s1);
      if (t) best.set(`${s0},${s1}`, { cost: t.len, dirs: [s0, s1], last: t });
    }
    for (let i = 2; i < c.length; i++) {
      const next = new Map();
      for (const b of best.values()) for (const s of [1, -1]) {
        const sp = b.dirs[i - 1], t = tangent(c[i - 1], c[i], sp, s);
        if (!t) continue;
        const a = turn(b.last.th, t.th, sp);
        const cost = b.cost + t.len + a * c[i - 1].rho + (a > 3.6 ? (a - 3.6) * 40 : 0);
        const key = `${sp},${s}`, old = next.get(key);
        if (!old || cost < old.cost) next.set(key, { cost, dirs: [...b.dirs, s], last: t });
      }
      best = next;
    }
    return [...best.values()].sort((a, b) => a.cost - b.cost)[0].dirs;
  }

  function buildPath(g, wide) {
    const shape = { hw: 1.75, r: 1.6, ...SHAPE[g.id] };
    const hw = shape.hw * wide, disc = shape.r * wide, rho = hw + disc + 0.3;
    let nodes = g.nodes.map(([x, y, kind, no, name, via]) => ({ x, y, kind, no, name, via }));
    nodes = spread(nodes, rho * 1.75, disc * 2 + 0.6);
    const goalAt = { x: 53.6, y: g.end[0], rho: 0, kind: "goal", via: "shot" };
    const c = [...nodes.map((n, i) => ({ ...n, rho: i ? rho : 0 })), goalAt];
    const dirs = belt(c);

    // samples along the centre line: x, y, height above the ribbon's resting level
    const pts = [], marks = [], knots = [[0, 0]];
    let time = 0;
    const put = (x, y, z) => pts.push([x, y, z]);
    const runs = c.slice(1).map((b, i) => tangent(c[i], b, dirs[i], dirs[i + 1]));
    let s = 0;
    marks.push({ s: 0, t: 0 });
    runs.forEach((r, i) => {
      const to = c[i + 1], n = Math.max(2, Math.ceil(r.len / 0.35)), nx = -Math.sin(r.th), ny = Math.cos(r.th);
      const apex = to.via === "high" ? Math.min(9, 1.5 + r.len * 0.17) : to.via === "low" ? Math.min(2.2, 0.4 + r.len * 0.05) : 0;
      const waves = to.via === "carry" && r.len > 7 ? Math.max(1, Math.round(r.len / 8)) : 0;
      for (let k = i ? 1 : 0; k <= n; k++) {
        const f = k / n, edge = smooth(0, 0.18, f) * smooth(0, 0.18, 1 - f);
        const w = waves ? Math.sin(f * waves * TAU) * 0.62 * edge : 0;
        put(lerp(r.p[0], r.q[0], f) + nx * w, lerp(r.p[1], r.q[1], f) + ny * w, to.via === "shot" ? g.end[1] * f : apex * 4 * f * (1 - f) * smooth(0, 0.16, f) * smooth(0, 0.16, 1 - f));
      }
      s += r.len;
      time += to.via === "carry" ? 0.2 + r.len * 0.024 : to.via === "shot" ? 0.32 : 0.24 + r.len * 0.013;
      knots.push([time, s]);
      if (i === runs.length - 1) return;
      const a = turn(r.th, runs[i + 1].th, dirs[i + 1]), m = Math.max(1, Math.ceil(a / 0.09)), d = dirs[i + 1];
      for (let k = 1; k <= m; k++) {
        const th = r.th + d * a * (k / m);
        put(to.x + Math.sin(th) * to.rho * d, to.y - Math.cos(th) * to.rho * d, 0);
      }
      const mid = r.th + (d * a) / 2;
      marks.push({ s: s + (a * to.rho) / 2, t: time, x: to.x + Math.sin(mid) * to.rho * d, y: to.y - Math.cos(mid) * to.rho * d });
      s += a * to.rho; time += 0.07 + a * to.rho * 0.03;
      knots.push([time, s]);
    });

    // true arc lengths (ripples make carries a little longer than their straight line), and the knots moved onto them
    const S = [0];
    for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const stretch = remap(pts, S, runs, c, dirs);
    const total = S[S.length - 1], pace = clamp(5 + total * 0.017, 6, 10.5) / time;
    const K = knots.map(([t, v]) => [t * pace, stretch(v)]);
    return { g, hw, disc, nodes, pts, S, total, T: time * pace, at: curve(K), marks: marks.map((m) => ({ ...m, s: stretch(m.s), t: m.t * pace })) };
  }

  /* Ideal length -> sampled length, by matching the ends of each straight run. */
  function remap(pts, S, runs, c, dirs) {
    const from = [0], to = [0];
    let s = 0, i = 0;
    runs.forEach((r, k) => {
      i += Math.max(2, Math.ceil(r.len / 0.35)); s += r.len;
      from.push(s); to.push(S[Math.min(i, S.length - 1)]);
      if (k === runs.length - 1) return;
      const a = turn(r.th, runs[k + 1].th, dirs[k + 1]);
      i += Math.max(1, Math.ceil(a / 0.09)); s += a * c[k + 1].rho;
      from.push(s + 1e-6); to.push(S[Math.min(i, S.length - 1)]);
    });
    return (v) => {
      let j = 1;
      while (j < from.length - 1 && from[j] < v) j++;
      return lerp(to[j - 1], to[j], clamp((v - from[j - 1]) / Math.max(1e-6, from[j] - from[j - 1]), 0, 1));
    };
  }

  /* A smooth, never-backwards curve through [time, distance] knots (monotone cubic). */
  function curve(k) {
    const n = k.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((k[i + 1][1] - k[i][1]) / Math.max(1e-6, k[i + 1][0] - k[i][0]));
    for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] * 0.4 : i === n - 1 ? d[n - 2] : (2 * d[i - 1] * d[i]) / Math.max(1e-6, d[i - 1] + d[i]));
    return (t) => {
      if (t <= 0) return 0;
      if (t >= k[n - 1][0]) return k[n - 1][1];
      let i = 0;
      while (t > k[i + 1][0]) i++;
      const h = k[i + 1][0] - k[i][0], u = (t - k[i][0]) / h, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * k[i][1] + (u3 - 2 * u2 + u) * h * m[i] + (3 * u2 - 2 * u3) * k[i + 1][1] + (u3 - u2) * h * m[i + 1];
    };
  }

  /* Ribbon and shadow as triangle strips. Later stretches rest slightly higher, so the ribbon weaves over itself. */
  function mesh(path) {
    const { pts, S, hw, total } = path, n = pts.length;
    const shot = total - 12, ribbon = [], shade = [];
    path.rest = (s) => 0.06 + (0.9 * clamp(s, 0, total)) / total;
    const row = (x, y, lift, tx, ty, s) => {
      const taper = lerp(1, 0.3, smooth(shot, total, s)), w = hw * taper;
      const z = path.rest(s) * (1 - smooth(shot, total, s) * 0.9) + lift;
      for (const v of [1, -1]) {
        ribbon.push(x - ty * w * v, y + tx * w * v, z, v, s, w);
        const soft = 0.45 + lift * 0.16, off = 0.28 + lift * 0.42, o = w + soft;
        shade.push(x - ty * o * v + off * 0.55, y + tx * o * v - off, z - lift - 0.02, (v * o) / w, s, soft / w);
      }
    };
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l;
      if (i === 0) row(pts[0][0] - tx * hw, pts[0][1] - ty * hw, 0, tx, ty, -hw);
      row(pts[i][0], pts[i][1], pts[i][2], tx, ty, S[i]);
    }
    path.where = (s) => {                                    // centre line at a distance along the ribbon
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
      const f = clamp((s - S[lo]) / Math.max(1e-6, S[hi] - S[lo]), 0, 1);
      return [0, 1, 2].map((k) => lerp(pts[lo][k], pts[hi][k], f));
    };
    return { ribbon: new Float32Array(ribbon), shade: new Float32Array(shade), count: (n + 1) * 2 };
  }

  // ---------- WebGL
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) { hero.classList.add("no-gl"); return; }

  const HEAD = "#version 300 es\nprecision highp float;\n";
  const programs = [];
  function program(vs, fs) {                               // started together, checked later, so they compile side by side
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, HEAD + src); gl.compileShader(sh);
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    const o = { p, u: {} };
    programs.push(o);
    return o;
  }
  function finishPrograms() {
    for (const { p, u } of programs) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
        u[name] = gl.getUniformLocation(p, name);
      }
    }
  }
  function vao(data, sizes, usage = gl.STATIC_DRAW) {
    const v = gl.createVertexArray(), b = gl.createBuffer(), stride = sizes.reduce((a, c) => a + c, 0) * 4;
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    let off = 0;
    sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off); off += n * 4; });
    gl.bindVertexArray(null);
    return { v, b };
  }

  const ground = program(`
    layout(location=0) in vec2 a; uniform mat4 M; out vec2 p;
    void main(){ p = a * 420.; gl_Position = M * vec4(p, 0., 1.); }`, `
    in vec2 p; out vec4 o;
    uniform vec3 bgA, lnA, bgB, lnB, ringA[3], ringB[3]; uniform vec2 goal; uniform float flood, cheer;
    float aa;
    float box(vec2 q, vec2 h){ vec2 d = abs(q) - h; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
    float line(float d){ return 1. - smoothstep(.13 - aa * .5, .13 + aa, abs(d)); }
    void main(){
      aa = max(length(dFdx(p)), length(dFdy(p))) * .75;
      vec2 q = vec2(abs(p.x), p.y);
      float in_ = 1. - smoothstep(-aa, aa, box(p, vec2(52.5, 34.)));
      float l = line(box(p, vec2(52.5, 34.)));
      l = max(l, line(p.x) * in_);
      l = max(l, line(length(p) - 9.15));
      l = max(l, line(box(q - vec2(44.25, 0.), vec2(8.25, 20.16))));
      l = max(l, line(box(q - vec2(49.75, 0.), vec2(2.75, 9.16))));
      l = max(l, line(length(q - vec2(41.5, 0.)) - 9.15) * step(q.x, 36.));
      l = max(l, line(length(q - vec2(52.5, sign(p.y) * 34.)) - 1.) * in_);
      l = max(l, 1. - smoothstep(.25, .25 + aa, min(length(p), length(q - vec2(41.5, 0.)))));
      float mow = in_ * .2 * step(.5, fract((p.x + 52.5) / 15.));
      float m = max(l, mow);
      float d = distance(p, goal);
      vec3 c = mix(bgA, lnA, m);
      if (cheer > 0.) {                                   // the goal: rings run out across the pitch
        float R = 95. * (1. - pow(1. - min(cheer / 1.5, 1.), 2.6)), k = (R - d) / 2.3, i = floor(k);
        float w = aa / 2.3, on = step(0., k) * step(k, 6.) * step(mod(i, 2.), .5);
        float e = smoothstep(0., w, fract(k)) * smoothstep(0., w, 1. - fract(k));
        c = mix(c, ringA[int(clamp(i / 2., 0., 2.))], on * e * (1. - smoothstep(.5, 1.45, cheer)));
      }
      if (flood > 0.) {                                   // the next goal's colour pours out of the net
        float k = (flood - d) / 3.2;
        vec3 n = mix(bgB, lnB, m);
        float i = floor(k), w = aa / 3.2;
        if (k > 0. && k < 6.) n = mix(bgB, ringB[int(clamp(i / 2., 0., 2.))], mod(i, 2.) < .5 ? min(smoothstep(0., w, 1. - fract(k)), i < 1. ? 1. : smoothstep(0., w, fract(k))) : 0.);
        c = mix(c, n, smoothstep(0., aa / 3.2, k));
      }
      o = vec4(c, 1.);
    }`);

  const strip = program(`
    layout(location=0) in vec3 a; layout(location=1) in float av; layout(location=2) in float as_; layout(location=3) in float aw;
    uniform mat4 M; out float v, s, w;
    void main(){ v = av; s = as_; w = aw; gl_Position = M * vec4(a, 1.); }`, `
    in float v, s, w; out vec4 o; uniform float head, tail; uniform vec3 col[6]; uniform float edge[6];
    void main(){
      if (s > head || s < tail) discard;
      float y = abs(v) * w, r = abs(v);                    // rounded ends: the stripes close into arcs
      if (s > head - w) r = length(vec2(s - head + w, y)) / w; else if (s < tail + w) r = length(vec2(tail + w - s, y)) / w;
      if (r > 1.) discard;
      float f = fwidth(abs(v)) * .75; vec3 c = col[0];
      for (int i = 0; i < 5; i++) c = mix(c, col[i + 1], smoothstep(edge[i] - f, edge[i] + f, r));
      o = vec4(c, 1.);
    }`);

  const shadow = program(`
    layout(location=0) in vec3 a; layout(location=1) in float av; layout(location=2) in float as_; layout(location=3) in float aw;
    uniform mat4 M; out float v, s, w;
    void main(){ v = av; s = as_; w = aw; gl_Position = M * vec4(a, 1.); }`, `
    in float v, s, w; out vec4 o; uniform float head, tail, dark;
    void main(){
      float k = (1. - smoothstep(1. - w, 1. + w, abs(v))) * smoothstep(head, head - 2., s) * smoothstep(tail, tail + 2., s);
      o = vec4(0., 0., 0., k * dark);
    }`);

  const badge = program(`
    layout(location=0) in vec2 a; uniform mat4 M; uniform vec3 at, right, up; uniform float r; out vec2 q;
    void main(){ q = a; gl_Position = M * vec4(at + (right * a.x + up * a.y) * r, 1.); }`, `
    in vec2 q; out vec4 o; uniform vec3 fill, ink; uniform vec4 cell; uniform float mode, alpha; uniform mat3 roll; uniform sampler2D tex;
    const float g = 1.618034;
    void main(){
      float d = length(q), f = fwidth(d);
      if (mode < .5) {                                     // a player, with his number
        float a = 1. - smoothstep(1. - f * 1.5, 1., d);
        vec2 t = vec2(q.x, -q.y) * .5 + .5;
        float n = cell.z > 0. ? texture(tex, cell.xy + t * cell.zw).a : 0.;
        o = vec4(mix(fill, ink, n), a * alpha);
      } else if (mode < 1.5) {                             // soft shadow
        o = vec4(0., 0., 0., (1. - smoothstep(.55, 1., d)) * alpha);
      } else {                                             // the ball: black pentagons on white, rolling
        if (d > 1.) discard;
        vec3 n = roll * vec3(q, sqrt(max(0., 1. - d * d)));
        vec3 m = abs(n); float k = max(max(dot(m, vec3(0., 1., g)), dot(m, vec3(1., g, 0.))), dot(m, vec3(g, 0., 1.))) / 1.902113;
        float w = fwidth(k), p = smoothstep(.925 - w, .925 + w, k);
        float sh = 1. - .3 * smoothstep(.1, 1.1, length(q - vec2(-.35, .4)) * .75);
        o = vec4(mix(vec3(1.), vec3(.07), p) * sh, (1. - smoothstep(1. - f * 1.5, 1., d)) * alpha);
      }
    }`);

  const frame = program(`
    layout(location=0) in vec3 a; uniform mat4 M; uniform vec2 hit; uniform float punch;
    void main(){ vec3 p = a; float back = step(52.7, a.x);
      p.x += back * punch * exp(-dot(a.yz - hit, a.yz - hit) / 2.6); gl_Position = M * vec4(p, 1.); }`, `
    out vec4 o; uniform vec4 col; void main(){ o = col; }`);

  const quad = vao(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), [2]);

  const goalMesh = (() => {
    const tri = [], net = [], P = 3.66, H = 2.44, X = 52.5, w = 0.14;
    const bar = (x0, y0, z0, x1, y1, z1) => {
      const c = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
      [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]].forEach(([a, b, d, e]) => tri.push(...c(a), ...c(b), ...c(d), ...c(a), ...c(d), ...c(e)));
    };
    bar(X - w, -P - 2 * w, 0, X + w, -P, H + 2 * w); bar(X - w, P, 0, X + w, P + 2 * w, H + 2 * w); bar(X - w, -P, H, X + w, P, H + 2 * w);
    const at = (z) => X + lerp(2.6, 1.1, z / H);           // the back of the net slopes
    const seg = (a, b) => net.push(...a, ...b);
    for (let i = 0; i <= 18; i++) {
      const y = lerp(-P, P, i / 18);
      for (let k = 0; k < 8; k++) { const z0 = (H * k) / 8, z1 = (H * (k + 1)) / 8; seg([at(z0), y, z0], [at(z1), y, z1]); }
      seg([X, y, H], [at(H), y, H]);
    }
    for (let k = 0; k <= 6; k++) {
      const z = (H * k) / 6;
      for (let i = 0; i < 18; i++) seg([at(z), lerp(-P, P, i / 18), z], [at(z), lerp(-P, P, (i + 1) / 18), z]);
      for (const y of [-P, P]) seg([X, y, z], [at(z), y, z]);
    }
    return { posts: vao(new Float32Array(tri), [3]), n: tri.length / 3, net: vao(new Float32Array(net), [3]), m: net.length / 3 };
  })();

  // shirt numbers, drawn once into a texture
  const cells = {};
  const atlas = gl.createTexture();
  function numbers(goals) {
    const all = [...new Set(goals.flatMap((g) => g.nodes.map((n) => n[3])))], N = 8, C = 128;
    const c = document.createElement("canvas"); c.width = c.height = N * C;
    const x = c.getContext("2d");
    x.font = `800 82px ${getComputedStyle(hero).getPropertyValue("--display")}`; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillStyle = "#fff";
    all.forEach((n, i) => {
      const cx = (i % N) * C, cy = Math.floor(i / N) * C, m = x.measureText(n), wide = Math.min(1, 84 / m.width);
      x.save(); x.translate(cx + C / 2, cy + C / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); x.scale(wide, 1); x.fillText(n, 0, 0); x.restore();
      cells[n] = [cx / c.width, cy / c.width, C / c.width, C / c.width];
    });
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  // ---------- camera: a long lens that follows the ball, then steps back to show the whole shape
  const FOV = (24 * Math.PI) / 180;
  let W = 0, H = 0, dpr = 1, portrait = false, safe = { x: 0, y: 0, w: 1, h: 1 };
  const cam = { x: 0, y: 0, d: 100, vx: 0, vy: 0, vd: 0, set: false };
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  let view = null;

  function lens(px, py, d, tiltX, tiltY) {
    const phi = (portrait ? -Math.PI / 2 + 0.12 : -0.13) + tiltX * 0.16, th = (portrait ? 0.5 : 0.62) + tiltY * 0.12;
    const r = [Math.cos(phi), Math.sin(phi), 0], f = [-Math.sin(phi), Math.cos(phi), 0];
    const back = [-Math.sin(th) * f[0], -Math.sin(th) * f[1], Math.cos(th)], up = [Math.cos(th) * f[0], Math.cos(th) * f[1], Math.sin(th)];
    const k = Math.tan(FOV / 2), asp = W / H;
    // the ground point seen at the centre of the clear part of the screen, relative to the point the lens is aimed at
    const nx = ((safe.x + safe.w / 2) / W) * 2 - 1, ny = 1 - ((safe.y + safe.h / 2) / H) * 2;
    const ray = [0, 1, 2].map((i) => r[i] * nx * k * asp + up[i] * ny * k - back[i]);
    const q = back[2] / -ray[2], ox = d * (back[0] + ray[0] * q), oy = d * (back[1] + ray[1] * q);
    const e = [px - ox + back[0] * d, py - oy + back[1] * d, back[2] * d];
    const dot = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    const n = d * 0.25, far = d * 6, A = (far + n) / (n - far), B = (2 * far * n) / (n - far), sx = 1 / (k * asp), sy = 1 / k;
    const V = [r, up, back], T = [dot(r), dot(up), dot(back)];
    const M = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const g = (i) => (c < 3 ? V[i][c] : T[i]);
      M[c * 4] = g(0) * sx; M[c * 4 + 1] = g(1) * sy; M[c * 4 + 2] = g(2) * A + (c === 3 ? B : 0); M[c * 4 + 3] = -g(2);
    }
    const project = (x, y, z) => {
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      return [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w * 0.5 + 0.5) * W, (0.5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w * 0.5) * H];
    };
    const unproject = (sxp, syp) => {
      const ax = (sxp / W) * 2 - 1, ay = 1 - (syp / H) * 2;
      const v = [0, 1, 2].map((i) => r[i] * ax * k * asp + up[i] * ay * k - back[i]), t = e[2] / -v[2];
      return [e[0] + v[0] * t, e[1] + v[1] * t];
    };
    return { M, project, unproject, r, up, f };
  }

  /* Where to stand so the ribbon drawn so far (up to distance s) fills the clear part of the screen, but never
     closer than `near`. With no s: the whole ribbon and the goal. */
  function fit(path, s = Infinity, near = 0, from = null) {
    const pts = path.pts.filter((_, i) => i % 6 === 0 && path.S[i] <= s);
    if (s > path.total) pts.push([55.2, 3.9, 2.6], [55.2, -3.9, 0]);
    let { x, y, d } = from || { x: 0, y: 0, d: 160 };
    const pad = path.hw;
    for (let it = from ? 5 : 12; it > 0; it--) {
      const L = lens(x, y, d, 0, 0);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of pts) for (const [a, b] of [[pad, pad], [-pad, -pad]]) {
        const [u, v] = L.project(p[0] + a, p[1] + b, p[2] + 0.5);
        x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
      }
      const a = L.unproject((x0 + x1) / 2, (y0 + y1) / 2), b = L.unproject(safe.x + safe.w / 2, safe.y + safe.h / 2);
      x += a[0] - b[0]; y += a[1] - b[1];
      d = Math.max(near, d * Math.max((x1 - x0) / safe.w, (y1 - y0) / safe.h));
    }
    return { x, y, d };
  }
  const VIEWS = 24;
  function frameUp(path) {
    if (path.fit) return;
    path.fit = fit(path);
    let v = null;
    path.views = Array.from({ length: VIEWS }, (_, i) => (v = fit(path, 6 + (path.total * i) / VIEWS, path.fit.d * 0.52, v))).concat([path.fit]);
  }
  /* The other goals are framed one by one while the browser is idle. */
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f) : (f) => setTimeout(f, 60);
  function frameRest() {
    const p = paths.find((q) => !q.fit);
    if (p) idle(() => { frameUp(p); frameRest(); });
  }
  function viewAt(path, s) {
    const f = clamp(s / path.total, 0, 1) * VIEWS, i = Math.min(VIEWS - 1, Math.floor(f)), a = path.views[i], b = path.views[i + 1];
    return { x: lerp(a.x, b.x, f - i), y: lerp(a.y, b.y, f - i), d: lerp(a.d, b.d, f - i) };
  }

  // ---------- state
  let paths = [], meshes = [], cur = 0, next = -1, clock = -0.5, leaving = 0, cheer = 0, playing = !still, ready = false, wide = 1;
  let raf = 0, last = 0, slow = 0, captioned = -1, coloured = -1;
  const uniform3 = (loc, list) => gl.uniform3fv(loc, list.flatMap(rgb));
  const mixHex = (a, b, k) => { const p = rgb(a), q = rgb(b); return p.map((v, i) => lerp(v, q[i], k)); };
  const tags = $(".tags");

  function prepare(goals) {
    meshes.forEach((m) => { gl.deleteBuffer(m.a.b); gl.deleteBuffer(m.b.b); gl.deleteVertexArray(m.a.v); gl.deleteVertexArray(m.b.v); });
    paths = goals.map((g) => buildPath(g, wide));
    meshes = paths.map((p) => { const m = mesh(p); return { a: vao(m.ribbon, [3, 1, 1, 1]), b: vao(m.shade, [3, 1, 1, 1]), n: m.count }; });
  }

  function measure() {
    const r = hero.getBoundingClientRect(), text = $(".front").getBoundingClientRect(), wasWide = wide;
    W = Math.round(r.width); H = Math.round(r.height);
    portrait = W < H * 0.95;
    wide = portrait ? 1.3 : 1;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const side = W < 720 ? 14 : 48, top = W < 720 ? 66 : 74;          // the space the header and the text leave free
    safe = { x: side, y: top, w: W - side * 2, h: Math.max(120, text.top - r.top - top - 18) };
    return wasWide !== wide;
  }

  function caption(i) {
    if (captioned === i) return;
    captioned = i;
    const g = paths[i].g;
    hero.querySelectorAll("[data-story]").forEach((n) => { n.classList.toggle("on", n.dataset.story === g.id); });
    picks.forEach((b) => { if (b.dataset.goal === g.id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
  }
  function colour(i) {
    if (coloured === i) return;
    coloured = i;
    const look = LOOK[paths[i].g.id];
    hero.style.setProperty("--bg", look.bg); hero.style.setProperty("--ink", look.ink);
    document.body.style.setProperty("--opening-ink", look.ink);
  }

  function label(path) {
    tags.replaceChildren();
    path.tagH = 0;
    path.tags = path.nodes.map((n) => {
      if (n.kind === "c") return null;
      const el = document.createElement("span");
      el.textContent = n.name; if (n.kind === "o") el.className = "beaten";
      tags.append(el);
      path.tagH = path.tagH || el.offsetHeight;
      return el;
    });
    settle(path);
  }

  /* Once the goal is in, team-mates' names stay up by their last touch, wherever there's room. The scorer goes first. */
  function settle(path) {
    const f = path.fit, look = lens(f.x, f.y, f.d, 0, 0), boxes = [], floor = safe.y + safe.h + 16;
    const shirts = path.nodes.map((n, i) => (n.kind === "c" ? null : look.project(n.x, n.y, path.rest(path.marks[i].s))));
    path.keep = path.nodes.map(() => false); path.flip = path.nodes.map(() => false);
    for (let i = path.nodes.length - 1; i >= 0; i--) {
      const n = path.nodes[i], el = path.tags[i];
      if (n.kind !== "t" || path.nodes.some((m, j) => j > i && m.name === n.name && m.kind === "t")) continue;
      const w = el.offsetWidth / 2 + 4, h = el.offsetHeight;
      for (const flip of [false, true]) {
        const [x, y] = spot(path, i, look, flip), b = [x - w, y - 3, x + w, y + h + 3];
        if (b[0] < 0 || b[2] > W || b[1] < 60 || b[3] > floor) continue;
        if (shirts.some((s, j) => s && j !== i && s[0] > b[0] - 6 && s[0] < b[2] + 6 && s[1] > b[1] - 6 && s[1] < b[3] + 6)) continue;
        if (boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
        boxes.push(b); path.keep[i] = true; path.flip[i] = flip;
        break;
      }
    }
  }

  /* Top centre of a player's name: above or below the shirt number, on the side the ribbon doesn't pass. */
  function spot(path, i, look, flip) {
    const n = path.nodes[i], m = path.marks[i], z = path.rest(m.s), [x, y] = look.project(n.x, n.y, z);
    const above = (m.x !== undefined && look.project(m.x, m.y, z)[1] > y + 4) !== flip, k = above ? 1 : -1;
    const edge = look.project(n.x + look.f[0] * path.disc * k, n.y + look.f[1] * path.disc * k, z)[1];
    return [x, above ? edge - (path.tagH || 22) - 5 : edge + 6];
  }

  function start(i) {
    frameUp(paths[i]);
    cur = i; next = -1; leaving = 0; cheer = 0; clock = still ? 1e3 : -0.35;
    label(paths[i]); caption(i); colour(i);
  }
  function go(i) {
    frameUp(paths[i]);
    if (still) { start(i); snap(); draw(0); return; }
    if (next >= 0) { next = i; return; }
    next = i; leaving = 0;
  }
  function snap() { const f = paths[cur].fit; Object.assign(cam, { x: f.x, y: f.y, d: f.d, vx: 0, vy: 0, vd: 0, set: true }); }

  // ---------- one frame
  const spring = (o, k, target, rate, dt) => {             // critically damped, so the camera never overshoots
    const v = "v" + k, x = o[k] - target, e = Math.exp(-rate * dt), t = (o[v] + rate * x) * dt;
    o[k] = target + (x + t) * e; o[v] = (o[v] - rate * t) * e;
  };

  function step(dt) {
    const p = paths[cur];
    if (next >= 0) {
      leaving += dt;
      if (leaving > 1.02) { caption(next); colour(next); }
      if (leaving > 1.75) start(next);
    } else clock += dt;
    if (clock >= p.T && next < 0) cheer += dt;
    if (playing && next < 0 && clock > p.T + HOLD) go((cur + 1) % paths.length);

    // a beat ahead of the ball; or, once the ribbon has gone, round to where the next one starts
    const moving = next >= 0 && leaving > 0.9, { x, y, d } = moving ? viewAt(paths[next], 0) : viewAt(p, p.at(clamp(clock, 0, p.T) + 0.55) + 6);
    const rate = moving ? 4.2 : 3.4;
    if (!cam.set) { cam.x = x; cam.y = y; cam.d = d; cam.set = true; }
    spring(cam, "x", x, rate, dt); spring(cam, "y", y, rate, dt); spring(cam, "d", d, rate, dt);
    const e = 1 - Math.exp(-5 * dt);
    tilt.x += (tilt.tx - tilt.x) * e; tilt.y += (tilt.ty - tilt.y) * e;
  }

  const pop = (t) => (t <= 0 ? 0 : t >= 0.45 ? 1 : 1 + 2.7 * Math.pow(t / 0.45 - 1, 3) + 1.7 * Math.pow(t / 0.45 - 1, 2));

  function draw() {
    const p = paths[cur], m = meshes[cur], look = LOOK[p.g.id], to = next >= 0 ? LOOK[paths[next].g.id] : look;
    view = lens(cam.x, cam.y, cam.d, tilt.x, tilt.y);
    const hw = p.hw, head = clock >= p.T ? p.total : p.at(clock), out = next >= 0 ? clamp(leaving / 0.95, 0, 1) : 0;
    const tail = lerp(-hw, p.total + hw, out * out * out), flood = next >= 0 ? Math.pow(clamp((leaving - 0.55) / 1.15, 0, 1), 1.7) * 330 : 0;
    const lineOf = (l) => mixHex(l.bg, l.ink, l.ink === "#ffffff" ? 0.2 : 0.13);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...rgb(look.bg), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);

    // pitch
    gl.disable(gl.BLEND); gl.depthMask(false);
    gl.useProgram(ground.p); gl.uniformMatrix4fv(ground.u.M, false, view.M);
    gl.uniform3fv(ground.u.bgA, rgb(look.bg)); gl.uniform3fv(ground.u.lnA, lineOf(look)); gl.uniform3fv(ground.u.bgB, rgb(to.bg)); gl.uniform3fv(ground.u.lnB, lineOf(to));
    uniform3(ground.u.ringA, look.ring); uniform3(ground.u.ringB, to.ring);
    gl.uniform2f(ground.u.goal, 53.6, p.g.end[0]); gl.uniform1f(ground.u.flood, flood); gl.uniform1f(ground.u.cheer, still ? 0 : cheer);
    gl.bindVertexArray(quad.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // ribbon, then its shadow on whatever lies beneath
    gl.depthMask(true);
    gl.useProgram(strip.p); gl.uniformMatrix4fv(strip.u.M, false, view.M); gl.uniform1f(strip.u.head, head); gl.uniform1f(strip.u.tail, tail);
    uniform3(strip.u.col, [...look.band.map((b) => b[0]), look.bg]); gl.uniform1fv(strip.u.edge, [...look.band.map((b) => b[1]), 1]);
    if (head > 0.02) { gl.bindVertexArray(m.a.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, m.n); }
    const quiet = 1 - smooth(0.6, 1.1, next >= 0 ? leaving : 0);

    // goal
    const swing = still ? 0 : cheer;
    const fc = next >= 0 && leaving > 0.62 ? to : look, light = fc.bg === "#eef1f7" ? rgb(fc.ink) : [1, 1, 1];
    gl.useProgram(frame.p); gl.uniformMatrix4fv(frame.u.M, false, view.M); gl.uniform2f(frame.u.hit, p.g.end[0], p.g.end[1]);
    gl.uniform1f(frame.u.punch, swing > 0 ? 1.9 * Math.exp(-swing * 2.6) * Math.cos(swing * 9) + 0.35 * (1 - Math.exp(-swing * 3)) : 0);
    gl.uniform4f(frame.u.col, ...light, 1); gl.bindVertexArray(goalMesh.posts.v); gl.drawArrays(gl.TRIANGLES, 0, goalMesh.n);
    gl.enable(gl.BLEND); gl.depthMask(false);
    gl.uniform4f(frame.u.col, ...light, 0.55); gl.bindVertexArray(goalMesh.net.v); gl.drawArrays(gl.LINES, 0, goalMesh.m);

    if (head > 0.02) {
      gl.useProgram(shadow.p); gl.uniformMatrix4fv(shadow.u.M, false, view.M); gl.uniform1f(shadow.u.head, head); gl.uniform1f(shadow.u.tail, tail);
      gl.uniform1f(shadow.u.dark, 0.2 * quiet); gl.bindVertexArray(m.b.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, m.n);
    }

    // players
    gl.useProgram(badge.p); gl.uniformMatrix4fv(badge.u.M, false, view.M); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.bindVertexArray(quad.v);
    const flatUp = view.f, disc = (at, r, mode, fill, ink, cell, alpha, up) => {
      gl.uniform3fv(badge.u.at, at); gl.uniform3fv(badge.u.right, view.r); gl.uniform3fv(badge.u.up, up || flatUp); gl.uniform1f(badge.u.r, r); gl.uniform1f(badge.u.mode, mode);
      gl.uniform3fv(badge.u.fill, fill); gl.uniform3fv(badge.u.ink, ink); gl.uniform4fv(badge.u.cell, cell || [0, 0, 0, 0]); gl.uniform1f(badge.u.alpha, alpha); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    p.nodes.forEach((n, i) => {
      const mark = p.marks[i], them = n.kind === "o";
      const due = clock - mark.t + (them ? 0.9 : 0.3), gone = next >= 0 ? smooth(mark.s - 6, mark.s + 6, tail) : 0;
      const size = pop(due) * (1 - gone) * (them ? lerp(1, 0.8, smooth(0, 0.35, clock - mark.t)) : 1);
      n.size = size;
      if (n.kind === "c" || size <= 0.01) return;
      const [fill, ink] = (them ? look.them : look.us).map(rgb), z = p.rest(mark.s) + 0.05, r = p.disc * size;
      disc([n.x + 0.2, n.y - 0.35, z], r * 1.25, 1, fill, ink, null, 0.26);
      disc([n.x, n.y, z + 0.02], r, 0, fill.map((v) => v * 0.78), ink, null, 1);
      disc([n.x, n.y, z + 0.4], r, 0, fill, ink, cells[n.no], 1);
    });

    // the ball
    if (clock > -0.3 && out < 1) {
      const s = clamp(head - hw * 0.4, 0, p.total), a = p.where(s), b = p.where(Math.min(p.total, s + 0.5)), in_ = clock >= p.T;
      const dir = Math.atan2(b[1] - a[1], b[0] - a[0]), phi = Math.atan2(view.r[1], view.r[0]), ang = s / 1.5, ax = [-Math.sin(dir - phi), Math.cos(dir - phi), 0];
      const c = Math.cos(-ang), q = Math.sin(-ang), k = 1 - c, [ux, uy] = ax;
      const drop = in_ ? Math.min(1, cheer * 1.6) : 0, z = p.rest(s) + a[2] + 1 - drop * drop * (a[2] * 0.6 + 0.3), r = lerp(1.15, 0.72, smooth(p.total - 12, p.total, s)) * wide * smooth(-0.3, 0, clock);
      gl.uniformMatrix3fv(badge.u.roll, false, [c + ux * ux * k, ux * uy * k, -uy * q, ux * uy * k, c + uy * uy * k, ux * q, uy * q, -ux * q, c]);
      disc([a[0], a[1], z], r, 2, [1, 1, 1], [0, 0, 0], null, quiet, view.up);
    }
    gl.depthMask(true); gl.bindVertexArray(null);
    place(p);
  }

  function place(p) {
    p.nodes.forEach((n, i) => {
      const el = p.tags[i];
      if (!el) return;
      const since = clock - p.marks[i].t, done = clock > p.T + 0.3, then = p.nodes.findIndex((m, j) => j > i && m.kind !== "c");
      const on = next < 0 && since > -0.1 && (done ? p.keep[i] : since < 0.45 || (since < 1.6 && (then < 0 || clock < p.marks[then].t - 0.1)));
      el.classList.toggle("on", on);
      if (!on && !el.shown) return;
      el.shown = on;
      const [x, y] = spot(p, i, view, p.flip[i]);
      el.style.transform = `translate(-50%, 0) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
    const k = clamp((clock - 0) / (p.T + HOLD), 0, 1);
    hero.style.setProperty("--progress", playing && next < 0 ? k.toFixed(4) : next >= 0 ? 0 : 1);
  }

  // ---------- running
  const seen = () => !document.hidden && scrollY < innerHeight * 0.98;
  function tick(now) {
    raf = 0;
    if (!ready || still) return;
    if (!seen()) { last = 0; return; }
    const gap = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    if (gap > 0.026 && gap < 0.2) { if (++slow > 40 && dpr > 1) { dpr = Math.max(1, dpr - 0.5); slow = 0; measure(); } } else slow = Math.max(0, slow - 1);
    step(Math.min(gap, 0.05)); draw();
    raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (!raf && ready && !still) raf = requestAnimationFrame(tick); };

  function layout(goals) {
    dpr = Math.min(2, devicePixelRatio || 1);
    const changed = measure();
    if (changed || !paths.length) prepare(goals);
    paths.forEach((p) => { p.fit = null; });
    frameUp(paths[cur]);
    if (ready) {
      label(paths[cur]);
      cam.set = false; if (still || clock > paths[cur].T) snap(); draw(); }
  }

  function setPlaying(v) {
    playing = v;
    pauseBtn.textContent = v ? "Pause" : "Play";
    if (v && next < 0 && clock > paths[cur].T + HOLD) clock = paths[cur].T + HOLD;
  }

  picks.forEach((b) => b.addEventListener("click", () => {
    const k = paths.findIndex((p) => p.g.id === b.dataset.goal);
    go(k); wake();
  }));
  pauseBtn.addEventListener("click", () => setPlaying(!playing));
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    tilt.tx = (e.clientX / innerWidth) * 2 - 1; tilt.ty = (e.clientY / innerHeight) * 2 - 1;
  });
  document.documentElement.addEventListener("pointerleave", () => { tilt.tx = tilt.ty = 0; });
  addEventListener("scroll", () => wake(), { passive: true });
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("webglcontextlost", () => { ready = false; hero.classList.add("no-gl"); });

  const face = getComputedStyle(hero).getPropertyValue("--display");
  Promise.all([
    fetch("data/goals.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    document.fonts ? Promise.race([document.fonts.load(`800 80px ${face}`), new Promise((r) => setTimeout(r, 1500))]) : 0,
  ]).then(([goals]) => {
    finishPrograms(); numbers(goals); layout(goals);
    ready = true;
    start(0);
    hero.classList.toggle("still", still);
    if (still) { snap(); draw(); }
    hero.classList.add("live");
    wake(); frameRest();
    let timer = 0;
    const size = () => `${hero.clientWidth},${hero.clientHeight},${$(".front").offsetHeight},${devicePixelRatio}`;
    let was = size();
    const watch = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (size() === was) return;
        was = size();
        if (next >= 0) start(next);
        layout(goals); wake(); frameRest();
      }, 80);
    });
    watch.observe(hero); watch.observe($(".front"));
    motion.addEventListener("change", () => { still = motion.matches; hero.classList.toggle("still", still); start(cur); layout(goals); setPlaying(!still); wake(); frameRest(); });
  }).catch(() => hero.classList.add("no-gl"));
})();
