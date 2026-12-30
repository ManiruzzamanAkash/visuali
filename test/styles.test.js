import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Clock } from '../js/clock.js';
import { toLines } from '../js/lyrics.js';
import { MOODS } from '../js/music.js';
import { arrange, fileName } from '../js/recording.js';
import { compose, SongPlayer } from '../js/song.js';
import { FIRST_MIX, LEADS, mixLabel, readMix, STYLES } from '../js/styles.js';

const { lines } = toLines('Paper boats on the water\nCount the lamps along the way\nপাতা ঝরে পথের ধারে\nPaper boats on the water');
const styles = Object.keys(STYLES), leads = Object.keys(LEADS);
const played = (mix, mood = 'dreamy', tune = 1) =>
  arrange({ song: compose(lines, mood, tune), loops: [], start: 0, mood, tempo: 120, aspect: 1.7, mix: { tune, ...mix } }).notes;
/** Two moods use five-note scales. A power chord may use any note of the full key. */
const KEY_OF = { dreamy: [0, 2, 4, 5, 7, 9, 11], midnight: [0, 2, 3, 5, 7, 8, 10] };
const melody = (notes) => notes.filter((n) => n.stroke);
const backing = (notes) => notes.filter((n) => !n.stroke);

test('every style and lead gives playable notes in key', () => {
  for (const [mood, { root, steps }] of Object.entries(MOODS)) {
    const inKey = (midi, scale = steps) => scale.includes((((midi - root) % 12) + 12) % 12);
    for (const style of styles) for (const lead of leads) {
      const notes = played({ style, lead }, mood);
      for (const n of notes) {
        assert.ok(Number.isFinite(n.when) && n.power > 0 && n.power <= 1, `${style} ${lead}`);
        if (n.voice === 'drum' || n.voice === 'hand') continue;
        assert.ok(n.midi >= 24 && n.midi <= 96 && inKey(n.midi), `${style} ${lead} ${mood}: ${n.voice} ${n.midi}`);
        assert.ok(n.length > 0);
        if (n.voice === 'guitar') assert.ok(inKey(n.midi + 7, KEY_OF[mood]), `power chord in ${mood}`);
      }
      assert.ok(melody(notes).every((n) => n.voice === LEADS[lead].voice));
    }
  }
});

test('the melody is the same in every style, and another tune number changes only the pitches', () => {
  const pitches = (notes) => melody(notes).map((n) => n.midi);
  const want = pitches(played(FIRST_MIX));
  for (const style of styles) for (const lead of leads) assert.deepEqual(pitches(played({ style, lead })), want);
  assert.notDeepEqual(pitches(played(FIRST_MIX, 'dreamy', 2)), want);
  const timing = (song) => song.lines.map((l) => [l.end, l.text, l.notes.map((n) => [n.step, n.length, n.word])]);
  assert.deepEqual(timing(compose(lines, 'dreamy', 7)), timing(compose(lines, 'dreamy')));
});

test('styles differ in what is played, not only in tempo', () => {
  const patterns = styles.map((style) => JSON.stringify(backing(played({ style, lead: 'voice' })).map((n) => [n.voice, n.midi, n.y, n.when])));
  assert.equal(new Set(patterns).size, styles.length);
  for (const style of ['solo', 'classical']) assert.ok(!backing(played({ style, lead: 'voice' })).some((n) => n.voice === 'drum' || n.voice === 'hand'));
});

test('the first mix is the song as it was before there were styles', () => {
  const bar = backing(played(FIRST_MIX)).filter((n) => n.when < 2);
  const at = (voice) => bar.filter((n) => n.voice === voice).map((n) => [Math.round(n.when / 0.125), n.power]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(at('drum'), [[0, 0.6], [2, 0.4], [4, 0.4], [6, 0.4], [10, 0.6], [10, 0.4], [12, 0.4], [14, 0.4]]);
  assert.deepEqual(at('bass'), [[0, 0.7], [6, 0.5], [8, 0.5]]);
  assert.ok(melody(played(FIRST_MIX)).every((n) => n.voice === 'voice' && n.power === 0.7));
});

test('a change waits for the next bar and neither drops nor repeats a note', () => {
  const notes = [], clock = new Clock(0, 120);
  const player = new SongPlayer(clock, (n) => notes.push({ ...n, step }));
  const one = compose(lines, 'dreamy'), two = compose(lines, 'dreamy', 2);
  let step = 0, changes = 0;
  player.play(one, 0);
  const begin = player.start;
  for (let now = 0; step < begin + one.steps - 1; now += 0.025) {
    for (const due of clock.due(now, 0.12)) {
      step = due.step;
      if (step >= begin + one.steps) break;
      if (step === begin + 21) {
        player.change({ mix: { style: 'band', lead: 'voice', tune: 1 } });
        player.change({ song: two, mix: { style: 'folk', lead: 'flute', tune: 2 }, then: () => { changes++; clock.setTempo(90, now); } });
      }
      player.playStep(step, due.when);
    }
  }
  const sung = melody(notes);
  assert.equal(changes, 1);
  assert.deepEqual(sung.map((n) => n.step - begin), one.lines.flatMap((l) => l.notes.map((n) => n.step)));
  assert.ok(sung.every((n) => n.voice === (n.step < begin + 32 ? 'voice' : 'flute')));
  assert.ok(!notes.some((n) => n.voice === 'guitar'), 'the first of two quick choices is never heard');
  const later = (song) => song.lines.flatMap((l) => l.notes).filter((n) => n.step >= 32).map((n) => n.degree);
  assert.deepEqual(sung.filter((n) => n.step >= begin + 32).map((n) => n.y), two.lines.flatMap((l) => l.notes).filter((n) => n.step >= 32).map((n) => n.y));
  assert.notDeepEqual(later(one), later(two));
});

test('a mood change is immediate and is not undone by a waiting change', () => {
  const notes = [], player = new SongPlayer(new Clock(0, 120), (n) => notes.push(n));
  const midnight = compose(lines, 'midnight', 2);
  player.play(compose(lines, 'dreamy'), 0);
  player.change({ song: compose(lines, 'dreamy', 2), mix: { ...FIRST_MIX, tune: 2 } });
  player.replace(midnight);
  player.playStep(player.start, 1);
  assert.equal(player.view(0).line, midnight.lines[0]);
});

test('mixes are named, and nonsense from storage becomes the first mix', () => {
  assert.equal(mixLabel({ style: 'lofi', lead: 'musicbox', tune: 3 }), 'Lo-fi · Music box · Tune 3');
  for (const bad of [null, undefined, 5, {}, { style: 'toString', lead: '__proto__', tune: -1 }, { tune: 1.5 }]) assert.deepEqual(readMix(bad), FIRST_MIX);
  assert.equal(fileName(lines[0], 'mp3', ['pop']), 'visuali-paper-boats-on-the-water-pop.mp3');
});
