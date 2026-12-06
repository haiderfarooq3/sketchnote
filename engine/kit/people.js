// sketchnote people: the classic visual-notes bean person as stroke data (original drawings, no lettering).
// Box 100 x 100, x right, y down, feet on y ~95, standing head top ~12, centred on x 50.
// Everything is built facing right, cut where something sits in front of it (a held board hides the
// torso behind it, hands hide the prop edge they grip), then mirrored on x 50 for facing -1.
// Deterministic: geometry depends on the options only; rng (if given) just nudges leaves and curls.
import { RNG, clamp, lerp } from './util.js';

export const POSES = ['stand', 'wave', 'point', 'cheer', 'think', 'shrug', 'walk', 'run', 'sit', 'present', 'hold'];
export const FACES = ['happy', 'smile', 'sad', 'wow', 'think', 'neutral', 'angry', 'worried', 'laugh', 'wink', 'sleep'];
export const HAIRS = ['none', 'short', 'long', 'bun', 'curly', 'spiky', 'bald'];
export const HATS = [null, 'mitre', 'laurel', 'crown', 'cap', 'top', 'hardhat', 'grad', 'chef', 'helmet', 'beanie', 'party'];
export const HOLDING = [null, 'phone', 'book', 'sign', 'cake', 'pointer', 'coffee', 'flag', 'scroll', 'calendar'];

const HAT_COL = { mitre: 'yellow', laurel: 'green', crown: 'yellow', cap: 'red', top: 'ink', hardhat: 'yellow', grad: 'ink', chef: 'white', helmet: 'grey', beanie: 'orange', party: 'pink' };
// how far down the head a hat sits (band height above the head centre, in head radii); null = the whole head shows
const HAT_BAND = { mitre: 0.42, crown: 0.68, cap: 0.3, top: 0.6, hardhat: 0.36, grad: 0.46, chef: 0.6, beanie: 0.45, party: 0.8 };
const COVERS = { mitre: 1, cap: 1, top: 1, hardhat: 1, grad: 1, chef: 1, beanie: 1 }; // hats that hide the hair on top
const D = Math.PI / 180;

// ---------- geometry ----------
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (a, b) => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
const arc = (cx, cy, rx, ry, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const ring = (cx, cy, rx, ry, n = 12, a0 = -100 * D) => Array.from({ length: n }, (_, i) => { const a = a0 + (Math.PI * 2 * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const quad = (p0, c, p1, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]; });
function rrect(x, y, w, h, r = 1) {
  r = Math.min(r, w / 2, h / 2); const out = [];
  const c = (cx, cy, a0) => { for (let i = 0; i <= 3; i++) { const a = a0 + (Math.PI / 2) * (i / 3); out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  c(x + r, y + r, Math.PI); c(x + w - r, y + r, -Math.PI / 2); c(x + w - r, y + h - r, 0); c(x + r, y + h - r, Math.PI / 2);
  return out;
}
// Catmull-Rom through control points (same maths as the engine's ink.catmull)
function catmull(pts, closed = false, seg = 6) {
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]]);
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  const out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let j = 0; j < seg; j++) {
      const t = j / seg, t2 = t * t, t3 = t2 * t;
      out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
    }
  }
  out.push(closed ? [out[0][0], out[0][1]] : [pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
}
const dense = (q) => (q.smooth ? catmull(q.pts, !!q.close) : q.close ? [...q.pts, q.pts[0]] : q.pts);
const bboxOf = (pts) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return [x0, y0, x1, y1]; };
const area = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
// keep the part of a polygon where f(p) <= 0 (Sutherland-Hodgman against one half-plane)
function clipHalf(poly, f) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa <= 0) out.push(a);
    if ((fa <= 0) !== (fb <= 0)) { const t = fa / (fa - fb); out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }
  }
  return out;
}
// polygon minus an axis-aligned rect -> up to 4 pieces
function minusRect(poly, [x0, y0, x1, y1]) {
  const [bx0, by0, bx1, by1] = bboxOf(poly);
  if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) return [poly];
  const mid = clipHalf(clipHalf(poly, (p) => y0 - p[1]), (p) => p[1] - y1);
  return [clipHalf(poly, (p) => p[1] - y0), clipHalf(poly, (p) => y1 - p[1]), clipHalf(mid, (p) => p[0] - x0), clipHalf(mid, (p) => x1 - p[0])]
    .filter((q) => q.length >= 3 && Math.abs(area(q)) > 1.2);
}
function inPoly(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
}
const inOcc = (p, oc) => (oc.c ? dist(p, oc.c) < oc.r : oc.rect ? p[0] > oc.rect[0] && p[0] < oc.rect[2] && p[1] > oc.rect[1] && p[1] < oc.rect[3] : inPoly(p, oc.poly));
function densify(pts, step = 0.6) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(dist(a, b) / step)); for (let k = 1; k <= n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); }
  return out;
}
const plen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; };
const thin = (pts) => pts.filter((p, i) => i === 0 || i === pts.length - 1 || i % 2 === 0);
// cut a line prim where it passes behind occluders
function cutLine(q, occs) {
  if (q.role === 'dot') return occs.some((oc) => inOcc(q.pts[0], oc)) ? [] : [q];
  const P = densify(dense(q)), hid = P.map((p) => occs.some((oc) => inOcc(p, oc)));
  if (!hid.some(Boolean)) return [q];
  const runs = []; let cur = [];
  P.forEach((p, i) => { if (hid[i]) { if (cur.length) runs.push(cur); cur = []; } else cur.push(p); });
  if (cur.length) runs.push(cur);
  if (q.close && runs.length > 1 && !hid[0] && !hid[hid.length - 1]) { const last = runs.pop(); runs[0] = [...last, ...runs[0]]; }
  return runs.filter((r) => r.length > 1 && plen(r) > 1.4).map((r) => ({ ...q, pts: thin(r), smooth: false, close: false }));
}

// ---------- prim collector ----------
function Kit() {
  const out = [];
  const add = (q, tag) => { q.tag = tag; out.push(q); return q; };
  return {
    out,
    line: (pts, tag, o = {}) => add({ pts, role: 'line', ...o }, tag),
    detail: (pts, tag, o = {}) => add({ pts, role: 'detail', ...o }, tag),
    dot: (p, r, tag, o = {}) => add({ pts: [p], role: 'dot', w: r, ...o }, tag),
    fill: (pts, color, tag) => (color && color !== 'white' ? add({ pts, role: 'fill', color }, tag) : null),
    shade: (pts, tag) => add({ pts, role: 'shade', color: 'grey' }, tag),
  };
}

// ---------- heads ----------
function headParts(K, o, cx, cy, r, fwd, rng) {
  const face = FACES.includes(o.face) ? o.face : 'smile';
  const hat = HATS.includes(o.hat) ? o.hat : null;
  const hair = HAIRS.includes(o.hair) ? o.hair : 'short';
  const hairC = o.hairColor || 'ink', hatC = o.hatColor || HAT_COL[hat];
  const beard = o.beard === true ? 'short' : o.beard === 'short' || o.beard === 'long' ? o.beard : null;
  const k = HAT_BAND[hat];
  // 1. head outline: one stroke (an open arc under a hat that sits low)
  if (k == null) K.line(ring(cx, cy, r, r, 14), 'head', { smooth: true, close: true });
  else { const a = Math.asin(k); K.line(arc(cx, cy, r, r, -a, Math.PI + a, 12), 'head', { smooth: true }); }
  // 2. eyes, mouth, brows
  const fx = cx + 0.1 * r * fwd, ey = cy + 0.04 * r, exL = fx - 0.34 * r, exR = fx + 0.34 * r, er = 0.135 * r, my = cy + 0.46 * r;
  const T = 'head';
  const dotEye = (x, dx = 0, dy = 0, rr = er) => K.dot([x + dx * r, ey + dy * r], rr, T);
  const lidUp = (x) => K.detail(arc(x, ey + 0.1 * r, 0.17 * r, 0.15 * r, 200 * D, 340 * D, 6), T, { smooth: true });
  const lidDown = (x) => K.detail(arc(x, ey - 0.07 * r, 0.17 * r, 0.13 * r, 20 * D, 160 * D, 6), T, { smooth: true });
  const brow = (x, side, outY, inY) => K.detail([[x + side * 0.18 * r, ey + outY * r], [x - side * 0.18 * r, ey + inY * r]], T);
  const browArc = (x, y) => K.detail(arc(x, ey + y * r, 0.18 * r, 0.1 * r, 200 * D, 340 * D, 6), T, { smooth: true });
  const D_mouth = (rx, ry, y0) => K.detail([[fx - rx, my + y0], ...arc(fx, my + y0, rx, ry, 0, Math.PI, 10)], T, { close: true });
  if (face === 'laugh') { lidUp(exL); lidUp(exR); } else if (face === 'sleep') { lidDown(exL); lidDown(exR); } else if (face === 'wink') { dotEye(exL); lidUp(exR); } else if (face === 'think') { dotEye(exL, 0.05, -0.08); dotEye(exR, 0.05, -0.08); } else if (face === 'wow') { dotEye(exL, 0, 0, er * 1.15); dotEye(exR, 0, 0, er * 1.15); } else { dotEye(exL); dotEye(exR); }
  if (face === 'smile') K.detail([[fx - 0.26 * r, my - 0.06 * r], [fx, my + 0.12 * r], [fx + 0.26 * r, my - 0.06 * r]], T, { smooth: true });
  else if (face === 'happy') D_mouth(0.29 * r, 0.3 * r, -0.08 * r);
  else if (face === 'laugh') { D_mouth(0.34 * r, 0.38 * r, -0.12 * r); K.detail(arc(fx + 0.04 * r, my + 0.2 * r, 0.14 * r, 0.08 * r, 200 * D, 340 * D, 5), T, { smooth: true }); }
  else if (face === 'sad') K.detail([[fx - 0.25 * r, my + 0.14 * r], [fx, my - 0.03 * r], [fx + 0.25 * r, my + 0.14 * r]], T, { smooth: true });
  else if (face === 'wow') K.detail(ring(fx, my + 0.08 * r, 0.12 * r, 0.17 * r, 8), T, { smooth: true, close: true });
  else if (face === 'think') K.detail([[fx - 0.06 * r, my + 0.07 * r], [fx + 0.1 * r, my + 0.04 * r], [fx + 0.24 * r, my - 0.03 * r]], T, { smooth: true });
  else if (face === 'neutral') K.detail([[fx - 0.2 * r, my + 0.03 * r], [fx + 0.2 * r, my + 0.03 * r]], T);
  else if (face === 'angry') { K.detail([[fx - 0.24 * r, my - 0.03 * r], [fx + 0.24 * r, my - 0.03 * r], [fx + 0.24 * r, my + 0.15 * r], [fx - 0.24 * r, my + 0.15 * r]], T, { close: true }); K.detail([[fx - 0.24 * r, my + 0.06 * r], [fx + 0.24 * r, my + 0.06 * r]], T, { w: 1.6 }); }
  else if (face === 'worried') K.detail([[fx - 0.25 * r, my + 0.09 * r], [fx - 0.09 * r, my], [fx + 0.08 * r, my + 0.11 * r], [fx + 0.25 * r, my + 0.03 * r]], T, { smooth: true });
  else if (face === 'wink') K.detail([[fx - 0.22 * r, my - 0.01 * r], [fx + 0.03 * r, my + 0.13 * r], [fx + 0.28 * r, my - 0.1 * r]], T, { smooth: true });
  else if (face === 'sleep') K.detail(ring(fx + 0.03 * r, my + 0.07 * r, 0.07 * r, 0.09 * r, 8), T, { smooth: true, close: true });
  if (face === 'angry') { brow(exL, -1, -0.44, -0.25); brow(exR, 1, -0.44, -0.25); }
  if (face === 'worried') { brow(exL, -1, -0.27, -0.43); brow(exR, 1, -0.27, -0.43); }
  if (face === 'wow') { browArc(exL, -0.36); browArc(exR, -0.36); }
  if (face === 'think') { browArc(exL, -0.4); K.detail([[exR - 0.17 * r, ey - 0.27 * r], [exR + 0.17 * r, ey - 0.3 * r]], T); }
  // 3. glasses
  if (o.glasses) {
    K.detail(ring(exL, ey, 0.25 * r, 0.23 * r, 10), T, { smooth: true, close: true, w: 1.9 });
    K.detail(ring(exR, ey, 0.25 * r, 0.23 * r, 10), T, { smooth: true, close: true, w: 1.9 });
    K.detail([[exL + 0.25 * r, ey - 0.02 * r], [fx, ey - 0.08 * r], [exR - 0.25 * r, ey - 0.02 * r]], T, { smooth: true, w: 1.9 });
    K.detail([[exL - 0.25 * r, ey - 0.03 * r], [cx - 0.97 * r, ey - 0.1 * r]], T, { w: 1.9 });
  }
  // 4. beard
  if (beard) {
    const inner = [[cx + 0.9 * r, cy + 0.3 * r], [cx + 0.5 * r, cy + 0.56 * r], [fx, my + 0.35 * r], [cx - 0.5 * r, cy + 0.56 * r], [cx - 0.9 * r, cy + 0.3 * r]];
    const outer = beard === 'long'
      ? [[cx - 1.02 * r, cy + 0.12 * r], [cx - 0.98 * r, cy + 0.66 * r], [cx - 0.55 * r, cy + 1.5 * r], [cx + 0.12 * r * fwd, cy + 2.08 * r], [cx + 0.58 * r, cy + 1.46 * r], [cx + 0.98 * r, cy + 0.66 * r], [cx + 1.02 * r, cy + 0.12 * r]]
      : [[cx - 1.02 * r, cy + 0.12 * r], [cx - 0.92 * r, cy + 0.66 * r], [cx - 0.42 * r, cy + 1.08 * r], [cx + 0.06 * r * fwd, cy + 1.2 * r], [cx + 0.48 * r, cy + 1.06 * r], [cx + 0.92 * r, cy + 0.66 * r], [cx + 1.02 * r, cy + 0.12 * r]];
    const shape = [...catmull(outer), ...catmull(inner)];
    K.line(shape, 'hair', { close: true, w: 2.4 });
    K.fill(shape, hairC, 'hair');
    if (beard === 'long') { const m = [[fx - 0.34 * r, my - 0.02 * r], [fx - 0.14 * r, my - 0.18 * r], [fx, my - 0.1 * r], [fx + 0.14 * r, my - 0.18 * r], [fx + 0.34 * r, my - 0.02 * r], [fx, my - 0.06 * r]]; K.line(m, 'hair', { smooth: true, close: true, w: 2 }); K.fill(catmull(m, true), hairC, 'hair'); }
  }
  // 5. hair
  const hairShape = (pts) => { K.line(pts, 'hair', { close: true, w: 2.4 }); K.fill(pts, hairC, 'hair'); };
  const hairline = [[cx + 0.98 * r, cy - 0.28 * r], [cx + 0.62 * r, cy - 0.5 * r], [cx + 0.15 * r, cy - 0.44 * r], [cx - 0.3 * r, cy - 0.6 * r], [cx - 0.74 * r, cy - 0.48 * r], [cx - 1.0 * r, cy - 0.28 * r]];
  if (COVERS[hat]) {
    const kk = HAT_BAND[hat];
    if (hair === 'long') for (const s of [-1, 1]) hairShape(catmull([[cx + s * 0.84 * r, cy - kk * r], [cx + s * 1.12 * r, cy - kk * r + 0.1 * r], [cx + s * 1.16 * r, cy + 0.45 * r], [cx + s * 1.08 * r, cy + 1.28 * r], [cx + s * 0.8 * r, cy + 1.22 * r], [cx + s * 0.9 * r, cy + 0.4 * r], [cx + s * 0.84 * r, cy - kk * r]], false));
    else if (hair !== 'none' && hair !== 'bald') for (const s of [-1, 1]) hairShape(catmull([[cx + s * 0.9 * r, cy - kk * r], [cx + s * 1.06 * r, cy - kk * r + 0.03 * r], [cx + s * 1.06 * r, cy - 0.14 * r], [cx + s * 0.96 * r, cy - 0.06 * r], [cx + s * 0.9 * r, cy - kk * r]], false));
  } else if (hair === 'short' || hair === 'bun') {
    hairShape([...arc(cx, cy, 1.07 * r, 1.08 * r, 196 * D, 344 * D, 12), ...catmull(hairline)]);
    if (hair === 'bun') { const b = ring(cx - 0.12 * r, cy - 1.26 * r, 0.36 * r, 0.32 * r, 8); K.line(b, 'hair', { smooth: true, close: true, w: 2.4 }); K.fill(catmull(b, true), hairC, 'hair'); }
  } else if (hair === 'long') {
    const outer = [[cx - 1.08 * r, cy + 1.28 * r], [cx - 1.16 * r, cy + 0.45 * r], ...arc(cx, cy, 1.1 * r, 1.1 * r, 195 * D, 345 * D, 6), [cx + 1.16 * r, cy + 0.45 * r], [cx + 1.08 * r, cy + 1.28 * r]];
    const inner = [[cx + 0.8 * r, cy + 1.22 * r], [cx + 0.9 * r, cy + 0.4 * r], [cx + 0.84 * r, cy - 0.22 * r], [cx + 0.45 * r, cy - 0.52 * r], [cx, cy - 0.44 * r], [cx - 0.45 * r, cy - 0.56 * r], [cx - 0.84 * r, cy - 0.22 * r], [cx - 0.9 * r, cy + 0.4 * r], [cx - 0.8 * r, cy + 1.22 * r]];
    hairShape([...catmull(outer), ...catmull(inner)]);
  } else if (hair === 'curly') {
    const outer = []; for (let a = 160, i = 0; a <= 380; a += 18, i++) { const rr = r * (i % 2 ? 1.04 : 1.2 + rng.r(-0.03, 0.03)); outer.push([cx + Math.cos(a * D) * rr, cy + Math.sin(a * D) * rr]); }
    const inner = [[cx + 0.94 * r, cy + 0.14 * r], [cx + 0.62 * r, cy - 0.42 * r], [cx + 0.1 * r, cy - 0.5 * r], [cx - 0.45 * r, cy - 0.42 * r], [cx - 0.94 * r, cy + 0.14 * r]];
    hairShape([...catmull(outer), ...catmull(inner)]);
  } else if (hair === 'spiky') {
    const zig = []; for (let i = 0; i <= 12; i++) { const a = (192 + (156 * i) / 12) * D, rr = r * (i % 2 ? 1.42 : 1.0); zig.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
    hairShape([...zig, ...catmull([[cx + 0.96 * r, cy - 0.3 * r], [cx + 0.5 * r, cy - 0.5 * r], [cx, cy - 0.42 * r], [cx - 0.5 * r, cy - 0.52 * r], [cx - 0.96 * r, cy - 0.3 * r]])]);
  } else if (hair === 'bald') {
    K.detail(arc(cx - 0.05 * r, cy - 0.05 * r, 0.7 * r, 0.7 * r, 222 * D, 258 * D, 5), 'hair', { smooth: true, w: 1.8 });
    for (const s of [-1, 1]) K.detail([[cx + s * 1.0 * r, cy - 0.36 * r], [cx + s * 1.17 * r, cy - 0.22 * r], [cx + s * 1.0 * r, cy - 0.1 * r], [cx + s * 1.16 * r, cy + 0.04 * r], [cx + s * 0.99 * r, cy + 0.14 * r]], 'hair', { smooth: true, w: 1.8 });
  }
  // 6. hat
  if (hat) hatParts(K, hat, cx, cy, r, hatC, fwd, rng);
}

function hatParts(K, hat, cx, cy, r, C, fwd, rng) {
  const T = 'hat', shape = (pts, o = {}) => { K.line(pts, T, { close: true, w: 2.8, ...o }); K.fill(dense({ pts, close: true, smooth: o.smooth }), C, T); };
  const occ = (x0, y0, x1, y1) => K.out.push({ tag: 'occ', rect: [x0, y0, x1, y1] });
  if (hat === 'mitre') {
    const yb = cy - 0.42 * r, tip = [cx, cy - 2.08 * r];
    const body = [[cx - 0.84 * r, yb], ...quad([cx - 0.84 * r, yb], [cx - 1.12 * r, cy - 1.5 * r], tip, 10).slice(1), ...quad(tip, [cx + 1.12 * r, cy - 1.5 * r], [cx + 0.84 * r, yb], 10).slice(1)];
    K.line(body, T, { close: true, w: 2.8 });
    K.detail([[cx - 0.9 * r, cy - 0.8 * r], [cx + 0.9 * r, cy - 0.8 * r]], T);
    K.detail([[cx, cy - 0.86 * r], [cx, cy - 1.74 * r]], T, { w: 2.4 }); K.detail([[cx - 0.3 * r, cy - 1.42 * r], [cx + 0.3 * r, cy - 1.42 * r]], T, { w: 2.4 });
    K.fill(clipHalf(body, (p) => cy - 0.8 * r - p[1]), C, T);
    occ(cx - 0.9 * r, cy - 1.6 * r, cx + 0.9 * r, yb);
  } else if (hat === 'crown') {
    const yb = cy - 0.68 * r, pts = [[cx - 0.74 * r, yb], [cx - 0.84 * r, yb - 0.95 * r], [cx - 0.4 * r, yb - 0.5 * r], [cx, yb - 1.08 * r], [cx + 0.4 * r, yb - 0.5 * r], [cx + 0.84 * r, yb - 0.95 * r], [cx + 0.74 * r, yb]];
    shape(pts);
    for (const s of [-0.42, 0, 0.42]) K.dot([cx + s * r, yb - 0.2 * r], 0.075 * r, T, { color: 'red' });
    occ(cx - 0.8 * r, yb - 0.6 * r, cx + 0.8 * r, yb + 0.1 * r);
  } else if (hat === 'cap') {
    const dome = [...arc(cx, cy, 1.06 * r, 1.1 * r, 197 * D, 343 * D, 12), [cx + 0.98 * r, cy - 0.3 * r], [cx - 0.98 * r, cy - 0.3 * r]];
    shape(dome);
    shape([[cx + 0.55 * r, cy - 0.32 * r], [cx + 1.72 * r, cy - 0.27 * r], [cx + 1.64 * r, cy - 0.1 * r], [cx + 0.62 * r, cy - 0.16 * r]], { smooth: false });
    K.detail([[cx + 0.02 * r, cy - 1.08 * r], [cx + 0.2 * r, cy - 0.7 * r], [cx + 0.28 * r, cy - 0.32 * r]], T, { smooth: true, w: 1.8 });
  } else if (hat === 'top') {
    const crown = [[cx - 0.66 * r, cy - 0.64 * r], [cx - 0.72 * r, cy - 2.04 * r], [cx + 0.72 * r, cy - 2.04 * r], [cx + 0.66 * r, cy - 0.64 * r]];
    K.line(crown, T, { close: true, w: 2.8 });
    const brim = ring(cx, cy - 0.6 * r, 1.14 * r, 0.15 * r, 10, Math.PI); K.line(brim, T, { smooth: true, close: true, w: 2.8 });
    K.detail([[cx - 0.68 * r, cy - 0.95 * r], [cx + 0.68 * r, cy - 0.95 * r]], T);
    K.fill(clipHalf(crown, (p) => p[1] - (cy - 0.95 * r)), C, T); K.fill(clipHalf(crown, (p) => cy - 0.95 * r - p[1]), 'red', T); K.fill(catmull(brim, true), C, T);
  } else if (hat === 'hardhat') {
    shape([...arc(cx, cy - 0.02 * r, 1.05 * r, 1.12 * r, 192 * D, 348 * D, 12), [cx + 0.98 * r, cy - 0.36 * r], [cx - 0.98 * r, cy - 0.36 * r]]);
    const brim = ring(cx + 0.14 * r * fwd, cy - 0.36 * r, 1.42 * r, 0.15 * r, 10, Math.PI); K.line(brim, T, { smooth: true, close: true, w: 2.8 }); K.fill(catmull(brim, true), C, T);
    K.detail([[cx - 0.02 * r, cy - 1.12 * r], [cx + 0.02 * r, cy - 0.5 * r]], T, { w: 2 });
    K.detail([[cx - 0.5 * r, cy - 0.95 * r], [cx - 0.42 * r, cy - 0.5 * r]], T, { w: 1.6 }); K.detail([[cx + 0.5 * r, cy - 0.95 * r], [cx + 0.44 * r, cy - 0.5 * r]], T, { w: 1.6 });
  } else if (hat === 'grad') {
    shape([...arc(cx, cy, 1.05 * r, 1.05 * r, 206 * D, 334 * D, 10), [cx + 0.92 * r, cy - 0.46 * r], [cx - 0.92 * r, cy - 0.46 * r]]);
    shape([[cx - 1.52 * r, cy - 1.0 * r], [cx + 0.05 * r, cy - 1.34 * r], [cx + 1.52 * r, cy - 1.02 * r], [cx - 0.05 * r, cy - 0.7 * r]]);
    K.detail([[cx + 0.04 * r, cy - 1.02 * r], [cx + 1.1 * r, cy - 0.96 * r], [cx + 1.16 * r, cy - 0.36 * r]], T, { w: 1.8 });
    const tuft = [[cx + 1.16 * r, cy - 0.4 * r], [cx + 1.3 * r, cy - 0.12 * r], [cx + 1.02 * r, cy - 0.12 * r]]; K.line(tuft, T, { close: true, w: 1.6 }); K.fill(tuft, 'yellow', T);
  } else if (hat === 'chef') {
    const band = [[cx - 0.84 * r, cy - 1.0 * r], [cx + 0.84 * r, cy - 1.0 * r], [cx + 0.8 * r, cy - 0.6 * r], [cx - 0.8 * r, cy - 0.6 * r]];
    K.line(band, T, { close: true, w: 2.8 });
    K.line([[cx - 0.84 * r, cy - 1.0 * r], [cx - 1.18 * r, cy - 1.42 * r], [cx - 0.9 * r, cy - 1.92 * r], [cx - 0.36 * r, cy - 1.98 * r], [cx, cy - 2.12 * r], [cx + 0.42 * r, cy - 1.98 * r], [cx + 0.92 * r, cy - 1.9 * r], [cx + 1.18 * r, cy - 1.42 * r], [cx + 0.84 * r, cy - 1.0 * r]], T, { smooth: true, w: 2.8 });
    K.detail([[cx - 0.3 * r, cy - 1.04 * r], [cx - 0.36 * r, cy - 1.5 * r]], T, { w: 1.6 }); K.detail([[cx + 0.3 * r, cy - 1.04 * r], [cx + 0.36 * r, cy - 1.5 * r]], T, { w: 1.6 });
    if (C !== 'white') K.fill(band, C, T);
  } else if (hat === 'helmet') {
    K.line(ring(cx, cy + 0.06 * r, 1.42 * r, 1.4 * r, 16, -120 * D), T, { smooth: true, close: true, w: 2.6 });
    K.detail(arc(cx, cy + 0.06 * r, 1.16 * r, 1.14 * r, 200 * D, 250 * D, 6), T, { smooth: true, w: 1.8 }); K.dot([cx - 0.28 * r, cy - 1.12 * r], 0.08 * r, T);
    const collar = rrect(cx - 0.98 * r, cy + 1.28 * r, 1.96 * r, 0.36 * r, 0.16 * r); K.line(collar, T, { close: true, w: 2.6 }); K.fill(collar, C, T);
  } else if (hat === 'beanie') {
    shape([...arc(cx, cy - 0.04 * r, 1.07 * r, 1.14 * r, 197 * D, 343 * D, 12), [cx + 1.0 * r, cy - 0.72 * r], [cx - 1.0 * r, cy - 0.72 * r]]);
    const cuff = rrect(cx - 1.1 * r, cy - 0.76 * r, 2.2 * r, 0.32 * r, 0.12 * r); K.line(cuff, T, { close: true, w: 2.8 }); K.fill(cuff, C, T);
    for (const s of [-0.66, -0.22, 0.22, 0.66]) K.detail([[cx + s * r, cy - 0.7 * r], [cx + s * r, cy - 0.5 * r]], T, { w: 1.5 });
    const pom = ring(cx, cy - 1.3 * r, 0.24 * r, 0.22 * r, 8); K.line(pom, T, { smooth: true, close: true, w: 2.4 }); K.fill(catmull(pom, true), C, T);
  } else if (hat === 'party') {
    const tip = [cx + 0.14 * r * fwd, cy - 2.05 * r], cone = [[cx - 0.58 * r, cy - 0.8 * r], tip, [cx + 0.6 * r, cy - 0.8 * r], [cx, cy - 0.72 * r]];
    K.line(cone, T, { close: true, w: 2.8 }); K.fill(cone, C, T);
    K.detail([[cx - 0.34 * r, cy - 1.22 * r], [cx + 0.4 * r, cy - 1.1 * r]], T, { w: 1.6 }); K.detail([[cx - 0.14 * r, cy - 1.62 * r], [cx + 0.26 * r, cy - 1.55 * r]], T, { w: 1.6 });
    const pom = ring(tip[0], tip[1] + 0.02 * r, 0.17 * r, 0.15 * r, 8); K.line(pom, T, { smooth: true, close: true, w: 2 }); K.fill(catmull(pom, true), 'yellow', T);
    occ(cx - 0.56 * r, cy - 1.9 * r, cx + 0.58 * r, cy - 0.74 * r);
  } else if (hat === 'laurel') {
    for (const s of [-1, 1]) {
      const a0 = s < 0 ? 168 : 12, a1 = s < 0 ? 262 : -82, R = 1.08 * r, stem = arc(cx, cy + 0.04 * r, R, R * 0.98, a0 * D, a1 * D, 8);
      K.detail(stem, T, { smooth: true, w: 1.8 });
      for (let i = 0; i < 5; i++) {
        const a = (a0 + ((a1 - a0) * (i + 0.6)) / 5.4 + rng.r(-3, 3)) * D, base = [cx + Math.cos(a) * R, cy + 0.04 * r + Math.sin(a) * R * 0.98];
        const tang = [-Math.sin(a) * Math.sign(a1 - a0), Math.cos(a) * Math.sign(a1 - a0)], out = [Math.cos(a), Math.sin(a)], side = i % 2 ? 0.55 : -0.25, L = 0.4 * r;
        const dir = unit([0, 0], [tang[0] + out[0] * side, tang[1] + out[1] * side]), nrm = [-dir[1], dir[0]];
        const tipP = [base[0] + dir[0] * L, base[1] + dir[1] * L], mid = [base[0] + dir[0] * L * 0.5, base[1] + dir[1] * L * 0.5];
        const leaf = [base, [mid[0] + nrm[0] * 0.16 * r, mid[1] + nrm[1] * 0.16 * r], tipP, [mid[0] - nrm[0] * 0.16 * r, mid[1] - nrm[1] * 0.16 * r]];
        K.detail(leaf, T, { smooth: true, close: true, w: 1.6 }); K.fill(catmull(leaf, true), C, T);
      }
    }
  }
}

// ---------- props (local coords: grip at 0,0, up = -y, forward = +x) ----------
function propLocal(name, two, dir) {
  const L = [], F = [], occ = []; let slot = null, hands = null;
  const ln = (pts, o = {}) => L.push({ pts, role: 'line', w: 2.8, ...o }), dt = (pts, o = {}) => L.push({ pts, role: 'detail', w: 1.8, ...o });
  if (name === 'phone') {
    const b = rrect(-3.4, -12, 6.8, 13, 1.5), s = rrect(-2.3, -10.4, 4.6, 8.4, 0.6);
    ln(b, { close: true }); dt(s, { close: true }); F.push({ pts: s, color: 'sky' }); occ.push([-3.4, -12, 3.4, 1]);
    hands = [[-4.4, -2], [4.4, -2]];
  } else if (name === 'book') {
    const b = rrect(-6.5, -17, 13, 17.5, 1); ln(b, { close: true }); dt([[-4.3, -16.7], [-4.3, 0.2]]); dt([[4.9, -15.6], [4.9, -0.9]], { w: 1.4 });
    F.push({ pts: [[-6.3, -16.8], [-4.3, -16.8], [-4.3, 0.3], [-6.3, 0.3]], color: 'red' }); occ.push([-6.5, -17, 6.5, 0.5]);
    slot = [-3.2, -15.2, 7.4, 13.8]; hands = [[-6.6, -3.6], [6.6, -3.6]];
  } else if (name === 'sign') {
    if (two) { const b = rrect(-16, -18.5, 32, 20, 1.2); ln(b, { close: true }); ln([[0, 1.6], [0, 13]], { w: 2.6 }); occ.push([-16, -18.5, 16, 1.5], [-1.2, 1.5, 1.2, 13]); slot = [-14.2, -16.8, 28.4, 16.6]; hands = [[-15.4, -1.8], [15.4, -1.8]]; }
    else { ln([[0, 5], [0, -15]], { w: 2.6 }); const b = rrect(-8, -31.5, 25, 16.5, 1.2); ln(b, { close: true }); occ.push([-8, -31.5, 17, -15], [-1.2, -15, 1.2, 5]); slot = [-6.3, -29.8, 21.6, 13]; }
  } else if (name === 'cake') {
    const plate = ring(0, -1.6, 10, 1.7, 10, Math.PI);
    const body = [[-7.5, -2.6], [-7.5, -9.8], ...catmull([[-7.5, -9.8], [-5, -10.8], [-2.5, -9.8], [0, -10.8], [2.5, -9.8], [5, -10.8], [7.5, -9.8]]), [7.5, -2.6]];
    ln(plate, { smooth: true, close: true, w: 2.4 }); ln(body, { close: true }); dt([[-7.5, -7], [-5, -6], [-2.5, -7.4], [0, -6], [2.5, -7.4], [5, -6], [7.5, -7]], { smooth: true });
    const candle = [[-0.9, -10.6], [-0.9, -16.4], [0.9, -16.4], [0.9, -10.6]]; ln(candle, { w: 1.8 });
    const flame = [[0, -21.6], [1.4, -18.6], [0, -17.2], [-1.4, -18.6]]; dt(flame, { smooth: true, close: true, w: 1.6 });
    F.push({ pts: body, color: 'pink' }, { pts: catmull(flame, true), color: 'yellow' }, { pts: candle, color: 'sky' }); occ.push([-7.5, -10.4, 7.5, -0.2], [-10, -2.8, 10, -0.4]);
    hands = [[-10.6, 0.2], [10.6, 0.2]];
  } else if (name === 'pointer') {
    const d = two ? unit([0, 0], [1, -0.38]) : dir, a = two ? [-d[0] * 12, -d[1] * 12] : [d[0] * 1.5, d[1] * 1.5], b = two ? [d[0] * 22, d[1] * 22] : [d[0] * 26, d[1] * 26];
    ln([a, b], { w: 2.4 }); L.push({ pts: [[b[0] + d[0] * 0.8, b[1] + d[1] * 0.8]], role: 'dot', w: 1.4, color: 'red' });
    hands = [[-d[0] * 5, -d[1] * 5], [d[0] * 4, d[1] * 4]];
  } else if (name === 'coffee') {
    const x = two ? -3.2 : 0, cup = [[x - 1.2, -10], [x + 7.6, -10], [x + 6.6, 1], [x - 0.2, 1]], lid = rrect(x - 1.8, -12.2, 10, 2.2, 0.9);
    ln(cup, { close: true }); ln(lid, { close: true, w: 2.4 });
    const sl = [[x - 0.92, -7], [x + 7.33, -7], [x + 6.97, -3], [x - 0.56, -3]]; dt([sl[0], sl[1]], { w: 1.4 }); dt([sl[2], sl[3]], { w: 1.4 }); F.push({ pts: sl, color: 'brown' });
    dt([[x + 1.8, -13.6], [x + 0.8, -15.6], [x + 2.4, -17.6], [x + 1.4, -19.6]], { smooth: true, color: 'grey', w: 1.6 }); dt([[x + 5, -13.6], [x + 4, -15.6], [x + 5.6, -17.6], [x + 4.6, -19.6]], { smooth: true, color: 'grey', w: 1.6 });
    occ.push([x - 1.8, -12.2, x + 8.2, 1]); hands = [[-5.4, -3.4], [5.4, -3.4]];
  } else if (name === 'flag') {
    const z = two ? 9 : 0, sh = (pts) => pts.map((p) => [p[0] + z, p[1]]);
    ln(sh([[0, 5.5], [0, -31]]), { w: 2.6 }); L.push({ pts: sh([[0, -32.2]]), role: 'dot', w: 1.5 });
    const cloth = sh([...catmull([[0.6, -30.8], [5, -32.4], [10, -30], [16.5, -31.6]]), ...catmull([[16.5, -19.6], [10, -18], [5, -20.4], [0.6, -18.8]])]);
    ln(cloth, { close: true, w: 2.4 }); F.push({ pts: cloth, color: 'red' }); occ.push([z + 0.6, -32, z + 16.5, -18.6]);
    hands = [[z, -1.5], [z, 4]];
  } else if (name === 'scroll') {
    if (two) {
      const l = rrect(-13.4, -13, 3.6, 21, 1.6), rr = rrect(9.8, -13, 3.6, 21, 1.6);
      ln(l, { close: true, w: 2.4 }); ln(rr, { close: true, w: 2.4 }); ln([[-9.8, -11.4], [0, -12], [9.8, -11.4]], { smooth: true, w: 2.4 }); ln([[-9.8, 6.4], [0, 7], [9.8, 6.4]], { smooth: true, w: 2.4 });
      F.push({ pts: l, color: 'brown' }, { pts: rr, color: 'brown' }); occ.push([-13.4, -13, 13.4, 8]); slot = [-8.3, -10, 16.6, 15]; hands = [[-11.6, -1.5], [11.6, -1.5]];
    } else {
      const t = rrect(-1.5, -1.8, 19, 3.6, 1.6), b = rrect(-0.8, 19.2, 18.4, 3.6, 1.6);
      ln(t, { close: true, w: 2.4 }); ln([[1, 1.8], [1.5, 10], [0.9, 19.2]], { smooth: true, w: 2.4 }); ln([[16.2, 1.8], [16.7, 10], [16.1, 19.2]], { smooth: true, w: 2.4 }); ln(b, { close: true, w: 2.4 });
      F.push({ pts: t, color: 'brown' }, { pts: b, color: 'brown' }); occ.push([-1.5, -1.8, 17.6, 22.8]); slot = [2.6, 3.4, 12.4, 14.6];
    }
  } else if (name === 'calendar') {
    const x = two ? -9.5 : -2, pg = rrect(x, -21, 19, 21.5, 1.2);
    ln(pg, { close: true }); dt([[x, -15.5], [x + 19, -15.5]], { w: 2 });
    F.push({ pts: clipHalf(pg, (p) => p[1] + 15.5), color: 'red' });
    for (const s of [5, 14]) dt(ring(x + s, -21, 1.2, 1.4, 8), { smooth: true, close: true, w: 1.6 });
    occ.push([x, -21, x + 19, 0.5]); slot = [x + 1.5, -14, 16, 12.5]; hands = [[-9.9, -3.2], [9.9, -3.2]];
  }
  return { L, F, occ, slot, hands };
}

// ---------- poses (facing right) ----------
const HANG = [[[38, 52], [36.6, 63]], [[62, 52], [63.4, 63]]];
const POSE = {
  stand: { arms: HANG },
  wave: { arms: [HANG[0], [[68, 36], [70, 21]]], marks: 'wave', raised: 1 },
  point: { arms: [HANG[0], [[70.5, 39.5], [81, 39], 'P']] },
  cheer: { arms: [[[34.5, 29], [30.5, 16.5]], [[65.5, 29], [69.5, 16.5]]], legs: [[null, [42.6, 92.4]], [null, [57.4, 92.4]]], raised: 1 },
  think: { arms: [HANG[0], [[67, 50], [57.5, 31.8]]] },
  shrug: { arms: [[[35.5, 49], [28.5, 40.5], 'O'], [[64.5, 49], [71.5, 40.5], 'O']], head: [50, 23.5] },
  walk: { head: [51, 22.5], torso: { t: [51, 35.5], b: [50, 67] }, arms: [[[41, 52], [36.5, 61]], [[61, 52.5], [66.5, 60.5]]], legs: [[[46.5, 80], [40.5, 92.4]], [[56.5, 80], [60.5, 92.4]]] },
  run: { head: [57.5, 24.5], torso: { t: [55.5, 37.5], b: [49.5, 66.5] }, arms: [[[39, 46], [36.5, 56]], [[68.5, 51.5], [75.5, 44]]], legs: [[[43.5, 79.5], [33.5, 92.4]], [[65, 73.5], [61.5, 86.5]]], marks: 'speed' },
  sit: { head: [48.5, 25.5], torso: { t: [48.5, 38.5], b: [47.5, 69] }, arms: [[[39.5, 55], [39, 65.5]], [[57.5, 56.5], [63.5, 65.5]]], legs: [[[50.5, 68], [62.5, 69], [63, 92.4]], [[54.5, 68.5], [67, 69.5], [67.5, 92.4]]], stool: true },
  present: { head: [49.5, 22.5], arms: [HANG[0], [[67.5, 48.5], [78, 44], 'O']] },
  hold: { arms: null },
};
const CARRY = { stand: [[62.5, 54], [68.5, 52.5]], walk: [[61.5, 54.5], [67.5, 53]], sit: [[58, 56.5], [64.5, 56]] };
const HOLD_Y = { phone: 51, book: 52.5, sign: 53.5, cake: 51.5, pointer: 52, coffee: 50.5, flag: 51, scroll: 50.5, calendar: 53 };
const SMALL = { phone: 1, coffee: 1, pointer: 1 };

// full layout: every point the figure needs, facing right, no rng
function layout(o = {}) {
  const pose = POSES.includes(o.pose) ? o.pose : 'stand', holding = HOLDING.includes(o.holding) ? o.holding : null;
  const P = POSE[pose], head = [...(P.head || [50, 22.5]), 10.5], tor = P.torso || { t: [50, 35.5], b: [50, 67] };
  const wt = 19, wb = 24, Lt = dist(tor.t, tor.b), u = unit(tor.t, tor.b), nr = [-u[1], u[0]], right = nr[0] >= 0 ? nr : [-nr[0], -nr[1]];
  const tp = (s, k) => { const w = lerp(wt, wb, s) + 2.2 * Math.sin(Math.PI * s); return [tor.t[0] + u[0] * Lt * s + right[0] * k * w / 2, tor.t[1] + u[1] * Lt * s + right[1] * k * w / 2]; };
  const stick = o.body === 'stick' && !o.robe;
  const shoulder = (i) => (stick ? tp(0.14, 0) : tp(0.1, i ? 0.9 : -0.9));
  let arms = P.arms ? P.arms.map((a) => ({ el: a[0], hand: a[1], kind: a[2] || 'R' })) : null;
  let act = 1, prop = null;
  if (pose === 'hold') {
    const g = holding ? propLocal(holding, true, null) : { hands: [[-7, -1.5], [7, -1.5]] };
    const anc = [51.5, holding ? HOLD_Y[holding] : 51], hs = g.hands.map((h) => [anc[0] + h[0], anc[1] + h[1]]);
    hs.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    arms = [{ el: [Math.min(40, hs[0][0] - 2.5), Math.max(hs[0][1] + 3, 51)], hand: hs[0], kind: 'R' }, { el: [Math.max(61, hs[1][0] + 2.5), Math.max(hs[1][1] + 3, 51)], hand: hs[1], kind: 'R' }];
    if (holding) prop = { g, origin: anc, s: 1 };
  } else if (holding) {
    if (CARRY[pose]) arms[1] = { el: CARRY[pose][0], hand: CARRY[pose][1], kind: 'R' };
    if (pose === 'think' && !SMALL[holding]) act = 0;
    const arm = arms[act], dir = pose === 'point' ? unit(arm.el, arm.hand) : unit([0, 0], [0.82, -0.57]);
    if (holding !== 'pointer' && arm.kind === 'P') arm.kind = 'R';
    const g = propLocal(holding, false, dir), pts = [...g.L.flatMap((q) => q.pts), ...g.F.flatMap((q) => q.pts)], [lx0, ly0, lx1, ly1] = bboxOf(pts);
    if (P.raised && arm.hand[1] + ly0 < 2) { const ny = Math.min(46, 2 - ly0), sh = shoulder(act); arm.hand = [arm.hand[0], ny]; arm.el = [lerp(sh[0], arm.hand[0], 0.5) + (act ? 6 : -6), lerp(sh[1], ny, 0.5) + 2]; }
    const origin = [arm.hand[0], arm.hand[1] - (arm.kind === 'O' ? 2.4 : 0)];
    let s = 1; const lim = (room, ext) => { if (ext > 1e-6) s = Math.min(s, room / ext); };
    lim(origin[0] - 0.5, -lx0); lim(99.5 - origin[0], lx1); lim(origin[1] - 0.5, -ly0); lim(99.5 - origin[1], ly1);
    prop = { g, origin, s: clamp(s, 0.35, 1) };
  }
  if (holding && prop) {
    const m = (p) => [prop.origin[0] + p[0] * prop.s, prop.origin[1] + p[1] * prop.s];
    prop.map = m;
    prop.slot = prop.g.slot ? (() => { const a = m([prop.g.slot[0], prop.g.slot[1]]); return [a[0], a[1], prop.g.slot[2] * prop.s, prop.g.slot[3] * prop.s]; })() : null;
    prop.occ = prop.g.occ.map(([x0, y0, x1, y1]) => { const a = m([x0, y0]), b = m([x1, y1]); return [a[0], a[1], b[0], b[1]]; });
  }
  const hand = pose === 'hold' ? [(arms[0].hand[0] + arms[1].hand[0]) / 2, (arms[0].hand[1] + arms[1].hand[1]) / 2] : arms[act].hand;
  return { pose, holding, P, head, tor, tp, u, right, Lt, stick, shoulder, arms, act, prop, hand };
}

// ---------- the figure ----------
export function person(o = {}) {
  const Lo = layout(o), { pose, holding, P, head, tor, tp, stick, shoulder, arms, prop } = Lo;
  const rng = o.rng || RNG('person', pose, o.face, o.hair, o.hat, holding);
  const K = Kit(), shirt = o.shirt || 'blue', pants = o.pants || 'ink', robe = !!o.robe, wideHead = head[2];
  headParts(K, o, head[0], head[1], wideHead, 1, rng);
  // body outline
  let bodyPoly = null;
  if (robe) {
    let ctrl;
    if (pose === 'sit') {
      const kx = 67;
      ctrl = [tp(0, -0.5), tp(0, 0.5), tp(0.1, 0.94), tp(0.55, 1.04), [kx - 1, 65.5], [kx + 3.4, 69.5], [kx + 3.2, 88.5], [kx + 1.5, 90.2], [kx - 9, 90.2], [kx - 9.2, 74.8], [tor.b[0] - 6, 74], [tor.b[0] - 12, 70], tp(0.5, -1.02), tp(0.1, -0.94)];
    } else {
      const hy = pose === 'run' ? 82 : 88.5, hx = tor.b[0] + (tor.b[0] - tor.t[0]) * 0.45, w = 16.5;
      ctrl = [tp(0, -0.5), tp(0, 0.5), tp(0.1, 0.94), tp(0.55, 1.06), [hx + w - 0.6, hy - 5], [hx + w, hy], [hx + 6, hy + 0.9], [hx - 6, hy + 0.9], [hx - w, hy], [hx - w + 0.6, hy - 5], tp(0.55, -1.06), tp(0.1, -0.94)];
    }
    K.line(ctrl, 'body', { smooth: true, close: true });
    bodyPoly = catmull(ctrl, true);
    K.detail([tp(0.04, 0.6), tp(0.4, 0.15), tp(0.9, -0.8)], 'body', { smooth: true, w: 2 });
  } else if (stick) {
    K.line([[head[0], head[1] + head[2] + 0.4], tor.b], 'body');
  } else {
    const ctrl = [tp(0, -0.5), tp(0, 0.5), tp(0.1, 0.94), tp(0.5, 1.0), tp(0.88, 0.96), tp(1, 0.55), tp(1, -0.55), tp(0.88, -0.96), tp(0.5, -1.0), tp(0.1, -0.94)];
    K.line(ctrl, 'body', { smooth: true, close: true });
    bodyPoly = catmull(ctrl, true);
  }
  // arms + hands
  const HR = 2.5;
  arms.forEach((a, i) => {
    const sh = shoulder(i), d = unit(a.el, a.hand), end = [a.hand[0] - d[0] * HR, a.hand[1] - d[1] * HR];
    K.line([sh, a.el, end], 'body', { smooth: true });
    const [hx, hy] = a.hand;
    if (a.kind === 'O') K.line([[hx - 1.4, hy - 3.2], [hx - 3.1, hy - 0.6], [hx - 1.6, hy + 1.6], [hx + 1.8, hy + 1.7], [hx + 4.4, hy - 0.2], [hx + 4.8, hy - 1.4]].map((p) => (i ? p : [2 * hx - p[0], p[1]])), 'hand', { smooth: true, w: 2.4 });
    else { K.line(ring(hx, hy, HR, HR, 8), 'hand', { smooth: true, close: true, w: 2.4 }); if (a.kind === 'P') K.line([[hx + d[0] * 2.2, hy + d[1] * 2.2], [hx + d[0] * 6.4, hy + d[1] * 6.4]], 'hand', { w: 2.4 }); }
  });
  // legs + feet
  const legDefs = P.legs || [[null, [45.2, 92.4]], [null, [54.8, 92.4]]];
  const legPolys = [];
  legDefs.forEach((L, i) => {
    const hip = L.length === 3 ? L[0] : stick ? tor.b : tp(0.97, i ? 0.42 : -0.42), knee = L.length === 3 ? L[1] : L[0], foot = L.length === 3 ? L[2] : L[1];
    const pts = knee ? [hip, knee, foot] : [hip, foot];
    K.line(pts, 'leg', { smooth: !!knee });
    K.line(ring(foot[0] + 1.9, foot[1] + 1.4, 3.7, 1.9, 10, Math.PI), 'leg', { smooth: true, close: true, w: 2.8 });
    if (pants !== 'ink' && pants !== 'white' && !robe) {
      const c = densify(knee ? catmull(pts) : pts, 1.2), l = [], r = [];
      c.forEach((p, j) => { const a = c[Math.max(0, j - 1)], b = c[Math.min(c.length - 1, j + 1)], d = unit(a, b), w = lerp(5, 4.2, j / (c.length - 1)); l.push([p[0] - d[1] * w, p[1] + d[0] * w]); r.push([p[0] + d[1] * w, p[1] - d[0] * w]); });
      legPolys.push([...l, ...r.reverse()]);
    }
  });
  // stool + motion marks
  if (P.stool) {
    const seat = rrect(33, 70.5, 26, 4, 1.5);
    K.line(seat, 'stool', { close: true, w: 2.8 }); K.line([[36.5, 74.5], [35, 95]], 'stool', { w: 2.8 }); K.line([[55.5, 74.5], [57, 95]], 'stool', { w: 2.8 }); K.detail([[35.7, 86], [56.3, 86]], 'stool');
    K.fill(seat, 'brown', 'stool');
  }
  if (P.marks === 'wave' && !holding) { const [hx, hy] = arms[1].hand; K.detail(arc(hx, hy, 6.2, 6.2, -50 * D, 30 * D, 5), 'mark', { smooth: true }); K.detail(arc(hx, hy, 6.2, 6.2, 150 * D, 230 * D, 5), 'mark', { smooth: true }); }
  if (P.marks === 'speed') for (const [x0, x1, y] of [[18, 29, 45], [12, 26, 54], [18, 29, 63]]) K.detail([[x0, y], [x1, y]], 'mark');
  // body fills
  if (bodyPoly) { if (shirt !== 'white') K.fill(bodyPoly, shirt, 'body'); else { const [x0] = bboxOf(bodyPoly); K.shade(clipHalf(bodyPoly, (p) => p[0] - (x0 + 4.5)), 'body'); } }
  legPolys.forEach((q) => K.fill(q, pants, 'leg'));
  // robe hides the legs above the hem
  let prims = K.out;
  if (robe && bodyPoly) { const oc = [{ poly: bodyPoly }]; prims = prims.flatMap((q) => (q.tag === 'leg' && q.role !== 'fill' ? cutLine(q, oc) : [q])); }
  // hats hide the hair they sit on
  const hatOcc = prims.filter((q) => q.tag === 'occ').map((q) => ({ rect: q.rect }));
  prims = prims.filter((q) => q.tag !== 'occ');
  if (hatOcc.length) prims = prims.flatMap((q) => (q.tag !== 'hair' ? [q] : q.role === 'fill' ? hatOcc.reduce((acc, oc) => acc.flatMap((f) => minusRect(f.pts, oc.rect).map((pts) => ({ ...f, pts }))), [q]) : cutLine(q, hatOcc)));
  // held prop: in front of the body, behind the hands
  if (prop) {
    const m = prop.map, occ = prop.occ.map((rect) => ({ rect }));
    prims = prims.flatMap((q) => {
      if (q.tag === 'hand') return [q];
      if (q.role === 'fill' || q.role === 'shade') return prop.occ.reduce((acc, rc) => acc.flatMap((f) => minusRect(f.pts, rc).map((pts) => ({ ...f, pts }))), [q]);
      return cutLine(q, occ);
    });
    const handOcc = arms.map((a) => ({ c: a.hand, r: 2.9 }));
    const pl = prop.g.L.map((q) => ({ ...q, pts: q.pts.map(m), w: q.role === 'dot' ? q.w * prop.s : q.w, tag: 'prop' }));
    prims.push(...pl.flatMap((q) => cutLine(q, handOcc)));
    prims.push(...prop.g.F.map((f) => ({ pts: f.pts.map(m), role: 'fill', color: f.color === 'red' && o.propColor ? o.propColor : f.color, tag: 'prop' })));
  }
  return finish(prims, o.facing === -1);
}

function finish(prims, flip) {
  const lines = [], fills = [], shades = [];
  for (const q of prims) {
    const pts = q.pts.map((p) => [flip ? 100 - p[0] : p[0], p[1]]);
    if (q.role !== 'dot' && pts.length < 2) continue;
    const out = { pts, role: q.role };
    if (q.color) out.color = q.color; if (q.w != null) out.w = q.w; if (q.close) out.close = true; if (q.smooth) out.smooth = true;
    (q.role === 'fill' ? fills : q.role === 'shade' ? shades : lines).push(out);
  }
  return [...lines, ...fills, ...shades];
}

// a big head only, fitted into ~15..85 of the box
export function face(o = {}) {
  const rng = o.rng || RNG('face', o.face, o.hair, o.hat);
  const fwd = o.facing === 1 || o.facing === -1 ? 0.6 : 0;
  const probe = Kit(); headParts(probe, o, 0, 0, 10, fwd, RNG('probe'));
  const [x0, y0, x1, y1] = bboxOf(probe.out.filter((q) => q.tag !== 'occ').flatMap((q) => dense(q)));
  const s = Math.min(70 / (x1 - x0), 70 / (y1 - y0)), r = 10 * s, cx = 50 - ((x0 + x1) / 2) * s, cy = 50 - ((y0 + y1) / 2) * s;
  const K = Kit(); headParts(K, o, cx, cy, r, fwd, rng);
  let prims = K.out;
  const hatOcc = prims.filter((q) => q.tag === 'occ').map((q) => ({ rect: q.rect }));
  prims = prims.filter((q) => q.tag !== 'occ');
  if (hatOcc.length) prims = prims.flatMap((q) => (q.tag !== 'hair' ? [q] : q.role === 'fill' ? hatOcc.reduce((acc, oc) => acc.flatMap((f) => minusRect(f.pts, oc.rect).map((pts) => ({ ...f, pts }))), [q]) : cutLine(q, hatOcc)));
  return finish(prims, o.facing === -1);
}

const flipPt = (o, p) => (o.facing === -1 ? [100 - p[0], p[1]] : [p[0], p[1]]);
// the hand that points / holds / presents (for 'hold': the point between both hands)
export function handAt(o = {}) { return flipPt(o, layout(o).hand); }
export function headAt(o = {}) { const h = layout(o).head; return [...flipPt(o, h), h[2]]; }
// the blank label area of a held sign / scroll / calendar / book, else null
export function propSlot(o = {}) {
  const s = layout(o).prop?.slot; if (!s) return null;
  return o.facing === -1 ? [100 - s[0] - s[2], s[1], s[2], s[3]] : s.slice();
}
