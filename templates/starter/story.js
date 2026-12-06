// sketchnote starter: one scene per voice line (scenes.<line id>). Coordinates are panel units: 0..100 across a
// panel, y down. Times are seconds into the shot or a spoken word ('arrows' = when the narrator says "arrows").
// Everything stays on the page once drawn; S.panel('name') moves to a new square panel (the camera follows).
const { scenes } = window.SN;

scenes.hook = (S) => {
  S.panel('intro');
  S.title('HELLO!', { x: 50, y: 22, size: 18, at: 0.1 });
  S.icon('lightbulb', { x: 50, y: 58, size: 38, at: 'draws' });
  S.write('drawn live', { x: 50, y: 88, size: 10, color: 'blue', at: 'talk' });
};

scenes.parts = (S) => {
  S.panel('parts');
  const w = S.box('words', { x: 28, y: 22, w: 36, h: 16, at: 'words' });
  S.arrow([48, 22], [64, 40], { bend: -0.2, at: 'arrows' });
  S.icon('rocket', { x: 74, y: 50, size: 30, accent: 'red', at: 'icons' });
  S.person({ x: 28, y: 92, size: 46, pose: 'wave', face: 'happy', shirt: 'green', at: 'people' });
  S.highlight(w, { at: 'marker' });
};

scenes.local = (S) => {
  S.panel('local');
  S.icon('laptop', { x: 50, y: 40, size: 50, at: 'runs' });
  const f = S.title('FREE', { x: 50, y: 82, size: 16, color: 'red', at: 'free' });
  S.circleIt(f, { at: f.end + 0.1 });
  S.cam.page({ at: 'free', dur: 1.4 });
};
