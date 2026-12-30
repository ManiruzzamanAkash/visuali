/** /api/sing: lyrics in, a sung song out. The key stays in this process, and finished songs are kept so replaying is free. */
/** @import {IncomingMessage, ServerResponse} from 'node:http' */
/** @import {MoodName} from '../js/music.js' */
/** @import {Word} from '../js/lyrics.js' */
/** @import {LeadName, StyleName} from '../js/styles.js' */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { lineText, MAX_TEXT, sungSeconds, toLines } from '../js/lyrics.js';
import { clamp, MOODS } from '../js/music.js';
import { FIRST_MIX, LEADS, STYLES } from '../js/styles.js';

/** @typedef {{lines: Word[][], mood: MoodName, tempo: number, seconds: number,
 *   style: StyleName, lead: LeadName}} Request */
/** @typedef {{name: string, perMinute: number, sing: (request: Request, key: string) => Promise<Buffer>}} Provider */

const MAX_BODY = MAX_TEXT * 6 + 1000; // bytes: room for escaped Bangla

class Refusal extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) { super(message); this.status = status; }
}

/** Read each time, so a new key works without a restart. @param {string} name @param {string} file */
export const keyReader = (name, file) => async () => {
  const fromFile = await readFile(file, 'utf8').then(parseEnv, () => /** @type {Record<string, string>} */ ({}));
  return (process.env[name] || fromFile[name] || '').trim();
};

/** Other websites can reach localhost too, and must not spend the person's money. @param {IncomingMessage} request */
function checkCaller({ headers, method }) {
  const host = headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) throw new Refusal(403, 'Only this computer can use this.');
  if (method === 'POST' && headers.origin !== `http://${host}`) throw new Refusal(403, 'Only the Visuali page can use this.');
  if (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin') throw new Refusal(403, 'Only the Visuali page can use this.');
}

/** @param {IncomingMessage} request @returns {Promise<Request>} */
async function readRequest(request) {
  if (!/^application\/json\b/.test(request.headers['content-type'] ?? '')) throw new Refusal(415, 'Send JSON.');
  const parts = [];
  let size = 0;
  for await (const part of request) {
    if ((size += part.length) > MAX_BODY) throw new Refusal(413, 'These lyrics are too long.');
    parts.push(part);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(parts).toString()); } catch { throw new Refusal(400, 'That was not JSON.'); }
  const { text, mood, tempo, style = FIRST_MIX.style, lead = FIRST_MIX.lead } = body ?? {};
  if (typeof text !== 'string' || !Object.hasOwn(MOODS, mood) || !Number.isFinite(tempo)) throw new Refusal(400, 'Lyrics, mood or tempo is missing.');
  if (!Object.hasOwn(STYLES, style) || !Object.hasOwn(LEADS, lead)) throw new Refusal(400, 'This style is not known.');
  const { lines } = toLines(text);
  if (!lines.length) throw new Refusal(400, 'Write some lyrics first.');
  return { lines, mood, tempo: clamp(Math.round(tempo), 50, 150), seconds: sungSeconds(lines.length), style, lead };
}

/** @param {{provider: Provider, readKey: () => Promise<string>, cacheDir: string}} options */
export function createSing({ provider, readKey, cacheDir }) {
  let busy = false;

  /** @param {Request} wanted @returns {Promise<Buffer>} */
  async function songFor(wanted) {
    // Songs made before there were styles have no style in their name. They count as the first mix.
    const isFirst = wanted.style === FIRST_MIX.style && wanted.lead === FIRST_MIX.lead;
    const id = createHash('sha256').update(JSON.stringify([
      provider.name, wanted.lines.map(lineText), wanted.mood, wanted.tempo, wanted.seconds, ...(isFirst ? [] : [wanted.style, wanted.lead]),
    ])).digest('hex');
    const file = join(cacheDir, `${id}.mp3`);
    const kept = await readFile(file).catch(() => null);
    if (kept) return kept;
    const key = await readKey();
    if (!key) throw new Refusal(401, 'No key yet. Add ELEVENLABS_API_KEY to the .env file.');
    if (busy) throw new Refusal(409, 'A song is already being made. Wait for it to finish.');
    busy = true;
    try {
      const audio = await provider.sing(wanted, key).catch((error) => {
        throw new Refusal(502, String(error?.message ?? error).replaceAll(key, '[key]').slice(0, 400));
      });
      if (!audio.length) throw new Refusal(502, `${provider.name} sent an empty song.`);
      // It is paid for, so a full disk must not lose it.
      await mkdir(cacheDir, { recursive: true }).then(() => writeFile(file, audio))
        .catch((error) => console.error('The song could not be kept:', error.message));
      return audio;
    } finally {
      busy = false;
    }
  }

  /** @param {IncomingMessage} request @param {ServerResponse} response @param {string} pathname */
  return async (request, response, pathname) => {
    const json = (/** @type {number} */ status, /** @type {object} */ body) =>
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
    try {
      checkCaller(request);
      if (pathname.endsWith('/status')) {
        return void json(200, { ready: Boolean(await readKey()), name: provider.name, perMinute: provider.perMinute });
      }
      if (request.method !== 'POST') throw new Refusal(405, 'Use POST.');
      const audio = await songFor(await readRequest(request));
      response.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': audio.length, 'Cache-Control': 'no-store' }).end(audio);
    } catch (error) {
      if (!(error instanceof Refusal)) console.error('Singing failed:', error instanceof Error ? error.message : 'unknown');
      json(error instanceof Refusal ? error.status : 500, { error: error instanceof Refusal ? error.message : 'Something went wrong. Try again.' });
    }
  };
}
