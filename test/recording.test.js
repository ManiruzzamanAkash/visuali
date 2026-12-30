import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toLines } from '../js/lyrics.js';
import { arrange, fileName, toWav } from '../js/recording.js';
import { compose } from '../js/song.js';

const drum = { points: [{ x: 0.5, y: 0.9, u: 0 }, { x: 0.5, y: 0.9, u: 1 }], voice: 'drum', startStep: 36, steps: 16, kicks: [] };
const base = { start: 32, mood: 'dreamy', tempo: 120, aspect: 16 / 9 }; // a step lasts 0.125 s

test('a file holds one whole round of the song, from its first beat', () => {
  const song = compose(toLines('Hello window\nHello moon').lines, 'dreamy');
  const { notes, seconds } = arrange({ ...base, song, loops: [] });
  assert.equal(seconds, song.steps * 0.125);
  assert.equal(notes[0].when, 0);
  assert.equal(notes.filter((n) => n.voice === 'voice').length, 7);
  assert.ok(notes.every((n) => n.when >= 0 && n.when < seconds));
});

test('loops keep their place against the song, and work without one', () => {
  const song = compose(toLines('Hello').lines, 'dreamy');
  const own = (list) => list.filter((n) => n.stroke?.voice === 'drum').map((n) => n.when);
  assert.deepEqual(own(arrange({ ...base, song, loops: [drum] }).notes), [0.5, 2.5]);
  assert.equal(own(arrange({ ...base, song: null, loops: [drum] }).notes).length, 8);
});

test('WAV header and safe file names', async () => {
  const wav = toWav([new Float32Array([0, 1]), new Float32Array([0, -1])]);
  const view = new DataView(await wav.arrayBuffer());
  assert.equal(view.byteLength, 52);
  assert.equal(view.getUint32(40, true), 8);
  assert.equal(view.getInt16(48, true), 32767);
  const named = (text) => fileName(toLines(text).lines[0], 'mp3');
  assert.equal(named("Moonlight on the river, don't / go: home"), 'visuali-moonlight-on-the-river-dont-go.mp3');
  assert.equal(named('আকাশ জুড়ে / রং?'), 'visuali-আকাশ-জুড়ে-রং.mp3'.normalize('NFC'));
  assert.equal(named('../../etc/passwd'), 'visuali-etc-passwd.mp3');
  assert.equal(fileName(undefined, 'wav'), 'visuali-my-loops.wav');
});
