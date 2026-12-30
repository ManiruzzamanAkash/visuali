import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Clock } from '../js/clock.js';
import { GestureReader } from '../js/gestures.js';
import { voiceFor } from '../js/ink.js';
import { heightOf, midiAt, midiOf, MOODS, noteCount } from '../js/music.js';
import { MAX_STROKES, Score } from '../js/score.js';

const A = 16 / 9;
const path = (f, n = 60) => Array.from({ length: n }, (_, i) => { const [x, y] = f(i / (n - 1)); return { x: x / A, y, u: i / (n - 1) }; });
const wobble = (p) => p.map((q, i) => ({ ...q, x: q.x + Math.sin(i * 7) * 0.002, y: q.y + Math.cos(i * 5) * 0.002 }));
const corners = (...pts) => path((u) => { const k = u * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(k)), f = k - i;
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; });

test('shape picks the instrument, even with a shaky hand', () => {
  const shapes = {
    string: [corners([0.2, 0.5], [1.2, 0.3]), path((u) => [0.2 + u, 0.5 + 0.12 * Math.sin(u * 8)]), path((u) => [0.5 + 0.3 * Math.cos(u * 3.1), 0.5 - 0.3 * Math.sin(u * 3.1)])],
    bell: [path((u) => [0.8 + 0.2 * Math.cos(u * 6.1), 0.5 + 0.2 * Math.sin(u * 6.1)]), corners([0.4, 0.3], [0.8, 0.3], [0.8, 0.7], [0.4, 0.7], [0.4, 0.31]), path((u) => [0.8 + (0.1 + u * 0.2) * Math.cos(u * 14), 0.5 + (0.1 + u * 0.2) * Math.sin(u * 14)])],
    buzz: [corners([0.2, 0.7], [0.35, 0.3], [0.5, 0.7], [0.65, 0.3], [0.8, 0.7])],
    drum: [path(() => [0.5, 0.5])],
  };
  for (const [voice, list] of Object.entries(shapes)) for (const [i, p] of list.entries()) {
    assert.equal(voiceFor(p, A), voice, `${voice} ${i}`);
    assert.equal(voiceFor(wobble(p), A), voice, `${voice} ${i} shaky`);
  }
});

test('every guide line sits on its note', () => {
  for (const mood of Object.keys(MOODS)) for (let d = 0; d < noteCount(mood); d++) assert.equal(midiAt(heightOf(d, mood), mood), midiOf(d, mood));
});

test('tempo changes do not jump, and sleeping does not cause a burst', () => {
  const clock = new Clock(0, 120);
  const before = clock.stepAt(3);
  clock.setTempo(60, 3);
  assert.equal(clock.stepAt(3), before);
  clock.due(3, 0.1);
  assert.ok(clock.due(600, 0.1).length <= 2);
});

const setup = () => { const notes = []; const score = new Score(new Clock(0, 120), (n) => notes.push(n)); score.aspect = A; return { notes, score }; };
const drawLine = (score, y = 0.5, t0 = 0) => {
  for (let i = 0; i <= 30; i++) score.move({ id: 'h', mode: 'draw', x: 0.1 + i * 0.025, y, t: t0 + i / 30 });
  score.move({ id: 'h', mode: 'open', x: 0.85, y, t: t0 + 1.03 });
};

test('a finished line loops', () => {
  const { notes, score } = setup();
  drawLine(score);
  assert.equal(score.strokes.length, 1);
  assert.equal(score.strokes[0].steps, 8);
  notes.length = 0;
  for (let t = 1.1; t < 5.1; t += 0.025) score.tick(t, 0.12);
  assert.equal(notes.length, 8, 'a flat line pulses on each beat');
});

test('one fast flick plucks once, a slow pass does not', () => {
  const { notes, score } = setup();
  drawLine(score);
  notes.length = 0;
  score.move({ id: 'f', mode: 'open', x: 0.5, y: 0.2, t: 3 });
  score.move({ id: 'f', mode: 'open', x: 0.5, y: 0.8, t: 3.033 });
  score.move({ id: 'f', mode: 'open', x: 0.5, y: 0.3, t: 3.066 });
  assert.equal(notes.length, 1);
  for (let i = 0; i <= 60; i++) score.move({ id: 's', mode: 'open', x: 0.4, y: 0.45 + i * 0.002, t: 5 + i / 30 });
  assert.equal(notes.length, 1);
});

test('erase, undo and the stroke limit', () => {
  const { score } = setup();
  for (let i = 0; i < MAX_STROKES + 3; i++) drawLine(score, 0.2, i * 2);
  assert.equal(score.strokes.length, MAX_STROKES);
  score.undo();
  assert.equal(score.strokes.length, MAX_STROKES - 1);
  score.move({ id: 'e', mode: 'erase', x: 0.5, y: 0.8, t: 99 });
  assert.equal(score.strokes.length, MAX_STROKES - 1);
  score.move({ id: 'e', mode: 'erase', x: 0.5, y: 0.22, t: 99.1 });
  assert.equal(score.strokes.length, 0);
});

/** A rough upright hand, 0.2 tall from wrist to middle knuckle. */
const handAt = (x, y, { gap = 1, fist = false } = {}) => {
  const p = (dx, dy) => ({ x: x + dx / A, y: y + dy });
  const l = Array.from({ length: 21 }, () => p(0, 0));
  l[0] = p(0, 0.2);
  for (const [tip, joint, dx] of [[8, 6, -0.05], [12, 10, 0], [16, 14, 0.04], [20, 18, 0.08]]) { l[joint] = p(dx, -0.08); l[tip] = p(dx, fist ? 0.04 : -0.18); }
  l[4] = { x: l[8].x - (gap * 0.2) / A, y: l[8].y };
  return l;
};

test('pinch has hysteresis and survives dropped frames and swapped order', () => {
  const g = new GestureReader();
  let t = 0;
  const read = (...found) => g.read(found, (t += 0.033), A);
  const [a, b] = read(handAt(0.3, 0.5), handAt(0.7, 0.5)).hands;
  assert.equal(a.mode, 'open');
  for (let i = 0; i < 4; i++) assert.equal(read(handAt(0.7, 0.5), handAt(0.3, 0.5, { gap: 0.2 })).hands[1].id, a.id);
  assert.equal(read(handAt(0.7, 0.5), handAt(0.3, 0.5, { gap: 0.4 })).hands[1].mode, 'draw');
  assert.deepEqual(read(handAt(0.7, 0.5)).lost, []);
  assert.equal(read(handAt(0.3, 0.5, { gap: 0.35 }), handAt(0.7, 0.5)).hands[0].mode, 'draw');
  assert.equal(read(handAt(0.3, 0.5, { gap: 0.6 })).hands[0].mode, 'open');
  t += 1;
  assert.ok(read().lost.includes(b.id));
});

test('a held fist erases and never draws', () => {
  const g = new GestureReader();
  const modes = Array.from({ length: 12 }, (_, i) => g.read([handAt(0.5, 0.5, { gap: 0.1, fist: true })], 1 + i / 30, A).hands[0].mode);
  assert.ok(!modes.includes('draw'));
  assert.equal(modes.at(-1), 'erase');
});

test('a pinch for a single frame is a flick, not a dot', () => {
  const g = new GestureReader();
  const modes = [1, 0.1, 1, 1].map((gap, i) => g.read([handAt(0.5, 0.5, { gap })], 1 + i / 30, A).hands[0].mode);
  assert.ok(!modes.includes('draw'));
});

test('two pinches pull one silent string that shorter makes higher', () => {
  const pull = (width) => {
    const { notes, score } = setup();
    const at = (id, mode, x, t) => score.move({ id, mode, x, y: 0.5, t });
    at('l', 'draw', 0.48, 0); at('r', 'draw', 0.52, 0.1);
    for (let i = 1; i <= 10; i++) { at('l', 'draw', 0.5 - (width / 2) * (i / 10), 0.1 + i / 30); at('r', 'draw', 0.5 + (width / 2) * (i / 10), 0.1 + i / 30); }
    at('l', 'open', 0.5 - width / 2, 0.5); at('r', 'open', 0.5 + width / 2, 0.6);
    assert.equal(score.strokes.length, 1, 'the hand that lets go last leaves no extra line');
    notes.length = 0;
    for (let t = 1; t < 4; t += 0.025) score.tick(t, 0.12);
    assert.equal(notes.length, 0);
    score.move({ id: 'f', mode: 'open', x: 0.5, y: 0.2, t: 5 });
    score.move({ id: 'f', mode: 'open', x: 0.5, y: 0.8, t: 5.03 });
    assert.equal(notes.length, 1);
    const { midi } = notes[0];
    at('g', 'draw', 0.5 + width / 2, 6); at('g', 'draw', 0.9, 6.1);
    score.move({ id: 'f', mode: 'open', x: 0.5, y: 0.2, t: 6.13 });
    assert.ok(notes.at(-1).midi < midi, 'bending it longer while plucking plays lower');
    at('f', 'draw', 0.3, 6.2); at('f', 'open', 0.3, 6.3);
    assert.equal(score.strokes.length, 1, 'a flick that touches fingers is not a drum');
    return midi;
  };
  assert.ok(pull(0.2) > pull(0.5));
});
