import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { test } from 'node:test';
import { creditFor, loadSound, readSound, recordingOf, sampleFor, SETS, SOUNDS, startOf } from '../js/samples.js';

const note = (voice, midi, y = 0.5) => ({ voice, midi, y, when: 0, power: 1, x: 0.5 });

test('the nearest recording is played at the speed that gives the right pitch', () => {
  for (const [sound, set] of [['piano-drums', 'piano'], ['guitar-tabla', 'guitar']]) {
    for (let midi = 33; midi <= 98; midi++) {
      const { set: used, file, rate } = sampleFor(note('string', midi), sound);
      assert.equal(used, set);
      assert.ok(Math.abs(file + 12 * Math.log2(rate) - midi) < 1e-9);
      if (midi <= 84) assert.ok(Math.abs(file - midi) <= 5, `${set} ${midi} from ${file}`);
    }
  }
  // Shapes keep their own register: a loop is an octave up and a zigzag an octave down, as on the synth.
  const pitch = (voice) => { const { file, rate } = sampleFor(note(voice, 60), 'piano-drums'); return Math.round(file + 12 * Math.log2(rate)); };
  assert.deepEqual(['string', 'bell', 'buzz'].map(pitch), [60, 72, 48]);
});

test('drums follow the height, and the synth keeps what has no recording', () => {
  const zones = (voice) => [0.95, 0.65, 0.5, 0.1].map((y) => sampleFor(note(voice, 0, y), 'piano-tabla').file);
  assert.deepEqual(zones('drum'), ['low', 'low', 'mid', 'high']);
  assert.deepEqual(zones('hand'), ['low', 'mid', 'mid', 'mid']);
  for (const voice of ['voice', 'bowed', 'flute', 'bass']) assert.equal(sampleFor(note(voice, 60), 'piano-drums'), null);
  for (const voice of ['string', 'drum', 'hand', 'piano']) assert.equal(sampleFor(note(voice, 60), 'synth'), null);
});

test('unknown sounds become the synth', () => {
  for (const bad of [undefined, null, 5, 'toString', '__proto__', ['synth'], 'organ']) assert.equal(readSound(bad), 'synth');
  for (const name of Object.keys(SOUNDS)) assert.equal(readSound(name), name);
});

test('silence in front of a recording is skipped', () => {
  assert.ok(Math.abs(startOf(new Float32Array([0, 0, 0.5]), 100) - 0.018) < 1e-9);
  assert.equal(startOf(new Float32Array(10), 100), 0);
});

test('every recording is there, small, and credited', async () => {
  const root = new URL('../samples/', import.meta.url);
  const credits = await readFile(new URL('../credits.html', import.meta.url), 'utf8');
  assert.deepEqual((await readdir(root)).filter((name) => !name.startsWith('.')).sort(), Object.keys(SETS).sort());
  let bytes = 0;
  for (const [set, files] of Object.entries(SETS)) {
    assert.match(credits, new RegExp(`<h2>${set}</h2>`, 'i'));
    assert.equal((await readdir(new URL(`${set}/`, root))).filter((name) => name.endsWith('.mp3')).length, files.length);
    for (const file of files) bytes += (await stat(new URL(`${set}/${file}.mp3`, root))).size;
  }
  assert.ok(bytes < 700_000);
  assert.ok(creditFor('piano-tabla').includes('sankalp') && credits.includes('sankalp') && !creditFor('piano-drums'));
});

test('a failed download falls back, and the next try loads each file once', async (t) => {
  let fail = true;
  const asked = [];
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async (url) => { asked.push(String(url)); return new Response('x', { status: fail ? 404 : 200 }); });
  globalThis.OfflineAudioContext = class { async decodeAudioData() { return { sampleRate: 10, getChannelData: () => new Float32Array([1]) }; } };
  t.after(() => { delete globalThis.OfflineAudioContext; });
  assert.equal(await loadSound('piano-drums'), false);
  assert.equal(recordingOf('piano', 57), undefined);
  fail = false;
  asked.length = 0;
  assert.deepEqual(await Promise.all([loadSound('piano-drums'), loadSound('piano-drums')]), [true, true]);
  assert.equal(await loadSound('piano-tabla'), true);
  assert.equal(asked.length, SETS.piano.length + SETS.drums.length + SETS.tabla.length);
  assert.ok(recordingOf('piano', 57));
  assert.equal(await loadSound('synth'), true);
});
