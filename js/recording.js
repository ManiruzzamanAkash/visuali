/** Turns a song and drawn loops into an audio file, faster than real time. */
/** @import {Note, Stroke} from './types.js' */
/** @import {MoodName} from './music.js' */
/** @import {Song} from './song.js' */
/** @import {Word} from './lyrics.js' */
/** @import {Mix} from './styles.js' */
/** @import {SoundName} from './samples.js' */
import { Clock, STEPS_PER_BAR } from './clock.js';
import { lineText } from './lyrics.js';
import { loadSound } from './samples.js';
import { Score } from './score.js';
import { SongPlayer } from './song.js';
import { Synth } from './synth.js';

const RATE = 44100;
const TAIL = 3; // seconds for the last notes to ring out
const LOOPS_ONLY = 8 * STEPS_PER_BAR; // length without a song
const PEAK = 0.9;
const DENSE = 0.133; // the most average level, so a mix without drums is not louder than one with them

/** @typedef {{notes: Note[], seconds: number}} Arrangement when is counted from the start of the file */

/**
 * One round of the song with the loops under it, placed as they were heard.
 * @param {{song: Song | null, loops: Stroke[], start: number, mood: MoodName, tempo: number, aspect: number, mix?: Mix}} wanted
 * @returns {Arrangement}
 */
export function arrange({ song, loops, start, mood, tempo, aspect, mix }) {
  /** @type {Note[]} */ const notes = [];
  const clock = new Clock(0, tempo);
  const add = (/** @type {Note} */ note) => notes.push(note);
  const score = new Score(clock, add), player = new SongPlayer(clock, add);
  if (song) player.play(song, 0, mix);
  const first = player.start, from = clock.timeOf(first);
  const seconds = clock.timeOf(first + (song?.steps ?? LOOPS_ONLY)) - from;
  Object.assign(score, { mood, aspect, strokes: loops.map((s) => ({ ...s, startStep: s.startStep - start + first })) });
  for (const { step, when } of score.tick(0, from + seconds - 1e-6)) player.playStep(step, when);
  return { notes: notes.filter((n) => n.when >= from - 1e-6).map((n) => ({ ...n, when: Math.max(0, n.when - from) })), seconds };
}

/**
 * Uses its own synth, so what is playing carries on. Waits for the recordings; complete is false if they could not be loaded.
 * @param {Arrangement} arrangement @param {SoundName} sound @param {(fraction: number) => void} onProgress
 * @returns {Promise<{audio: Blob, type: 'mp3' | 'wav', complete: boolean}>}
 */
export async function render({ notes, seconds }, sound, onProgress) {
  const complete = await loadSound(sound);
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil((seconds + TAIL) * RATE), sampleRate: RATE });
  const synth = new Synth(ctx);
  synth.sound = sound;
  for (const note of notes) synth.schedule(note, note.when);
  const channels = level(await ctx.startRendering());
  try {
    return { audio: await toMp3(channels, onProgress), type: 'mp3', complete };
  } catch (error) {
    console.warn('No MP3, saving WAV.', error);
    return { audio: toWav(channels), type: 'wav', complete };
  }
}

/** Brings every mix to about the same loudness. @param {AudioBuffer} buffer */
function level(buffer) {
  const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
  let peak = 0, sum = 0;
  for (const data of channels) for (const v of data) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  const average = Math.sqrt(sum / (buffer.length * 2));
  const gain = peak && Math.min(PEAK / peak, DENSE / average);
  for (const data of channels) for (let i = 0; i < data.length; i++) data[i] *= gain;
  return channels;
}

/** @param {Float32Array[]} channels @param {(fraction: number) => void} onProgress @returns {Promise<Blob>} */
function toMp3(channels, onProgress) {
  const worker = new Worker(new URL('./mp3-worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.audio ? resolve(data.audio) : onProgress(data.progress));
    worker.onerror = (event) => reject(new Error(event.message || 'The MP3 encoder did not start.'));
    worker.postMessage({ channels, rate: RATE });
  }).finally(() => worker.terminate());
}

/** 16-bit stereo. @param {Float32Array[]} channels */
export function toWav([left, right]) {
  const bytes = left.length * 4;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const text = (/** @type {number} */ at, /** @type {string} */ s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, bytes, true);
  left.forEach((v, i) => {
    view.setInt16(44 + i * 4, v * 32767, true);
    view.setInt16(46 + i * 4, right[i] * 32767, true);
  });
  return new Blob([view], { type: 'audio/wav' });
}

/** Named after the first words and the mix. @param {Word[] | undefined} line @param {string} type @param {string[]} extra */
export function fileName(line, type, extra = []) {
  const words = (line ? lineText(line) : '').toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  let name = '';
  for (const word of words.slice(0, 6)) if (name.length + word.length < 48) name += `-${word}`;
  return `visuali${name || '-my-loops'}${extra.map((part) => `-${part}`).join('')}.${type}`;
}
