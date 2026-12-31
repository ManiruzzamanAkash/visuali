/** Keeps the drawing and settings in this browser. Storage may be missing or full, and that is fine. */
/** @import {Stroke} from './types.js' */
/** @import {Mix} from './styles.js' */
/** @import {MoodName} from './music.js' */
/** @import {SoundName} from './samples.js' */
import { toLines } from './lyrics.js';
import { MOODS } from './music.js';
import { readSound } from './samples.js';
import { readMix } from './styles.js';

const KEY = 'visuali-1', MIXES = 'visuali-mixes-1', LESSON = 'visuali-lesson-1';

/** @typedef {{strokes: Omit<Stroke, 'kicks'>[], mood: MoodName, tempo: number, sound: SoundName}} Drawing */
/** @typedef {Drawing & {view: string, lyrics: string, cardHidden: boolean}} Saved */

/** A mix someone liked, with everything needed to hear it again. @typedef {{text: string, mix: Mix, mood: MoodName, tempo: number, sound: SoundName}} Kept */
/** @typedef {{mix: Mix, kept: Kept[]}} Mixes */

const LONGEST = 2000; // letters, the same as the lyrics box

/** Checks a song from storage or a link. @param {any} item @returns {Kept | null} */
export function readKept(item) {
  const { text, mix, mood, tempo, sound } = item ?? {};
  if (typeof text !== 'string' || text.length > LONGEST || !toLines(text).lines.length) return null;
  if (!Object.hasOwn(MOODS, mood) || !(tempo >= 50 && tempo <= 150)) return null;
  return { text, mix: readMix(mix), mood, tempo: Math.round(tempo), sound: readSound(sound) };
}

/** @param {Saved} state */
export const save = (state) => write(KEY, state);
/** @returns {Partial<Saved>} */
export const load = () => read(KEY);
/** @param {Mixes} mixes */
export const saveMixes = (mixes) => write(MIXES, mixes);
/** @returns {Partial<Mixes>} */
export const loadMixes = () => read(MIXES);

/** How far the lesson got, apart from the visitor's own drawing. @param {Partial<Drawing & {step: number}>} progress */
export const saveLesson = (progress) => write(LESSON, progress);
/** @returns {Partial<Drawing & {step: number}>} */
export const loadLesson = () => read(LESSON);

/** @param {string} key @param {unknown} value */
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not kept, still playable */ }
}

/** @param {string} key */
function read(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { return {}; }
}
