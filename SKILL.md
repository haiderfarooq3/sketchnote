---
name: "sketchnote"
description: "Make a narrated hand-drawn sketchnote video: a notebook page on grid paper fills up with marker doodles while the narrator talks. Words write themselves in handwriting, arrows, boxes, speech bubbles, banners and sticky notes draw in stroke by stroke, 80+ hand-drawn icons and little bean-people (poses, faces, hats) appear, a marker pen moves over the paper, the camera glides from panel to panel and pulls back at the end to show the whole page as a one-page summary; captions sit on a strip of tape with the spoken word highlighted, plus marker scribble sounds and a calm music bed made in code. Free and local: Canvas 2D in headless Chromium, Phonon or Kokoro voice, whisper.cpp word timing, ffmpeg. 9:16 and 16:9 from the same piece. Use for explainers, 'why does X happen', how-it-works, history in steps, rules and numbers, study notes, or when the user asks for a sketchnote, whiteboard, notebook, doodle or hand-drawn explainer look."
argument-hint: "[topic] [9:16 | 16:9]"
---

# sketchnote

You make 30-90 s explainer videos (or 3-4 minute ones) drawn on one notebook page. The voice is the clock: each spoken line is a shot, and inside a shot things draw themselves on spoken words. The page keeps everything: it fills up panel by panel (square panels on grid paper, joined by hand-drawn arrows), the camera glides to each new panel while the pen draws the arrow, and the last shot can pull back to the whole page, a one-page summary of the video.

Everything runs through `bin/sketchnote.mjs` in this skill folder. Call it `SN="node <this skill dir>/bin/sketchnote.mjs"`. Pieces live in the user's project, e.g. `<project>/pieces/<name>/`.

## 0. Setup check
`$SN doctor` checks Node, ffmpeg, Playwright + Chromium, whisper-cli + model and the narrator, and prints the fix for anything missing. No Phonon yet? `$SN voice --setup` installs it once (free, Python 3.9 or newer). The older Kokoro voices are optional: set `KOKORO_PY` to a Python that has `kokoro-onnx` and `soundfile` if `python` on PATH doesn't.

## 1. Script (facts first)
- 10-14 lines for a 45-60 s Short (about 3 words a second), 30-45 lines for 3-4 minutes. One idea per line; the first line is the hook (a surprising claim, a number, a question).
- Check every claim against two reliable sources and keep the list for the description. When sources disagree, use the safer number or cut it.
- Write digits in `text` (they show in the captions) and the spoken form in `say` when the narrator would misread them: `{ "id": "year", "text": "In 1582,", "say": "In fifteen eighty-two," }`.
- `voice/script.json`: `{ "lead": 0.45, "tail": 2.0, "lines": [{ "id": "hook", "text": "...", "after": 0.3 }] }`. A line id can't be `voice`. Give the last line a long `tail` (about 2 s) if you end on the whole-page pull-back.

## 2. Voice + timing
`$SN new <project>/pieces/<name>` copies the starter (`--from leap-year` copies the full worked example). Edit the script, then `$SN voice <piece> [--voice Miles] [--speed 1.05]`.
- The narrator writes one take per line, `voice.mjs` joins them, `align.mjs` times every word with whisper.cpp, one line at a time.
- Read the `align: N/M words heard` line (aim for 90%+). Reword anything misheard and redo just those lines with `--only id1,id2`; a line faster than ~3.5 words a second sounds rushed: give it `"speed": 1.0` in script.json and redo it.
- **The narrator** is Phonon, a small voice model that runs on the CPU and reads English only. The default here is `Miles` at speed 1.05: lively and clear for explainers. Others: `Preston` (low, steady, clear: facts, numbers, news, documentary), `Juniper` (a warm woman's voice: gentle and personal stories), `Sterling` (a showman: old newsreels, ads), `Micah` (bright and quick: light, funny videos). Pick one with `--voice`, or put `"voice": "Juniper"` at the top of script.json; a line can have its own `"voice"` and `"speed"`. Phonon reads a year the way people say it (1849 is "eighteen forty-nine"); for a count, write 1,849 with the comma.
- **One line again:** `--only id1` keeps the voice of the lines around it, and `--seed 2` gives another reading. Put `"seed": 2` on that line in script.json to keep that reading when the whole script is read again.
- **Kokoro** still reads when a script or `--voice` names a Kokoro voice (`am_michael`, `af_heart`, `bm_george` ...), with `--engine kokoro`, when a line isn't in English (Kokoro then reads it with English sounds), and when Phonon isn't installed.

## 3. Scenes
Write `story.js` in the piece folder: `const { scenes } = window.SN;` then one `scenes.<line id> = (S) => { ... }` per line. Cut inside a line with `window.SN.split(lineId, word, n, newKey)` and add `scenes[newKey]`. Read `examples/leap-year/story.js` first.

### Panels, coordinates, time
- `S.panel('name', { span: 1 | 2 | 'full', connector: true })` picks a square panel (100 x 100 units). A new name takes the next free spot on the page (rows run left to right, then right to left: a snake, so arrows stay short) and draws an arrow to it from the last panel while the camera glides over. Shots that don't call `S.panel` keep drawing in the current one. Use about one panel per 1-2 lines.
- Coordinates are panel units: x 0..100 left to right, y 0..100 top to bottom. Keep text inside about 6..94 and leave the panel's edges to the arrows.
- Times are seconds into the shot or a spoken word of the shot's line: `at: 'quarter'` (the nth time: `S.at('year', 2)`). A negative `at` (e.g. `at: -2`) means the drawing is already on the page when the shot starts (use it on the first shot so frame 1 is not blank).
- Without `at`, each drawing starts when the one before it ends, so a list of calls draws in order. Every call returns a handle: `h.end` (when it finishes, seconds into the shot), `h.box` ([x, y, w, h] in panel units), `h.x`, `h.y`, and for icons with a blank label area `h.slot` / `h.slotX` / `h.slotY`; people also get `h.hand` and `h.head`.
- `dur` sets the drawing time; `by: 'word'` makes it finish by that word; `speed` scales it. `chain: false` keeps a timed call from moving the order cursor.
- Colours are names: `ink`, `red`, `blue`, `green`, `yellow`, `orange`, `purple`, `pink`, `brown`, `sky`, `grey`, `white` (or any CSS colour). Palettes: `classic` (default), `pastel`, `mono`.

### Drawing calls
- Text: `S.write(text, { x, y, size: 10, font: 'hand' | 'marker', color, align: 'center' | 'left' | 'right', maxW, rot, underline })` writes left to right with the pen (x, y = the centre of the block for `center`). `S.title(text, o)` = marker lettering, size 12. Sizes: 8-10 for notes, 11-16 for titles, 18-26 for one big number. Marker letters are wide: `365.2422 days` at size 10.5 fills most of a panel.
- Lines and shapes: `S.line(a, b)`, `S.path(points, { smooth, closed, fill })`, `S.arrow(a, b, { bend: 0.12, head: 'end' | 'both' | 'none', w })`, `S.rect(x, y, w, h, { fill, shadow, r })`, `S.circle(cx, cy, r, { fill })`, `S.ellipse(cx, cy, rx, ry, { fill })`, `S.cloud(x, y, w, h)`.
- Containers with text: `S.box(text, { x, y, w, h, fill })`, `S.bubble(text, { x, y, w, h, tail: [x, y], kind: 'speech' | 'thought' })`, `S.banner(text, { x, y, w, color })` (a ribbon), `S.sticky(text, { x, y, w: 34, color: 'yellow', rot })` (pops onto the page, then the text is written), `S.number(n, { x, y, r })` (a circled step number). In these calls `w`/`h` size the container; `lw` sets the outline width.
- Icons: `S.icon(name, { x, y, size: 26, accent, accent2, rot, flip })` (x, y = centre). Names: see `window.SN.icons` or the ICONS line below. Icons with a blank area (calendar pages, screens, signs, documents) give `h.slotX`/`h.slotY` for a label: `const c = S.icon('calendarPage', { x: 50, y: 60, size: 46 }); S.write('FEB 29', { x: c.slotX, y: c.slotY, size: 10, font: 'marker' });`
- People: `S.person({ x, y (the feet), size: 40, pose, face, hair, hat, beard, glasses, robe, shirt, pants, body: 'bean' | 'stick', facing: 1 | -1, holding })` and `S.face({ x, y, size, face, hair, hat, glasses, beard })` for a close-up head. Options are listed under PEOPLE below.
- Marks on other drawings (pass a handle or a box): `S.highlight(h)` (yellow highlighter), `S.underline(h, { kind: 'line' | 'squiggle' | 'double' })`, `S.circleIt(h)`, `S.strike(h, { kind: 'line' | 'x' })`, `S.erase(h)` (scribbled out), `S.check(x, y, size)`, `S.cross(x, y, size)`.
- Charts: `S.bars([{ label, value, color, text }], { x, y, w, h, max })` (axis, bars coloured in, labels written).
- Motion: `S.pop(h, { at })`, `S.shake(h, { at })`. Sounds: `S.sfx('ding' | 'pop' | 'swoosh' | 'page', { at })` (drawing sounds are automatic).
- Camera: every shot frames its panel; `S.cam.focus(h | [x, y, w, h], { at, dur })` zooms to part of the panel, `S.cam.panel({ at })` goes back to the whole panel, `S.cam.page({ at, dur: 1.6 })` pulls back to the whole page (the classic ending).

### Look (piece.json)
`"palette": "classic" | "pastel" | "mono"`, `"colors": { "red": "#d9433a" }`, `"layout": { "cols": { "9:16": 3, "16:9": 5 }, "gutter": 26, "margin": 22, "titleH": 26, "connectors": true, "frames": "none" | "box" | "round" }` (any layout value can be per format), `"glide": 0.75` (camera move between panels, s), `"speed": 1` (all drawing), `"pen": false` (hide the pen), `"spiral": false` (no spiral binding), `"grid": 5` (square size), `"captions": { "size": 74, "y": 0.712, "maxChars": 18, "highlight": true }` or `"captions": false`, `"music": { "mood": "study" | "bright" | "calm" | "none" }`, `"musicDb": -8`, `"seed": 1`.

## 4. Check, then export
- `$SN still <piece> shots sheet.png --scale 0.25 --cols 7` renders every shot (60% in); `late` (90% in) and `early` (15%) catch drawings that haven't finished before the cut, or a list of times `1.0,5.5,9`. Add `--format 16:9` for the wide cut. Look at the sheets.
- `$SN check <piece> [--format 16:9] [--all]` must say `text: PASS` and `deterministic: true` in each format you export. It fails text outside the safe zone (9:16: y 0.08-0.80, x 0.05-0.95 and left of 0.86 in the lower half), captions over text, two texts overlapping, drawings that leave their panel, unknown icons, words that `at` can't find, and frames that differ between two renders. Fix the scene, not the check.
- `$SN export <piece> out.mp4 [--format 16:9]` renders 1080x1920 (or 1920x1080) at 30 fps, H.264 + AAC at about -14 LUFS (music ducked under the voice), writes `out.srt` from the word times and deletes the frame cache.
- You can't hear the mix: run whisper on the final MP4 and say so; ask the user to listen once.

## 5. Deliver
Give the MP4 and SRT paths, the shot sheet, the check result, the weakest shot and the source list. Never post anywhere without the user's go-ahead.

## Gotchas
- The page keeps everything, so plan the panel before you draw: 3-6 things per panel, big and simple. Crowded panels read badly on a phone.
- Drawing takes time: an icon is ~0.6-1.2 s, a short word ~0.3 s. If something must land on a word, set `at` to that word and a short `dur`.
- In 9:16 the captions sit at ~71% of the height, under the panel; keep text in a panel's bottom-right corner short (the Shorts buttons sit on the right).
- Deterministic only: no `Math.random()` or the clock in a scene; use `window.SN.util.RNG(...)`.
- Original look only: these icons and people are drawn from scratch. Don't trace other artists' sketchnotes, icon sets or characters.
