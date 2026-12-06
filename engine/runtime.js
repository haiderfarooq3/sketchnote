// sketchnote runtime: loads the piece (piece.json, voice.json, story.js), cuts it into shots on the voice lines and
// builds every shot's drawings up front on ONE notebook page (grid paper, marker colours). Drawings stay on the page
// once drawn, so the page fills up as the video goes; the camera glides from panel to panel and can pull back to the
// whole page at the end. A marker pen draws each stroke; captions sit on a strip of tape.
// Deterministic: a frame depends only on t. Exposes window.TIMELINE, renderFrame, textBoxes, renderAudioWav, captionsSrt.
import * as util from './kit/util.js';
import * as ink from './kit/ink.js';
import { buildChunks, makeHud, srtFromVoice, norm } from './kit/hud.js';

const { clamp, lerp, EASE, RNG } = util;
const QS = new URLSearchParams(location.search);
const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const PIECE = await get('/piece/piece.json');
let VOICE = null; try { VOICE = await get('/piece/voice.json'); } catch { VOICE = null; }
const FORMAT = QS.get('format') || (PIECE.formats || ['9:16'])[0];
const [W, H] = FORMAT === '16:9' ? [1920, 1080] : FORMAT === '1:1' ? [1080, 1080] : [1080, 1920];
const WIDE = W > H, FPS = PIECE.fps || 30;

// kits (doodles = icons, people = figures, audio = score + drawing sounds): a missing kit only disables its calls
const soft = async (p) => { try { return await import(p); } catch (e) { console.warn('kit', p, e.message); return null; } };
const DOODLES = await soft('./kit/doodles.js'), DOODLES2 = await soft('./kit/doodles-more.js'), PEOPLE = await soft('./kit/people.js'), AUDIO = await soft('./kit/audio.js');
const ICONS = { ...(DOODLES2?.ICONS || {}), ...(DOODLES?.ICONS || {}) }, ICON_META = { ...(DOODLES2?.ICON_META || {}), ...(DOODLES?.ICON_META || {}) };
const iconPrims = (name, o) => { const f = ICONS[name]; if (!f) { const k = String(name).toLowerCase(), close = Object.keys(ICONS).filter((n) => n.toLowerCase().includes(k.slice(0, 3)) || k.includes(n.toLowerCase().slice(0, 4))).slice(0, 6); throw new Error(`unknown icon "${name}"${close.length ? ` (close: ${close.join(', ')})` : ''}`); } return f(o); };

// fonts (bundled): Caveat (OFL) for handwriting, Permanent Marker (Apache 2.0) for titles and captions
for (const [fam, url, desc] of [['SNHand', '/engine/fonts/Caveat-Variable.ttf', { weight: '400 700' }], ['SNMarker', '/engine/fonts/PermanentMarker-Regular.ttf', {}]]) {
  try { const f = new FontFace(fam, `url(${url})`, desc); await f.load(); document.fonts.add(f); } catch (e) { console.warn('font', fam, e.message); }
}
await document.fonts.ready;
const PAL = { ...(ink.PALETTES[PIECE.palette || 'classic'] || ink.PALETTES.classic), ...(PIECE.colors || {}) };
const col = (c, o = {}) => { if (!c) return PAL.ink; if (c === 'accent') return col(o.accent || 'blue'); if (c === 'accent2') return col(o.accent2 || 'grey'); if (c[0] === '#' || c.startsWith('rgb')) return c; return PAL[c] || c; };

// timeline: one shot per voice line (cut a hair before the line starts), plus optional word splits
if (!VOICE) {
  let t = 0.35; const lines = [];
  const sc = await get('/piece/voice/script.json').catch(() => ({ lines: [] }));
  for (const L of sc.lines) { const words = L.text.split(/\s+/).filter(Boolean), d = words.length / 3.1; lines.push({ id: L.id, text: L.text, t0: t, t1: t + d, words: words.map((w, i) => ({ w, t0: t + (i * d) / words.length, t1: t + ((i + 1) * d) / words.length })) }); t += d + (L.after ?? 0.3); }
  VOICE = { duration: t + 0.8, lines, estimated: true };
}
const DURATION = PIECE.duration || VOICE.duration;
const FRAMES = Math.ceil(DURATION * FPS);
const SN = { scenes: {}, splits: [], util, ink, piece: PIECE, voice: VOICE, format: FORMAT, W, H, wide: WIDE, PAL, icons: Object.keys(ICONS).sort(), iconMeta: ICON_META, people: PEOPLE };
SN.split = (line, word, n = 1, key) => SN.splits.push({ line, word, n, key });
window.SN = SN;
await import('/piece/story.js');

const LEAD = PIECE.cutLead ?? 0.06;
const cuts = VOICE.lines.map((L, i) => ({ key: L.id, t: i === 0 ? 0 : Math.max(0, L.t0 - LEAD), line: L }));
for (const sp of SN.splits) {
  const L = VOICE.lines.find((l) => l.id === sp.line); if (!L) { console.warn('split: no line', sp.line); continue; }
  let seen = 0; const w = L.words.find((x) => norm(x.w) === norm(sp.word) && ++seen === sp.n);
  if (!w) { console.warn('split: word not found', sp.line, sp.word); continue; }
  cuts.push({ key: sp.key, t: Math.max(0, w.t0 - 0.05), line: L });
}
cuts.sort((a, b) => a.t - b.t);
const SHOTS = cuts.map((c, i) => ({ ...c, t0: c.t, t1: i + 1 < cuts.length ? cuts[i + 1].t : DURATION, index: i }));
const HUD = makeHud(W, H, PIECE, PAL, 'SNMarker');
const CHUNKS = buildChunks(VOICE, { maxChars: PIECE.captions?.maxChars ?? (WIDE ? 34 : 16), maxWords: PIECE.captions?.maxWords ?? (WIDE ? 7 : 4) });

// ---------- page layout: square panels (100 x 100 units) in snake order, gutters for the arrows between them ----------
const LAY = { cols: WIDE ? 4 : 3, gutter: 26, margin: WIDE ? 56 : 22, marginBottom: WIDE ? 40 : 96, titleH: 26, panel: 100, connectors: true, frames: 'none', ...(PIECE.layout || {}) };
// any layout value may be given per format: "cols": { "9:16": 3, "16:9": 5 }
for (const k of Object.keys(LAY)) if (LAY[k] && typeof LAY[k] === 'object' && !Array.isArray(LAY[k])) LAY[k] = LAY[k][FORMAT] ?? Object.values(LAY[k])[0];
const PANELS = new Map(); let slotNext = 0, rowsUsed = 1;
const slotCol = (i) => { const row = Math.floor(i / LAY.cols), c = i % LAY.cols; return row % 2 === 0 ? c : LAY.cols - 1 - c; };
function allocPanel(name, o = {}) {
  const span = o.span === 'full' ? LAY.cols : Math.max(1, Math.min(LAY.cols, o.span || 1));
  let i = slotNext; if ((i % LAY.cols) + span > LAY.cols) i = (Math.floor(i / LAY.cols) + 1) * LAY.cols;
  const row = Math.floor(i / LAY.cols), cols = []; for (let k = 0; k < span; k++) cols.push(slotCol(i + k));
  const c0 = Math.min(...cols); slotNext = i + span; rowsUsed = Math.max(rowsUsed, row + 1);
  const R = RNG('panel', name), P = LAY.panel, G = LAY.gutter, j = o.jitter ?? 2.4;
  const p = { name, index: PANELS.size, row, col: c0, span, w: span * P + (span - 1) * G, h: P, x: LAY.margin + c0 * (P + G) + R.r(-j, j), y: LAY.margin + LAY.titleH + row * (P + G) + R.r(-j, j), order: i };
  PANELS.set(name, p); return p;
}
let PAGE = { w: 100, h: 100 };
const pageSize = () => ({ w: LAY.margin * 2 + LAY.cols * LAY.panel + (LAY.cols - 1) * LAY.gutter, h: LAY.margin + LAY.marginBottom + LAY.titleH + rowsUsed * LAY.panel + (rowsUsed - 1) * LAY.gutter });

// the camera frames a panel inside the content window (above the captions; 9:16 keeps clear of the Shorts UI)
const WIN = WIDE ? { x: 0.1 * W, y: 0.055 * H, w: 0.8 * W, h: 0.74 * H } : { x: 0.07 * W, y: 0.15 * H, w: 0.86 * W, h: 0.5 * H };
const PAGEWIN = WIDE ? { x: 0.04 * W, y: 0.04 * H, w: 0.92 * W, h: 0.78 * H } : { x: 0.05 * W, y: 0.06 * H, w: 0.9 * W, h: 0.6 * H };
const fitView = (r, win = WIN, pad = 8) => ({ cx: r[0] + r[2] / 2, cy: r[1] + r[3] / 2, s: Math.min(win.w / (r[2] + 2 * pad), win.h / (r[3] + 2 * pad)), wx: win.x + win.w / 2, wy: win.y + win.h / 2 });
const CAM = []; // keys { t, dur, target: { panel } | { rect } | { page }, id, focus }
const GLIDE = PIECE.glide ?? 0.75;

// ---------- elements: everything drawn on the page (items = strokes, fills, text, solids), built for all shots now ----------
const ELS = [], PENS = [], SFX = [], ISSUES = [];
let EL_ID = 0, CUR_PANEL = null, CAM_ID = null;
const SPEED = PIECE.speed ?? 1;
function natDur(it) {
  if (it.kind === 'text') return clamp(it.chars * 0.042, 0.25, 2.6);
  if (it.kind === 'fill') return clamp(it.s.len / 1100, 0.1, 0.9);
  if (it.kind === 'solid') return 0.001;
  return clamp(it.s.len / 150, 0.05, 1.3);
}
function schedule(S, el, o = {}) {
  const start = o.at != null ? S.tt(o.at) : S.cursor;
  const gap = 0.035, nat = el.items.reduce((a, it) => a + natDur(it), 0) + gap * Math.max(0, el.items.length - 1);
  // big drawings are drawn faster (a pen covers a big shape quicker): cap the natural time per kind unless dur/by is given
  const cap = o.maxDur ?? { icon: 1.4, person: 1.9, face: 1.3, bars: 2.4 }[el.kind] ?? 2.2;
  let total = o.dur ?? (o.by != null ? Math.max(0.15, S.tt(o.by) - start) : Math.min(cap, nat) / (SPEED * (o.speed ?? 1)));
  const f = nat > 0 ? total / nat : 1;
  let t = S.t0 + start;
  for (const it of el.items) { const d = natDur(it) * f; it.t0 = t; it.t1 = t + d; t = it.t1 + gap * f; }
  el.t0 = S.t0 + start; el.t1 = el.items.length ? el.items[el.items.length - 1].t1 : el.t0;
  if (o.at == null || o.chain !== false) S.cursor = Math.max(S.cursor, el.t1 - S.t0 + (o.gap ?? 0.07));
  // bounding box (page units) for culling + the panel check
  let bb = [Infinity, Infinity, -Infinity, -Infinity];
  for (const it of el.items) { const b = it.kind === 'text' ? it.box : it.s?.bb || it.bb; if (!b) continue; bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[2]), Math.max(bb[3], b[3])]; }
  el.bb = bb; el.cx = (bb[0] + bb[2]) / 2; el.cy = (bb[1] + bb[3]) / 2;
  const p = el.panelRef;
  if (p && !o.free && isFinite(bb[0])) { const tol = o.tol ?? 4; if (bb[0] < p.x - tol || bb[1] < p.y - tol || bb[2] > p.x + p.w + tol || bb[3] > p.y + p.h + tol) ISSUES.push(`${S.key}: ${el.kind} "${el.name}" leaves panel "${p.name}" (local box ${(bb[0] - p.x).toFixed(0)},${(bb[1] - p.y).toFixed(0)} to ${(bb[2] - p.x).toFixed(0)},${(bb[3] - p.y).toFixed(0)})`); }
  for (const it of el.items) if (it.kind !== 'solid') PENS.push({ it, el });
  if (o.sound !== false && el.items.length) SFX.push({ type: 'tap', t: el.t0, gain: 0.8 });
  return handle(S, el);
}
function handle(S, el) {
  const p = el.panelRef || { x: 0, y: 0 };
  const box = isFinite(el.bb[0]) ? [el.bb[0] - p.x, el.bb[1] - p.y, el.bb[2] - el.bb[0], el.bb[3] - el.bb[1]] : [0, 0, 0, 0];
  return { el, id: el.id, box, x: box[0] + box[2] / 2, y: box[1] + box[3] / 2, start: el.t0 - S.t0, end: el.t1 - S.t0, t0: el.t0, t1: el.t1 };
}

// ---------- shots ----------
function makeS(shot) {
  const S = { key: shot.key, t0: shot.t0, t1: shot.t1, dur: shot.t1 - shot.t0, line: shot.line, index: shot.index, format: FORMAT, wide: WIDE, W, H, PAL, cursor: 0.12, camAt0: false };
  S.at = (word, n = 1) => { let seen = 0; const w = shot.line.words.find((x) => norm(x.w) === norm(word) && ++seen === n); if (!w) { ISSUES.push(`${shot.key}: S.at("${word}") not in line ${shot.line.id}`); return 0; } return Math.max(0, w.t0 - shot.t0); };
  S.word = S.at;
  S.tt = (v, d = 0) => (typeof v === 'string' ? S.at(v) : v ?? d);
  S.wait = (s) => { S.cursor += s; return S.cursor; };
  S.after = (h, gap = 0.05) => (h?.end ?? S.cursor) + gap;
  S.panel = (name = 'main', o = {}) => {
    let p = PANELS.get(name); const fresh = !p;
    if (!p) { p = allocPanel(name, o); p.firstShot = shot.index; }
    const prev = CUR_PANEL; CUR_PANEL = p; S.focus = p;
    if (shot.index > 0 && CAM_ID !== `panel:${name}`) S.cursor = Math.max(S.cursor, GLIDE + 0.05);
    if (fresh) {
      if (prev && LAY.connectors && o.connector !== false) connector(S, prev, p);
      const fr = o.frame ?? LAY.frames; if (fr && fr !== 'none') { S.rect(0, 0, p.w, p.h, { at: shot.index > 0 ? GLIDE * 0.6 : 0, color: o.frameColor || 'grey', w: 0.7, name: 'panel frame', chain: false, dur: 0.6, free: true, r: fr === 'round' ? 6 : 0 }); }
    }
    return p;
  };
  const panel = () => S.focus || CUR_PANEL || S.panel('main');
  const P = (x, y) => { const p = panel(); return [p.x + x, p.y + y]; };
  const PL = (pts) => pts.map((q) => P(q[0], q[1]));
  S.p = P;
  const R = (el) => RNG('el', el.id, PIECE.seed || 1);
  const newEl = (kind, name) => { const p = panel(); const el = { id: ++EL_ID, kind, name: name || kind, panel: p.name, panelRef: p, shot: shot.key, items: [], texts: [], anim: [] }; ELS.push(el); return el; };
  const addStroke = (el, pts, o = {}) => { const s = ink.stroke(PL(pts), { w: o.w ?? 0.9, color: col(o.color || 'ink', o), tool: o.tool || 'liner', smooth: o.smooth, closed: o.closed, wob: o.wob ?? 0.28 * (o.wobble ?? 1), period: o.period ?? 22, seed: R(el).i(1, 1e6), overshoot: o.overshoot, alpha: o.alpha }); el.items.push({ kind: 'stroke', s, color: s.color, tool: s.tool }); return s; };
  const addFill = (el, poly, o = {}) => { const tool = o.tool || 'marker'; const s = ink.fill(PL(poly), { color: col(o.color || 'yellow', o), gap: o.gap ?? 1.5, angle: o.angle ?? R(el).r(-40, -24), seed: R(el).i(1, 1e6), alpha: o.alpha, tool, cover: o.cover }); el.items.push({ kind: 'fill', s, color: s.color, tool }); return s; };
  const addText = (el, text, o = {}) => {
    const font = o.font || 'hand', size = o.size ?? 10, lineH = o.lineH ?? (font === 'marker' ? 1.05 : 1.0), lines = ink.wrap(text, font, size, o.maxW), align = o.align || 'center';
    const [ax, ay] = P(o.x ?? 50, o.y ?? 50), bh = lines.length * size * lineH, bw = Math.max(...lines.map((l) => l.w));
    const x0 = align === 'center' ? ax - bw / 2 : align === 'right' ? ax - bw : ax, cap = (ink.FONTS[font] || ink.FONTS.hand).cap;
    const box = [x0, ay - bh / 2 + size * (1 - cap) * 0.35, x0 + bw, ay + bh / 2 - size * (1 - cap) * 0.2];
    const it = { kind: 'text', lines, font, size, lineH, align, ax, ay, rot: ((o.rot ?? 0) * Math.PI) / 180, color: col(o.color || 'ink', o), chars: lines.reduce((a, l) => a + l.s.length, 0), box, text: String(text) };
    el.items.push(it); el.texts.push(it); return it;
  };
  S._el = { newEl, addStroke, addFill, addText, schedule: (el, o) => schedule(S, el, o) };

  // ----- text -----
  S.write = (text, o = {}) => { const el = newEl('text', o.name || String(text).slice(0, 40)); addText(el, text, o); if (o.underline) underlineItems(el, el.texts[0], o.underline === true ? 'ink' : o.underline, o.underKind || 'line'); return schedule(S, el, o); };
  S.title = (text, o = {}) => S.write(text, { font: 'marker', size: 12, ...o });
  // ----- lines and shapes (panel units: 0..100 across the panel, y down) -----
  S.line = (a, b, o = {}) => { const el = newEl('line', o.name); addStroke(el, [a, b], { w: 0.9, ...o }); return schedule(S, el, o); };
  S.path = (pts, o = {}) => { const el = newEl('path', o.name); addStroke(el, pts, { w: 0.9, ...o }); if (o.fill) addFill(el, pts, { color: o.fill, ...(o.fillOpts || {}) }); return schedule(S, el, o); };
  const curve = (a, b, bend, n = 24) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], c = [mx - dy * bend, my + dx * bend]; return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; }); };
  const head = (pts, len, w, at = 'end') => { const n = pts.length, [p, q] = at === 'end' ? [pts[n - 1], pts[Math.max(0, n - 4)]] : [pts[0], pts[Math.min(n - 1, 3)]]; const a = Math.atan2(p[1] - q[1], p[0] - q[0]), sp = 0.48; return [[[p[0] - Math.cos(a - sp) * len, p[1] - Math.sin(a - sp) * len], p], [p, [p[0] - Math.cos(a + sp) * len, p[1] - Math.sin(a + sp) * len]]]; };
  S.arrow = (a, b, o = {}) => {
    const el = newEl('arrow', o.name), w = o.w ?? 1, pts = curve(a, b, o.bend ?? 0.12), hl = o.headLen ?? Math.max(3.2, w * 4);
    addStroke(el, pts, { ...o, w, wob: o.wob ?? 0.35 });
    if ((o.head ?? 'end') !== 'none') { const hs = head(pts, hl, w, 'end'); addStroke(el, [hs[0][0], hs[0][1], hs[1][1]], { ...o, w, wob: 0.05 }); }
    if (o.head === 'both') { const hs = head(pts, hl, w, 'start'); addStroke(el, [hs[0][0], hs[0][1], hs[1][1]], { ...o, w, wob: 0.05 }); }
    return schedule(S, el, o);
  };
  S.rect = (x, y, w, h, o = {}) => {
    const el = newEl('rect', o.name), lw = o.w ?? 0.9, ov = o.over ?? 1.4;
    if (o.r) addStroke(el, ink.rectPts(x, y, w, h, o.r), { ...o, w: lw, closed: true });
    else { addStroke(el, [[x - ov * 0.4, y], [x + w + ov, y]], { ...o, w: lw }); addStroke(el, [[x + w, y - ov * 0.4], [x + w, y + h + ov]], { ...o, w: lw }); addStroke(el, [[x + w + ov * 0.4, y + h], [x - ov, y + h]], { ...o, w: lw }); addStroke(el, [[x, y + h + ov * 0.4], [x, y - ov]], { ...o, w: lw }); }
    if (o.fill) addFill(el, ink.rectPts(x + 0.3, y + 0.3, w - 0.6, h - 0.6, o.r || 0), { ...o, color: o.fill });
    if (o.shadow) addFill(el, [[x + w + 0.4, y + 2], [x + w + 2.2, y + 3], [x + w + 2.2, y + h + 2.2], [x + 2, y + h + 2.2], [x + 1.2, y + h + 0.4], [x + w + 0.4, y + h + 0.4]], { color: 'grey', alpha: 0.55, gap: 0.9 });
    return schedule(S, el, o);
  };
  S.ellipse = (cx, cy, rx, ry, o = {}) => {
    const el = newEl('ellipse', o.name), a0 = (o.start ?? -100) * Math.PI / 180;
    if (o.fill) { /* drawn after the outline */ }
    addStroke(el, ink.ellipsePts(cx, cy, rx, ry, 36, a0, a0 + Math.PI * 2), { w: 0.9, ...o, smooth: true, closed: true });
    if (o.fill) addFill(el, ink.ellipsePts(cx, cy, rx * 0.97, ry * 0.97, 30), { ...o, color: o.fill });
    return schedule(S, el, o);
  };
  S.circle = (cx, cy, r, o = {}) => S.ellipse(cx, cy, r, r, o);
  S.box = (text, o = {}) => {
    const w = o.w ?? 40, h = o.h ?? 18, x = (o.x ?? 50) - w / 2, y = (o.y ?? 50) - h / 2, el = newEl('box', o.name || String(text).slice(0, 40)), lw = o.lw ?? 0.9;
    if (o.r) addStroke(el, ink.rectPts(x, y, w, h, o.r), { ...o, w: lw, closed: true });
    else { const ov = 1.2; addStroke(el, [[x - ov * 0.4, y], [x + w + ov, y]], { ...o, w: lw }); addStroke(el, [[x + w, y - ov * 0.4], [x + w, y + h + ov]], { ...o, w: lw }); addStroke(el, [[x + w + ov * 0.4, y + h], [x - ov, y + h]], { ...o, w: lw }); addStroke(el, [[x, y + h + ov * 0.4], [x, y - ov]], { ...o, w: lw }); }
    if (o.fill) addFill(el, ink.rectPts(x + 0.3, y + 0.3, w - 0.6, h - 0.6, o.r || 0), { color: o.fill });
    if (o.shadow !== false) addFill(el, [[x + w + 0.4, y + 2], [x + w + 2, y + 2.8], [x + w + 2, y + h + 2], [x + 2.8, y + h + 2], [x + 2, y + h + 0.4], [x + w + 0.4, y + h + 0.4]], { color: 'grey', alpha: 0.55, gap: 0.9 });
    addText(el, text, { x: o.x ?? 50, y: (o.y ?? 50) + (o.textDy ?? 0), size: o.size ?? Math.min(10, h * 0.5), font: o.font, color: o.color, maxW: w - 4 });
    return schedule(S, el, o);
  };
  S.bubble = (text, o = {}) => {
    const w = o.w ?? 46, h = o.h ?? 24, cx = o.x ?? 50, cy = o.y ?? 40, tail = o.tail ?? [cx - w * 0.25, cy + h * 0.5 + 10], el = newEl('bubble', o.name || String(text).slice(0, 40));
    if (o.kind === 'thought') {
      const pts = []; const n = 9; for (let i = 0; i <= n * 6; i++) { const a = (i / (n * 6)) * Math.PI * 2 - Math.PI / 2, bump = 1 + 0.09 * Math.abs(Math.sin(a * n / 2)); pts.push([cx + Math.cos(a) * w * 0.5 * bump, cy + Math.sin(a) * h * 0.5 * bump]); }
      addStroke(el, pts, { ...o, w: o.lw ?? 0.85, closed: true, smooth: false });
      const d = [tail[0] - cx, tail[1] - cy], L = Math.hypot(...d), u = [d[0] / L, d[1] / L], e = h * 0.5 + 2;
      for (const [k, r] of [[e + 2.5, 2.2], [e + 7, 1.4]]) addStroke(el, ink.ellipsePts(cx + u[0] * k, cy + u[1] * k, r, r, 14), { w: 0.75, closed: true, smooth: true });
    } else {
      const x = cx - w / 2, y = cy - h / 2, r = Math.min(8, h * 0.45), base = ink.rectPts(x, y, w, h, r);
      // tail: cut the bottom edge near the tail's x and run out to the tail point
      const tx = clamp(tail[0], x + r + 3, x + w - r - 9), pts = [];
      for (const q of base) pts.push(q);
      addStroke(el, pts, { ...o, w: o.lw ?? 0.85, closed: true });
      addStroke(el, [[tx, y + h - 0.2], tail, [tx + 7, y + h - 0.2]], { ...o, w: o.lw ?? 0.85 });
      addFill(el, [[tx + 0.8, y + h - 0.8], tail, [tx + 6.2, y + h - 0.8]], { color: 'white', alpha: 1, tool: 'liner', gap: 0.6 });
    }
    if (o.fill) addFill(el, ink.ellipsePts(cx, cy, w * 0.47, h * 0.45, 28), { color: o.fill });
    addText(el, text, { x: cx, y: cy, size: o.size ?? 9, font: o.font, color: o.color, maxW: w - 6 });
    return schedule(S, el, o);
  };
  S.cloud = (x, y, w, h, o = {}) => { const el = newEl('cloud', o.name), cx = x + w / 2, cy = y + h / 2, pts = [], n = o.bumps ?? 8; for (let i = 0; i <= n * 8; i++) { const a = (i / (n * 8)) * Math.PI * 2, b = 1 + 0.1 * Math.abs(Math.sin((a * n) / 2)); pts.push([cx + Math.cos(a) * (w / 2) * b, cy + Math.sin(a) * (h / 2) * b]); } addStroke(el, pts, { w: 0.9, ...o, closed: true }); if (o.fill) addFill(el, ink.ellipsePts(cx, cy, w * 0.47, h * 0.45, 28), { color: o.fill }); return schedule(S, el, o); };
  S.banner = (text, o = {}) => {
    const w = o.w ?? 70, h = o.h ?? 15, cx = o.x ?? 50, cy = o.y ?? 14, x = cx - w / 2, y = cy - h / 2, f = h * 0.55, el = newEl('banner', o.name || String(text).slice(0, 40));
    addStroke(el, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], { ...o, w: o.lw ?? 0.95 });
    addStroke(el, [[x, y + h * 0.3], [x - f * 1.6, y + h * 0.3], [x - f, y + h * 0.3 + h * 0.5], [x - f * 1.6, y + h * 1.3], [x, y + h * 1.3], [x, y + h]], { w: 0.85 });
    addStroke(el, [[x + w, y + h * 0.3], [x + w + f * 1.6, y + h * 0.3], [x + w + f, y + h * 0.3 + h * 0.5], [x + w + f * 1.6, y + h * 1.3], [x + w, y + h * 1.3], [x + w, y + h]], { w: 0.85 });
    addFill(el, ink.rectPts(x + 0.3, y + 0.3, w - 0.6, h - 0.6), { color: o.color || 'red' });
    addFill(el, [[x - 0.3, y + h * 0.32], [x - f * 1.5, y + h * 0.32], [x - f * 0.95, y + h * 0.8], [x - f * 1.5, y + h * 1.28], [x - 0.3, y + h * 1.28]], { color: o.color || 'red', alpha: 0.95 });
    addFill(el, [[x + w + 0.3, y + h * 0.32], [x + w + f * 1.5, y + h * 0.32], [x + w + f * 0.95, y + h * 0.8], [x + w + f * 1.5, y + h * 1.28], [x + w + 0.3, y + h * 1.28]], { color: o.color || 'red', alpha: 0.95 });
    addFill(el, [[x, y + h], [x - 0.2, y + h * 1.3], [x + 0.1, y + h * 1.3]], { color: 'ink', alpha: 0.6, gap: 0.5 });
    addText(el, text, { x: cx, y: cy + h * 0.03, size: o.size ?? h * 0.62, font: o.font || 'marker', color: o.textColor || 'white', maxW: w - 6 });
    return schedule(S, el, o);
  };
  S.sticky = (text, o = {}) => {
    const w = o.w ?? 34, cx = o.x ?? 50, cy = o.y ?? 50, el = newEl('sticky', o.name || String(text).slice(0, 40)), x = cx - w / 2, y = cy - w / 2;
    el.items.push({ kind: 'solid', pts: PL([[x, y], [x + w, y], [x + w + 0.6, y + w - 3], [x + w - 4, y + w + 0.5], [x, y + w]]), color: col(o.color || 'yellow'), shadow: true, bb: (() => { const q = PL([[x, y], [x + w + 1, y + w + 1]]); return [q[0][0], q[0][1], q[1][0], q[1][1]]; })() });
    addText(el, text, { x: cx, y: cy - 1, size: o.size ?? w / 4.2, font: o.font || 'hand', color: o.textColor || 'ink', maxW: w - 6, rot: o.rot ?? 0 });
    el.rot0 = ((o.rot ?? R(el).r(-4, 4)) * Math.PI) / 180;
    const h = schedule(S, el, { ...o, dur: o.dur });
    el.anim.push({ type: 'pop', t: el.t0, dur: 0.28 }); SFX.push({ type: 'pop', t: el.t0 });
    return h;
  };
  // ----- icons and people (kits) -----
  const prims = (el, list, place, o = {}) => {
    const order = [...list.filter((q) => q.role === 'line' || q.role === 'detail' || q.role === 'dot' || !q.role), ...list.filter((q) => q.role === 'fill'), ...list.filter((q) => q.role === 'shade')];
    const sc = place.size / 100;
    for (const q of order) {
      const pts = q.pts.map((pt) => place.map(pt)); const role = q.role || 'line';
      if (role === 'fill' || role === 'shade') { addFill(el, pts, { color: role === 'shade' ? (q.color && q.color !== 'grey' ? q.color : 'grey') : col(q.color || 'accent', o), alpha: role === 'shade' ? 0.5 : undefined, gap: clamp(place.size * 0.03, 0.7, 2.0) }); continue; }
      if (role === 'dot') { const r = (q.w ?? 2.6) * sc; addStroke(el, [pts[0], [pts[0][0] + 0.02, pts[0][1]]], { w: Math.max(0.5, r * 2), color: q.color || 'ink', wob: 0, ...pick(o) }); continue; }
      const w = Math.max(role === 'detail' ? 0.4 : 0.55, (q.w ?? (role === 'detail' ? 2.2 : 3.4)) * sc * (o.weight ?? 1));
      addStroke(el, pts, { w, color: q.color === 'accent' || q.color === 'accent2' ? col(q.color, o) : q.color || 'ink', smooth: q.smooth, closed: q.close, wob: 0.22 * clamp(place.size / 30, 0.5, 1.4) });
    }
  };
  const pick = (o) => ({ accent: o.accent, accent2: o.accent2 });
  S.icon = (name, o = {}) => {
    const el = newEl('icon', o.name || name), size = o.size ?? 26, cx = o.x ?? 50, cy = o.y ?? 50;
    let list = [];
    try { list = iconPrims(name, { rng: R(el), variant: o.variant }); } catch (e) { ISSUES.push(`${shot.key}: ${e.message}`); }
    if (!list.length) list = [{ pts: ink.rectPts(10, 10, 80, 80, 8), role: 'line' }, { pts: [[10, 10], [90, 90]], role: 'detail' }];
    const meta = ICON_META[name] || {}, rot = ((o.rot ?? 0) * Math.PI) / 180, cr = Math.cos(rot), sr = Math.sin(rot);
    const flip = o.flip ? -1 : 1;
    const map = ([px, py]) => { const dx = (px - 50) * flip * (size / 100), dy = (py - 50) * (size / 100); return [cx + dx * cr - dy * sr, cy + dx * sr + dy * cr]; };
    prims(el, list, { size, map }, { accent: o.accent || meta.accent, accent2: o.accent2 || meta.accent2, weight: o.weight });
    const h = schedule(S, el, o);
    if (meta.slot) { const [sx, sy, sw, sh] = meta.slot, a = map([sx, sy]), b = map([sx + sw, sy + sh]); h.slot = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]; h.slotX = h.slot[0] + h.slot[2] / 2; h.slotY = h.slot[1] + h.slot[3] / 2; }
    return h;
  };
  S.person = (o = {}) => {
    const el = newEl('person', o.name || `person ${o.pose || 'stand'}`), size = o.size ?? 40, fx = o.x ?? 50, fy = o.y ?? 92;
    let list = []; try { list = PEOPLE ? PEOPLE.person({ ...o, rng: R(el) }) : []; } catch (e) { ISSUES.push(`${shot.key}: person: ${e.message}`); }
    const map = ([px, py]) => [fx + (px - 50) * (size / 100), fy + (py - 95) * (size / 100)];
    prims(el, list, { size, map }, o);
    const h = schedule(S, el, o);
    try { if (PEOPLE?.handAt) { h.hand = map(PEOPLE.handAt(o)); } if (PEOPLE?.headAt) { const [hx, hy, hr] = PEOPLE.headAt(o); h.head = [...map([hx, hy]), hr * (size / 100)]; } if (PEOPLE?.propSlot) { const s = PEOPLE.propSlot(o); if (s) { const a = map([s[0], s[1]]), b = map([s[0] + s[2], s[1] + s[3]]); h.slot = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]; } } } catch {}
    return h;
  };
  S.face = (o = {}) => {
    const el = newEl('face', o.name || `face ${o.face || 'smile'}`), size = o.size ?? 30, cx = o.x ?? 50, cy = o.y ?? 50;
    let list = []; try { list = PEOPLE ? PEOPLE.face({ ...o, rng: R(el) }) : []; } catch (e) { ISSUES.push(`${shot.key}: face: ${e.message}`); }
    prims(el, list, { size, map: ([px, py]) => [cx + (px - 50) * (size / 100), cy + (py - 50) * (size / 100)] }, o);
    return schedule(S, el, o);
  };
  // ----- marks on top of other drawings: pass a handle (h.box) or a box [x, y, w, h] in panel units -----
  const boxOf = (t) => (Array.isArray(t) ? t : t?.box || [40, 45, 20, 10]);
  const underlineItems = (el, it, color, kind) => {
    const p = el.panelRef, b = it.box, x0 = b[0] - p.x - 1, x1 = b[2] - p.x + 1, y = b[3] - p.y + 1.2;
    if (kind === 'squiggle') { const pts = []; for (let i = 0; i <= 24; i++) pts.push([lerp(x0, x1, i / 24), y + Math.sin(i * 1.3) * 0.9]); addStroke(el, pts, { w: 0.8, color, smooth: true }); }
    else addStroke(el, [[x0, y], [x1, y - 0.4]], { w: 0.9, color });
    if (kind === 'double') addStroke(el, [[x0 + 2, y + 1.8], [x1 - 1, y + 1.5]], { w: 0.8, color });
  };
  S.underline = (t, o = {}) => { const [x, y, w, h] = boxOf(t), el = newEl('underline', o.name), yy = y + h + (o.dy ?? 1.2), c = o.color || 'red'; if (o.kind === 'squiggle') { const pts = []; for (let i = 0; i <= 24; i++) pts.push([x - 1 + ((w + 2) * i) / 24, yy + Math.sin(i * 1.3) * 0.9]); addStroke(el, pts, { w: o.w ?? 0.85, color: c, smooth: true }); } else addStroke(el, [[x - 1, yy], [x + w + 1, yy - 0.4]], { w: o.w ?? 1, color: c }); if (o.kind === 'double') addStroke(el, [[x + 1, yy + 1.9], [x + w, yy + 1.6]], { w: o.w ?? 0.9, color: c }); return schedule(S, el, o); };
  S.highlight = (t, o = {}) => { const [x, y, w, h] = boxOf(t), el = newEl('highlight', o.name), lw = o.lw ?? h * 0.62; addStroke(el, [[x - 1, y + h * 0.55], [x + w + 1, y + h * 0.5]], { w: lw, color: o.color || 'yellow', tool: 'highlighter', wob: 0.15 }); if (h > 14 && o.lines !== 1) addStroke(el, [[x + w + 1, y + h * 0.82], [x - 1, y + h * 0.86]], { w: lw * 0.7, color: o.color || 'yellow', tool: 'highlighter', wob: 0.15 }); return schedule(S, el, { speed: 2.2, ...o, sound: o.sound }); };
  S.circleIt = (t, o = {}) => { const [x, y, w, h] = boxOf(t), el = newEl('circle', o.name), pad = o.pad ?? 3, a0 = (-110 * Math.PI) / 180; addStroke(el, ink.ellipsePts(x + w / 2, y + h / 2, w / 2 + pad + 1, h / 2 + pad, 36, a0, a0 + Math.PI * 2), { w: o.w ?? 0.95, color: o.color || 'red', smooth: true, closed: true, overshoot: 0.1 }); return schedule(S, el, o); };
  S.strike = (t, o = {}) => { const [x, y, w, h] = boxOf(t), el = newEl('strike', o.name), c = o.color || 'red'; if (o.kind === 'x') { addStroke(el, [[x - 1, y - 1], [x + w + 1, y + h + 1]], { w: o.w ?? 1.1, color: c }); addStroke(el, [[x + w + 1, y - 1], [x - 1, y + h + 1]], { w: o.w ?? 1.1, color: c }); } else addStroke(el, [[x - 1.5, y + h * 0.55], [x + w + 1.5, y + h * 0.45]], { w: o.w ?? 1.1, color: c }); return schedule(S, el, o); };
  S.erase = (t, o = {}) => { const [x, y, w, h] = boxOf(t), el = newEl('erase', o.name), pts = [], n = Math.max(4, Math.round(w / 2.2)); for (let i = 0; i <= n; i++) pts.push([x + (w * i) / n, i % 2 ? y - 0.5 : y + h + 0.5]); addStroke(el, pts, { w: o.w ?? 1.4, color: o.color || 'ink', wob: 0.4 }); const hh = schedule(S, el, { speed: 2, ...o }); SFX.push({ type: 'erase', t: el.t0, dur: el.t1 - el.t0 }); return hh; };
  S.check = (x, y, size = 10, o = {}) => { const el = newEl('check', o.name), s = size / 10; addStroke(el, [[x - 4.5 * s, y], [x - 1.5 * s, y + 3.6 * s], [x + 5 * s, y - 5 * s]], { w: o.w ?? 1.5, color: o.color || 'green' }); const h = schedule(S, el, o); if (o.ding !== false) SFX.push({ type: 'ding', t: el.t1 - 0.05 }); return h; };
  S.cross = (x, y, size = 10, o = {}) => { const el = newEl('cross', o.name), s = size / 10; addStroke(el, [[x - 4 * s, y - 4 * s], [x + 4 * s, y + 4 * s]], { w: o.w ?? 1.5, color: o.color || 'red' }); addStroke(el, [[x + 4 * s, y - 4 * s], [x - 4 * s, y + 4 * s]], { w: o.w ?? 1.5, color: o.color || 'red' }); return schedule(S, el, o); };
  S.number = (n, o = {}) => { const el = newEl('number', o.name || `#${n}`), r = o.r ?? 5, x = o.x ?? 10, y = o.y ?? 10; addStroke(el, ink.ellipsePts(x, y, r, r, 24, -1.9, -1.9 + Math.PI * 2), { w: 0.85, color: o.color || 'ink', smooth: true, closed: true }); if (o.fill !== false) addFill(el, ink.ellipsePts(x, y, r * 0.95, r * 0.95, 20), { color: o.fill || 'yellow', gap: 0.9 }); addText(el, String(n), { x, y: y + 0.2, size: r * 1.5, font: 'marker', color: o.textColor || 'ink' }); return schedule(S, el, o); };
  S.bars = (data, o = {}) => {
    const el = newEl('bars', o.name || 'bars'), x = o.x ?? 12, y = o.y ?? 20, w = o.w ?? 76, h = o.h ?? 56, max = o.max ?? Math.max(...data.map((d) => d.value)), n = data.length, gap = w / n, bw = gap * 0.58;
    addStroke(el, [[x, y - 2], [x, y + h], [x + w + 2, y + h]], { w: 0.9 });
    data.forEach((d, i) => { const bh = (h - 6) * (d.value / max), bx = x + gap * i + (gap - bw) / 2, by = y + h - bh; addStroke(el, [[bx, y + h], [bx, by], [bx + bw, by], [bx + bw, y + h]], { w: 0.85 }); addFill(el, ink.rectPts(bx + 0.3, by + 0.3, bw - 0.6, bh - 0.3), { color: d.color || o.color || 'blue' }); if (d.label != null) addText(el, d.label, { x: bx + bw / 2, y: y + h + (o.labelSize ?? 6) * 0.8, size: o.labelSize ?? 6 }); if (d.text != null) addText(el, d.text, { x: bx + bw / 2, y: by - (o.valueSize ?? 6) * 0.75, size: o.valueSize ?? 6, font: 'marker' }); });
    return schedule(S, el, o);
  };
  S.sfx = (type, o = {}) => { SFX.push({ ...o, type, t: S.t0 + S.tt(o.at, S.cursor) }); };
  S.pop = (h, o = {}) => { h.el.anim.push({ type: 'pop', t: S.t0 + S.tt(o.at, h.start), dur: o.dur ?? 0.3 }); return h; };
  S.shake = (h, o = {}) => { h.el.anim.push({ type: 'shake', t: S.t0 + S.tt(o.at, h.end), dur: o.dur ?? 0.5, amt: o.amt ?? 1 }); return h; };
  // ----- camera -----
  const addKey = (k) => { if (k.t - S.t0 < 0.02) S.camAt0 = true; CAM.push(k); CAM_ID = k.id; };
  S.cam = {
    focus: (t, o = {}) => { const [x, y, w, h] = boxOf(t), p = panel(); addKey({ t: S.t0 + S.tt(o.at, 0), dur: o.dur ?? 0.8, target: { rect: [p.x + x, p.y + y, w, h], pad: o.pad ?? 6 }, id: `rect:${p.name}:${x},${y},${w},${h}`, focus: p.name }); },
    panel: (o = {}) => { const p = panel(); addKey({ t: S.t0 + S.tt(o.at, 0), dur: o.dur ?? GLIDE, target: { panel: p.name }, id: `panel:${p.name}`, focus: p.name }); },
    page: (o = {}) => { addKey({ t: S.t0 + S.tt(o.at, 0), dur: o.dur ?? 1.6, target: { page: true }, id: 'page', focus: null, ease: 'inOut3' }); SFX.push({ type: 'page', t: S.t0 + S.tt(o.at, 0), dur: o.dur ?? 1.6 }); },
  };
  return S;
}
// an arrow across the gutter from the last panel to the new one, drawn while the camera glides
function connector(S, a, b) {
  const el = { id: ++EL_ID, kind: 'connector', name: `${a.name} -> ${b.name}`, panel: b.name, panelRef: null, shot: S.key, items: [], texts: [], anim: [] }; ELS.push(el);
  const R = RNG('conn', a.name, b.name); let p0, p1;
  const acx = a.x + a.w / 2, acy = a.y + a.h / 2, bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
  if (b.row === a.row) { const dir = Math.sign(bcx - acx) || 1, y = (acy + bcy) / 2 + R.r(-12, 12); p0 = [dir > 0 ? a.x + a.w + 3 : a.x - 3, y]; p1 = [dir > 0 ? b.x - 3 : b.x + b.w + 3, y + R.r(-3, 3)]; }
  else { const x = clamp((acx + bcx) / 2, Math.max(a.x, b.x) + 15, Math.min(a.x + a.w, b.x + b.w) - 15) + R.r(-8, 8); p0 = [x, a.y + a.h + 3]; p1 = [x + R.r(-3, 3), b.y - 3]; }
  const bend = R.r(0.12, 0.22) * R.sign(), n = 24, mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, dx = p1[0] - p0[0], dy = p1[1] - p0[1], c = [mx - dy * bend, my + dx * bend];
  const pts = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]; });
  const s1 = ink.stroke(pts, { w: 1, color: PAL.ink, wob: 0.3, seed: el.id * 7 }), q = pts[n - 3], p = pts[n], ang = Math.atan2(p[1] - q[1], p[0] - q[0]), L = 4.2;
  const s2 = ink.stroke([[p[0] - Math.cos(ang - 0.5) * L, p[1] - Math.sin(ang - 0.5) * L], p, [p[0] - Math.cos(ang + 0.5) * L, p[1] - Math.sin(ang + 0.5) * L]], { w: 1, color: PAL.ink, wob: 0.05, seed: el.id * 7 + 1 });
  const t0 = S.t0 + 0.05, d = GLIDE * 0.8;
  el.items.push({ kind: 'stroke', s: s1, color: PAL.ink, tool: 'liner', t0, t1: t0 + d * 0.8 }, { kind: 'stroke', s: s2, color: PAL.ink, tool: 'liner', t0: t0 + d * 0.84, t1: t0 + d });
  el.t0 = t0; el.t1 = t0 + d; el.bb = [Math.min(s1.bb[0], s2.bb[0]), Math.min(s1.bb[1], s2.bb[1]), Math.max(s1.bb[2], s2.bb[2]), Math.max(s1.bb[3], s2.bb[3])]; el.cx = (el.bb[0] + el.bb[2]) / 2; el.cy = (el.bb[1] + el.bb[3]) / 2;
  for (const it of el.items) PENS.push({ it, el });
}

// build every shot now: the page keeps everything drawn before
const SHOTFOCUS = [];
for (const shot of SHOTS) {
  const S = makeS(shot), fn = SN.scenes[shot.key], camBefore = CAM_ID, nKeys = CAM.length;
  if (!fn) ISSUES.push(`shot "${shot.key}" has no scene`);
  try { if (fn) fn(S); else S.panel(CUR_PANEL?.name || 'main'); } catch (e) { ISSUES.push(`${shot.key}: scene error: ${e.message}`); console.error(e); }
  if (!S.focus) S.focus = CUR_PANEL || S.panel('main');
  const mine = CAM.slice(nKeys);
  if (!S.camAt0 && camBefore !== `panel:${S.focus.name}`) CAM.push({ t: shot.t0, dur: shot.index === 0 ? 0 : GLIDE, target: { panel: S.focus.name }, id: `panel:${S.focus.name}`, focus: S.focus.name });
  // the camera's state after this shot = its latest key in time
  const all = CAM.slice(nKeys); CAM_ID = all.length ? all.reduce((a, b) => (b.t >= a.t ? b : a)).id : camBefore;
  SHOTFOCUS.push(mine.some((k) => k.target.page) ? null : S.focus.name);
}
PAGE = pageSize();
CAM.sort((a, b) => a.t - b.t);
const resolve = (K) => { if (K.target.page) return fitView([0, 0, PAGE.w, PAGE.h], PAGEWIN, 5); if (K.target.rect) return fitView(K.target.rect, WIN, K.target.pad ?? 6); const p = PANELS.get(K.target.panel); return fitView([p.x, p.y, p.w, p.h], WIN, 7); };
function evalKey(i, t) {
  const K = CAM[i], k = K.dur > 0 ? clamp((t - K.t) / K.dur) : 1, e = (EASE[K.ease || 'inOut'] || EASE.inOut)(k), a = K.from, b = K.view;
  let s = Math.exp(lerp(Math.log(a.s), Math.log(b.s), e)); if (K.hop) s *= 1 - K.hop * Math.sin(Math.PI * e);
  const v = { cx: lerp(a.cx, b.cx, e), cy: lerp(a.cy, b.cy, e), s, wx: lerp(a.wx, b.wx, e), wy: lerp(a.wy, b.wy, e), moving: k < 1 };
  const after = t - (K.t + K.dur); if (after > 0) v.s *= 1 + Math.min(K.target.page ? 0.025 : 0.04, after * (K.target.page ? 0.01 : 0.008));
  return v;
}
CAM.forEach((K, i) => { K.view = resolve(K); K.from = i === 0 ? K.view : evalKey(i - 1, K.t); const d = Math.hypot(K.view.cx - K.from.cx, K.view.cy - K.from.cy) * K.from.s; K.hop = K.target.page ? 0 : clamp(d / (W * 1.4)) * 0.2; if (i > 0 && K.dur > 0.3 && d > W * 0.3) SFX.push({ type: 'swoosh', t: K.t, dur: K.dur }); });
const camAt = (t) => { if (!CAM.length) return fitView([0, 0, PAGE.w, PAGE.h], PAGEWIN); let i = -1; for (let k = 0; k < CAM.length; k++) if (CAM[k].t <= t + 1e-9) i = k; return i < 0 ? { ...CAM[0].view, moving: false } : evalKey(i, t); };
const keyAt = (t) => { let i = 0; for (let k = 0; k < CAM.length; k++) if (CAM[k].t <= t + 1e-9) i = k; return CAM[i]; };
PENS.sort((a, b) => a.it.t0 - b.it.t0);
const PEN_T0 = PENS.map((p) => p.it.t0);

// ---------- drawing ----------
const out = document.getElementById('c'); out.width = W; out.height = H; out.style.width = `${Math.min(W, 540 * W / H)}px`;
const X = out.getContext('2d');
// paper fibres: a seeded speckle tile, multiplied over the page (moves with the paper)
const TEX = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = RNG('paper', PIECE.seed || 1); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const v = 200 + r.r(0, 55) | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 12},${r.r(0.15, 0.5)})`; g.fillRect(r.r(0, 256), r.r(0, 256), r.r(0.6, 2.2), r.r(0.6, 1.6)); } return c; })();
let PAT = null;
const viewRect = (V) => [V.cx - V.wx / V.s, V.cy - V.wy / V.s, V.cx + (W - V.wx) / V.s, V.cy + (H - V.wy) / V.s];
const toScreen = (V, p) => [(p[0] - V.cx) * V.s + V.wx, (p[1] - V.cy) * V.s + V.wy];
function drawPage(x, V) {
  const vr = viewRect(V);
  x.save(); x.shadowColor = 'rgba(0,0,0,0.42)'; x.shadowBlur = 34; x.shadowOffsetY = 14; x.fillStyle = PAL.paper; x.fillRect(0, 0, PAGE.w, PAGE.h); x.restore();
  if (!PAT) { PAT = x.createPattern(TEX, 'repeat'); }
  PAT.setTransform(new DOMMatrix().scale(0.22)); x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.55; x.fillStyle = PAT; x.fillRect(0, 0, PAGE.w, PAGE.h); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  // grid: 5-unit squares (fainter when far away)
  const g = PIECE.grid ?? 5, lw = Math.max(0.1, 1.15 / V.s); x.strokeStyle = PAL.grid; x.lineWidth = lw; x.globalAlpha = clamp(0.35 + V.s * 0.09, 0.45, 0.95); x.beginPath();
  for (let gx = Math.max(g, Math.ceil(vr[0] / g) * g); gx < Math.min(PAGE.w, vr[2]); gx += g) { x.moveTo(gx, Math.max(0, vr[1])); x.lineTo(gx, Math.min(PAGE.h, vr[3])); }
  for (let gy = Math.max(g, Math.ceil(vr[1] / g) * g); gy < Math.min(PAGE.h, vr[3]); gy += g) { x.moveTo(Math.max(0, vr[0]), gy); x.lineTo(Math.min(PAGE.w, vr[2]), gy); }
  x.stroke(); x.globalAlpha = 1;
  // spiral binding along the top edge
  if (PIECE.spiral !== false) for (let sx = 9; sx < PAGE.w - 5; sx += 11) {
    x.fillStyle = PAL.desk; x.beginPath(); x.ellipse(sx, 6.5, 1.5, 2.1, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#8c929b'; x.lineWidth = 1.05; x.lineCap = 'round'; x.beginPath(); x.moveTo(sx - 0.9, 6.8); x.bezierCurveTo(sx - 1.4, 1, sx + 2.6, -3.5, sx + 3.4, -0.6); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 0.35; x.beginPath(); x.moveTo(sx - 0.6, 5.4); x.bezierCurveTo(sx - 1, 1, sx + 2.2, -2.6, sx + 2.9, -0.8); x.stroke();
  }
}
function elTf(el, t) {
  let k = 1, r = el.rot0 || 0, dx = 0, dy = 0, any = !!el.rot0;
  for (const a of el.anim) {
    const d = t - a.t; if (d < 0) { if (a.type === 'pop') return { hide: true }; continue; }
    if (a.type === 'pop' && d < a.dur) { const u = d / a.dur; k *= u < 0.6 ? lerp(0.55, 1.08, EASE.out(u / 0.6)) : lerp(1.08, 1, EASE.inOut((u - 0.6) / 0.4)); any = true; }
    if (a.type === 'shake' && d < a.dur) { r += Math.sin(d * 42) * 0.05 * a.amt * (1 - d / a.dur); any = true; }
  }
  return any ? { k, r, dx, dy } : null;
}
const tfPt = (el, tf, p) => { const c = Math.cos(tf.r), s = Math.sin(tf.r), x = (p[0] - el.cx) * tf.k, y = (p[1] - el.cy) * tf.k; return [el.cx + x * c - y * s + tf.dx, el.cy + x * s + y * c + tf.dy]; };
function drawText(x, it, k, V, el, tf) {
  let [ax, ay] = [it.ax, it.ay], rot = it.rot, sc = 1;
  if (tf) { [ax, ay] = tfPt(el, tf, [ax, ay]); rot += tf.r; sc = tf.k; }
  const [sx, sy] = toScreen(V, [ax, ay]), px = it.size * V.s * sc;
  if (px < 2) return;
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  x.translate(sx, sy); if (rot) x.rotate(rot);
  x.font = ink.fontCss(it.font, px); x.fillStyle = it.color; x.textBaseline = 'middle'; x.textAlign = 'left';
  let shown = k * it.chars; const lh = it.lineH * px, n = it.lines.length;
  for (let i = 0; i < n; i++) {
    const L = it.lines[i], c = L.s.length || 1, lk = clamp(shown / c); shown -= c; if (lk <= 0) break;
    const lw = L.w * V.s * sc, lx = it.align === 'center' ? -lw / 2 : it.align === 'right' ? -lw : 0, ly = (i - (n - 1) / 2) * lh;
    if (lk < 1) { x.save(); x.beginPath(); x.rect(lx - px * 0.3, ly - lh, lw * lk + px * 0.06, lh * 2); x.clip(); x.fillText(L.s, lx, ly + px * 0.04); x.restore(); }
    else x.fillText(L.s, lx, ly + px * 0.04);
  }
  x.restore();
}
// where the pen tip is on a text item at progress k (page units)
function textTip(it, k, t) {
  let shown = k * it.chars; const n = it.lines.length, lh = it.lineH * it.size;
  for (let i = 0; i < n; i++) { const L = it.lines[i], c = L.s.length || 1, lk = clamp(shown / c); shown -= c; if (lk < 1 || i === n - 1) { const lx = it.align === 'center' ? -L.w / 2 : it.align === 'right' ? -L.w : 0; return [it.ax + lx + L.w * lk, it.ay + (i - (n - 1) / 2) * lh + Math.sin(t * 60) * it.size * 0.16 + it.size * 0.1]; } }
  return [it.ax, it.ay];
}
function drawEl(x, el, t, V) {
  const tf = elTf(el, t); if (tf?.hide) return;
  if (tf) { x.save(); x.translate(el.cx + tf.dx, el.cy + tf.dy); x.rotate(tf.r); x.scale(tf.k, tf.k); x.translate(-el.cx, -el.cy); }
  for (const it of el.items) {
    const k = it.t1 > it.t0 ? clamp((t - it.t0) / (it.t1 - it.t0)) : t >= it.t0 ? 1 : 0; if (k <= 0) continue;
    if (it.kind === 'stroke') ink.drawStroke(x, it.s, k);
    else if (it.kind === 'fill') ink.drawFill(x, it.s, k);
    else if (it.kind === 'solid') { x.save(); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; if (it.shadow) { x.shadowColor = 'rgba(0,0,0,0.28)'; x.shadowBlur = 16; x.shadowOffsetX = 4; x.shadowOffsetY = 7; } x.fillStyle = it.color; x.beginPath(); x.moveTo(it.pts[0][0], it.pts[0][1]); for (const q of it.pts.slice(1)) x.lineTo(q[0], q[1]); x.closePath(); x.fill(); x.restore(); }
    else if (it.kind === 'text') { if (tf) x.restore(); drawText(x, it, k, V, el, tf); if (tf) { x.save(); x.translate(el.cx + tf.dx, el.cy + tf.dy); x.rotate(tf.r); x.scale(tf.k, tf.k); x.translate(-el.cx, -el.cy); } }
  }
  if (tf) x.restore();
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
}
// ---------- the pen: follows the stroke being drawn, lifts between strokes, slides away when idle ----------
function penAt(t) {
  let lo = 0, hi = PEN_T0.length; while (lo < hi) { const m = (lo + hi) >> 1; if (PEN_T0[m] <= t) lo = m + 1; else hi = m; }
  const i = lo - 1; let act = null;
  for (let j = i; j >= Math.max(0, i - 40); j--) { const p = PENS[j]; if (t < p.it.t1 && t >= p.it.t0) { act = p; break; } }
  const tipOf = (p, k) => (p.it.kind === 'text' ? textTip(p.it, k, t) : ink.strokeAt(p.it.s, k));
  if (act) { const k = clamp((t - act.it.t0) / Math.max(1e-6, act.it.t1 - act.it.t0)); return { p: tipOf(act, k), color: act.it.color, tool: act.it.tool || 'liner', lift: 0, away: 0, el: act.el }; }
  // idle: between the last finished item and the next one
  let prev = null; for (let j = i; j >= Math.max(0, i - 40); j--) { const p = PENS[j]; if (p.it.t1 <= t && (!prev || p.it.t1 > prev.it.t1)) prev = p; }
  const next = PENS[i + 1] || null;
  const gN = next ? next.it.t0 - t : Infinity, gP = prev ? t - prev.it.t1 : Infinity;
  if (!prev && !next) return null;
  const a = prev ? tipOf(prev, 1) : tipOf(next, 0), b = next ? tipOf(next, 0) : a;
  if (next && prev && gN + gP < 0.55) { const k = EASE.inOut(gP / (gN + gP)); return { p: [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], color: next.it.color, tool: next.it.tool || 'liner', lift: Math.sin(Math.PI * k), away: 0, el: next.el }; }
  const away = Math.min(next ? clamp((gN - 0.12) / 0.4) : 1, prev ? clamp((gP - 0.12) / 0.4) : 1);
  const src = gN < gP ? next : prev;
  return { p: gN < gP ? b : a, color: src.it.color, tool: src.it.tool || 'liner', lift: clamp(Math.min(gN, gP) / 0.15), away, el: src.el };
}
function drawPen(x, t, V) {
  if (PIECE.pen === false) return;
  const st = penAt(t); if (!st || st.away >= 1) return;
  let [tx, ty] = toScreen(V, st.p); const tf = st.el ? elTf(st.el, t) : null; if (tf && !tf.hide) [tx, ty] = toScreen(V, tfPt(st.el, tf, st.p));
  const e = EASE.inOut(st.away); tx = lerp(tx, W * 1.12, e); ty = lerp(ty, H * 0.96, e);
  const lift = st.lift * 14, L = clamp(46 * V.s, 250, 420), ang = (PIECE.penAngle ?? 58) * Math.PI / 180, ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
  const kind = st.tool === 'highlighter' ? 'hi' : st.tool === 'marker' ? 'mk' : 'ln', wd = (kind === 'ln' ? 0.085 : kind === 'mk' ? 0.13 : 0.15) * L;
  const seg = (a, b, w0, w1) => [[tx + ux * a * L + nx * w0 / 2, ty - lift + uy * a * L + ny * w0 / 2], [tx + ux * b * L + nx * w1 / 2, ty - lift + uy * b * L + ny * w1 / 2], [tx + ux * b * L - nx * w1 / 2, ty - lift + uy * b * L - ny * w1 / 2], [tx + ux * a * L - nx * w0 / 2, ty - lift + uy * a * L - ny * w0 / 2]];
  const poly = (pts, fillS) => { x.fillStyle = fillS; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) x.lineTo(q[0], q[1]); x.closePath(); x.fill(); };
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  // soft shadow on the paper (further away when the pen lifts)
  x.save(); x.globalAlpha = 0.22; x.filter = 'blur(7px)'; x.translate(16 + lift * 1.3, 20 + lift * 1.6); x.translate(0, lift); poly(seg(0.04, 1, wd * 0.6, wd), '#000'); x.restore();
  const body = st.color, dark = '#2b2f35', metal = '#c7ccd3';
  if (kind === 'ln') { poly(seg(0, 0.05, 0, wd * 0.32), dark); poly(seg(0.05, 0.13, wd * 0.42, wd * 0.62), metal); poly(seg(0.13, 0.96, wd, wd), '#3b4048'); poly(seg(0.2, 0.3, wd * 1.01, wd * 1.01), body); poly(seg(0.96, 1, wd, wd * 0.8), '#30353c'); }
  else { poly(seg(0, 0.07, wd * 0.3, wd * 0.52), body); poly(seg(0.07, 0.16, wd * 0.7, wd * 0.86), '#d9dde2'); poly(seg(0.16, 0.97, wd, wd), body); poly(seg(0.4, 0.62, wd * 1.02, wd * 1.02), 'rgba(255,255,255,0.55)'); poly(seg(0.97, 1, wd, wd * 0.82), dark); }
  x.globalAlpha = 0.28; poly(seg(0.16, 0.95, wd * 0.18, wd * 0.18).map((q) => [q[0] - nx * wd * 0.22, q[1] - ny * wd * 0.22]), '#fff');
  x.restore();
}
function renderFrame(t) {
  t = clamp(t, 0, DURATION - 1e-4);
  const V = camAt(t), x = X;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none';
  x.fillStyle = PAL.desk; x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.45, Math.hypot(W, H) * 0.62); g.addColorStop(0, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0.3)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.setTransform(V.s, 0, 0, V.s, V.wx - V.cx * V.s, V.wy - V.cy * V.s);
  drawPage(x, V);
  const vr = viewRect(V);
  for (const el of ELS) { if (el.t0 > t + 1e-6 || !el.bb) continue; const b = el.bb; if (b[2] < vr[0] - 8 || b[0] > vr[2] + 8 || b[3] < vr[1] - 8 || b[1] > vr[3] + 8) continue; drawEl(x, el, t, V); x.setTransform(V.s, 0, 0, V.s, V.wx - V.cx * V.s, V.wy - V.cy * V.s); }
  drawPen(x, t, V);
  x.setTransform(1, 0, 0, 1, 0, 0);
  HUD.captions(x, t, CHUNKS);
  return true;
}
window.renderFrame = renderFrame;

// ---------- check support: text boxes of the panel in focus (screen px), the captions, build issues ----------
const shotAt = (t) => { let i = SHOTS.length - 1; while (i > 0 && SHOTS[i].t0 > t) i--; return SHOTS[i]; };
window.textBoxes = (t) => {
  t = clamp(t, 0, DURATION - 1e-4);
  const V = camAt(t), K = keyAt(t), sh = shotAt(t), focus = K ? K.focus : null, boxes = [];
  for (const el of ELS) {
    if (el.t0 > t + 1e-6 || !el.texts.length || focus == null || el.panel !== focus) continue;
    const tf = elTf(el, t); if (tf?.hide) continue;
    for (const it of el.texts) { if (t < it.t0) continue; let a = [it.box[0], it.box[1]], b = [it.box[2], it.box[3]]; if (tf) { a = tfPt(el, tf, a); b = tfPt(el, tf, b); } const p = toScreen(V, a), q = toScreen(V, b); boxes.push({ kind: el.kind, text: it.text.slice(0, 40), x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]) }); }
  }
  const cap = HUD.capBox(t, CHUNKS); if (cap) boxes.push(cap);
  return { boxes, shot: sh.key, focus, moving: !!V.moving };
};
window.renderAudioWav = async () => {
  if (!AUDIO?.renderScore) return null;
  const events = [...SFX];
  let last = null;
  for (const { it } of PENS) {
    const d = Math.max(0.04, it.t1 - it.t0);
    if (it.kind === 'text') events.push({ type: 'write', t: it.t0, dur: d, chars: it.chars });
    else events.push({ type: 'scribble', t: it.t0, dur: d, tool: it.tool === 'highlighter' ? 'highlighter' : it.tool === 'marker' ? 'marker' : 'liner', speed: clamp(it.s.len / d / 260) });
    if (last && (last.color !== it.color) && it.t0 - last.t1 > 0.06) events.push({ type: 'cap', t: it.t0 - 0.05 });
    last = it;
  }
  return AUDIO.renderScore(DURATION, PIECE.music || {}, events.filter((e) => e.t >= 0 && e.t < DURATION));
};
window.captionsSrt = () => srtFromVoice(VOICE);
window.LAYOUT = { capBand: HUD.band(), win: WIN, page: PAGE, panels: [...PANELS.values()].map((p) => ({ name: p.name, row: p.row, col: p.col, span: p.span })), issues: ISSUES, elements: ELS.length, strokes: PENS.length, kits: { doodles: Object.keys(ICONS).length, people: !!PEOPLE, audio: !!AUDIO } };
window.TIMELINE = { fps: FPS, frames: FRAMES, width: W, height: H, duration: DURATION, shots: SHOTS.map((s, i) => ({ key: s.key, t0: +s.t0.toFixed(3), t1: +s.t1.toFixed(3), hasScene: !!SN.scenes[s.key], panel: SHOTFOCUS[i] })), estimated: !!VOICE.estimated, chunks: CHUNKS.length };
if (!QS.has('export')) {
  if (QS.has('t')) renderFrame(parseFloat(QS.get('t')));
  else { const start = performance.now(); const tick = () => { renderFrame(((performance.now() - start) / 1000) % DURATION); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
}
window.READY = true;
