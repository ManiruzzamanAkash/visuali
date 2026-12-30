import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { toLines } from '../js/lyrics.js';
import { elevenLabs, plan } from '../server/elevenlabs.js';
import { createSing, keyReader } from '../server/sing.js';

const KEY = 'test-key-not-real';
const listen = (handler) => new Promise((done) => { const s = createServer(handler); s.listen(0, 'localhost', () => done(s)); });
const urlOf = (server) => `http://localhost:${server.address().port}`;

async function setup(t, sing = async () => Buffer.from('song'), key = KEY) {
  const calls = [];
  const provider = { name: 'Fake', perMinute: 0.1, sing: (request, k) => { calls.push({ request, k }); return sing(request, k); } };
  const cacheDir = await mkdtemp(join(tmpdir(), 'visuali-test-'));
  const route = createSing({ provider, readKey: async () => key, cacheDir });
  const server = await listen((q, r) => route(q, r, new URL(q.url, 'http://localhost').pathname));
  t.after(() => server.close());
  const base = urlOf(server);
  const post = (body = { text: 'hello moon', mood: 'dreamy', tempo: 90 }, headers = {}) => fetch(`${base}/api/sing`, {
    method: 'POST', headers: { origin: base, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { base, calls, post };
}

test('makes a song once, then replays it for free', async (t) => {
  const { calls, post } = await setup(t);
  for (let i = 0; i < 2; i++) {
    const response = await post();
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'song');
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].request.seconds, 10);
});

test('each style and lead is its own song, and songs from before styles are still free', async (t) => {
  const { calls, post } = await setup(t);
  const body = { text: 'hello moon', mood: 'dreamy', tempo: 90 };
  const mixes = [{}, { style: 'original', lead: 'voice' }, { style: 'band' }, { style: 'band', lead: 'flute' }, { style: 'band', lead: 'voice' }];
  for (const mix of mixes) assert.equal((await post({ ...body, ...mix })).status, 200);
  assert.deepEqual(calls.map(({ request }) => [request.style, request.lead]), [['original', 'voice'], ['band', 'voice'], ['band', 'flute']]);
  for (const mix of [{ style: 'polka' }, { style: 'toString' }, { lead: '__proto__' }, { style: 5 }]) assert.equal((await post({ ...body, ...mix })).status, 400);
  assert.equal(calls.length, 3);
});

test('refuses other sites, other hosts and bad input without calling the singer', async (t) => {
  const { calls, post } = await setup(t);
  assert.equal((await post(undefined, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(undefined, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await post(undefined, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post('null')).status, 400);
  assert.equal((await post({ text: '...', mood: 'dreamy', tempo: 90 })).status, 400);
  assert.equal((await post({ text: 'hi', mood: 'toString', tempo: 90 })).status, 400);
  assert.equal((await post({ text: 'x'.repeat(50000), mood: 'dreamy', tempo: 90 })).status, 413);
  assert.equal(calls.length, 0);
});

test('without a key it explains, and the status never shows the key', async (t) => {
  const none = await setup(t, undefined, '');
  const refused = await none.post();
  assert.equal(refused.status, 401);
  assert.match((await refused.json()).error, /\.env/);
  assert.equal((await (await fetch(`${none.base}/api/sing/status`)).json()).ready, false);
  const some = await setup(t);
  const status = await (await fetch(`${some.base}/api/sing/status`)).text();
  assert.equal(JSON.parse(status).ready, true);
  assert.ok(!status.includes(KEY));
});

test('a singer error is passed on without the key, and the next try works', async (t) => {
  let fail = true;
  const { post } = await setup(t, async (_, key) => { if (fail) throw new Error(`bad key ${key}`); return Buffer.from('ok'); });
  const response = await post();
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, 'bad key [key]');
  fail = false;
  assert.equal((await post()).status, 200);
});

test('one song at a time', async (t) => {
  let finish;
  const { post } = await setup(t, () => new Promise((done) => { finish = () => done(Buffer.from('a')); }));
  const first = post();
  while (!finish) await new Promise((done) => setTimeout(done, 5));
  assert.equal((await post({ text: 'another one', mood: 'dreamy', tempo: 90 })).status, 409);
  finish();
  assert.equal((await first).status, 200);
});

test('the ElevenLabs request follows their limits, and their errors are readable', async (t) => {
  const request = { lines: toLines('la la la\n'.repeat(40)).lines, mood: 'desert', tempo: 98, seconds: 60, style: 'folk', lead: 'flute' };
  const { model_id, composition_plan: { chunks: [chunk] } } = plan(request);
  assert.equal(model_id, 'music_v2_5');
  assert.ok(chunk.positive_styles.includes('warm acoustic folk') && chunk.positive_styles.some((words) => words.includes('with flute')));
  assert.ok(chunk.text.split('\n').length <= 30);
  assert.ok(chunk.duration_ms >= 3000 && chunk.duration_ms <= 120000);
  const seen = [];
  const answers = [[200, 'audio'], [401, { detail: { status: 'x', message: 'Invalid key' } }], [422, { detail: [{ msg: 'Too short', loc: [], type: 'x' }] }], [500, 'oops']];
  const fake = await listen((q, r) => { seen.push(q.headers['xi-api-key']); const [status, body] = answers[seen.length - 1]; r.writeHead(status).end(typeof body === 'string' ? body : JSON.stringify(body)); });
  t.after(() => fake.close());
  const singer = elevenLabs(urlOf(fake));
  assert.equal(String(await singer.sing(request, KEY)), 'audio');
  await assert.rejects(singer.sing(request, KEY), /401: Invalid key/);
  await assert.rejects(singer.sing(request, KEY), /422: Too short/);
  await assert.rejects(singer.sing(request, KEY), /500: No reason/);
  assert.equal(seen[0], KEY);
});

test('the key is read from the file each time', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'visuali-test-')), '.env');
  const read = keyReader('VISUALI_TEST_KEY', file);
  assert.equal(await read(), '');
  await writeFile(file, `VISUALI_TEST_KEY="${KEY}"\n`);
  assert.equal(await read(), KEY);
});
