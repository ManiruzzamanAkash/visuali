import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeStroke, makeString } from '../js/ink.js';
import { bassTip, beatOf, beatTip, finishTip, Hold, LESSON, melodyTip, offBeatDot, spaceTip } from '../js/lesson.js';
import { MOODS } from '../js/music.js';
import { notesPerBar } from '../js/score.js';

const ASPECT = 1.6;
const work = (strokes, more = {}) => ({ strokes, before: [], mood: 'dreamy', moodPicked: false, ...more });
const dot = (step, y = 0.9) => makeStroke([{ x: 0.5, y, u: 0 }], step, 1, ASPECT);
const curve = (f, start = 0, steps = 32) => makeStroke(Array.from({ length: 60 }, (_, i) => ({ x: 0.1 + 0.8 * i / 59, y: f(i / 59), u: i / 59 })), start, steps, ASPECT);
const flat = (y, start = 0) => curve(() => y, start);
const [beat, bass, melody, space] = LESSON;

test('every step has a short text, and its example earns the praise of that step', () => {
  assert.deepEqual(LESSON.map((s) => s.title), ['Beat', 'Bass', 'Melody', 'Space', 'Finish']);
  for (const step of LESSON) assert.ok(step.task.length < 130 && (step.example || step.exampleMood in MOODS), step.title);
  for (const aspect of [0.7, 1, 1.6, 2.4]) for (const shift of [0, 1, 3]) for (const mood of Object.keys(MOODS)) {
    const dots = beat.example(aspect, shift);
    assert.equal(beatOf(dots), shift);
    for (const [step, strokes] of [[beat, dots], [bass, [...dots, ...bass.example(aspect, shift)]], [melody, melody.example(aspect, shift)]]) {
      const tip = step.tip(work(strokes, { mood }));
      assert.ok(tip.done, `${step.title} ${aspect} ${shift} ${mood}: ${tip.text}`);
    }
    assert.ok(!spaceTip(work(space.example(aspect, shift), { mood, before: space.example(aspect, shift) })).done);
  }
});

test('beat: enough dots, on different lights, evenly placed', () => {
  assert.match(beatTip(work([])).text, /Tap a dot/);
  assert.match(beatTip(work([dot(0), dot(4)])).text, /another dot/);
  assert.match(beatTip(work([dot(0), dot(16), dot(4)])).text, /same moment/);
  assert.match(beatTip(work([dot(0), dot(4), dot(7), dot(12)])).text, /ringed dot lands between/);
  assert.match(beatTip(work([dot(1), dot(5), dot(9)])).text, /some dots low/);
  assert.equal(beatTip(work([dot(1), dot(5), dot(9)])).wrong, undefined);
  assert.match(beatTip(work([dot(33, 0.9), dot(5, 0.5), dot(9)])).text, /big drum and a lighter/);
});

test('the tip names the stroke that is wrong, not the newest one', () => {
  const early = dot(5), dots = [early, dot(16), dot(20, 0.5), dot(24), dot(28, 0.5)];
  assert.equal(beatTip(work(dots)).wrong, early);
  assert.ok(beatTip(work(dots.filter((s) => s !== early))).done);
  const odd = [dot(1), dot(5), dot(8), dot(9)];
  assert.equal(offBeatDot(odd), odd[2]); // most are off the lights together, so the one on a light is out
  const draw = [dot(0), dot(3), dot(4), dot(7)];
  assert.equal(offBeatDot(draw), draw[1]);
  const bassLine = flat(0.9, 1), strokes = [dot(0), bassLine, flat(0.2), dot(4)];
  assert.equal(bassTip(work(strokes)).wrong, bassLine);
  const busy = curve((u) => 0.8 + 0.15 * Math.sin(u * 60), 0, 16);
  assert.equal(bassTip(work([dot(0), busy, dot(4)])).wrong, busy);
});

test('bass: low, calm, and starting on the beat', () => {
  assert.match(bassTip(work([dot(0)])).text, /Draw one slow/);
  assert.match(bassTip(work([flat(0.2)])).text, /high up/);
  assert.match(bassTip(work([dot(0), curve((u) => 0.8 + 0.15 * Math.sin(u * 60), 0, 16)])).text, /a lot of notes/);
  assert.match(bassTip(work([flat(0.9)])).text, /Add a few dots/);
  assert.match(bassTip(work([dot(1), flat(0.9, 0)])).text, /between the beats/);
  assert.ok(bassTip(work([dot(1), flat(0.9, 5)])).done);
});

test('melody: a wave repeated with a small change', () => {
  const wave = (u) => 0.3 + 0.1 * Math.sin(u * 4 * Math.PI);
  assert.match(melodyTip(work([flat(0.9)])).text, /upper half/);
  assert.match(melodyTip(work([flat(0.3)])).text, /hardly moves/);
  assert.match(melodyTip(work([curve(wave)])).text, /the same/);
  assert.match(melodyTip(work([curve((u) => (u < 0.5 ? wave(u) : 0.3 - 0.1 * Math.sin(u * 4 * Math.PI)))])).text, /quite different/);
  assert.ok(melodyTip(work([curve((u) => wave(u) - (u > 0.8 ? 0.12 : 0))])).done);
  // Nobody draws the same wave twice: the second one is a little late and shaky here.
  assert.ok(melodyTip(work([curve((u) => (u < 0.5 ? wave(u) : wave(u - 0.03) + 0.02 * Math.sin(u * 50)))])).done);
});

test('space: judged by what was taken away since the step began', () => {
  const busy = [flat(0.3), flat(0.5), flat(0.8), dot(0)];
  assert.match(spaceTip(work(busy, { before: busy })).text, /13 notes in every bar/);
  assert.match(spaceTip(work(busy.slice(1), { before: busy })).text, /4 fewer notes/);
  assert.match(spaceTip(work([...busy, flat(0.2)], { before: busy })).text, /added/);
  assert.ok(spaceTip(work([dot(0)], { before: [dot(0)] })).done);
});

test('finish: something to save, then a mood', () => {
  assert.match(finishTip(work([])).text, /nothing to save/);
  assert.match(finishTip(work([dot(0)])).text, /Pick a mood/);
  assert.ok(finishTip(work([dot(0)], { moodPicked: true })).done);
});

test('notes in a bar are counted as they are played', () => {
  assert.equal(notesPerBar(dot(3), 'dreamy'), 1);
  assert.equal(notesPerBar(flat(0.5), 'dreamy'), 4);
  assert.equal(notesPerBar(makeString({ x: 0.1, y: 0.5 }, { x: 0.6, y: 0.5 }, ASPECT), 'dreamy'), 0);
});

test('a resting hand presses once, and again only after it has left', () => {
  const hold = new Hold(), at = (t, on = true) => hold.move('hand-1', on, t);
  assert.equal(at(0), 0);
  assert.ok(at(0.5) > 0.4 && at(0.5) < 0.5);
  assert.equal(at(1.2), 1);
  assert.equal(at(3), 0);
  assert.equal(at(3.1, false), 0);
  assert.equal(at(4), 0);
  assert.equal(at(5.2), 1);
});
