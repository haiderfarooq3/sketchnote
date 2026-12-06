// sketchnote ink: hand-drawn strokes on paper. Every shape becomes a list of strokes (polylines in page units) that
// draw themselves over time; colour fills are marker zig-zags clipped to their shape; text is written left to right.
// Seeded wobble only: a frame depends on t alone (never Math.random or the clock).
import { clamp, lerp, noise1, hash, RNG } from './util.js';

export const PALETTES = {
  classic: { ink: '#23262b', red: '#e8553f', blue: '#2f74d0', green: '#2f9e6b', yellow: '#ffd23f', orange: '#f5962a', purple: '#8a5cd6', pink: '#ef7fae', brown: '#9a6b43', sky: '#8cc8f0', grey: '#a9b0b8', white: '#ffffff', paper: '#fbfaf5', grid: '#c9dcec', margin: '#f0a3a3', desk: '#30343b', tape: '#f4ecd2' },
  pastel: { ink: '#2b2d33', red: '#f07c6c', blue: '#6c9de0', green: '#62b98f', yellow: '#ffe07a', orange: '#f8b26a', purple: '#a98be3', pink: '#f4a3c4', brown: '#b48a64', sky: '#a8d8f5', grey: '#bfc5cc', white: '#ffffff', paper: '#fdfbf6', grid: '#d5e5f1', margin: '#f4b8b8', desk: '#3a3f47', tape: '#f6efda' },
  mono: { ink: '#1f2226', red: '#e8553f', blue: '#1f2226', green: '#1f2226', yellow: '#ffd23f', orange: '#e8553f', purple: '#1f2226', pink: '#e8553f', brown: '#5b5f66', sky: '#c4c9cf', grey: '#b3b8bf', white: '#ffffff', paper: '#fbfaf5', grid: '#d4dbe2', margin: '#e9b0b0', desk: '#2a2d32', tape: '#f1ead6' },
};
export const TOOLS = { liner: { alpha: 1, comp: 'source-over' }, marker: { alpha: 0.86, comp: 'multiply' }, highlighter: { alpha: 0.55, comp: 'multiply' } };

// ---------- geometry ----------
export function catmull(pts, closed = false, seg = 8) {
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
export function pathLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
export function resample(pts, step) {
  if (pts.length < 2) return pts.slice();
  const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 1e-9) continue;
    let s = step - carry;
    while (s <= d) { const k = s / d; out.push([lerp(a[0], b[0], k), lerp(a[1], b[1], k)]); s += step; }
    carry = d - (s - step);
  }
  const last = pts[pts.length - 1], q = out[out.length - 1];
  if (Math.hypot(last[0] - q[0], last[1] - q[1]) > step * 0.2) out.push([last[0], last[1]]); else out[out.length - 1] = [last[0], last[1]];
  return out;
}
// perpendicular low-frequency wobble (a hand is never a ruler); amp and period in page units
export function wobble(pts, amp, period, seed) {
  if (amp <= 0 || pts.length < 3) return pts;
  const out = []; let s = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const o = amp * (noise1(s / period, seed) * 0.8 + noise1(s / (period * 0.37), seed + 7) * 0.2);
    out.push([pts[i][0] + nx * o, pts[i][1] + ny * o]);
  }
  return out;
}
export function bbox(pts) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return [x0, y0, x1, y1]; }
export const ellipsePts = (cx, cy, rx, ry, n = 40, a0 = 0, a1 = Math.PI * 2) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
export function rectPts(x, y, w, h, r = 0) {
  if (r <= 0) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  r = Math.min(r, w / 2, h / 2); const out = [];
  const arc = (cx, cy, a0) => { for (let i = 0; i <= 5; i++) { const a = a0 + (Math.PI / 2) * (i / 5); out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI); out.push([out[0][0], out[0][1]]);
  return out;
}

// ---------- strokes ----------
// a stroke = one pen movement: dense points (page units) + cumulative length, drawn up to a fraction k
export function stroke(pts, o = {}) {
  let P = o.smooth ? catmull(pts, !!o.closed, 10) : pts.map((p) => [p[0], p[1]]);
  if (o.closed && !o.smooth && P.length > 2) { const a = P[0], b = P[P.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) P.push([a[0], a[1]]); }
  const step = o.step ?? Math.max(0.35, (o.w ?? 1) * 0.45);
  P = resample(P, step);
  // a hand closes a loop a little past where it started
  if (o.closed && o.overshoot !== false && P.length > 6) { const n = Math.max(2, Math.round(P.length * (o.overshoot ?? 0.05))); for (let i = 1; i <= n; i++) P.push([P[i][0], P[i][1]]); }
  const seed = o.seed ?? 1;
  P = wobble(P, o.wob ?? 0.3, o.period ?? 22, seed);
  const cum = new Float32Array(P.length); for (let i = 1; i < P.length; i++) cum[i] = cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  return { type: 'stroke', pts: P, cum, len: cum[P.length - 1] || 0.0001, w: o.w ?? 1, color: o.color || '#23262b', tool: o.tool || 'liner', alpha: o.alpha, bb: bbox(P) };
}
// point at fraction k of a stroke (for the pen tip)
export function strokeAt(s, k) {
  const target = clamp(k) * s.len, c = s.cum; let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] < target) lo = m; else hi = m; }
  const seg = c[hi] - c[lo] || 1, f = clamp((target - c[lo]) / seg);
  return [lerp(s.pts[lo][0], s.pts[hi][0], f), lerp(s.pts[lo][1], s.pts[hi][1], f)];
}
export function drawStroke(x, s, k, palette) {
  if (k <= 0) return;
  const T = TOOLS[s.tool] || TOOLS.liner, target = clamp(k) * s.len, c = s.cum, P = s.pts;
  x.globalCompositeOperation = T.comp; x.globalAlpha = s.alpha ?? T.alpha;
  x.strokeStyle = s.color; x.lineWidth = s.w; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(P[0][0], P[0][1]);
  let i = 1; for (; i < P.length && c[i] <= target; i++) x.lineTo(P[i][0], P[i][1]);
  if (i < P.length && k < 1) { const f = (target - c[i - 1]) / Math.max(1e-6, c[i] - c[i - 1]); x.lineTo(lerp(P[i - 1][0], P[i][0], f), lerp(P[i - 1][1], P[i][1], f)); }
  if (P.length === 1 || s.len < 0.01) x.lineTo(P[0][0] + 0.01, P[0][1]);
  x.stroke();
}
// marker colouring: a zig-zag that sweeps the shape, clipped to it (closed polygon, page units)
export function fill(poly, o = {}) {
  const ang = ((o.angle ?? -32) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang), gap = o.gap ?? 1.6;
  const rot = (p) => [p[0] * ca + p[1] * sa, -p[0] * sa + p[1] * ca], unrot = (p) => [p[0] * ca - p[1] * sa, p[0] * sa + p[1] * ca];
  const R = poly.map(rot), [x0, y0, x1, y1] = bbox(R), pad = gap;
  const zig = []; let dir = 1;
  for (let y = y0 + gap * 0.5, i = 0; y <= y1 + 0.01; y += gap, i++) { const a = [dir > 0 ? x0 - pad : x1 + pad, y], b = [dir > 0 ? x1 + pad : x0 - pad, y]; zig.push(unrot(a), unrot(b)); dir = -dir; }
  if (zig.length < 2) { const c = unrot([(x0 + x1) / 2, (y0 + y1) / 2]); zig.push(c, [c[0] + 0.01, c[1]]); }
  const s = stroke(zig, { w: gap * (o.cover ?? 1.75), color: o.color, tool: o.tool || 'marker', wob: o.wob ?? 0.25, period: 9, seed: o.seed, step: Math.max(0.6, gap * 0.8) });
  s.type = 'fill'; s.clip = poly; s.alpha = o.alpha; s.bb = bbox(poly);
  return s;
}
export function drawFill(x, f, k) {
  if (k <= 0) return;
  x.save(); x.beginPath(); x.moveTo(f.clip[0][0], f.clip[0][1]); for (let i = 1; i < f.clip.length; i++) x.lineTo(f.clip[i][0], f.clip[i][1]); x.closePath(); x.clip();
  drawStroke(x, f, k); x.restore();
}

// ---------- text ----------
export const FONTS = { hand: { fam: 'SNHand', weight: '700', cap: 0.56, adv: 0.42 }, marker: { fam: 'SNMarker', weight: '400', cap: 0.72, adv: 0.62 } };
export const fontCss = (font, px) => { const F = FONTS[font] || FONTS.hand; return `${F.weight} ${px}px ${F.fam}`; };
let MC = null;
export function measure(text, font, size) { if (!MC) MC = document.createElement('canvas').getContext('2d'); MC.font = fontCss(font, 100); return (MC.measureText(text).width / 100) * size; }
// wrap words into lines no wider than maxW (page units)
export function wrap(text, font, size, maxW) {
  const out = []; for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean); let cur = '';
    for (const w of words) { const next = cur ? `${cur} ${w}` : w; if (cur && maxW && measure(next, font, size) > maxW) { out.push(cur); cur = w; } else cur = next; }
    out.push(cur);
  }
  return out.map((s) => ({ s, w: measure(s, font, size) }));
}

export { clamp, lerp, hash, RNG };
