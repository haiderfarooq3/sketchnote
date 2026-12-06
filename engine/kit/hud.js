// sketchnote hud: word-synced captions on a strip of masking tape (the spoken word gets a yellow highlighter swipe),
// plus caption chunks and the SRT file. Drawn in screen space after the page, so the camera never moves them.
import { clamp, RNG } from './util.js';

export const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
// group the voice's words into chunks that fit one caption line (maxChars) and break after punctuation
export function buildChunks(voice, opts = {}) {
  const maxW = opts.maxWords ?? 5, maxC = opts.maxChars ?? 20, out = [];
  if (!voice) return out;
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) out.push({ text: cur.map((w) => w.w).join(' '), words: cur.map((w) => ({ w: w.w, t0: w.t0, t1: w.t1 })), t0: cur[0].t0, t1: cur[cur.length - 1].t1, line: L.id }); cur = []; };
    for (const w of L.words) {
      const next = [...cur, w], chars = next.map((x) => x.w).join(' ').length;
      if (cur.length && (next.length > maxW || chars > maxC)) flush();
      cur.push(w);
      if (/[.,!?;:]$/.test(w.w)) flush();
    }
    flush();
  }
  for (let i = 0; i < out.length; i++) { const nx = out[i + 1]; out[i].hide = nx ? Math.min(nx.t0, Math.max(out[i].t1 + 0.45, nx.t0 - 0.02)) : out[i].t1 + 0.7; }
  return out;
}

export function makeHud(W, H, PIECE, PAL, fam) {
  // maxW = text width; the tape adds ~1.1 x size, and in 9:16 the whole strip must stay left of the Shorts buttons (0.86 W)
  const wide = W > H, C = { size: wide ? 56 : 74, y: wide ? 0.885 : 0.712, maxW: wide ? 0.8 : 0.64, highlight: true, ...(PIECE.captions || {}) };
  const c2 = document.createElement('canvas').getContext('2d');
  const font = (px) => `${px}px ${fam}`;
  const geom = (ch) => {
    let px = C.size; c2.font = font(px);
    let w = c2.measureText(ch.text).width; const maxW = W * C.maxW;
    if (w > maxW) { px = Math.floor((px * maxW) / w); c2.font = font(px); w = c2.measureText(ch.text).width; }
    const y = H * C.y, padX = px * 0.55, h = px * 1.32;
    return { px, w, x: W / 2 - w / 2, y, box: { x: W / 2 - w / 2 - padX, y: y - h / 2, w: w + padX * 2, h } };
  };
  const find = (t, chunks) => chunks.find((c) => t >= c.t0 - 0.03 && t < c.hide);
  return {
    captions(x, t, chunks, o = {}) {
      if (PIECE.captions === false || o.hide) return null;
      const ch = find(t, chunks); if (!ch) return null;
      const g = geom(ch), b = g.box, R = RNG('tape', ch.t0.toFixed(2));
      x.save();
      // tape strip: slightly see-through, torn ends, a hair of rotation
      x.translate(W / 2, g.y); x.rotate((R.r(-0.9, 0.9) * Math.PI) / 180); x.translate(-W / 2, -g.y);
      x.globalAlpha = 0.93; x.fillStyle = PAL.tape;
      x.shadowColor = 'rgba(0,0,0,0.22)'; x.shadowBlur = 10; x.shadowOffsetY = 4;
      x.beginPath(); x.moveTo(b.x, b.y);
      const teeth = 5, th = b.h / teeth;
      x.lineTo(b.x + b.w, b.y); for (let i = 1; i <= teeth; i++) x.lineTo(b.x + b.w + (i % 2 ? R.r(5, 11) : R.r(-3, 2)), b.y + th * i);
      x.lineTo(b.x, b.y + b.h); for (let i = teeth - 1; i >= 0; i--) x.lineTo(b.x - (i % 2 ? R.r(5, 11) : R.r(-3, 2)), b.y + th * i);
      x.closePath(); x.fill(); x.shadowColor = 'transparent';
      x.globalAlpha = 1; x.font = font(g.px); x.textBaseline = 'middle';
      // the spoken word: a yellow highlighter swipe behind it
      let cx = g.x; const sp = x.measureText(' ').width;
      for (let wi = 0; wi < ch.words.length; wi++) {
        const w = ch.words[wi], nx = ch.words[wi + 1], ww = x.measureText(w.w).width;
        if (C.highlight && t >= w.t0 - 0.02 && t < (nx ? nx.t0 - 0.02 : Math.max(w.t1, w.t0 + 0.18) + 0.25)) {
          const k = clamp((t - w.t0 + 0.02) / 0.09);
          x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.85; x.fillStyle = PAL.yellow;
          x.beginPath(); x.moveTo(cx - g.px * 0.08, g.y - g.px * 0.36); x.lineTo(cx - g.px * 0.08 + (ww + g.px * 0.16) * k, g.y - g.px * 0.4); x.lineTo(cx - g.px * 0.08 + (ww + g.px * 0.16) * k, g.y + g.px * 0.38); x.lineTo(cx - g.px * 0.08, g.y + g.px * 0.42); x.closePath(); x.fill();
          x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
        }
        cx += ww + sp;
      }
      x.fillStyle = PAL.ink; x.fillText(ch.text, g.x, g.y + g.px * 0.04);
      x.restore();
      return { kind: 'caption', text: ch.text, ...b };
    },
    capBox(t, chunks, o = {}) { if (PIECE.captions === false || o.hide) return null; const ch = find(t, chunks); if (!ch) return null; return { kind: 'caption', text: ch.text, ...geom(ch).box }; },
    band() { const h = C.size * 1.32; return [H * C.y - h / 2, H * C.y + h / 2]; },
  };
}

// SRT cues from the voice words: phrases up to ~42 characters / 7 words, broken at punctuation
export function srtFromVoice(voice) {
  const cues = []; if (!voice) return '';
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) cues.push({ t0: cur[0].t0, t1: cur[cur.length - 1].t1, text: cur.map((w) => w.w).join(' ') }); cur = []; };
    for (const w of L.words) { const next = [...cur, w].map((q) => q.w).join(' '); if (cur.length && (next.length > 42 || cur.length >= 7)) flush(); cur.push(w); if (/[.!?;:]$/.test(w.w) || (/,$/.test(w.w) && cur.length >= 4)) flush(); }
    flush();
  }
  const ts = (s) => { const ms = Math.max(0, Math.round(s * 1000)), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  for (let i = 0; i < cues.length; i++) { const nx = cues[i + 1]; cues[i].end = Math.max(cues[i].t1 + 0.15, cues[i].t0 + 0.6); if (nx) cues[i].end = Math.min(cues[i].end, nx.t0 - 0.02); }
  return cues.map((c, i) => `${i + 1}\n${ts(c.t0)} --> ${ts(c.end)}\n${c.text}\n`).join('\n');
}
