// Why 1900 wasn't a leap year: one notebook page, nine panels, filled in as the narration goes.
// Coordinates are panel units (0..100 across a panel, y down). Times: seconds into the shot or a spoken word.
const { scenes } = window.SN;

scenes.hook = (S) => {
  S.panel('hook');
  // already on the page when the video starts
  S.title('1900', { x: 50, y: 14, size: 22, at: -2.6, dur: 0.6 });
  const cal = S.icon('calendarPage', { x: 50, y: 65, size: 66, accent: 'red', at: -1.9, dur: 0.9 });
  S.write('FEB 29', { x: cal.slotX ?? 50, y: cal.slotY ?? 69, size: 8.5, font: 'marker', at: -0.8, dur: 0.5 });
  S.write('leap year?', { x: 50, y: 29, size: 9, color: 'blue', at: 'leap', dur: 0.55 });
  const x = S.cross(50, 66, 40, { at: "wasn't", w: 2.8, dur: 0.3 });
  S.shake(x, { at: x.end, dur: 0.4 });
};

scenes.orbit = (S) => {
  S.panel('orbit');
  S.icon('sun', { x: 50, y: 42, size: 30, accent: 'yellow', at: 'takes' });
  S.ellipse(50, 42, 41, 21, { w: 0.75, at: 'about', dur: 0.7 });
  S.icon('earth', { x: 81, y: 56, size: 16, accent: 'blue', accent2: 'green' });
  S.arrow([27, 23.5], [63, 21.8], { bend: -0.12, w: 0.85, at: 'around' });
  const d = S.title('365 ¼ days', { x: 50, y: 84, size: 12, at: '365', dur: 1.1 });
  S.underline(d, { color: 'blue', kind: 'squiggle', at: 'days' });
};

scenes.caesar = (S) => {
  S.panel('caesar');
  S.person({ x: 26, y: 95, size: 82, pose: 'present', face: 'smile', hat: 'laurel', robe: true, shirt: 'red', at: 'so', dur: 1.5 });
  S.write('Julius Caesar', { x: 26, y: 9, size: 8.5, color: 'red', at: "caesar's", dur: 0.7 });
  const cal = S.icon('calendar', { x: 74, y: 44, size: 36, accent: 'blue', at: 'calendar' });
  S.write('+1 day', { x: cal.slotX ?? 74, y: cal.slotY ?? 48, size: 9, font: 'marker', color: 'red', at: 'leap', dur: 0.4 });
  S.write('every 4 years', { x: 74, y: 76, size: 9, at: 'every' });
};

scenes.exact = (S) => {
  S.panel('exact');
  S.write('a real year:', { x: 50, y: 13, size: 9, at: 'year' });
  const v = S.title('365.2422 days', { x: 50, y: 29, size: 10.5, at: '365.2422', dur: 1.3 });
  S.highlight(v, { at: 'days' });
  S.write("Caesar's year: 365.25", { x: 50, y: 47, size: 8.5, color: 'red', at: 3.0, dur: 0.9 });
};
scenes.minutes = (S) => {
  S.icon('stopwatch', { x: 25, y: 76, size: 30, accent: 'red', at: 'calendar' });
  S.title('+11 min', { x: 68, y: 72, size: 12, color: 'red', at: '11', dur: 0.6 });
  S.write('every year', { x: 68, y: 87, size: 8.5, at: 'every' });
};

scenes.drift = (S) => {
  S.panel('drift');
  S.write('Caesar', { x: 15, y: 18, size: 8.5, at: 0.7 });
  S.write('1500s', { x: 85, y: 18, size: 8.5, font: 'marker', at: '1500s' });
  S.arrow([7, 29], [93, 29], { bend: 0, w: 0.9, dur: 0.5 });
  const t0 = S.at('those');
  for (let i = 0; i < 6; i++) S.icon('clock', { x: 14 + i * 14.4, y: 44, size: 11, at: t0 + i * 0.2, dur: 0.3, chain: false, sound: i === 0 });
  const d = S.title('+10 days', { x: 50, y: 72, size: 15, color: 'red', at: 'ten', dur: 0.6 });
  S.circleIt(d, { at: 'days', color: 'red', dur: 0.4 });
};

scenes.pope = (S) => {
  S.panel('pope');
  S.write('1582', { x: 74, y: 12, size: 13, font: 'marker', at: '1582', dur: 0.5 });
  S.person({ x: 27, y: 96, size: 80, pose: 'hold', holding: 'scroll', hat: 'mitre', robe: true, shirt: 'white', face: 'neutral', at: 'in', dur: 1.5 });
  S.write('Pope Gregory XIII', { x: 74, y: 26, size: 8, color: 'purple', at: 'gregory', dur: 0.6 });
};
scenes.oct = (S) => {
  S.box('Oct 4', { x: 69, y: 50, w: 34, h: 16, fill: 'sky', size: 9, font: 'marker', at: 'october', dur: 0.8 });
  S.arrow([69, 60], [69, 70], { bend: 0, w: 0.9, at: 'followed', dur: 0.3 });
  const b = S.box('Oct 15', { x: 69, y: 81, w: 34, h: 16, fill: 'yellow', size: 9, font: 'marker', at: 'by', dur: 0.8 });
  S.write('10 days gone', { x: 69, y: 95, size: 6.5, color: 'red', at: b.end + 0.1, dur: 0.5 });
};

scenes.rule = (S) => {
  S.panel('rule');
  S.sticky('÷ 4 = leap day', { x: 29, y: 23, w: 38, color: 'yellow', rot: -4, at: 'rule' });
  S.arrow([47, 28], [56, 38], { bend: -0.25, w: 0.8, at: 'years' });
  S.sticky('ends in 00 = skip', { x: 70, y: 50, w: 38, color: 'pink', rot: 3, at: 'ending' });
  S.arrow([56, 68], [47, 74], { bend: -0.25, w: 0.8, at: 'unless' });
  S.sticky('÷ 400 = keep it', { x: 31, y: 79, w: 38, color: 'sky', rot: -2, at: 'divide' });
};

scenes.years = (S) => {
  S.panel('years');
  const a = S.title('1700', { x: 20, y: 16, size: 11, at: '1700', dur: 0.4 }), b = S.title('1800', { x: 50, y: 16, size: 11, at: '1800', dur: 0.4 }), c = S.title('1900', { x: 80, y: 16, size: 11, at: '1900', dur: 0.4 });
  S.strike(a, { at: 'got', dur: 0.2 }); S.strike(b, { at: 'no', dur: 0.2 }); S.strike(c, { at: 'leap', dur: 0.2 });
  const d = S.title('2000', { x: 46, y: 43, size: 16, color: 'green', at: '2000', dur: 0.5 });
  S.circleIt(d, { color: 'green', at: 'did', dur: 0.4 });
  S.check(80, 42, 13, { at: 'did' });
};
scenes.next = (S) => {
  S.write('next to skip:', { x: 50, y: 67, size: 9, at: 'next' });
  const e = S.title('2100', { x: 50, y: 83, size: 14, color: 'red', at: '2100', dur: 0.4 });
  S.strike(e, { kind: 'x', at: e.end + 0.05, dur: 0.25 });
};

scenes.payoff = (S) => {
  S.panel('payoff');
  S.icon('cake', { x: 27, y: 40, size: 40, accent: 'pink', at: 'baby' });
  S.write('born', { x: 73, y: 12, size: 8, at: 'born' });
  S.write('29 Feb 2096', { x: 73, y: 24, size: 9, font: 'marker', at: '29th', dur: 0.8 });
  S.arrow([73, 32], [73, 47], { bend: 0.15, w: 0.85, at: 'will' });
  S.write('next: 2104', { x: 73, y: 56, size: 9, font: 'marker', color: 'blue', at: 'wait', dur: 0.6 });
  const y = S.title('8 years!', { x: 50, y: 82, size: 15, color: 'red', at: 'eight', dur: 0.5 });
  S.highlight(y, { at: 'for' });
  S.cam.page({ at: 'birthday', dur: 1.8 });
};
