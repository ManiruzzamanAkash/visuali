import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Clock } from '../js/clock.js';
import { toLines } from '../js/lyrics.js';
import { fromHash, hasSong, toHash } from '../js/share.js';
import { compose, SongPlayer } from '../js/song.js';

const song = { text: 'Paper boats on the water\nপাতা ঝরে পথের ধারে 😀', mix: { style: 'folk', lead: 'flute', tune: 3 }, mood: 'dreamy', tempo: 96, sound: 'guitar-tabla' };
const packed = async (value) => {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return `#song=1.${Buffer.from(await new Response(stream).arrayBuffer()).toString('base64url')}`;
};

test('a link carries the whole song and nothing else', async () => {
  const hash = await toHash(song);
  assert.match(hash, /^#song=1\.[\w-]+$/);
  assert.ok(hasSong(hash));
  assert.deepEqual(await fromHash(hash), song);
});

test('links from before there were recordings still play on the synth, and synth links have not changed', async () => {
  const old = await packed([song.text, 'folk', 'flute', 3, 'dreamy', 96]);
  assert.deepEqual(await fromHash(old), { ...song, sound: 'synth' });
  assert.deepEqual(await fromHash(await packed([song.text, 'folk', 'flute', 3, 'dreamy', 96, '__proto__'])), { ...song, sound: 'synth' });
  assert.equal(await toHash({ ...song, sound: 'synth' }), await toHash(await fromHash(old)));
  assert.ok((await toHash({ ...song, sound: 'synth' })).length < (await toHash(song)).length);
});

test('damaged, oversized or invented links are refused', async () => {
  const good = await toHash(song);
  for (const bad of ['', '#song=', '#song=1.', '#song=1.%%%', '#song=9.abc', good.slice(0, 40), `${good}`.replace('1.', '1.x'), `#song=1.${'A'.repeat(20_000)}`]) assert.equal(await fromHash(bad), null, bad.slice(0, 20));
  const fields = ['la la la', 'pop', 'voice', 1, 'dreamy', 90];
  const put = (i, value) => packed(fields.with(i, value));
  for (const bad of [put(0, 'la '.repeat(3_000_000)), put(0, 'la '.repeat(900)), put(0, 5), put(0, '...'), put(4, 'toString'), put(5, 9999), put(5, null), packed(null), packed({})]) assert.equal(await fromHash(await bad), null);
  assert.deepEqual((await fromHash(await put(1, '__proto__'))).mix, { style: 'original', lead: 'voice', tune: 1 });
});

test('a song played once ends by itself, and continues from the bar where it was paused', () => {
  const notes = [], clock = new Clock(0, 120), player = new SongPlayer(clock, (n) => notes.push(n));
  const tune = compose(toLines('Hello window\nHello moon').lines, 'dreamy');
  const run = (seconds, from) => { for (let t = from; t < from + seconds; t += 0.025) for (const { step, when } of clock.due(t, 0.1)) player.playStep(step, when); return from + seconds; };
  const sung = () => notes.filter((n) => n.stroke).length;
  player.play(tune, 0, undefined, { once: true });
  let t = run(20, 0);
  assert.equal(player.playing, false);
  assert.equal(sung(), 7);
  notes.length = 0;
  player.play(tune, t, undefined, { once: true });
  t = run((player.start + 32 + 3) * clock.stepLength - t, t);
  const from = player.position(t);
  assert.equal(from, 32);
  player.stop();
  notes.length = 0;
  player.play(tune, t, undefined, { once: true, from });
  assert.ok(player.start + from > clock.stepAt(t));
  run(20, t);
  assert.equal(sung(), 3); // only "Hello moon"
});
