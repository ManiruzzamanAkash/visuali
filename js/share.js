/**
 * A song inside a link. Everything is after the #, which browsers never send to a server, so any static
 * host works and nobody stores the lyrics. Whoever has the link can read them.
 */
/** @import {Kept} from './memory.js' */
import { isLocal, SITE } from './config.js';
import { readKept } from './memory.js';

const NAME = '#song=', MARK = `${NAME}1.`; // the number is the format, so old links can still be read after a change
const LONGEST_LINK = 12_000;
const LONGEST = 20_000; // bytes after unpacking

/** @param {Uint8Array<ArrayBuffer>} bytes @param {CompressionStream | DecompressionStream} through @param {number} most */
async function pump(bytes, through, most = Infinity) {
  const chunks = [];
  let size = 0;
  for (const reader = new Blob([bytes]).stream().pipeThrough(through).getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) { await reader.cancel(); throw new Error('Too long'); }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** The part of the link that holds the song. @param {Kept} song */
export async function toHash({ text, mix, mood, tempo, sound }) {
  const json = new TextEncoder().encode(JSON.stringify([text, mix.style, mix.lead, mix.tune, mood, tempo, ...(sound === 'synth' ? [] : [sound])]));
  const packed = await pump(json, new CompressionStream('deflate-raw'));
  return MARK + btoa(String.fromCharCode(...packed)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** @param {string} hash */
export const hasSong = (hash) => hash.startsWith(NAME);

/** Null when the link is damaged. @param {string} hash @returns {Promise<Kept | null>} */
export async function fromHash(hash) {
  if (!hash.startsWith(MARK) || hash.length > LONGEST_LINK) return null;
  try {
    const packed = Uint8Array.from(atob(hash.slice(MARK.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const [text, style, lead, tune, mood, tempo, sound] = JSON.parse(new TextDecoder().decode(await pump(packed, new DecompressionStream('deflate-raw'), LONGEST)));
    return readKept({ text, mix: { style, lead, tune }, mood, tempo, sound });
  } catch { return null; }
}

/** @param {Kept} song @returns {Promise<{url: string, everywhere: boolean}>} everywhere is false when only this computer can open the link */
export async function linkTo(song) {
  const here = location.origin + location.pathname, everywhere = Boolean(SITE) || !isLocal();
  return { url: (isLocal() && SITE || here) + await toHash(song), everywhere };
}
