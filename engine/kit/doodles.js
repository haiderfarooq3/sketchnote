// sketchnote doodles: original hand-drawn icons stored as stroke data (no text, no brands, no copied icon sets).
// Box: 100 x 100, x right, y DOWN, drawings kept inside ~8..92. Each icon returns Prim[] in the order a person draws:
// main outline first (one continuous stroke where possible), then inner details; fills / shades are closed polygons
// that the engine colours afterwards (marker, multiply), so ink lines stay visible on top.
//   Prim = { pts: [[x, y], ...], role: 'line' | 'detail' | 'fill' | 'shade' | 'dot', color?, w?, close?, smooth? }
//   dots have one point and w = radius; smooth: pts are Catmull-Rom control points (closed smooth loops never repeat
//   their first point); fills and shades are always dense polygons (no smoothing needed) and may contain holes
//   (outer loop + reversed inner loops joined by zero-width bridges: fine for canvas clip() with nonzero or evenodd).
// Labels: icons that want a number or a word leave that area blank and give its box in ICON_META[name].slot.
// Deterministic: no Math.random / Date. o = { rng?, variant? }; rng (util.js RNG) only nudges confetti-like bits.
import { RNG } from './util.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const { cos, sin, hypot, atan2, abs, min, max } = Math;
const pol = (cx, cy, r, deg) => [cx + cos(deg * DEG) * r, cy + sin(deg * DEG) * r];

// ============================================================ geometry helpers (exported)
// ellipse / circle outline. A full turn returns n points (no repeated end: use close: true, smooth: true is safe);
// a partial arc returns n + 1 points including both ends. Angles in radians, canvas convention (0 = right, PI/2 = down).
export function ellipsePts(cx, cy, rx, ry, n = 28, a0 = 0, a1 = TAU) {
  const full = abs(a1 - a0) >= TAU - 1e-9, m = full ? n : n + 1, out = [];
  for (let i = 0; i < m; i++) { const a = a0 + ((a1 - a0) * i) / n; out.push([cx + cos(a) * rx, cy + sin(a) * ry]); }
  return out;
}
export const circlePts = (cx, cy, r, n = 28, a0 = 0, a1 = TAU) => ellipsePts(cx, cy, r, r, n, a0, a1);
// rectangle with rounded corners, clockwise from the top-left, closed (first point repeated at the end). Not for smooth: true.
export function rectPts(x, y, w, h, r = 0) {
  if (r <= 0) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  r = min(r, w / 2, h / 2);
  const out = [[x + r, y]], arc = (cx, cy, a0) => { for (let i = 0; i <= 4; i++) { const a = a0 + (Math.PI / 2) * (i / 4); out.push([cx + cos(a) * r, cy + sin(a) * r]); } };
  arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI);
  out[out.length - 1] = [x + r, y];
  return out;
}
// star polygon: 2n points alternating outer radius r1 and inner radius r2, first point straight up (a0 in degrees)
export function polyStar(cx, cy, r1, r2, n = 5, a0 = -90) {
  const out = [];
  for (let i = 0; i < n * 2; i++) out.push(pol(cx, cy, i % 2 ? r2 : r1, a0 + (180 / n) * i));
  return out;
}
// dense Catmull-Rom points through control points (same curve the engine draws for smooth: true)
export function spline(pts, closed = false, seg = 8) {
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]]);
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  const out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    for (let j = 0; j < seg; j++) {
      const t = j / seg, t2 = t * t, t3 = t2 * t, f = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
}
export const movePts = (pts, dx, dy) => pts.map(([x, y]) => [x + dx, y + dy]);
export const mirrorPts = (pts, cx = 50) => pts.map(([x, y]) => [2 * cx - x, y]);
export function rotPts(pts, deg, cx = 50, cy = 50) {
  const c = cos(deg * DEG), s = sin(deg * DEG);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}
const dedupe = (pts) => { const P = pts.slice(); while (P.length > 2 && hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-6) P.pop(); return P; };
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
// polygon with rounded corners (quadratic corner curves), closed, no repeated end
export function roundPoly(pts, r = 4, n = 4) {
  const P = dedupe(pts), out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[(i - 1 + P.length) % P.length], p = P[i], b = P[(i + 1) % P.length];
    const la = hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = hypot(b[0] - p[0], b[1] - p[1]) || 1, rr = min(r, la / 2, lb / 2);
    const p1 = [p[0] + ((a[0] - p[0]) * rr) / la, p[1] + ((a[1] - p[1]) * rr) / la], p2 = [p[0] + ((b[0] - p[0]) * rr) / lb, p[1] + ((b[1] - p[1]) * rr) / lb];
    for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; out.push([u * u * p1[0] + 2 * u * t * p[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * p[1] + t * t * p2[1]]); }
  }
  return out;
}
// outline of a thick stroke ("bubble letter"): dense centre line -> closed polygon, round or flat caps
export function thick(c, hw, capA = 'round', capB = 'round', n = 8) {
  const N = c.length, L = [], R = [];
  const nrm = (i) => { const a = c[max(0, i - 1)], b = c[min(N - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
  for (let i = 0; i < N; i++) { const [nx, ny] = nrm(i); L.push([c[i][0] + nx * hw, c[i][1] + ny * hw]); R.push([c[i][0] - nx * hw, c[i][1] - ny * hw]); }
  const cap = (p, i, back) => { const [nx, ny] = nrm(i), a0 = atan2(ny, nx) + (back ? Math.PI : 0), out = []; for (let j = 1; j < n; j++) { const a = a0 - (Math.PI * j) / n; out.push([p[0] + cos(a) * hw, p[1] + sin(a) * hw]); } return out; };
  const out = [...L];
  if (capB === 'round') out.push(...cap(c[N - 1], N - 1, false));
  out.push(...R.reverse());
  if (capA === 'round') out.push(...cap(c[0], 0, true));
  return out;
}
function arcThrough(cx, cy, r, A, B, thr, n) {
  const a0 = atan2(A[1] - cy, A[0] - cx), a1 = atan2(B[1] - cy, B[0] - cx), norm = (a) => ((a % TAU) + TAU) % TAU;
  let sw = norm(a1 - a0); if (norm(thr - a0) > sw) sw -= TAU;
  return ellipsePts(cx, cy, r, r, n, a0, a0 + sw);
}
// crescent: the part of circle 1 that lies outside circle 2 (moon shapes, rim shadows). Closed, starts at a tip.
export function lensPts(x1, y1, r1, x2, y2, r2, n = 24) {
  const dx = x2 - x1, dy = y2 - y1, d = hypot(dx, dy);
  if (d < 1e-6 || d >= r1 + r2 || d <= abs(r1 - r2)) return circlePts(x1, y1, r1, n);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(max(0, r1 * r1 - a * a));
  const mx = x1 + (a * dx) / d, my = y1 + (a * dy) / d, ox = (-dy / d) * h, oy = (dx / d) * h;
  const p = [mx + ox, my + oy], q = [mx - ox, my - oy], away = atan2(-dy, -dx);
  const outer = arcThrough(x1, y1, r1, p, q, away, n), inner = arcThrough(x2, y2, r2, q, p, away, max(6, Math.round(n * 0.75)));
  return [...outer, ...inner.slice(1, -1)];
}
// grey "shadow side" for any blob: a crescent hugging the outline on the side facing angle deg (degrees, canvas)
export function shadeSide(poly, deg = 45, depth = 8, s0 = 0.15) {
  const P = dedupe(poly), u = [cos(deg * DEG), sin(deg * DEG)];
  const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
  const s = P.map((p) => (p[0] - cx) * u[0] + (p[1] - cy) * u[1]), smax = max(...s) || 1, k = s.map((v) => v / smax);
  const i0 = k.indexOf(min(...k));
  let best = [], cur = [];
  for (let j = 0; j < P.length; j++) { const i = (i0 + j) % P.length; if (k[i] > s0) cur.push(i); else { if (cur.length > best.length) best = cur; cur = []; } }
  if (cur.length > best.length) best = cur;
  if (best.length < 2) return [];
  const outer = best.map((i) => P[i]);
  const inner = best.map((i) => { const t = (k[i] - s0) / (1 - s0); return [P[i][0] - u[0] * depth * t, P[i][1] - u[1] * depth * t]; }).reverse();
  return [...outer, ...inner];
}
// keep the part of a polygon where nx * x + ny * y >= c (one Sutherland-Hodgman pass)
export function clipHalf(poly, nx, ny, c) {
  const P = dedupe(poly), out = [], f = (p) => p[0] * nx + p[1] * ny - c;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
// one fill polygon with holes: outer loop, then each hole (opposite winding) bridged from the first outer point
export function withHoles(outer, holes) {
  const O = dedupe(outer), res = [...O, O[0]], so = Math.sign(area(O));
  for (const h of holes) { let H = dedupe(h); if (Math.sign(area(H)) === so) H = H.slice().reverse(); res.push(...H, H[0], O[0]); }
  return res;
}
// pointed leaf from its base along direction deg (degrees), half-width wid
export function leafPts(bx, by, deg, len, wid, n = 6) {
  const u = [cos(deg * DEG), sin(deg * DEG)], v = [-u[1], u[0]], out = [], off = (t) => wid * sin(Math.PI * t) ** 0.8 * (1.12 - 0.24 * t);
  for (let i = 0; i <= n; i++) { const t = i / n, o = off(t); out.push([bx + u[0] * len * t + v[0] * o, by + u[1] * len * t + v[1] * o]); }
  for (let i = n - 1; i > 0; i--) { const t = i / n, o = off(t); out.push([bx + u[0] * len * t - v[0] * o, by + u[1] * len * t - v[1] * o]); }
  return out;
}
// teardrop (flame, drop): pointed tip at (cx, ytip), round bottom at ytip + h, about 1.5 w wide
export function flamePts(cx, ytip, h, w, n = 20) {
  const out = [];
  for (let i = 0; i < n; i++) { const t = (TAU * i) / n; out.push([cx + w * sin(t) * sin(t / 2), ytip + (h * (1 - cos(t))) / 2]); }
  return out;
}
// open chevron [wing, tip, wing] for an arrow pointing along deg (degrees)
export function arrowHead(x, y, deg, size = 8, spread = 30) {
  return [pol(x, y, size, deg + 180 - spread), [x, y], pol(x, y, size, deg + 180 + spread)];
}

// ============================================================ internal helpers
const line = (pts, o) => ({ pts, role: 'line', ...o });
const detail = (pts, o) => ({ pts, role: 'detail', ...o });
const fill = (pts, color, o) => ({ pts, role: 'fill', close: true, ...(color && color !== 'accent' ? { color } : {}), ...o });
const shade = (pts, o) => ({ pts, role: 'shade', close: true, ...o });
const dot = (x, y, w, color) => ({ pts: [[x, y]], role: 'dot', ...(w != null ? { w } : {}), ...(color ? { color } : {}) });
// a circle as one smooth closed stroke that starts top-left like a hand would
const ring = (cx, cy, r, o, role = 'line') => ({ pts: circlePts(cx, cy, r, r > 14 ? 20 : r > 6 ? 14 : 10, -2, -2 + TAU), role, close: true, smooth: true, ...o });
// open path from (x, y + h) up over rounded top corners to (x + w, y + h)
function roundedTop(x, y, w, h, r) {
  const out = [[x, y + h]];
  for (let i = 0; i <= 4; i++) { const a = Math.PI + (Math.PI / 2) * (i / 4); out.push([x + r + cos(a) * r, y + r + sin(a) * r]); }
  for (let i = 0; i <= 4; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * (i / 4); out.push([x + w - r + cos(a) * r, y + r + sin(a) * r]); }
  out.push([x + w, y + h]);
  return out;
}
// x where a y-monotonic dense polyline crosses y; sub-polyline between y0 and y1
function xAt(P, y) { for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]); } return P[0][0]; }
function yCut(P, y0, y1) {
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    if (i) { const b = P[i - 1]; for (const yy of [y0, y1]) if ((b[1] - yy) * (a[1] - yy) < 0) { const t = (yy - b[1]) / (a[1] - b[1]); out.push([b[0] + (a[0] - b[0]) * t, yy]); } }
    if (a[1] >= y0 && a[1] <= y1) out.push(a);
  }
  return out;
}
function inside(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function circleX(c1, r1, c2, r2) {
  const dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = hypot(dx, dy), a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(max(0, r1 * r1 - a * a));
  const mx = c1[0] + (a * dx) / d, my = c1[1] + (a * dy) / d;
  return [[mx - (dy / d) * h, my + (dx / d) * h], [mx + (dy / d) * h, my - (dx / d) * h]];
}
const tabPts = (cx, cy, r0, r1, deg, hw) => { const u = pol(0, 0, 1, deg), v = [-u[1], u[0]], at = (r, s) => [cx + u[0] * r + v[0] * hw * s, cy + u[1] * r + v[1] * hw * s]; return [at(r0, -1), at(r1, -1), at(r1, 1), at(r0, 1)]; };
const rotPrims = (P, deg, cx = 50, cy = 50) => P.map((p) => ({ ...p, pts: rotPts(p.pts, deg, cx, cy) }));

// ============================================================ the icons
const B = {};

B.sun = () => {
  const r = 19, P = [ring(50, 50, r)];
  for (let i = 0; i < 8; i++) { const a = -90 + i * 45; P.push(line([pol(50, 50, 27, a), pol(50, 50, i % 2 ? 36 : 41, a)])); }
  P.push(fill(circlePts(50, 50, r, 32)), shade(lensPts(50, 50, r, 45.5, 45.5, r), { color: 'accent2' }));
  return P;
};

B.earth = () => {
  const cx = 50, cy = 50, r = 36, at = (a) => pol(cx, cy, r, a);
  const west = [at(215), [31, 25], [43, 28], [44, 37], [36, 44], [37, 54], [45, 60], [43, 71], at(120)];
  const east = [at(45), [66, 72], [60, 62], [63, 52], [58, 44], [60, 34], [55, 26], at(-60)];
  const W = spline(west), E = spline(east);
  const arc = (a0, a1) => circlePts(cx, cy, r, max(4, Math.round(abs(a1 - a0) / 6)), a0 * DEG, a1 * DEG);
  const sea = [...arc(45, 120), ...W.slice().reverse(), ...arc(215, 300), ...E.slice().reverse()];
  return [ring(cx, cy, r), detail(west, { smooth: true }), detail(east, { smooth: true }),
    fill(sea), fill([...arc(120, 215), ...W], 'accent2'), fill([...arc(-60, 45), ...E], 'accent2'),
    shade(lensPts(cx, cy, r, cx - 5, cy - 5, r, 32))];
};

B.moon = () => {
  const c = [47, 50], r1 = 34, u = pol(0, 0, 1, -35), body = lensPts(c[0], c[1], r1, c[0] + u[0] * 17, c[1] + u[1] * 17, 29, 30);
  return [line(body, { close: true }), ring(29, 63, 4.2, {}, 'detail'), ring(24, 45, 2.8, {}, 'detail'), ring(40, 74, 2.6, {}, 'detail'),
    fill(body), shade(lensPts(c[0], c[1], r1, c[0] + u[0] * 6, c[1] + u[1] * 6, r1, 30))];
};

B.orbit = (o) => {
  const tilt = -16, rx = 40, ry = 19, E = (t0, t1, n) => rotPts(ellipsePts(50, 50, rx, ry, n, t0 * DEG, t1 * DEG), tilt);
  const at = (t) => rotPts([[50 + rx * cos(t * DEG), 50 + ry * sin(t * DEG)]], tilt)[0];
  const dirAt = (t) => { const d = rotPts([[-rx * sin(t * DEG), ry * cos(t * DEG)]], tilt, 0, 0)[0]; return atan2(d[1], d[0]) / DEG; };
  const ta = 292, tip = at(ta), P = [];
  if (o.variant === 'empty') P.push(line(E(-90, 270, 24).slice(0, -1), { close: true, smooth: true }));
  else P.push(line(E(125 + 17, 125 + 360 - 17, 28), { smooth: true }));
  P.push(line(arrowHead(tip[0], tip[1], dirAt(ta), 8.5, 34)));
  if (o.variant !== 'empty') { const p = at(125); P.push(ring(p[0], p[1], 7), fill(circlePts(p[0], p[1], 7, 18)), shade(lensPts(p[0], p[1], 7, p[0] - 2.2, p[1] - 2.2, 7, 14))); }
  return P;
};
B.calendar = () => {
  const x = 15, y = 22, w = 70, h = 64, r = 6, hb = 17, body = rectPts(x, y, w, h, r);
  const P = [line(body, { close: true }), line([[x, y + hb], [x + w, y + hb]])];
  for (const cx of [33, 67]) P.push(line(rectPts(cx - 3, y - 9, 6, 17, 3), { close: true }));
  P.push(fill(roundedTop(x, y, w, hb, r)), shade(clipHalf(clipHalf(body, 1, 0, x + w - 7), 0, 1, y + hb)));
  return P;
};

B.calendarPage = () => {
  const x = 21, y = 21, w = 58, h = 66, r = 5, hb = 16, cut = 14;
  const page = clipHalf(rectPts(x, y, w, h, r), -1, -1, -(x + w + y + h - cut));
  const curl = [[x + w, y + h - cut], [x + w - cut * 0.62, y + h - cut * 0.78], [x + w - cut, y + h]];
  const P = [line(page, { close: true }), line([[x, y + hb], [x + w, y + hb]]), line(curl, { smooth: true })];
  for (const cx of [36, 64]) P.push(line(rectPts(cx - 3, y - 8, 6, 16, 3), { close: true }));
  P.push(fill(roundedTop(x, y, w, hb, r)), shade(spline(curl, false, 6)));
  return P;
};

B.clock = () => {
  const R = 37, r = 31.5, P = [ring(50, 50, R), ring(50, 50, r, {}, 'detail')];
  for (const a of [-90, 0, 90, 180]) P.push(detail([pol(50, 50, 21.5, a), pol(50, 50, 26.5, a)]));
  P.push(line([pol(50, 50, 15, 215), [50, 50], pol(50, 50, 23, -30)]), dot(50, 50, 3));
  P.push(fill(withHoles(circlePts(50, 50, R, 40), [circlePts(50, 50, r, 36)])), shade(lensPts(50, 50, R, 46.4, 46.4, R, 30)));
  return P;
};

B.stopwatch = () => {
  const cx = 50, cy = 56, R = 31, top = cy - R;
  const P = [ring(cx, cy, R),
    line([[45.5, top + 0.8], [45.5, 19.5], [41, 19.5], [41, 12], [59, 12], [59, 19.5], [54.5, 19.5], [54.5, top + 0.8]]),
    line(tabPts(cx, cy, R - 0.6, R + 6, -45, 3.4)), ring(cx, cy, 25, {}, 'detail')];
  for (const a of [-90, 0, 90, 180]) P.push(detail([pol(cx, cy, 18, a), pol(cx, cy, 22, a)]));
  P.push(line([[cx, cy], pol(cx, cy, 19, 30)]), dot(cx, cy, 3));
  P.push(fill([[cx, cy], ...circlePts(cx, cy, 24.6, 14, -90 * DEG, 30 * DEG)]), fill(rectPts(41, 12, 18, 7.5)), shade(lensPts(cx, cy, R, cx - 3.6, cy - 3.6, R, 30)));
  return P;
};

B.hourglass = () => {
  const left = [[33, 20], [34, 31], [44.5, 44.5], [47, 50.5], [44.5, 56.5], [34, 70], [33, 81]], right = mirrorPts(left);
  const Ls = spline(left, false, 10), Rs = spline(right, false, 10), yTop = 37, yM = 72;
  const mound = [[xAt(Ls, yM), yM], [41, 66.5], [50, 63.5], [59, 66.5], [xAt(Rs, yM), yM]];
  const topPlate = rectPts(24, 12, 52, 8, 3), botPlate = rectPts(24, 81, 52, 8, 3);
  return [line(topPlate, { close: true }), line(left, { smooth: true }), line(right, { smooth: true }), line(botPlate, { close: true }),
    detail([[xAt(Ls, yTop), yTop], [xAt(Rs, yTop), yTop]]), detail(mound, { smooth: true }), detail([[50, 52], [50, 63]], { color: 'accent', w: 1.8 }),
    fill([...yCut(Ls, yTop, 50.5), ...yCut(Rs, yTop, 50.5).reverse()]),
    fill([...spline(mound, false, 6), ...yCut(Rs, yM, 81), ...yCut(Ls, yM, 81).reverse()]),
    fill(topPlate, 'accent2'), fill(botPlate, 'accent2')];
};

B.laurel = () => {
  const P = [], F = [], R = 29.5, a0 = 80, a1 = 210;
  for (const mir of [false, true]) {
    const m = (pts) => (mir ? mirrorPts(pts) : pts), stem = [];
    for (let a = a0; a <= a1 + 0.1; a += 12) stem.push(pol(50, 50, R, a));
    P.push(line(m(stem), { smooth: true, w: 3 }));
    const leaves = [];
    for (const a of [104, 131, 158, 185]) for (const side of [1, -1]) {
      const T = [-sin(a * DEG), cos(a * DEG)], N = [cos(a * DEG), sin(a * DEG)], tl = 35 * DEG, b = pol(50, 50, R, a);
      const d = [T[0] * cos(tl) + side * N[0] * sin(tl), T[1] * cos(tl) + side * N[1] * sin(tl)];
      leaves.push(leafPts(b[0], b[1], atan2(d[1], d[0]) / DEG, side > 0 ? 17 : 14.5, 5.2));
    }
    const e = pol(50, 50, R, a1); leaves.push(leafPts(e[0], e[1], a1 + 90, 15.5, 5));
    for (const lf of leaves) { P.push(detail(m(lf), { close: true })); F.push(fill(m(lf))); }
  }
  return [...P, ...F];
};

B.crown = () => {
  const body = [[24, 79], [17, 37], [35, 57], [50, 27], [65, 57], [83, 37], [76, 79]], band = 68, xl = 24 - ((79 - band) * 7) / 42, xr = 100 - xl;
  return [line(body, { close: true }), line([[xl, band], [xr, band]]),
    dot(17, 33, 3.8), dot(50, 23, 3.8), dot(83, 33, 3.8),
    dot(37, 73.5, 2.4, 'accent2'), dot(50, 73.5, 2.4, 'accent2'), dot(63, 73.5, 2.4, 'accent2'),
    fill(body), shade([[xl, band], [xr, band], [76, 79], [24, 79]])];
};

B.scroll = () => {
  const top = rectPts(15, 14, 70, 13, 6.5), bot = rectPts(15, 73, 70, 13, 6.5);
  const curl = (cx, cy, dir) => { const out = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = (-90 + dir * 400 * t) * DEG, rr = 4.2 * (1 - 0.72 * t); out.push([cx + cos(a) * rr, cy + 2 + sin(a) * rr]); } return out; };
  return [line(top, { close: true }), line([[21, 27], [21, 73]]), line([[79, 27], [79, 73]]), line(bot, { close: true }),
    detail(curl(21.5, 18.5, -1), { smooth: true }), detail(curl(78.5, 77.5, 1), { smooth: true }),
    fill(rectPts(21, 27, 58, 46)), fill(top, 'accent2'), fill(bot, 'accent2'), shade(rectPts(21, 27, 58, 4.5))];
};

B.cake = () => {
  const wave = (x0, x1, y, amp, n) => { const pts = []; for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y + (i % 2 ? amp : 0)]); return pts; };
  const w1 = wave(17, 83, 67, 4.5, 8), w2 = wave(26, 74, 49, 4, 6), xs = [37, 50, 63];
  const P = [line([[10, 88.5], [90, 88.5]]), line(rectPts(17, 61, 66, 26, 4), { close: true }), line(rectPts(26, 43, 48, 18, 4), { close: true }),
    detail(w1, { smooth: true }), detail(w2, { smooth: true })];
  for (const x of xs) P.push(line(rectPts(x - 2.6, 30.5, 5.2, 12.5, 1.2), { close: true }));
  for (const x of xs) P.push(line(flamePts(x, 13.5, 14.5, 4.4), { close: true }));
  P.push(fill([...roundedTop(17, 61, 66, 6, 4), ...spline(w1, false, 6).reverse()]), fill([...roundedTop(26, 43, 48, 6, 4), ...spline(w2, false, 6).reverse()]));
  for (const x of xs) P.push(fill(flamePts(x, 13.5, 14.5, 4.4), 'accent2'));
  return P;
};

B.gift = () => {
  const lid = rectPts(14, 36, 72, 14, 2.5), box = rectPts(19, 50, 62, 37, 2.5);
  const loop = [[50, 36], [41, 34], [32, 27], [33.5, 19], [41.5, 19.5], [47, 27.5], [50, 36]], loopR = mirrorPts(loop);
  return [line(lid, { close: true }), line(box, { close: true }), line([[45, 36], [45, 87]]), line([[55, 36], [55, 87]]),
    line(loop, { smooth: true }), line(loopR, { smooth: true }),
    fill(rectPts(14, 36, 31, 14)), fill(rectPts(55, 36, 31, 14)), fill(rectPts(19, 50, 26, 37)), fill(rectPts(55, 50, 26, 37)),
    fill(rectPts(45, 36, 10, 51), 'accent2'), fill(spline(loop), 'accent2'), fill(spline(loopR), 'accent2'),
    shade(rectPts(19, 50, 62, 4.5))];
};

B.balloon = () => {
  const body = [[50, 10], [63.5, 13.5], [72, 25], [72, 40], [64, 54], [50, 63.5], [36, 54], [28, 40], [28, 25], [36.5, 13.5]], poly = spline(body, true, 8);
  const knot = [[46.5, 69], [50, 63.5], [53.5, 69]];
  return [line(body, { close: true, smooth: true }), line(knot, { close: true }), detail([[50, 69], [46, 75.5], [53.5, 81.5], [48, 89]], { smooth: true }),
    detail([[34.5, 36], [35.5, 27], [41, 20.5]], { smooth: true }),
    fill(poly), fill(knot), shade(shadeSide(poly, 35, 7))];
};

B.party = (o, rng) => {
  const T = [15, 87], M = [47, 55], s2 = Math.SQRT1_2, u = [s2, -s2], v = [s2, s2], a = 6.5, b = 15.5;
  const E = (c, aa, bb, t0, t1, n) => { const out = []; for (let i = 0; i <= n; i++) { const t = t0 + ((t1 - t0) * i) / n; out.push([c[0] + aa * cos(t) * u[0] + bb * sin(t) * v[0], c[1] + aa * cos(t) * u[1] + bb * sin(t) * v[1]]); } return out; };
  const e1 = [M[0] + b * v[0], M[1] + b * v[1]], e2 = [M[0] - b * v[0], M[1] - b * v[1]];
  const mouth = E(M, a, b, 0, TAU, 20).slice(0, -1);
  const stripes = [0.42, 0.7].map((k) => E([T[0] + (M[0] - T[0]) * k, T[1] + (M[1] - T[1]) * k], a * k, b * k, Math.PI / 2, (3 * Math.PI) / 2, 10));
  const j = () => rng.r(-1.2, 1.2);
  const P = [line([e2, T, e1]), line(mouth, { close: true, smooth: true }), ...stripes.map((s) => detail(s, { smooth: true })),
    detail([[52, 43], [54.5, 34.5], [49.5, 26.5], [53.5, 17]], { smooth: true }),
    detail([[59, 48.5], [67, 43], [71.5, 34.5], [80.5, 31]], { smooth: true }),
    detail([[63.5, 58], [72, 60.5], [78.5, 54], [87.5, 54.5]], { smooth: true })];
  for (const [x, y, c] of [[64, 22, 'accent2'], [75, 14.5, 'accent'], [86, 41, 'accent2'], [41, 32, 'accent2'], [74, 71, 'accent']]) P.push(dot(x + j(), y + j(), 2.6, c));
  const F = [];
  for (const [x, y, ang] of [[85, 20, 25], [62, 33, -30], [84, 67, 60]]) { const q = rotPts(rectPts(x - 2.2, y - 3.6, 4.4, 7.2), ang + j() * 8, x, y); P.push(detail(q, { close: true, w: 1.8 })); F.push(fill(q, 'accent2')); }
  return [...P, fill([e2, T, e1, ...E(M, a, b, Math.PI / 2, (3 * Math.PI) / 2, 10)]), ...F, shade(mouth)];
};

B.church = () => {
  const sil = [[24, 88], [24, 60], [18, 60], [44, 42.1], [44, 32], [41, 32], [50, 17], [59, 32], [56, 32], [56, 42.1], [82, 60], [76, 60], [76, 88]];
  const arch = circlePts(50, 76, 6.5, 8, Math.PI, TAU), door = [[43.5, 88], ...arch, [56.5, 88]];
  const body = [[24, 88], [24, 60], [18, 60], [44, 42.1], [44, 32], [56, 32], [56, 42.1], [82, 60], [76, 60], [76, 88], [56.5, 88], ...arch.slice().reverse(), [43.5, 88]];
  return [line(sil, { close: true }), detail([[44, 32], [56, 32]]), line([[50, 17], [50, 8.5]]), line([[45.5, 12.5], [54.5, 12.5]]),
    line(door), ring(50, 51.5, 4.5, {}, 'detail'),
    fill(body, 'accent2'), fill([[41, 32], [50, 17], [59, 32]]), fill(door)];
};

B.telescope = () => {
  const A = [26, 61], Bp = [76, 32], Ln = hypot(Bp[0] - A[0], Bp[1] - A[1]), u = [(Bp[0] - A[0]) / Ln, (Bp[1] - A[1]) / Ln], v = [-u[1], u[0]];
  const at = (s, w) => [A[0] + u[0] * s + v[0] * w, A[1] + u[1] * s + v[1] * w];
  const quad = (s0, s1, w0, w1, v0 = -w0, v1 = -w1) => [at(s0, v0), at(s1, v1), at(s1, w1), at(s0, w0)];
  const tube = quad(5, 46, 5, 7.2), hood = quad(46, Ln, 9, 9), eye = quad(-4, 5, 3.2, 3.2), M = at(26, 6.2);
  return [line(tube, { close: true }), line(hood, { close: true }), line(eye, { close: true }),
    line([M, [31, 89]]), line([M, [72, 89]]), line([M, [53, 85]]), dot(M[0], M[1], 3.2),
    fill(tube), fill(hood), fill(eye, 'accent2'), shade(quad(5, 46, 5, 7.2, 1.2, 1.8)), shade(quad(46, Ln, 9, 9, 3, 3))];
};

B.question = () => {
  const c = spline([[31, 35], [33.5, 24], [42, 17], [53, 15.5], [64, 19], [70, 28], [68, 38], [60, 45], [52.5, 51], [50, 57.5], [50, 63]], false, 8);
  const body = thick(c, 6.8), dotC = circlePts(50, 80.5, 7, 16, -2, -2 + TAU);
  return [line(body, { close: true }), line(dotC, { close: true, smooth: true }), fill(body), fill(circlePts(50, 80.5, 7, 28))];
};

B.exclaim = () => {
  const bar = [...circlePts(50, 21, 9.5, 10, Math.PI, TAU), ...circlePts(50, 59, 4.6, 8, 0, Math.PI)], dotC = circlePts(50, 78.5, 7.5, 16, -2, -2 + TAU);
  return [line(bar, { close: true }), line(dotC, { close: true, smooth: true }), fill(bar), fill(circlePts(50, 78.5, 7.5, 28))];
};

B.lightbulb = () => {
  const glass = [[41, 70], [39.5, 62], [32, 53], [29, 41], [32.5, 29], [41, 21.5], [50, 19.5], [59, 21.5], [67.5, 29], [71, 41], [68, 53], [60.5, 62], [59, 70]];
  const G = spline(glass, false, 8), base = [[59, 79], [56, 83], [44, 83], [41, 79]];
  const P = [line([...G, ...base], { close: true }), detail([[41, 70], [59, 70]]), detail([[41, 74.5], [59, 74.5]]), detail([[41.2, 79], [58.8, 79]]),
    line([[46.5, 83], [47.5, 87], [52.5, 87], [53.5, 83]]),
    detail([[46, 70], [46, 52], [48, 46.5], [50, 51.5], [52, 46.5], [54, 52], [54, 70]], { w: 1.8 })];
  for (const a of [-90, -45, -135, 0, 180]) P.push(line([pol(50, 40, 25.5, a), pol(50, 40, 31.5, a)]));
  P.push(fill(G), shade(shadeSide(G, 20, 6)), shade([[41, 70], [59, 70], ...base]));
  return P;
};

B.check = () => [ring(50, 50, 36), line([[31.5, 51], [44, 63.5], [68.5, 37]], { w: 5 }), fill(circlePts(50, 50, 36, 40)), shade(lensPts(50, 50, 36, 45.5, 45.5, 36, 30))];
B.cross = () => [ring(50, 50, 36), line([[36, 36], [64, 64]], { w: 5 }), line([[64, 36], [36, 64]], { w: 5 }), fill(circlePts(50, 50, 36, 40)), shade(lensPts(50, 50, 36, 45.5, 45.5, 36, 30))];

B.warning = () => {
  const tri = roundPoly([[50, 13], [89, 81], [11, 81]], 7, 5);
  return [line(tri, { close: true }), line([[50, 36], [50, 57]], { w: 5.4 }), dot(50, 68.5, 3.6), fill(tri)];
};

B.heart = () => {
  const s = 2.35, cy = 44, pts = [];
  for (let i = 0; i < 56; i++) { const t = (TAU * i) / 56; pts.push([50 + 16 * sin(t) ** 3 * s, cy - (13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t)) * s]); }
  return [line(pts, { close: true }), detail([[20.5, 40], [22, 30], [30, 23.5]], { smooth: true }), fill(pts), shade(shadeSide(pts, 35, 8))];
};

B.star = () => {
  const raw = polyStar(50, 53, 40, 17.5, 5), st = roundPoly(raw, 2.6, 3), P = [line(st, { close: true }), fill(st)];
  for (let i = 0; i < 5; i++) P.push(shade([[50, 53], raw[2 * i], raw[2 * i + 1]]));
  return P;
};

B.sparkle = (o) => {
  if (o.variant === 'star') {
    const tips = [0, 1, 2, 3].map((i) => pol(50, 50, 38, -90 + i * 90)), out = [];
    for (let i = 0; i < 4; i++) {
      const a = tips[i], b = tips[(i + 1) % 4], c = pol(50, 50, 7, -45 + i * 90);
      for (let k = 0; k < 8; k++) { const t = k / 8, w = 1 - t; out.push([w * w * a[0] + 2 * w * t * c[0] + t * t * b[0], w * w * a[1] + 2 * w * t * c[1] + t * t * b[1]]); }
    }
    return [line(out, { close: true }), fill(out)];
  }
  if (o.variant === 'twinkle') return [-90, 0, 90, 180].map((a) => line([pol(50, 50, 12, a), pol(50, 50, 34, a)], { w: 4.2 }));
  return [line([pol(50, 80, 22, -90), pol(50, 80, 58, -90)], { w: 4.2 }), line([pol(50, 80, 22, -35), pol(50, 80, 46, -35)], { w: 4.2 }), line([pol(50, 80, 22, -145), pol(50, 80, 46, -145)], { w: 4.2 })];
};

B.gear = () => {
  const Rr = 29, Rt = 38.5, raw = [];
  for (let i = 0; i < 8; i++) { const c = -90 + i * 45; raw.push(pol(50, 50, Rr, c - 12.5), pol(50, 50, Rt, c - 8), pol(50, 50, Rt, c + 8), pol(50, 50, Rr, c + 12.5), pol(50, 50, Rr, c + 22.5)); }
  const g = roundPoly(raw, 1.8, 2);
  return [line(g, { close: true }), ring(50, 50, 12), fill(withHoles(g, [circlePts(50, 50, 12, 24)])), shade(lensPts(50, 50, Rr, 46, 46, Rr, 30))];
};

B.rocket = () => {
  const left = [[50, 12], [43, 21], [38.5, 34], [37.5, 50], [39, 62], [40.5, 70]], right = mirrorPts(left);
  const Ls = spline(left, false, 8), Rs = spline(right, false, 8), body = [...Rs, ...Ls.slice().reverse().slice(0, -1)];
  const yN = 26, nose = [[xAt(Ls, yN), yN], [50, yN + 2.6], [xAt(Rs, yN), yN]];
  const finL = [[38, 54], [27, 66], [27.5, 77], [39.6, 68.5]], finR = mirrorPts(finL), nozzle = [[44, 70], [43, 75.5], [57, 75.5], [56, 70]];
  const flame = flamePts(50, 0, 16, 6).map(([x, y]) => [x, 76 + (16 - y)]);
  const P = [line(body, { close: true }), detail(nose, { smooth: true }), ring(50, 42, 6.5), line(finL), line(finR), line(nozzle), line(flame, { close: true }),
    fill([...yCut(Rs, 0, yN), ...spline(nose, false, 6).reverse(), ...yCut(Ls, 0, yN).reverse()]), fill(finL), fill(finR), fill(flame, 'accent2'),
    shade(nozzle), shade(shadeSide(body, 0, 6))];
  return rotPrims(P, 45);
};

B.phone = () => {
  const outer = rectPts(29, 9, 42, 82, 8), scr = rectPts(33.5, 19, 33, 61, 2);
  return [line(outer, { close: true }), detail(scr, { close: true }), detail([[45, 14], [55, 14]]), ring(50, 85.5, 2.6, {}, 'detail'),
    fill(withHoles(outer, [scr])), shade(clipHalf(outer, 1, 0, 67))];
};

B.laptop = () => {
  const lid = rectPts(19, 18, 62, 44, 4), scr = rectPts(24, 23, 52, 34, 1.5);
  const base = [[19.5, 62], [80.5, 62], [91, 76], [91, 79], [89, 81], [11, 81], [9, 79], [9, 76]];
  return [line(lid, { close: true }), detail(scr, { close: true }), line(base, { close: true }), detail([[9, 76], [91, 76]]), detail([[43, 70], [57, 70]]),
    fill(withHoles(lid, [scr])), fill(base), shade([[9, 76], [91, 76], [91, 79], [89, 81], [11, 81], [9, 79]])];
};

B.monitor = () => {
  const outer = rectPts(11, 12, 78, 54, 4), scr = rectPts(16, 17, 68, 42, 1.5);
  const stand = [[44.5, 66], [43, 79], [31.5, 79], [29, 80.3], [28, 82.5], [29, 84.7], [31.5, 86], [68.5, 86], [71, 84.7], [72, 82.5], [71, 80.3], [68.5, 79], [57, 79], [55.5, 66]];
  return [line(outer, { close: true }), detail(scr, { close: true }), line(stand), dot(50, 62.5, 1.6),
    fill(withHoles(outer, [scr])), shade(stand)];
};

B.chip = () => {
  const body = rectPts(27, 27, 46, 46, 4), die = rectPts(37.5, 37.5, 25, 25, 2), ps = [34, 44.7, 55.3, 66], P = [line(body, { close: true })];
  for (const p of ps) P.push(line([[p, 27], [p, 18]], { w: 3 }));
  for (const p of ps) P.push(line([[73, p], [82, p]], { w: 3 }));
  for (const p of ps) P.push(line([[p, 73], [p, 82]], { w: 3 }));
  for (const p of ps) P.push(line([[27, p], [18, p]], { w: 3 }));
  P.push(detail(die, { close: true }), dot(32.5, 32.5, 1.8), fill(withHoles(body, [die])), shade(clipHalf(body, 1, 0, 67.5)));
  return P;
};

B.robot = () => {
  const head = rectPts(30, 23, 40, 29, 7), body = rectPts(28, 57, 44, 29, 5), panel = rectPts(40, 64, 20, 11, 2);
  const earL = [[30, 32], [25.5, 32], [25.5, 43], [30, 43]], earR = mirrorPts(earL);
  return [line(head, { close: true }), line([[50, 23], [50, 15.6]]), ring(50, 12, 3.6), line(earL), line(earR),
    dot(41.5, 36.5, 3.4), dot(58.5, 36.5, 3.4), detail([[43, 44], [50, 47.5], [57, 44]], { smooth: true }),
    line([[45.5, 52], [45.5, 57]]), line([[54.5, 52], [54.5, 57]]),
    line(body, { close: true }), detail(panel, { close: true }),
    line([[28, 63], [21, 68], [18.5, 76.5]], { smooth: true }), line([[72, 63], [79.5, 58], [82.5, 49.5]], { smooth: true }), dot(18.3, 79.3, 3.2), dot(82.8, 46.7, 3.2),
    fill(head), fill(withHoles(body, [panel])), fill(earL), fill(earR), fill(circlePts(50, 12, 3.6, 12), 'accent2'), fill(panel, 'accent2'),
    shade(clipHalf(head, 1, 0, 63)), shade(clipHalf(body, 1, 0, 65))];
};

B.brain = () => {
  const N = 72, cer = [];
  for (let i = 0; i < N; i++) {
    const t = (TAU * (i + 30)) / N, up = (1 - sin(t)) / 2, k = 1 - 0.045 * up + 0.07 * up * abs(cos(4.5 * t + 0.35));
    cer.push([50 + cos(t) * 36 * k, 46 + sin(t) * (sin(t) > 0 ? 21 : 28) * k]);
  }
  const ell = circlePts(0, 0, 1, 48, -Math.PI / 2, (3 * Math.PI) / 2).map(([x, y]) => [68 + x * 12, 69.5 + y * 7.5]);
  const arc = []; let done = false;
  for (let i = 1; i < ell.length && !done; i++) {
    const o = !inside(cer, ell[i][0], ell[i][1]), mid = [(ell[i][0] + ell[i - 1][0]) / 2, (ell[i][1] + ell[i - 1][1]) / 2];
    if (o) { if (!arc.length) arc.push(mid); arc.push(ell[i]); } else if (arc.length) { arc.push(mid); done = true; }
  }
  const stem = [[48, 66.9], [51, 81], [57, 81], [57, 72.5]];
  return [line(cer, { close: true }), line(arc), line(stem),
    detail([[27, 54], [36, 49], [45, 52], [54, 47], [60, 49]], { smooth: true }), detail([[51, 21.5], [47, 27], [53, 32], [50, 39]], { smooth: true }),
    detail([[24, 33], [31, 35], [33, 42]], { smooth: true }), detail([[63, 24], [61, 32], [68, 36], [75, 33]], { smooth: true }),
    detail([[67, 46], [74, 50], [80, 46]], { smooth: true }), detail(ellipsePts(68, 69.5, 7.5, 3.6, 8, 25 * DEG, 155 * DEG), { smooth: true }),
    fill(cer), fill(arc), fill([...stem, [56, 66.2]]), shade(shadeSide(cer, 50, 7))];
};
B.cloud = () => {
  const C = [[[29, 63], 12], [[43, 48], 15], [[62, 44], 17], [[75, 61], 14]], ctr = [52, 65];
  const far = (pp) => (hypot(pp[0][0] - ctr[0], pp[0][1] - ctr[1]) > hypot(pp[1][0] - ctr[0], pp[1][1] - ctr[1]) ? pp[0] : pp[1]);
  const X = [0, 1, 2].map((i) => far(circleX(C[i][0], C[i][1], C[i + 1][0], C[i + 1][1])));
  const ang = (c, p) => atan2(p[1] - c[1], p[0] - c[0]);
  const arc = (c, r, a0, a1) => { while (a1 < a0) a1 += TAU; return ellipsePts(c[0], c[1], r, r, max(3, Math.round(((a1 - a0) / TAU) * 40)), a0, a1); };
  const starts = [Math.PI / 2, ...X.map((p, i) => ang(C[i + 1][0], p))], ends = [...X.map((p, i) => ang(C[i][0], p)), Math.PI / 2], out = [];
  for (let i = 0; i < 4; i++) { const seg = arc(C[i][0], C[i][1], starts[i], ends[i]); out.push(...(i ? seg.slice(1) : seg)); }
  return [line(out, { close: true }), fill(out), shade(clipHalf(out, 0, 1, 67.5))];
};

B.server = () => {
  const x = 21, y = 12, w = 58, h = 76, body = rectPts(x, y, w, h, 5), d1 = y + h / 3, d2 = y + (2 * h) / 3, mids = [y + h / 6, y + h / 2, y + (5 * h) / 6];
  const P = [line(body, { close: true }), line([[x, d1], [x + w, d1]]), line([[x, d2], [x + w, d2]])];
  for (const m of mids) P.push(dot(31, m, 2.7, 'accent2'), dot(39, m, 2.7, 'accent2'), detail([[51, m], [71, m]], { w: 2.6 }));
  [[y - 1, d1], [d1, d2], [d2, y + h + 1]].forEach(([a, b], i) => P.push(fill(withHoles(clipHalf(clipHalf(body, 0, 1, a), 0, -1, -b), [circlePts(31, mids[i], 3.8, 12), circlePts(39, mids[i], 3.8, 12)]))));
  P.push(shade(clipHalf(body, 1, 0, x + w - 7)));
  return P;
};

B.database = () => {
  const cx = 50, rx = 30, ry = 9, yt = 22, yb = 78;
  const front = (y) => ellipsePts(cx, y, rx, ry, 18, Math.PI, 0);
  const side = [[cx - rx, yt], ...front(yb), [cx + rx, yt]];
  const sil = [...ellipsePts(cx, yt, rx, ry, 18, Math.PI, TAU), ...ellipsePts(cx, yb, rx, ry, 18, 0, Math.PI)];
  const bodyPoly = [...ellipsePts(cx, yt, rx, ry, 18, 0, Math.PI), ...front(yb)];
  return [{ pts: ellipsePts(cx, yt, rx, ry, 20, -2.4, -2.4 + TAU), role: 'line', close: true, smooth: true }, line(side), detail(front(41)), detail(front(60)),
    fill(sil), shade(clipHalf(bodyPoly, 1, 0, 70))];
};

B.wifi = () => {
  const c = [50, 74], P = [], F = [], dotC = circlePts(c[0], c[1] - 1, 5.6, 14, -2, -2 + TAU);
  for (const r of [14, 29, 44]) { const band = thick(circlePts(c[0], c[1], r, 16, -135 * DEG, -45 * DEG), 4.3); P.push(line(band, { close: true })); F.push(fill(band)); }
  return [line(dotC, { close: true, smooth: true }), ...P, fill(circlePts(c[0], c[1] - 1, 5.6, 20)), ...F];
};

B.battery = (o) => {
  const body = rectPts(13, 31, 68, 38, 6), nub = [[81, 43], [85.5, 43], [88, 45.5], [88, 54.5], [85.5, 57], [81, 57]];
  const n = { empty: 0, low: 1, half: 2, full: 3 }[o.variant] ?? 3, P = [line(body, { close: true }), line(nub)], F = [];
  for (let i = 0; i < n; i++) { const b = rectPts(19 + i * 20, 37, 16, 26, 2); P.push(detail(b, { close: true })); F.push(fill(b)); }
  return [...P, ...F, shade(clipHalf(body, 0, 1, 64.5))];
};

B.magnifier = () => [ring(42, 42, 26), line([[61.5, 61.5], [83.5, 83.5]], { w: 9 }), detail(circlePts(42, 42, 18.5, 6, 200 * DEG, 252 * DEG), { smooth: true }),
  fill(circlePts(42, 42, 26, 40)), shade(lensPts(42, 42, 26, 38, 38, 26, 30))];

B.lock = () => {
  const body = rectPts(23, 46, 54, 40, 6);
  const shackle = [[32, 46], ...circlePts(50, 31, 18, 12, Math.PI, TAU), [68, 46], [60, 46], ...circlePts(50, 31, 10, 10, TAU, Math.PI), [40, 46]];
  return [line(body, { close: true }), line(shackle, { close: true }), dot(50, 61, 4.3), line([[50, 63], [50, 73]], { w: 4.4 }),
    fill(body), fill(shackle, 'accent2'), shade(clipHalf(body, 1, 0, 70))];
};

B.key = () => {
  const cy = 50, bc = [27, cy], R = 15, hw = 4.5, xj = bc[0] + Math.sqrt(R * R - hw * hw), aj = Math.asin(hw / R);
  const outline = [[xj, cy - hw], [87, cy - hw], [87, cy + 13], [80, cy + 13], [80, cy + 9], [74, cy + 9], [74, cy + 13], [68, cy + 13], [68, cy + hw], [xj, cy + hw],
    ...circlePts(bc[0], bc[1], R, 26, aj, TAU - aj).slice(1, -1)];
  const P = [line(outline, { close: true }), ring(22.5, cy, 5), fill(withHoles(outline, [circlePts(22.5, cy, 5, 16)]))];
  return rotPrims(P, -40);
};

// ============================================================ metadata
// tags: search words; accent / accent2: default marker colours (palette names); slot: blank box for an engine label
export const ICON_META = {
  sun: { tags: 'sun sunny day daytime summer light warm weather morning bright energy solar', accent: 'yellow', accent2: 'orange' },
  earth: { tags: 'earth globe world planet global international geography travel environment', accent: 'blue', accent2: 'green' },
  moon: { tags: 'moon night crescent sleep dark evening lunar', accent: 'yellow' },
  orbit: { tags: 'orbit cycle loop rotation revolve year planet path around space trajectory', accent: 'blue' },
  calendar: { tags: 'calendar date day schedule plan month deadline event appointment', accent: 'red', slot: [21, 44, 58, 37] },
  calendarPage: { tags: 'calendar page day date tear-off daily today deadline schedule', accent: 'red', slot: [27, 42, 46, 30] },
  clock: { tags: 'clock time hour wall-clock schedule late punctual', accent: 'red' },
  stopwatch: { tags: 'stopwatch timer time speed race fast countdown seconds deadline', accent: 'green' },
  hourglass: { tags: 'hourglass sand timer time waiting patience running-out countdown', accent: 'orange', accent2: 'brown' },
  laurel: { tags: 'laurel wreath award winner victory honor prize achievement champion', accent: 'green' },
  crown: { tags: 'crown king queen royal best winner leader top premium', accent: 'yellow', accent2: 'red' },
  scroll: { tags: 'scroll paper document history ancient decree law certificate note', accent: 'yellow', accent2: 'orange', slot: [27, 33, 46, 34] },
  cake: { tags: 'cake birthday celebration anniversary party candles dessert', accent: 'pink', accent2: 'orange' },
  gift: { tags: 'gift present box surprise reward bonus birthday holiday', accent: 'red', accent2: 'yellow' },
  balloon: { tags: 'balloon party celebration birthday fun festive float', accent: 'red' },
  party: { tags: 'party popper confetti celebration congrats launch success festive', accent: 'yellow', accent2: 'pink' },
  church: { tags: 'church chapel religion wedding faith worship steeple', accent: 'red', accent2: 'yellow' },
  telescope: { tags: 'telescope astronomy discovery explore vision future stars observe', accent: 'blue', accent2: 'yellow' },
  question: { tags: 'question mark ask unknown doubt mystery quiz help why', accent: 'orange' },
  exclaim: { tags: 'exclamation mark alert important attention surprise warning wow', accent: 'red' },
  lightbulb: { tags: 'lightbulb idea insight creativity innovation think eureka', accent: 'yellow' },
  check: { tags: 'check tick done correct yes success approved complete ok', accent: 'green' },
  cross: { tags: 'cross x wrong no error fail cancel reject delete', accent: 'red' },
  warning: { tags: 'warning caution danger alert risk hazard attention triangle', accent: 'yellow' },
  heart: { tags: 'heart love like favorite care health passion', accent: 'red' },
  star: { tags: 'star favorite rating best quality excellent award', accent: 'yellow' },
  sparkle: { tags: 'sparkle shine new magic highlight emphasis wow ai', accent: 'yellow' },
  gear: { tags: 'gear cog settings engineering process mechanism configure automation', accent: 'orange' },
  rocket: { tags: 'rocket launch startup growth space fast boost ship', accent: 'red', accent2: 'orange' },
  phone: { tags: 'phone smartphone mobile app call device screen', accent: 'purple', slot: [35.5, 21, 29, 57] },
  laptop: { tags: 'laptop computer notebook work code device screen', accent: 'blue', slot: [26, 25, 48, 30] },
  monitor: { tags: 'monitor screen desktop computer display pc dashboard', accent: 'blue', slot: [18, 19, 64, 38] },
  chip: { tags: 'chip microchip processor cpu semiconductor hardware ai silicon', accent: 'purple', slot: [39.5, 39.5, 21, 21] },
  robot: { tags: 'robot bot ai automation machine android assistant', accent: 'sky', accent2: 'red' },
  brain: { tags: 'brain mind think intelligence ai neuroscience learning memory', accent: 'pink' },
  cloud: { tags: 'cloud weather sky computing storage online internet', accent: 'sky' },
  server: { tags: 'server rack datacenter hosting backend infrastructure hardware', accent: 'blue', accent2: 'green' },
  database: { tags: 'database data storage db sql records cylinder', accent: 'blue' },
  wifi: { tags: 'wifi wireless signal internet connection network online', accent: 'blue' },
  battery: { tags: 'battery power energy charge level electricity', accent: 'green', slot: [19, 37, 56, 26] },
  magnifier: { tags: 'magnifier magnifying-glass search find zoom inspect research', accent: 'sky' },
  lock: { tags: 'lock padlock security secure privacy locked protection', accent: 'yellow', accent2: 'grey' },
  key: { tags: 'key access unlock password solution security', accent: 'yellow' },
};
// optional o.variant values (anything else = default drawing)
export const ICON_VARIANTS = { orbit: ['empty'], sparkle: ['star', 'twinkle'], battery: ['full', 'half', 'low', 'empty'] };

// ============================================================ public API
const R2 = (v) => Math.round(v * 100) / 100;
function finish(prims) {
  const out = [];
  for (const p of prims) {
    if (!p || !p.pts) continue;
    const need = p.role === 'dot' ? 1 : p.role === 'fill' || p.role === 'shade' ? 3 : 2;
    if (p.pts.length < need) continue;
    const q = { pts: p.pts.map(([x, y]) => [R2(x), R2(y)]), role: p.role };
    for (const k of ['color', 'w', 'close', 'smooth']) if (p[k] !== undefined && p[k] !== false) q[k] = p[k];
    out.push(q);
  }
  return out;
}
export const ICONS = {};
for (const name of Object.keys(B)) ICONS[name] = (o = {}) => finish(B[name](o || {}, (o && o.rng) || RNG('doodle', name, (o && o.variant) ?? '')));
export const ICON_NAMES = Object.keys(ICONS);

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function nearIcons(q, k = 4) {
  const s = String(q).toLowerCase();
  return ICON_NAMES.map((n) => {
    const l = n.toLowerCase(); let d = lev(s, l);
    if (s && (l.includes(s) || s.includes(l))) d = min(d, 1);
    if (ICON_META[n].tags.split(' ').includes(s)) d = min(d, 1.5);
    return [d, n];
  }).filter(([d]) => d <= max(2, s.length / 2)).sort((a, b) => a[0] - b[0]).slice(0, k).map(([, n]) => n);
}
export function icon(name, o) {
  const f = Object.prototype.hasOwnProperty.call(ICONS, name) ? ICONS[name] : null;
  if (!f) {
    const near = nearIcons(name);
    throw new Error(`doodles: unknown icon "${name}"${near.length ? `; did you mean ${near.map((n) => `"${n}"`).join(', ')}?` : ''} Known: ${ICON_NAMES.join(', ')}`);
  }
  return f(o);
}
