// sketchnote doodles-more: a second library of original hand-drawn icons stored as stroke data.
// Box: 100 x 100, x right, y DOWN, drawings kept inside ~8..92. Each icon is (o = { rng?, variant? }) => Prim[]
// Prim = { pts, role: 'line'|'detail'|'fill'|'shade'|'dot', color?, w?, close?, smooth? } (see engine contract).
// Strokes are listed in the order a person draws them (main outline first, then details); fills and shades are
// closed polygons inside the outline. No text: icons that carry a word expose ICON_META[name].slot = [x, y, w, h].
// Deterministic: no random numbers and no clock. o.rng is accepted for API compatibility; shapes are fixed by design.

const D2R = Math.PI / 180;
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- geometry helpers (exported) ----------
// arc points; angles in degrees, 0 = right, 90 = down (y down); a1 < a0 walks the other way round
export function arc(cx, cy, rx, ry = rx, a0 = 0, a1 = 360, n) {
  n = n ?? Math.max(4, Math.ceil(Math.abs(a1 - a0) / 10));
  const out = [];
  for (let i = 0; i <= n; i++) { const a = (a0 + ((a1 - a0) * i) / n) * D2R; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return out;
}
// closed loops (no repeated end point; use with close: true), starting at the top, clockwise on screen
export const circle = (cx, cy, r, n = 32) => arc(cx, cy, r, r, -90, 270, n).slice(0, -1);
export const ellipse = (cx, cy, rx, ry, rot = 0, n = 32) => rotate(arc(cx, cy, rx, ry, -90, 270, n).slice(0, -1), rot, cx, cy);
export function rrect(x, y, w, h, r = 0, n = 4) {
  if (r <= 0) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  r = Math.min(r, w / 2, h / 2);
  return [...arc(x + w - r, y + r, r, r, -90, 0, n), ...arc(x + w - r, y + h - r, r, r, 0, 90, n), ...arc(x + r, y + h - r, r, r, 90, 180, n), ...arc(x + r, y + r, r, r, 180, 270, n)];
}
export function rotate(pts, deg, cx = 50, cy = 50) {
  const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}
export const translate = (pts, dx, dy) => pts.map(([x, y]) => [x + dx, y + dy]);
export const mirrorX = (pts, cx = 50) => pts.map(([x, y]) => [2 * cx - x, y]);
// tiny path builder: path(x, y).l(x, y, ...).q(cx, cy, x, y).c(ax, ay, bx, by, x, y).a(cx, cy, rx, ry, a0, a1).pts
export function path(x, y) {
  const P = [[x, y]], last = () => P[P.length - 1];
  const b = {
    pts: P,
    l(...a) { for (let i = 0; i + 1 < a.length; i += 2) P.push([a[i], a[i + 1]]); return b; },
    q(cx, cy, x1, y1, n = 8) { const [x0, y0] = last(); for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; P.push([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1]); } return b; },
    c(ax, ay, bx, by, x1, y1, n = 12) { const [x0, y0] = last(); for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; P.push([u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x1, u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y1]); } return b; },
    a(cx, cy, rx, ry, a0, a1, n) { const A = arc(cx, cy, rx, ry, a0, a1, n), [x0, y0] = last(); if (Math.hypot(A[0][0] - x0, A[0][1] - y0) < 0.05) A.shift(); P.push(...A); return b; },
  };
  return b;
}
// Catmull-Rom sampling (same curve the engine draws for smooth prims): use it to build fill polygons of smooth outlines
export function smoothPts(ctrl, closed = false, seg = 8) {
  if (ctrl.length < 3) return ctrl.map((p) => [p[0], p[1]]);
  const P = closed ? [ctrl[ctrl.length - 1], ...ctrl, ctrl[0], ctrl[1]] : [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]];
  const out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let j = 0; j < seg; j++) {
      const t = j / seg, t2 = t * t, t3 = t2 * t;
      out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
    }
  }
  if (!closed) out.push([ctrl[ctrl.length - 1][0], ctrl[ctrl.length - 1][1]]);
  return out;
}
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
// one polygon with holes (zero-width bridges; holes run the other way round, so a nonzero clip leaves them empty)
export function holed(outer, ...holes) {
  const out = outer.map((p) => [p[0], p[1]]), o0 = out[0], so = Math.sign(area(outer));
  for (const h0 of holes) {
    let h = h0.map((p) => [p[0], p[1]]); if (Math.sign(area(h)) === so) h.reverse();
    let k = 0, best = Infinity; h.forEach((p, i) => { const d = Math.hypot(p[0] - o0[0], p[1] - o0[1]); if (d < best) { best = d; k = i; } });
    h = [...h.slice(k), ...h.slice(0, k)];
    out.push([o0[0], o0[1]], ...h, [h[0][0], h[0][1]], [o0[0], o0[1]]);
  }
  return out;
}
// crescent shade along part of an outline: outline points whose angle around (cx, cy) lies in [a0, a1] (degrees),
// closed by the same points pulled toward the centre (k) and nudged by (dx, dy)
export function crescent(outline, cx, cy, a0, a1, k = 0.8, dx = 0, dy = 0) {
  const inR = (p) => { const a = (Math.atan2(p[1] - cy, p[0] - cx) / D2R - a0 + 720) % 360; return a <= a1 - a0; };
  let st = outline.findIndex((p) => !inR(p)); if (st < 0) st = 0;
  const ring = [...outline.slice(st), ...outline.slice(0, st)], sel = ring.filter(inR);
  const inner = sel.map(([x, y]) => [cx + dx + (x - cx) * k, cy + dy + (y - cy) * k]).reverse();
  return [...sel, ...inner];
}
// open arrow head: [left wing, tip, right wing]
export function arrowHead(tip, from, len = 11, spread = 30) {
  const a = Math.atan2(from[1] - tip[1], from[0] - tip[0]);
  return [[tip[0] + Math.cos(a + spread * D2R) * len, tip[1] + Math.sin(a + spread * D2R) * len], [tip[0], tip[1]], [tip[0] + Math.cos(a - spread * D2R) * len, tip[1] + Math.sin(a - spread * D2R) * len]];
}
export function star(cx, cy, ro, ri, n = 5, rot = -90) {
  const out = []; for (let i = 0; i < n * 2; i++) { const a = (rot + (i * 180) / n) * D2R, r = i % 2 ? ri : ro; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return out;
}
// petal / cloud outline: n circles of radius r on an ellipse (dx, dy) around (cx, cy), traced as one scalloped loop
export function scallop(cx, cy, n, dx, dy, r, rot = -90, seg = 8) {
  const C = Array.from({ length: n }, (_, i) => { const a = (rot + (360 * i) / n) * D2R; return [cx + Math.cos(a) * dx, cy + Math.sin(a) * dy]; });
  const meet = (A, B) => {
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, d = Math.hypot(B[0] - A[0], B[1] - A[1]), h = Math.sqrt(Math.max(0, r * r - (d / 2) ** 2));
    const px = -(B[1] - A[1]) / d, py = (B[0] - A[0]) / d, p1 = [mx + px * h, my + py * h], p2 = [mx - px * h, my - py * h];
    return Math.hypot(p1[0] - cx, p1[1] - cy) > Math.hypot(p2[0] - cx, p2[1] - cy) ? p1 : p2;
  };
  const M = C.map((c, i) => meet(c, C[(i + 1) % n])), out = [];
  for (let i = 0; i < n; i++) {
    const c = C[i], s = M[(i - 1 + n) % n], e = M[i];
    const as = Math.atan2(s[1] - c[1], s[0] - c[0]) / D2R; let ae = Math.atan2(e[1] - c[1], e[0] - c[0]) / D2R;
    while (ae <= as) ae += 360;
    out.push(...arc(c[0], c[1], r, r, as, ae, seg).slice(0, -1));
  }
  return out;
}
// control points of a sine wave (use with smooth: true)
export function wave(x0, x1, y, amp, waves = 3) {
  const n = waves * 4; return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y + amp * Math.sin((i * Math.PI) / 2)]);
}
const qpt = (a, c, b, t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };
const qtan = (a, c, b, t) => { const x = 2 * (1 - t) * (c[0] - a[0]) + 2 * t * (b[0] - c[0]), y = 2 * (1 - t) * (c[1] - a[1]) + 2 * t * (b[1] - c[1]), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

// ---------- prim makers ----------
export const line = (pts, o = {}) => ({ pts, role: 'line', ...o });
export const detail = (pts, o = {}) => ({ pts, role: 'detail', ...o });
export const fillP = (pts, color, o = {}) => ({ pts, role: 'fill', ...(color ? { color } : {}), ...o });
export const shadeP = (pts, o = {}) => ({ pts, role: 'shade', ...o });
export const dot = (x, y, w, color) => ({ pts: [[x, y]], role: 'dot', ...(w != null ? { w } : {}), ...(color ? { color } : {}) });
const L = line, Dt = detail, F = fillP, S = shadeP, DOT = dot;
const rotAll = (list, deg, cx = 50, cy = 50) => list.map((q) => ({ ...q, pts: rotate(q.pts, deg, cx, cy) }));
const fin = (list) => list.map((q) => { const o = { pts: q.pts.map((p) => [r2(p[0]), r2(p[1])]), role: q.role }; for (const k of ['color', 'w', 'close', 'smooth']) if (q[k] !== undefined) o[k] = q[k]; return o; });
const dollar = (cx, cy, s = 1) => {
  const S0 = [[9, -9], [2, -12.5], [-6, -10], [-6.5, -3.5], [0, 0], [6.5, 3.5], [7, 10], [0, 13], [-9, 10]].map(([x, y]) => [cx + x * s, cy + y * s]);
  return [L(S0, { smooth: true, w: 3 }), L([[cx, cy - 17 * s], [cx, cy + 17 * s]], { w: 3 })];
};

// ---------- icons ----------
const DEF = {
  skull() { // a human skull seen from the front: round cranium, two dark eye sockets, a nose hole, a row of upper teeth
    const ctrl = [[50, 12], [68, 15], [80, 27], [84, 42], [80, 55], [72, 62], [70, 72], [62, 78], [38, 78], [30, 72], [28, 62], [20, 55], [16, 42], [20, 27], [32, 15]];
    const head = smoothPts(ctrl, true, 6);
    const eyeL = ellipse(37, 47, 9, 8.5, -8, 20), eyeR = ellipse(63, 47, 9, 8.5, 8, 20);
    const nose = [[50, 55], [45.5, 64], [54.5, 64]];
    const teeth = [];
    for (let i = 0; i < 5; i++) { const x = 37 + i * 5.6; teeth.push(Dt([[x, 69], [x, 77]], { w: 2 })); }
    return [
      L(ctrl, { close: true, smooth: true }),
      L(eyeL, { close: true, w: 2.8 }), L(eyeR, { close: true, w: 2.8 }),
      L(nose, { close: true, w: 2.6 }),
      Dt([[34, 69], [66, 69]], { w: 2.2 }),
      ...teeth,
      Dt(path(26, 34).q(34, 22, 46, 19).pts, { w: 2.2 }),
      F(holed(head, eyeL, eyeR, nose)), F(eyeL, 'ink'), F(eyeR, 'ink'), F(nose, 'ink'),
      S(crescent(head, 50, 44, -30, 150, 0.82, 4, 3)),
    ];
  },  jaw() { // a lower jaw (mandible) seen from the side, teeth along the top, chin to the right
    const o = path(14, 30).l(22, 30).q(26, 52, 40, 54).l(78, 50).q(88, 50, 88, 60).q(86, 74, 70, 76).l(36, 76).q(18, 74, 14, 58).q(12, 44, 14, 30).pts;
    const teeth = [];
    for (let i = 0; i < 6; i++) { const x = 42 + i * 7; teeth.push(L([[x, 53], [x, 45], [x + 5.5, 45], [x + 5.5, 52.5]], { w: 2.4 })); }
    return [
      L(o, { close: true }),
      ...teeth,
      Dt(path(24, 62).q(40, 68, 70, 66).pts, { w: 2.2 }),
      DOT(30, 46, 2.6),
      F(o), S(path(18, 60).q(40, 76, 80, 70).l(70, 76).l(36, 76).q(18, 74, 18, 60).pts),
    ];
  },
  tooth() { // a molar with two roots
    const o = path(26, 28).q(30, 16, 42, 20).q(50, 24, 58, 20).q(70, 16, 74, 28).q(78, 44, 70, 54).l(66, 82).q(64, 88, 59, 82).l(54, 62).q(50, 58, 46, 62).l(41, 82).q(36, 88, 34, 82).l(30, 54).q(22, 44, 26, 28).pts;
    return [
      L(o, { close: true }),
      Dt(path(34, 30).q(42, 36, 50, 30).q(58, 36, 66, 30).pts, { w: 2.4 }),
      F(o), S(path(30, 50).q(50, 58, 70, 50).l(66, 82).q(64, 88, 59, 82).l(54, 62).q(50, 58, 46, 62).l(41, 82).q(36, 88, 34, 82).l(30, 50).pts),
    ];
  },
  bone() { // a long bone with knobbly ends
    const o = path(24, 22).q(34, 14, 38, 26).l(66, 54).q(78, 48, 82, 60).q(88, 66, 80, 74).q(84, 86, 72, 82).q(64, 80, 66, 70).l(38, 42).q(26, 48, 20, 40).q(12, 36, 18, 28).q(14, 20, 24, 22).pts;
    return [L(o, { close: true }), Dt([[42, 38], [64, 60]], { w: 2 }), F(o), S(path(38, 42).l(66, 70).q(64, 80, 72, 82).q(84, 86, 80, 74).pts)];
  },
  shovel() { // a digging spade on a long handle
    const blade = path(56, 60).l(74, 60).q(76, 78, 65, 90).q(54, 78, 56, 60).pts;
    return [
      L([[22, 12], [34, 12], [34, 20], [22, 20], [22, 12]], { w: 3 }),
      L([[28, 20], [64, 58]], { w: 3.4 }),
      L(blade, { close: true }),
      L([[54, 58], [76, 58]], { w: 3 }),
      F(blade, 'accent2'), S(path(65, 66).q(70, 80, 65, 90).q(60, 80, 65, 66).pts),
    ];
  },  envelope() {
    const body = rrect(12, 24, 76, 52, 4), seal = circle(50, 54, 6, 20);
    return [
      L(body, { close: true }),
      L([[14, 27], [50, 54], [86, 27]], { w: 3 }),
      Dt([[14, 74], [40, 46.5]]), Dt([[86, 74], [60, 46.5]]),
      L(seal, { close: true, w: 2.6 }),
      F(holed(body, seal)), F(seal, 'accent2'),
      S([[14, 27], [45, 50.25], [50, 48], [55, 50.25], [86, 27]]),
    ];
  },
  chat(o) {
    const b = path(24, 14).l(76, 14).a(76, 26, 12, 12, -90, 0).l(88, 54).a(76, 54, 12, 12, 0, 90).l(46, 66).l(25, 84).l(32, 66).l(24, 66).a(24, 54, 12, 12, 90, 180).l(12, 26).a(24, 26, 12, 12, 180, 270).pts;
    const out = [L(b, { close: true })];
    if (o.variant === 'dots') out.push(DOT(36, 40, 3.6), DOT(50, 40, 3.6), DOT(64, 40, 3.6));
    out.push(F(b));
    return out;
  },
  book() {
    const pages = path(50, 30).q(31, 19, 11, 24).l(11, 74).q(31, 68, 50, 79).q(69, 68, 89, 74).l(89, 24).q(69, 19, 50, 30).pts;
    const cover = path(11, 30).l(8, 31).l(8, 79).q(30, 74, 50, 85).q(70, 74, 92, 79).l(92, 31).l(89, 30).pts;
    const inner = path(11, 30).l(11, 74).q(31, 68, 50, 79).q(69, 68, 89, 74).l(89, 30).pts;
    const lines = [];
    for (const y of [38, 48, 58]) lines.push(Dt(path(18, y).q(30, y - 4, 43, y + 3).pts, { w: 2 }), Dt(path(57, y + 3).q(70, y - 4, 82, y).pts, { w: 2 }));
    return [
      L(pages, { close: true }),
      L([[50, 30], [50, 79]], { w: 2.8 }),
      L(cover, { w: 3 }),
      ...lines,
      F([...cover, ...inner.reverse()]),
      S([[50, 30], [57.6, 26.2], [57.6, 75.3], [50, 79]]),
    ];
  },
  pencil() {
    const o = path(8, 50).l(28, 42).l(84, 42).a(84, 50, 8, 8, -90, 90).l(28, 58).l(8, 50).pts;
    return rotAll([
      L(o, { close: true }),
      Dt(path(28, 42).q(24, 50, 28, 58).pts),
      Dt([[15, 47.2], [15, 52.8]]),
      Dt([[28, 50], [74, 50]], { w: 1.8 }),
      Dt([[74, 42], [74, 58]]), Dt([[80, 42], [80, 58]]),
      F([[28, 42], [74, 42], [74, 58], [28, 58]]),
      F([[80, 42], ...arc(84, 50, 8, 8, -90, 90), [80, 58]], 'accent2'),
      F([[8, 50], [15, 47.2], [15, 52.8]], 'ink'),
      S([[28, 50], [74, 50], [74, 58], [28, 58]]),
      S([[74, 42], [80, 42], [80, 58], [74, 58]]),
    ], -45);
  },
  document() {
    const page = [[22, 10], [62, 10], [78, 26], [78, 90], [22, 90]];
    return [
      L(page, { close: true }),
      L([[62, 10], [62, 26], [78, 26]], { w: 2.8 }),
      Dt([[29, 20], [50, 20]], { w: 2.4 }),
      F(page),
      S([[62, 10], [62, 26], [78, 26]]),
    ];
  },
  folder() {
    const back = path(14, 39).l(14, 26).q(14, 22, 18, 22).l(36, 22).l(42, 29).l(82, 29).q(86, 29, 86, 33).l(86, 39).pts;
    const front = rrect(10, 38, 80, 46, 4);
    return [L(back), L(front, { close: true }), F(back, 'accent2'), F(front), S([[10, 76], [90, 76], ...arc(86, 80, 4, 4, 0, 90, 3), ...arc(14, 80, 4, 4, 90, 180, 3)])];
  },
  chartUp() {
    const bars = [[24, 70], [42, 58], [60, 44]];
    const out = [L([[14, 12], [14, 86], [90, 86]])];
    for (const [x, y] of bars) out.push(L([[x, 86], [x, y], [x + 12, y], [x + 12, 86]], { w: 3 }));
    out.push(L([[20, 62], [38, 46], [50, 52], [82, 20]], { w: 3.6 }), L(arrowHead([82, 20], [50, 52], 12, 32), { w: 3.6 }));
    for (const [x, y] of bars) out.push(F([[x, 86], [x, y], [x + 12, y], [x + 12, 86]]));
    for (const [x, y] of bars) out.push(S([[x + 8, 86], [x + 8, y], [x + 12, y], [x + 12, 86]]));
    return out;
  },
  chartDown() {
    const bars = [[24, 44], [42, 58], [60, 70]];
    const out = [L([[14, 12], [14, 86], [90, 86]])];
    for (const [x, y] of bars) out.push(L([[x, 86], [x, y], [x + 12, y], [x + 12, 86]], { w: 3 }));
    out.push(L([[18, 20], [40, 40], [52, 34], [84, 66]], { w: 3.6 }), L(arrowHead([84, 66], [52, 34], 12, 32), { w: 3.6 }));
    for (const [x, y] of bars) out.push(F([[x, 86], [x, y], [x + 12, y], [x + 12, 86]]));
    for (const [x, y] of bars) out.push(S([[x + 8, 86], [x + 8, y], [x + 12, y], [x + 12, 86]]));
    return out;
  },
  coin(o) {
    const R = 33, t = 46 + R * Math.SQRT1_2, b = 46 - R * Math.SQRT1_2;
    const face = circle(46, 46, R, 40);
    const edge = [[t, b], ...arc(53, 53, R, R, -45, 135, 20), [b, t]];
    const out = [L(face, { close: true }), L(edge), Dt(circle(46, 46, 25, 32), { close: true, w: 1.8 })];
    for (const a of [-12, 18, 48, 78, 108]) { const c = Math.cos(a * D2R) * R, s = Math.sin(a * D2R) * R; out.push(Dt([[46 + c, 46 + s], [53 + c, 53 + s]], { w: 1.8 })); }
    if (o.variant !== 'plain') out.push(...dollar(46, 46, 0.95));
    out.push(F(face), F([...edge, ...arc(46, 46, R, R, 135, -45, 20)], 'accent2'));
    return out;
  },
  banknote() {
    const front = rrect(10, 30, 74, 46, 2.5), back = [[16, 30], [16, 22], [90, 22], [90, 66], [84, 66]];
    const backP = [[16, 30], [16, 22], [90, 22], [90, 66], [84, 66], [84, 30]];
    return [
      L(back, { w: 3 }),
      L(front, { close: true }),
      L(circle(47, 53, 11, 28), { close: true, w: 2.6 }),
      Dt([[17, 37], [26, 37]], { w: 2 }), Dt([[17, 37], [17, 44]], { w: 2 }), Dt([[77, 69], [68, 69]], { w: 2 }), Dt([[77, 69], [77, 62]], { w: 2 }),
      F(backP), F(front), S(backP),
    ];
  },
  moneyBag(o) {
    const body = smoothPts([[41, 33], [30, 44], [19, 62], [22, 80], [36, 88], [50, 89], [64, 88], [78, 80], [81, 62], [70, 44], [59, 33]], false, 8);
    const outline = [...body, [68, 17], [58, 22], [50, 13], [42, 22], [32, 17]];
    const out = [
      L(outline, { close: true }),
      L(path(38, 36).q(50, 40, 62, 36).pts, { w: 3.4 }),
      Dt(path(57, 38).q(65, 43, 62, 50).pts, { w: 2.2 }),
    ];
    if (o.variant !== 'plain') out.push(...dollar(50, 64, 0.95));
    out.push(F(outline), S(crescent(body, 50, 64, -35, 80, 0.8, -7, 0)));
    return out;
  },
  house() {
    const roof = [[12, 52], [50, 16], [88, 52]], win = rrect(30, 58, 16, 14, 1), chim = [[64, 29.3], [64, 18], [73, 18], [73, 37.8]];
    return [
      L(roof, { close: true }),
      L([[22, 52], [22, 86], [78, 86], [78, 52]]),
      L(chim, { w: 3 }),
      L(win, { close: true, w: 2.8 }),
      Dt([[38, 58], [38, 72]]), Dt([[30, 65], [46, 65]]),
      L([[56, 86], [56, 64], [68, 64], [68, 86]], { w: 3 }),
      DOT(65, 76, 1.5),
      F(roof), F(chim), F(win, 'accent2'),
      S([[70, 52], [78, 52], [78, 86], [70, 86]]),
    ];
  },
  factory() {
    const b = [[14, 86], [14, 60], [32, 48], [32, 60], [50, 48], [50, 60], [68, 48], [68, 60], [76, 60], [76, 28], [86, 28], [86, 86]];
    const wins = [20, 36, 52].map((x) => rrect(x, 68, 8, 7, 1));
    const puffs = [circle(81, 21, 5, 18), circle(70, 15, 6, 20)];
    return [
      L(b, { close: true }),
      Dt([[76, 35], [86, 35]]),
      ...wins.map((w) => L(w, { close: true, w: 2.6 })),
      L([[64, 86], [64, 72], [72, 72], [72, 86]], { w: 2.8 }),
      ...puffs.map((p) => Dt(p, { close: true, w: 2.4 })),
      F(holed(b, ...wins)),
      ...wins.map((w) => F(w, 'accent2')),
      ...puffs.map((p) => S(p)),
    ];
  },
  car() {
    const body = path(18, 72).l(12, 72).q(10, 72, 10, 68).l(10, 58).q(10, 52, 16, 51).l(26, 49).l(34, 33).q(35, 31, 38, 31).l(58, 30).q(61, 30, 63, 33).l(72, 48).l(84, 51).q(90, 53, 90, 59).l(90, 68).q(90, 72, 86, 72).l(84, 72).a(72, 72, 12, 12, 0, -180, 14).l(42, 72).a(30, 72, 12, 12, 0, -180, 14).pts;
    const w1 = [[37, 36], [47, 35.4], [47, 47], [30, 47]], w2 = [[51, 35.2], [58.5, 34.8], [66.5, 47], [51, 47]];
    const t1 = circle(30, 72, 9, 26), t2 = circle(72, 72, 9, 26);
    return [
      L(body, { close: true }),
      L(w1, { close: true, w: 2.6 }), L(w2, { close: true, w: 2.6 }),
      L(t1, { close: true }), L(t2, { close: true }),
      Dt(circle(30, 72, 3, 12), { close: true }), Dt(circle(72, 72, 3, 12), { close: true }),
      Dt([[49, 51], [49, 64]]), Dt([[53, 55], [58, 55]]),
      Dt(rrect(83, 55, 5, 4, 1.5), { close: true, w: 1.8 }),
      F(holed(body, w1, w2)), F(w1, 'accent2'), F(w2, 'accent2'),
      S(t1), S(t2),
    ];
  },
  plane() {
    const o = path(55, 22).l(55, 40).l(88, 60).l(88, 67).l(55, 57).l(55, 74).l(66, 82).l(66, 88).l(50, 85).l(34, 88).l(34, 82).l(45, 74).l(45, 57).l(12, 67).l(12, 60).l(45, 40).l(45, 22).a(50, 22, 5, 9, 180, 360, 10).pts;
    const e1 = rrect(27, 44, 6, 10, 3), e2 = rrect(67, 44, 6, 10, 3);
    return rotAll([
      L(o, { close: true }),
      Dt(path(46.5, 24).q(50, 20, 53.5, 24).pts),
      L(e1, { close: true, w: 2.6 }), L(e2, { close: true, w: 2.6 }),
      F(o), F(e1), F(e2),
      S([[45, 40], [12, 60], [12, 67], [45, 57]]),
    ], 45);
  },
  ship() {
    const hull = [[8, 56], [92, 56], [79, 78], [21, 78]], funnel = [[48, 42], [49.5, 26], [60.5, 26], [62, 42]];
    const ports = [34, 50, 66].map((x) => circle(x, 66, 3.2, 14));
    return [
      L(hull, { close: true }),
      L([[28, 56], [28, 42], [66, 42], [66, 56]], { w: 3 }),
      L(funnel, { w: 3 }),
      Dt([[49, 32], [61, 32]]),
      ...ports.map((p) => Dt(p, { close: true, w: 2.2 })),
      Dt(rrect(32, 46, 7, 5, 1.2), { close: true, w: 2 }), Dt(rrect(53, 46, 7, 5, 1.2), { close: true, w: 2 }),
      L(wave(8, 92, 86, 2.2, 4), { smooth: true, color: 'blue', w: 2.8 }),
      F(holed(hull, ...ports)), F(funnel, 'accent2'),
      S([[58, 42], [66, 42], [66, 56], [58, 56]]),
    ];
  },
  train() {
    const body = path(22, 74).l(22, 24).q(22, 10, 36, 10).l(64, 10).q(78, 10, 78, 24).l(78, 74).pts;
    const win = rrect(29, 18, 42, 24, 5), l1 = circle(34, 57, 4.5, 16), l2 = circle(66, 57, 4.5, 16);
    const wh1 = rrect(28, 74, 12, 7, 2), wh2 = rrect(60, 74, 12, 7, 2);
    return [
      L(body, { close: true }),
      L(win, { close: true, w: 3 }),
      L(l1, { close: true, w: 2.6 }), L(l2, { close: true, w: 2.6 }),
      Dt([[22, 66], [78, 66]]), Dt([[44, 57], [56, 57]]),
      L(wh1, { close: true, w: 2.8 }), L(wh2, { close: true, w: 2.8 }),
      L([[12, 83], [88, 83]], { w: 3 }),
      F(holed(body, win, l1, l2)), F(win, 'accent2'),
      S(wh1), S(wh2), S([[70, 13], [74, 15], [77, 20], [78, 24], [78, 74], [70, 74]]),
    ];
  },
  bicycle() {
    const A = [26, 62], B = [48, 62], St = [42, 42], H = [65, 42], Fr = [74, 62];
    return [
      L(circle(26, 62, 16, 36), { close: true }),
      L(circle(74, 62, 16, 36), { close: true }),
      L([Fr, H, St, A, B, H], { color: 'accent' }),
      L([B, [40.6, 37.2]], { color: 'accent' }),
      L([[34, 35], [46, 35]], { w: 4 }),
      L([[65, 42], [61, 33], [69, 31]], { w: 3 }),
      Dt(circle(48, 62, 4, 14), { close: true }),
      Dt([[48, 62], [52, 69]]), Dt([[48.5, 69.5], [56, 69.5]], { w: 2.6 }),
      DOT(26, 62, 2.2), DOT(74, 62, 2.2),
    ];
  },
  tree() {
    const can = scallop(50, 38, 8, 24, 18, 12, -90);
    return [
      L(can, { close: true }),
      L([[44, 88], [45.2, 67]]), L([[56, 88], [54.8, 67]]),
      Dt([[28, 88], [72, 88]], { w: 2.6 }),
      Dt([[50, 68], [50, 54]], { w: 2.4 }), Dt([[50, 61], [41, 51]], { w: 2.4 }), Dt([[50, 58], [59, 49]], { w: 2.4 }),
      F(can), F([[44, 88], [45.3, 68], [54.7, 68], [56, 88]], 'accent2'),
      S(crescent(can, 50, 38, -40, 110, 0.8, -6, -4)),
    ];
  },
  mountain() {
    const cap1 = [[28, 44], [32, 49], [36, 43], [40, 49], [45.14, 44]], cap2 = [[57.25, 49], [60.5, 52.5], [64, 48], [67, 52], [69.73, 49]];
    return [
      L([[8, 84], [36, 28], [52, 56], [64, 40], [92, 84]], { close: true }),
      Dt(cap1, { w: 2.6 }), Dt(cap2, { w: 2.6 }),
      F([[8, 84], ...cap1, [52, 56], ...cap2, [92, 84]]),
      S([[64, 48], [67, 52], [69.73, 49], [92, 84], [72, 84], [67, 66]]),
      S([[36, 43], [40, 49], [45.14, 44], [52, 56], [46, 64], [40, 56]]),
    ];
  },
  flower() {
    const pet = scallop(50, 34, 6, 14, 14, 10, -90), ctr = circle(50, 34, 7.5, 20);
    const leafL = path(49, 76).q(36, 78, 29, 66).q(42, 63, 49, 76).pts, leafR = path(51, 70).q(63, 70, 70, 57).q(57, 57, 51, 70).pts;
    return [
      L(pet, { close: true }),
      L(ctr, { close: true, w: 3 }),
      L([[50, 58], [48.5, 72], [50, 89]], { smooth: true }),
      L(leafL, { close: true, w: 2.8 }), L(leafR, { close: true, w: 2.8 }),
      F(holed(pet, ctr)), F(ctr, 'accent2'), F(leafL, 'green'), F(leafR, 'green'),
    ];
  },
  drop() {
    const o = path(50, 10).q(64, 27, 72.21, 46.49).a(50, 60, 26, 26, -31.3, 211.3, 28).q(36, 27, 50, 10).pts;
    return [L(o, { close: true }), Dt(arc(50, 60, 17, 17, 145, 195, 8), { w: 2.6 }), F(o), S(crescent(o, 50, 60, -20, 100, 0.78, -5, -3))];
  },
  flame() {
    const o = path(50, 90).q(23, 89, 22, 64).q(21, 48, 32, 34).q(32, 46, 40, 50).q(40, 28, 54, 9).q(78, 34, 78, 62).q(77, 89, 50, 90).pts;
    const i = path(50, 84).q(35, 84, 36, 71).q(37, 61, 48, 50).q(64, 62, 63, 72).q(62, 84, 50, 84).pts;
    return [L(o, { close: true }), L(i, { close: true, w: 2.8 }), F(holed(o, i)), F(i, 'accent2')];
  },
  bolt() {
    const b = [[54, 8], [30, 52], [48, 52], [38, 92], [74, 42], [55, 42], [70, 8]];
    return [L(b, { close: true }), F(b), S([[63, 8], [70, 8], [55, 42], [49, 42]])];
  },
  snowflake() {
    const out = [];
    for (let k = 0; k < 3; k++) { const a = (-90 + k * 60) * D2R; out.push(L([[50 - 40 * Math.cos(a), 50 - 40 * Math.sin(a)], [50 + 40 * Math.cos(a), 50 + 40 * Math.sin(a)]], { color: 'accent' })); }
    for (let k = 0; k < 6; k++) {
      const a = (-90 + k * 60) * D2R, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]];
      const P = (d, s) => [50 + u[0] * d + n[0] * s, 50 + u[1] * d + n[1] * s];
      out.push(Dt([P(29, -8), P(20, 0), P(29, 8)], { color: 'accent', w: 3 }));
      out.push(Dt([P(37, -5), P(31, 0), P(37, 5)], { color: 'accent', w: 2.6 }));
    }
    return out;
  },
  atom() {
    const out = [];
    for (const r of [0, 60, 120]) out.push(L(ellipse(50, 50, 40, 14, r, 40), { close: true, w: 2.8 }));
    const nuc = circle(50, 50, 7, 20);
    out.push(L(nuc, { close: true, w: 3 }));
    for (const [r, a] of [[0, 20], [60, 200], [120, 110]]) { const p = rotate([[50 + 40 * Math.cos(a * D2R), 50 + 14 * Math.sin(a * D2R)]], r)[0]; out.push(DOT(p[0], p[1], 3.4, 'accent2')); }
    out.push(F(nuc));
    return out;
  },
  dna() {
    const N = 24, y0 = 12, y1 = 88, A = 15, per = 1.5, s1 = [], s2 = [];
    const at = (y) => Math.sin(((y - y0) / (y1 - y0)) * per * 2 * Math.PI);
    for (let i = 0; i <= N; i++) { const y = y0 + ((y1 - y0) * i) / N; s1.push([50 + A * at(y), y]); s2.push([50 - A * at(y), y]); }
    const out = [L(s1, { smooth: true }), L(s2, { smooth: true })];
    let k = 0;
    for (let h = 0; h < per * 2; h++) for (const fr of [0.25, 0.5, 0.75]) {
      const y = y0 + ((h + fr) / (per * 2)) * (y1 - y0); if (y > y1 - 4) continue;
      const s = at(y), xa = 50 + A * s, xb = 50 - A * s, sh = 3.6 * Math.sign(xb - xa);
      out.push(Dt([[xa + sh, y], [xb - sh, y]], { color: k++ % 2 ? 'accent2' : 'accent', w: 3.4 }));
    }
    return rotAll(out, 22);
  },
  microscope() {
    const tubeL = [[-7, 0], [7, 0], [7, 7], [5.5, 7], [5.5, 38], [3.5, 38], [3.5, 46], [-3.5, 46], [-3.5, 38], [-5.5, 38], [-5.5, 7], [-7, 7]];
    const tube = translate(rotate(tubeL, 23, 0, 0), 58, 12);
    const armC = [[56.8, 28.9], [66, 32], [74, 44], [76, 58], [72, 72], [69, 82], [57, 82], [62, 70], [64, 58], [60, 48], [51.3, 41.8]];
    const base = rrect(16, 82, 66, 8, 3), stage = rrect(22, 60, 40, 5, 1.5);
    return [
      L(base, { close: true }),
      L(armC, { close: true, smooth: true }),
      L(tube, { close: true }),
      L(stage, { close: true, w: 3 }),
      Dt(circle(70, 56, 4.2, 14), { close: true, w: 2.4 }),
      Dt(translate(rotate([[-5.5, 18], [5.5, 18]], 23, 0, 0), 58, 12), { w: 2 }),
      F(base), F(smoothPts(armC, true, 8)), F(stage, 'accent2'),
      S(tube),
    ];
  },
  flask() {
    const o = path(42, 15).l(42, 38).l(19, 78).q(16, 86, 24, 86).l(76, 86).q(84, 86, 81, 78).l(58, 38).l(58, 15).pts;
    const surf = [[30.5, 58], [40, 55.5], [50, 58.5], [60, 55.5], [69.5, 58]];
    const liquid = [...smoothPts(surf, false, 6), ...path(69.5, 58).l(81, 78).q(84, 86, 76, 86).l(24, 86).q(16, 86, 19, 78).l(30.5, 58).pts.slice(1)];
    return [
      L(o),
      L(rrect(37, 9, 26, 6, 2.5), { close: true, w: 3 }),
      Dt(surf, { smooth: true, w: 2.4 }),
      Dt(circle(44, 72, 3.2, 12), { close: true, w: 2 }), Dt(circle(57, 77, 2.4, 10), { close: true, w: 2 }),
      Dt(circle(52, 47, 2.6, 10), { close: true, w: 2 }), Dt(circle(48, 31, 2, 10), { close: true, w: 2 }),
      Dt([[40.5, 47], [35, 56]], { w: 2 }),
      F(liquid),
      S([[70, 58], [81, 78], [84, 86], [76, 86], [72, 76]]),
    ];
  },
  pill() {
    const cap = rrect(14, 36, 72, 28, 14, 8);
    const left = [[50, 36], ...arc(28, 50, 14, 14, 270, 90, 14), [50, 64]], right = [[50, 36], ...arc(72, 50, 14, 14, -90, 90, 14), [50, 64]];
    return rotAll([
      L(cap, { close: true }),
      L([[50, 36], [50, 64]], { w: 3 }),
      F(holed(left, rrect(22, 40.5, 13, 4, 2, 3))), F(right, 'accent2'),
      S([...arc(28, 50, 14, 14, 150, 90, 6), ...arc(72, 50, 14, 14, 90, 30, 6)]),
    ], -35);
  },
  eye() {
    const A = [10, 50], C = [50, 14], B = [90, 50];
    const top = path(10, 50).q(50, 14, 90, 50, 16).pts, o = [...top, ...path(90, 50).q(50, 86, 10, 50, 16).pts.slice(1)];
    const iris = circle(50, 50, 15, 30), lashes = [];
    for (const t of [0.22, 0.36, 0.5, 0.64, 0.78]) { const p = qpt(A, C, B, t), d = qtan(A, C, B, t); lashes.push(Dt([p, [p[0] + d[1] * 7, p[1] - d[0] * 7]], { w: 2.4 })); }
    return [
      L(o, { close: true }),
      L(iris, { close: true, w: 3 }),
      DOT(50, 50, 6.5), DOT(54.5, 45.5, 2, 'white'),
      ...lashes,
      F(holed(iris, circle(50, 50, 7, 16))),
      S([...top, ...path(90, 50).q(50, 25, 10, 50, 16).pts.slice(1)]),
    ];
  },
  camera() {
    const o = path(16, 30).l(30, 30).l(35, 21).l(57, 21).l(62, 30).l(84, 30).q(90, 30, 90, 36).l(90, 76).q(90, 82, 84, 82).l(16, 82).q(10, 82, 10, 76).l(10, 36).q(10, 30, 16, 30).pts;
    const lens = circle(50, 56, 17, 36), inner = circle(50, 56, 10, 24);
    return [
      L(o, { close: true }),
      L(lens, { close: true }),
      Dt(inner, { close: true, w: 2.6 }),
      Dt(arc(50, 56, 5.5, 5.5, 195, 265, 6), { w: 2 }),
      Dt(rrect(70, 36, 12, 7, 1.5), { close: true, w: 2.2 }),
      Dt([[17, 30], [17, 25], [27, 25], [27, 30]], { w: 2.6 }),
      F(holed(o, lens)), F(lens, 'accent2'), S(inner),
    ];
  },
  microphone() {
    const head = rrect(37, 10, 26, 44, 13, 6), base = rrect(34, 80, 32, 6, 3);
    return [
      L(head, { close: true }),
      ...[24, 32, 40].map((y) => Dt([[39, y], [61, y]], { w: 2 })),
      L(arc(50, 38, 22, 22, 180, 0, 18)),
      L([[50, 60], [50, 80]]),
      L(base, { close: true, w: 3 }),
      F(head), F(base),
      S(head.filter((p) => p[0] >= 55.5)),
    ];
  },
  musicNote() {
    const h1 = ellipse(30, 74, 10, 7.5, -22, 24), h2 = ellipse(70, 66, 10, 7.5, -22, 24), beam = [[39.3, 24], [79.3, 16], [79.3, 25], [39.3, 33]];
    return [
      L(h1, { close: true }), L([[39.3, 71], [39.3, 26]]),
      L(h2, { close: true }), L([[79.3, 63], [79.3, 18]]),
      L(beam, { close: true, w: 3 }),
      F(h1), F(h2), F(beam),
    ];
  },
  headphones() {
    const band = [...arc(50, 56, 36, 36, 190, 350, 24), ...arc(50, 56, 29, 29, 350, 190, 20)];
    const c1 = rrect(10, 50, 18, 32, 7), c2 = rrect(72, 50, 18, 32, 7), p1 = rrect(27, 54, 6, 24, 3), p2 = rrect(67, 54, 6, 24, 3);
    return [
      L(band, { close: true, w: 3 }),
      L(c1, { close: true }), L(p1, { close: true, w: 2.6 }),
      L(c2, { close: true }), L(p2, { close: true, w: 2.6 }),
      F(band), F(c1), F(c2), S(p1), S(p2),
    ];
  },
  tv() {
    const body = rrect(12, 28, 76, 54, 7), scr = rrect(19, 35, 50, 40, 6);
    return [
      L(body, { close: true }),
      L(scr, { close: true, w: 3 }),
      L(path(43, 28).a(50, 28, 7, 5, 180, 360, 10).pts, { w: 3 }),
      L([[48, 23.6], [36, 11]], { w: 2.8 }), L([[52, 23.6], [65, 10]], { w: 2.8 }),
      DOT(36, 11, 2.4), DOT(65, 10, 2.4),
      Dt(circle(79, 44, 4, 14), { close: true, w: 2.4 }), Dt(circle(79, 57, 4, 14), { close: true, w: 2.4 }),
      Dt([[75, 67], [83, 67]]), Dt([[75, 72], [83, 72]]),
      L([[24, 82], [20, 90]]), L([[76, 82], [80, 90]]),
      F(holed(body, scr)), F(scr, 'accent2'),
    ];
  },
  satellite() {
    const body = rrect(40, 40, 20, 22, 2), pl = [[10, 43], [34, 43], [34, 59], [10, 59]], pr = [[66, 43], [90, 43], [90, 59], [66, 59]];
    const dish = path(40, 33).a(50, 33, 10, 6, 180, 0, 12).pts;
    return rotAll([
      L(body, { close: true }),
      L(pl, { close: true, w: 3 }), L(pr, { close: true, w: 3 }),
      Dt([[18, 43], [18, 59]]), Dt([[26, 43], [26, 59]]), Dt([[10, 51], [34, 51]]),
      Dt([[74, 43], [74, 59]]), Dt([[82, 43], [82, 59]]), Dt([[66, 51], [90, 51]]),
      L([[34, 51], [40, 51]], { w: 2.8 }), L([[60, 51], [66, 51]], { w: 2.8 }),
      L(dish, { close: true, w: 3 }),
      L([[50, 33], [50, 25]], { w: 2.4 }), DOT(50, 24, 2.2),
      Dt(arc(50, 24, 7, 7, -130, -50, 8), { w: 2.2 }), Dt(arc(50, 24, 12, 12, -130, -50, 10), { w: 2.2 }),
      F(pl), F(pr), F(body, 'accent2'), S(dish),
    ], -30);
  },
  pin() {
    const o = path(50, 84).q(62, 66, 71.65, 46.5).a(50, 34, 25, 25, 30, -210, 36).q(38, 66, 50, 84).pts, hole = circle(50, 34, 9.5, 24);
    return [L(o, { close: true }), L(hole, { close: true, w: 3 }), F(holed(o, hole)), S(crescent(o, 50, 34, -40, 75, 0.8, -6, -2)), S(ellipse(50, 87, 13, 3.5, 0, 24))];
  },
  flag() {
    const top = path(22, 14).c(40, 4, 60, 24, 84, 14, 20).pts, bot = path(84, 50).c(60, 60, 40, 40, 22, 50, 20).pts, f = [...top, ...bot];
    const band = [...top.filter((p) => p[0] >= 48 && p[0] <= 66), ...bot.filter((p) => p[0] >= 48 && p[0] <= 66)];
    return [
      L([[22, 90], [22, 12]], { w: 3.6 }), DOT(22, 10, 3),
      L(f, { w: 3.2 }),
      Dt([[14, 90], [32, 90]], { w: 2.6 }),
      F(f), S(band),
    ];
  },
  trophy() {
    const o = path(28, 14).l(72, 14).q(72, 48, 56, 54).l(54, 60).l(54, 68).l(62, 68).l(62, 74).l(68, 74).l(68, 86).l(32, 86).l(32, 74).l(38, 74).l(38, 68).l(46, 68).l(46, 60).l(44, 54).q(28, 48, 28, 14).pts;
    const hl = [[29, 22], [17, 21], [14, 30], [19, 39], [31, 43]], st = star(50, 31, 9, 4, 5, -90);
    return [
      L(o, { close: true }),
      L(hl, { smooth: true, w: 3 }), L(mirrorX(hl), { smooth: true, w: 3 }),
      Dt(st, { close: true, w: 2.2 }),
      Dt([[40, 80], [60, 80]], { w: 2 }),
      F(o), F(st, 'accent2'),
      S(path(64, 14).l(72, 14).q(72, 48, 56, 54).q(64, 42, 64, 14).pts), S([[62, 74], [68, 74], [68, 86], [62, 86]]),
    ];
  },
  target() {
    const r1 = circle(46, 54, 36, 44), r2c = circle(46, 54, 25, 36), r3 = circle(46, 54, 13, 24);
    const tail = [80, 20], L0 = Math.hypot(tail[0] - 46, tail[1] - 54), u = [(tail[0] - 46) / L0, (tail[1] - 54) / L0], n = [-u[1], u[0]];
    const chev = (k) => { const p = [tail[0] - u[0] * k, tail[1] - u[1] * k]; return [[p[0] + u[0] * 7 + n[0] * 6, p[1] + u[1] * 7 + n[1] * 6], p, [p[0] + u[0] * 7 - n[0] * 6, p[1] + u[1] * 7 - n[1] * 6]]; };
    return [
      L(r1, { close: true }), L(r2c, { close: true, w: 3 }), L(r3, { close: true, w: 3 }),
      L([[46, 54], tail], { w: 3.4 }),
      L(chev(8), { w: 2.8 }), L(chev(2), { w: 2.8 }),
      F(holed(r1, r2c)), F(r3),
    ];
  },
  bell() {
    const o = path(14, 74).q(27, 70, 27, 50).q(27, 20, 50, 20).q(73, 20, 73, 50).q(73, 70, 86, 74).pts, clap = path(43, 74).a(50, 74, 7, 7, 180, 0, 10).pts;
    return [
      L(o, { close: true }),
      L(circle(50, 15, 5, 14), { close: true, w: 3 }),
      L(clap, { close: true, w: 3 }),
      Dt(path(24, 66).q(50, 71, 76, 66).pts, { w: 2.4 }),
      Dt(path(15, 34).q(10, 41, 13, 49).pts, { w: 2.4 }), Dt(path(85, 34).q(90, 41, 87, 49).pts, { w: 2.4 }),
      F(o), F(clap, 'accent2'),
      S(path(60, 23).q(73, 26, 73, 50).q(73, 70, 86, 74).l(74, 74).q(66, 64, 66, 48).q(66, 32, 60, 23).pts),
    ];
  },
  umbrella() {
    const cy = 52, dome = arc(50, cy, 40, 40, 180, 360, 28), canopy = [...dome];
    for (let i = 3; i >= 0; i--) canopy.push(...arc(20 + 20 * i, cy, 10, 10, 0, -180, 8).slice(1));
    canopy.pop();
    const ribs = [arc(50, cy, 40, 40, 270, 180, 14), path(50, 12).q(30, 14, 30, 52).pts, [[50, 12], [50, 52]], path(50, 12).q(70, 14, 70, 52).pts, arc(50, cy, 40, 40, 270, 360, 14)];
    const panel = (i) => [...ribs[i], ...arc(20 + 20 * i, cy, 10, 10, 180, 360, 8).slice(1), ...ribs[i + 1].slice().reverse().slice(1)];
    return [
      L(canopy, { close: true }),
      Dt(ribs[1]), Dt(ribs[2]), Dt(ribs[3]),
      L([[50, 12], [50, 8]], { w: 3 }),
      L(path(50, 52).l(50, 82).a(43, 82, 7, 7, 0, 180, 10).pts),
      F(canopy), S(panel(1)), S(panel(3)),
    ];
  },
  coffee() {
    const cup = path(22, 42).l(26, 74).q(27, 82, 36, 82).l(56, 82).q(65, 82, 66, 74).l(70, 42).pts;
    return [
      L(cup),
      L(ellipse(46, 42, 24, 5, 0, 30), { close: true, w: 3 }),
      L([[69, 50], [80, 49], [83, 58], [78, 66], [66, 69]], { smooth: true, w: 3.2 }),
      L(arc(46, 82, 34, 7, 0, 180, 20), { w: 3 }),
      Dt([[38, 34], [34, 27], [40, 21], [36, 13]], { smooth: true, w: 2.4 }), Dt([[52, 34], [48, 27], [54, 21], [50, 13]], { smooth: true, w: 2.4 }),
      F([...cup, ...arc(46, 42, 24, 5, 0, 180, 16).slice(1)]), F(ellipse(46, 42.3, 19.5, 3.4, 0, 24), 'accent2'),
      S(path(60, 46.5).l(70, 42).l(66, 74).q(65, 82, 56, 82).q(60, 74, 60, 46.5).pts),
    ];
  },
  apple() {
    const ctrl = [[50, 30], [58, 25], [70, 24], [81, 31], [86, 45], [84, 62], [76, 78], [64, 87], [56, 86], [50, 83], [44, 86], [36, 87], [24, 78], [16, 62], [14, 45], [19, 31], [30, 24], [42, 25]];
    const body = smoothPts(ctrl, true, 6), leaf = path(53, 21).q(58, 10, 72, 11).q(66, 21, 53, 21).pts;
    return [
      L(ctrl, { close: true, smooth: true }),
      L(path(50, 30).q(49, 20, 54, 12).pts, { w: 3.2 }),
      L(leaf, { close: true, w: 2.8 }),
      Dt(path(25, 50).q(24, 40, 31, 34).pts, { w: 2.4 }),
      F(body), F(leaf, 'accent2'),
      S(crescent(body, 50, 56, -30, 80, 0.8, -6, -2)),
    ];
  },
  fish() {
    const o = path(28, 46).c(42, 27, 72, 28, 86, 50, 14).c(72, 72, 42, 73, 28, 54, 14).l(10, 68).q(16, 50, 10, 32).l(28, 46).pts;
    const fin = [[42, 35], [48, 22], [61, 33]];
    return [
      L(o, { close: true }),
      L(fin, { w: 3 }),
      Dt(path(62, 37).q(55, 50, 62, 63).pts, { w: 2.6 }),
      DOT(73, 44, 2.8),
      Dt([[86, 50], [80, 52]], { w: 2 }),
      Dt(arc(44, 45, 5, 5, -60, 60, 6), { w: 1.8 }), Dt(arc(44, 56, 5, 5, -60, 60, 6), { w: 1.8 }), Dt(arc(35, 50, 5, 5, -60, 60, 6), { w: 1.8 }),
      F(o), F(fin),
      S([...path(86, 50).c(72, 72, 42, 73, 28, 54, 14).pts, ...path(28, 54).c(42, 64, 70, 63, 86, 50, 14).pts.slice(1)]),
    ];
  },
  bird() {
    const ctrl = [[60, 21], [72, 25], [78, 35], [77, 48], [70, 63], [58, 74], [44, 77], [32, 72], [26, 62], [30, 48], [38, 36], [48, 26]];
    const body = smoothPts(ctrl, true, 6), wing = path(36, 52).c(46, 40, 62, 46, 62, 57, 10).c(54, 66, 42, 66, 36, 52, 10).pts;
    const beak = [[77, 33], [90, 40], [77, 45]], tail = [[28, 58], [9, 51], [14, 63], [10, 72], [33, 71]];
    return [
      L(ctrl, { close: true, smooth: true }),
      L(beak, { w: 3 }),
      L(tail, { w: 3 }),
      L(wing, { close: true, w: 2.8 }),
      DOT(66, 34, 2.8),
      Dt([[46, 77], [44, 88], [39, 89]]), Dt([[44, 88], [48, 90]]),
      Dt([[56, 75], [56, 88], [51, 89]]), Dt([[56, 88], [60, 90]]),
      F(body), F(beak, 'accent2'), F(tail), S(wing),
    ];
  },
};

export const ICONS = Object.fromEntries(Object.entries(DEF).map(([k, f]) => [k, (o = {}) => fin(f(o || {}))]));
export const ICON_NAMES = Object.keys(ICONS);
export function icon(name, o = {}) { const f = ICONS[name]; return f ? f(o) : []; }

export const ICON_META = {
  skull: { tags: 'skull head bone fossil skeleton cranium anatomy human dead', accent: '#e9dcc0' },
  jaw: { tags: 'jaw jawbone mandible teeth bone fossil skeleton chin', accent: 'brown' },
  tooth: { tags: 'tooth teeth molar dentist dental bite fossil', accent: 'white' },
  bone: { tags: 'bone skeleton fossil anatomy dog dig', accent: 'yellow' },
  shovel: { tags: 'shovel spade dig digging garden excavation archaeology work', accent: 'grey', accent2: 'grey' },  envelope: { tags: 'envelope email mail message letter inbox send contact newsletter', accent: 'sky', accent2: 'red' },
  chat: { tags: 'chat speech bubble talk message comment conversation say quote reply', accent: 'yellow', slot: [20, 22, 60, 36] },
  book: { tags: 'book read learn study knowledge education library story open', accent: 'blue' },
  pencil: { tags: 'pencil write draw edit note sketch create design', accent: 'yellow', accent2: 'pink' },
  document: { tags: 'document page file paper report doc text sheet contract', accent: 'sky', slot: [28, 30, 44, 52] },
  folder: { tags: 'folder files directory archive organize storage', accent: 'yellow', accent2: 'orange' },
  chartUp: { tags: 'chart graph growth increase up profit rise trend stats success', accent: 'green' },
  chartDown: { tags: 'chart graph decline decrease down loss fall drop trend crash', accent: 'red' },
  coin: { tags: 'coin money cash dollar currency payment price cost', accent: 'yellow', accent2: 'orange' },
  banknote: { tags: 'banknote money cash bill note payment salary currency', accent: 'green' },
  moneyBag: { tags: 'money bag sack wealth savings fund budget investment rich', accent: 'brown' },
  house: { tags: 'house home building property real estate rent mortgage family', accent: 'red', accent2: 'sky' },
  factory: { tags: 'factory industry manufacturing plant production pollution smoke emissions', accent: 'blue', accent2: 'yellow' },
  car: { tags: 'car vehicle drive transport traffic road auto commute', accent: 'red', accent2: 'sky' },
  plane: { tags: 'plane airplane flight travel airport fly trip aviation', accent: 'sky' },
  ship: { tags: 'ship boat sea ocean shipping cargo trade port cruise', accent: 'red', accent2: 'yellow' },
  train: { tags: 'train railway metro subway transport commute rail travel', accent: 'green', accent2: 'sky' },
  bicycle: { tags: 'bicycle bike cycling ride commute exercise green transport', accent: 'blue' },
  tree: { tags: 'tree nature forest plant environment green growth park', accent: 'green', accent2: 'brown' },
  mountain: { tags: 'mountain peak hill landscape climb challenge nature summit', accent: 'blue' },
  flower: { tags: 'flower plant bloom garden spring nature beauty', accent: 'pink', accent2: 'yellow' },
  drop: { tags: 'drop water liquid rain droplet oil fluid wet', accent: 'blue' },
  flame: { tags: 'flame fire hot burn heat energy passion trending', accent: 'red', accent2: 'yellow' },
  bolt: { tags: 'bolt lightning electricity power energy fast flash storm', accent: 'yellow' },
  snowflake: { tags: 'snowflake snow cold winter ice frozen freeze', accent: 'blue' },
  atom: { tags: 'atom science physics nuclear chemistry particle energy', accent: 'red', accent2: 'blue' },
  dna: { tags: 'dna gene genetics biology helix science health heredity', accent: 'blue', accent2: 'red' },
  microscope: { tags: 'microscope science lab research biology study analyze', accent: 'purple', accent2: 'grey' },
  flask: { tags: 'flask chemistry lab experiment science potion test beaker', accent: 'green' },
  pill: { tags: 'pill capsule medicine drug health pharmacy treatment', accent: 'red', accent2: 'white' },
  eye: { tags: 'eye see look vision view watch sight observe visibility', accent: 'blue' },
  camera: { tags: 'camera photo picture photography snapshot image capture', accent: 'purple', accent2: 'sky' },
  microphone: { tags: 'microphone mic audio podcast voice speak record sing', accent: 'red' },
  musicNote: { tags: 'music note song melody sound tune audio', accent: 'purple' },
  headphones: { tags: 'headphones audio music listen podcast sound headset', accent: 'orange' },
  tv: { tags: 'tv television screen broadcast media news show video', accent: 'orange', accent2: 'sky', slot: [22, 38, 44, 34] },
  satellite: { tags: 'satellite space orbit signal communication gps broadcast', accent: 'blue', accent2: 'yellow' },
  pin: { tags: 'pin map location place marker gps address here', accent: 'red' },
  flag: { tags: 'flag goal milestone country finish start mark', accent: 'red' },
  trophy: { tags: 'trophy cup award win winner prize champion success', accent: 'yellow', accent2: 'orange' },
  target: { tags: 'target goal aim bullseye focus objective accuracy hit', accent: 'red' },
  bell: { tags: 'bell notification alert alarm reminder ring', accent: 'yellow', accent2: 'orange' },
  umbrella: { tags: 'umbrella rain weather protection insurance cover safety', accent: 'blue' },
  coffee: { tags: 'coffee cup mug drink break cafe tea hot morning', accent: 'red', accent2: 'brown' },
  apple: { tags: 'apple fruit food health eat nutrition diet school', accent: 'red', accent2: 'green' },
  fish: { tags: 'fish sea ocean animal food fishing aquatic', accent: 'orange' },
  bird: { tags: 'bird animal fly nature tweet wildlife', accent: 'blue', accent2: 'orange' },
};
