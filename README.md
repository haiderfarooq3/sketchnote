# sketchnote

Hand-drawn notebook explainer videos, made in code. A page of grid paper fills up with marker doodles while a narrator talks: words write themselves in handwriting, arrows and boxes draw in stroke by stroke, sticky notes pop on, little bean-people and 90 hand-drawn icons appear, a marker pen moves over the paper, and the camera glides from panel to panel. At the end it pulls back to show the whole page as a one-page summary.

It is a [Claude Code](https://claude.com/claude-code) skill: you give Claude a topic, it writes and checks the script, records the voice, lays out the page and renders the video. Everything is free and runs on your own computer: no API keys, no paid voices, no stock footage.

Demo Short: [Why 1900 wasn't a leap year](https://youtube.com/shorts/AyHWzrl3Tao) (leap years and the 1582 calendar change; public from December 17, 2026).

Write-up: https://haiderfarooq.dev/blog/sketchnote-hand-drawn-notebook-videos-in-code

![Frames from the demo](docs/demo-frames.jpg)

A 540x960 preview of the first 21 seconds is in [docs/demo.mp4](docs/demo.mp4).

## What you get
- 9:16 (Shorts, Reels, TikTok) and 16:9 from the same piece, 1080p at 30 fps, H.264 + AAC at about -14 LUFS, plus an SRT caption file.
- One page per video: square panels in a snake layout joined by hand-drawn arrows. Everything stays on the page once it is drawn.
- Drawing kit: handwriting and marker lettering, lines, arrows, boxes, circles, clouds, speech and thought bubbles, banners, sticky notes, circled step numbers, bar charts, highlighter, underlines, circling, crossing out, check marks.
- About 95 hand-drawn icons (calendars, clocks, sun and planets, money, devices, science, bones and fossils, transport, nature, symbols) and sketchnote people with 11 poses, 11 faces, hats (pope's mitre, Roman laurel, crown, hard hat...) and held props.
- A marker pen that follows every stroke, word-by-word captions on a strip of tape with the spoken word highlighted, marker scribble sounds, and a calm music bed, all generated in code.
- A `check` step that fails text outside the Shorts safe zone, captions covering text, overlapping labels, drawings leaving their panel, and frames that render differently twice.

## Install
Needs Node 18+, ffmpeg, Python 3.9 or newer for the narrator, and whisper.cpp with `ggml-base.en.bin`. `voice --setup` below installs the narrator, Phonon (free, about 100 MB with its model). The older Kokoro voices are optional: `pip install kokoro-onnx soundfile` plus the Kokoro model files.

```bash
git clone https://github.com/haiderfarooq3/sketchnote ~/.claude/skills/sketchnote
cd ~/.claude/skills/sketchnote && npm install && npx playwright install chromium
node bin/sketchnote.mjs voice --setup
node bin/sketchnote.mjs doctor
```
`doctor` lists anything missing and how to get it.

## Use
Ask Claude Code for "a sketchnote video about why we have leap years" (or any explainer). By hand:

```bash
SN="node ~/.claude/skills/sketchnote/bin/sketchnote.mjs"
$SN new pieces/leap-year --from leap-year     # the full worked example
$SN voice pieces/leap-year                    # Phonon voice + whisper word timing
$SN still pieces/leap-year shots sheet.png --scale 0.25 --cols 7
$SN check pieces/leap-year                    # and --format 16:9
$SN export pieces/leap-year leap-year.mp4     # and --format 16:9
```
Scenes are plain JavaScript, one per spoken line:

```js
scenes.orbit = (S) => {
  S.panel('orbit');
  S.icon('sun', { x: 50, y: 42, size: 30, at: 'takes' });
  S.ellipse(50, 42, 41, 21, { at: 'about' });
  S.icon('earth', { x: 81, y: 56, size: 16 });
  const d = S.title('365 ¼ days', { x: 50, y: 84, size: 12, at: '365' });
  S.underline(d, { color: 'blue', kind: 'squiggle', at: 'days' });
};
```
See [SKILL.md](SKILL.md) for every call and option.

## The voice

The narrator is [Phonon](https://huggingface.co/gradium/phonon-31m-en), a small open voice model that runs on your own CPU. It reads English only. The model and its voices are Apache 2.0, so you can use them in paid work too.

- `Miles` (the default here): drops low and comes back up. For stories, twists, how things work
- `Preston`: low, steady, clear. For facts, numbers, news, documentary
- `Juniper`: a warm woman's voice. For gentle and personal stories
- `Sterling`: a showman. For old newsreels, ads
- `Micah`: bright and quick. For light, funny videos

Pick one with `--voice Preston`, or put `"voice": "Preston"` at the top of `voice/script.json`. The older Kokoro voices still work: name one (`--voice am_michael`) or add `--engine kokoro`. A script that already names a Kokoro voice keeps it. A line that isn't in English goes to Kokoro too, which reads it with English sounds.

## Tested on
- Windows 11 (Intel Iris Xe): PowerShell, Node 26, Chromium from Playwright, ffmpeg 9, Phonon and Kokoro (through `KOKORO_PY`), whisper.cpp at `~/.cache/whisper`. A 57 s Short renders in about 2 minutes.
- macOS and Linux: not tested yet. Nothing in the code is Windows-only (paths go through Node's path module and the renderer picks Metal or Vulkan for Chromium), so it should run; for the Kokoro voices, set `KOKORO_PY` if your default `python3` lacks kokoro-onnx. Reports welcome.

## Credits and licence
MIT, see [LICENSE](LICENSE). Fonts: Caveat (SIL OFL 1.1) and Permanent Marker (Apache 2.0), licences in `engine/fonts`. Details in [NOTICE.md](NOTICE.md).

Want one made for your product or channel instead? [Pick a style and say what it's for](https://haiderfarooq.dev/content?style=sketchnote#start). Or ask for [a style of your own](https://haiderfarooq.dev/content?style=own#start), as finished videos or as a skill like this one.
