/**
 * What makes a song sound like pop, rock or folk. Only data: song.js plays it, so a new style is one
 * entry here, and a new instrument is one voice in synth.js. Steps are sixteenths in a bar of 16.
 */
/** @import {VoiceName} from './types.js' */

/** A drum: the height y picks kick (low), snare (middle) or hat (high). @typedef {{voice: 'drum' | 'hand', y: number, steps: number[], power: number}} Hit */
/**
 * An instrument following the chords. tones are scale steps above the chord root, played together,
 * or one after another when arpeggio is set.
 * @typedef {{voice: VoiceName, steps: number[], tones: number[], octave: number, power: number, length: number, arpeggio?: boolean}} Part
 */
/** tempo multiplies the tempo the words suggest. swing delays the "and" of each beat, in steps. words describe it to a singing service, in English. */
/** @typedef {{label: string, tempo: number, swing: number, lead: number, hits: Hit[], parts: Part[], words: string[]}} Style */

const EIGHTHS = [0, 2, 4, 6, 8, 10, 12, 14];
const KICK = 0.96, SNARE = 0.6, HAT = 0.04;

/** @satisfies {Record<string, Style>} */
export const STYLES = {
  original: {
    label: 'Original', tempo: 1, swing: 0, lead: 0.7, words: ['indie pop', 'plucked strings'],
    hits: [
      { voice: 'drum', y: KICK, steps: [0, 10], power: 0.6 },
      { voice: 'drum', y: SNARE, steps: [4, 12], power: 0.4 },
      { voice: 'drum', y: HAT, steps: [2, 6, 10, 14], power: 0.4 },
    ],
    parts: [
      { voice: 'bass', steps: [0], tones: [0], octave: -12, power: 0.7, length: 2 },
      { voice: 'bass', steps: [6, 8], tones: [0], octave: -12, power: 0.5, length: 2 },
    ],
  },
  pop: {
    label: 'Pop', tempo: 1.1, swing: 0, lead: 0.7, words: ['bright modern pop', 'catchy four on the floor beat'],
    hits: [
      { voice: 'drum', y: KICK, steps: [0, 4, 8, 12], power: 0.6 },
      { voice: 'drum', y: SNARE, steps: [4, 12], power: 0.45 },
      { voice: 'drum', y: HAT, steps: [2, 6, 10, 14], power: 0.5 },
    ],
    parts: [
      { voice: 'bass', steps: [2, 3, 6, 7, 10, 11, 14, 15], tones: [0], octave: -12, power: 0.45, length: 1 },
      { voice: 'piano', steps: [0, 6, 12], tones: [0, 2, 4], octave: 0, power: 0.2, length: 3 },
    ],
  },
  band: {
    label: 'Band', tempo: 1.18, swing: 0, lead: 0.85, words: ['energetic live rock band', 'electric guitars and drums'],
    hits: [
      { voice: 'drum', y: KICK, steps: [0, 6, 8], power: 0.75 },
      { voice: 'drum', y: SNARE, steps: [4, 12], power: 0.7 },
      { voice: 'drum', y: HAT, steps: EIGHTHS, power: 0.45 },
    ],
    parts: [
      { voice: 'bass', steps: EIGHTHS, tones: [0], octave: -12, power: 0.6, length: 2 },
      { voice: 'guitar', steps: [0, 3, 6, 8, 11, 14], tones: [0], octave: 0, power: 0.35, length: 2.5 },
    ],
  },
  solo: {
    label: 'Solo', tempo: 0.86, swing: 0, lead: 0.8, words: ['intimate solo performance', 'one quiet piano'],
    hits: [],
    parts: [{ voice: 'piano', steps: [0, 4, 8, 12], tones: [0, 2, 4, 2], octave: 0, power: 0.32, length: 4, arpeggio: true }],
  },
  classical: {
    label: 'Classical', tempo: 0.8, swing: 0, lead: 0.7, words: ['classical chamber orchestra', 'strings and grand piano'],
    hits: [],
    parts: [
      { voice: 'bowed', steps: [0], tones: [0, 2, 4], octave: 0, power: 0.2, length: 16 },
      { voice: 'bowed', steps: [0, 8], tones: [0], octave: -12, power: 0.35, length: 8 },
      { voice: 'piano', steps: EIGHTHS, tones: [0, 2, 4, 2], octave: 12, power: 0.2, length: 2, arpeggio: true },
    ],
  },
  folk: {
    label: 'Folk', tempo: 1.04, swing: 0.25, lead: 0.75, words: ['warm acoustic folk', 'hand drums and plucked strings'],
    hits: [
      { voice: 'hand', y: 0.9, steps: [0, 8, 11], power: 0.65 },
      { voice: 'hand', y: 0.5, steps: [3, 6, 12, 14], power: 0.4 },
    ],
    parts: [
      { voice: 'string', steps: [0, 8], tones: [0], octave: -12, power: 0.5, length: 6 },
      { voice: 'string', steps: [2, 4, 6, 10, 12, 14], tones: [2, 4, 0], octave: 0, power: 0.35, length: 2, arpeggio: true },
    ],
  },
  lofi: {
    label: 'Lo-fi', tempo: 0.84, swing: 0.6, lead: 0.72, words: ['mellow lo-fi', 'soft swung drums and electric piano'],
    hits: [
      { voice: 'drum', y: KICK, steps: [0, 7, 10], power: 0.38 },
      { voice: 'drum', y: SNARE, steps: [4, 12], power: 0.25 },
      { voice: 'drum', y: HAT, steps: EIGHTHS, power: 0.18 },
    ],
    parts: [
      { voice: 'bass', steps: [0, 10], tones: [0], octave: -12, power: 0.55, length: 6 },
      { voice: 'keys', steps: [0, 8], tones: [0, 2, 4, 6], octave: 0, power: 0.3, length: 8 },
    ],
  },
};

/** Who carries the tune. words is empty for the voice, which a sung version always has. @satisfies {Record<string, {label: string, voice: VoiceName, words: string}>} */
export const LEADS = {
  voice: { label: 'Voice', voice: 'voice', words: '' },
  strings: { label: 'Strings', voice: 'bowed', words: 'violin' },
  piano: { label: 'Piano', voice: 'piano', words: 'piano' },
  flute: { label: 'Flute', voice: 'flute', words: 'flute' },
  guitar: { label: 'Guitar', voice: 'string', words: 'acoustic guitar' },
  musicbox: { label: 'Music box', voice: 'bell', words: 'music box' },
};

/** @typedef {keyof typeof STYLES} StyleName */
/** @typedef {keyof typeof LEADS} LeadName */
/** tune counts from 1; the same words and number always give the same melody. @typedef {{style: StyleName, lead: LeadName, tune: number}} Mix */

/** Sounds the way songs did before there were styles. @type {Mix} */
export const FIRST_MIX = { style: 'original', lead: 'voice', tune: 1 };

/** @param {Mix} mix */
export const mixLabel = ({ style, lead, tune }) => `${STYLES[style].label} · ${LEADS[lead].label} · Tune ${tune}`;

/** Something from storage or the network, or the first mix where it makes no sense. @param {any} value @returns {Mix} */
export function readMix(value) {
  const { style, lead, tune } = value ?? {};
  return {
    style: Object.hasOwn(STYLES, style) ? style : FIRST_MIX.style,
    lead: Object.hasOwn(LEADS, lead) ? lead : FIRST_MIX.lead,
    tune: Number.isInteger(tune) && tune > 0 && tune < 1000 ? tune : FIRST_MIX.tune,
  };
}
