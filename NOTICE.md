# Credits

sketchnote is original code by Haider Farooq (MIT, see LICENSE). Every drawing, icon, figure, paper texture and sound is made in code; there are no images, samples or recordings in the skill.

## Fonts (bundled in engine/fonts)
- **Caveat** by Impallari Type, SIL Open Font License 1.1 (engine/fonts/Caveat-OFL.txt). Copyright 2014 The Caveat Project Authors (https://github.com/googlefonts/caveat). Used for the handwriting.
- **Permanent Marker** by Font Diner, Apache License 2.0 (engine/fonts/PermanentMarker-LICENSE.txt). Used for titles and captions.

## Code
- tools/server.mjs, tools/voice.mjs, tools/align.mjs, tools/kokoro_lines.py and the render pipeline in tools/render.mjs come from the author's own MIT skills (terminal-news, toon-pov).
- No third-party drawing library is bundled. The hand-drawn look (wobble, overshoot, marker zig-zag fills) is written from scratch; the idea of sketchy rendering is well known from projects such as Rough.js (MIT), but none of its code is used.

## Tools it runs (installed separately, not bundled)
- Phonon, installed separately, for the voice: the `phonon-31m-en` model and its voices by Gradium (Apache-2.0, https://huggingface.co/gradium/phonon-31m-en and https://huggingface.co/gradium/phonon-voices) and the `ptts` package that runs them (MIT or Apache-2.0, https://github.com/gradium-ai/xn-ptts). Only this English 31m model: Gradium's other sizes are CC BY-NC.
- Playwright + Chromium (Apache 2.0), ffmpeg (LGPL/GPL builds), Kokoro TTS via kokoro-onnx (Apache 2.0 model and code), whisper.cpp (MIT) with the ggml-base.en model (MIT).
