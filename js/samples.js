/** Recorded instruments. A sound names the recordings that stand in for the synth. The files are listed in credits.html. */
/** @import {Note, VoiceName} from './types.js' */

/** @typedef {'piano' | 'guitar' | 'drums' | 'tabla'} SetName */
/** @typedef {{label: string, tune?: SetName, beat?: SetName}} Sound */

/** @satisfies {Record<string, Sound>} */
export const SOUNDS = {
  synth: { label: 'Synth' },
  'piano-drums': { label: 'Piano and drums', tune: 'piano', beat: 'drums' },
  'guitar-drums': { label: 'Guitar and drums', tune: 'guitar', beat: 'drums' },
  'piano-tabla': { label: 'Piano and tabla', tune: 'piano', beat: 'tabla' },
  'guitar-tabla': { label: 'Guitar and tabla', tune: 'guitar', beat: 'tabla' },
};
/** @typedef {keyof typeof SOUNDS} SoundName */

/** Anything unknown is the synth, so links and drawings from before there were recordings sound as they did. @param {any} value @returns {SoundName} */
export const readSound = (value) => (typeof value === 'string' && Object.hasOwn(SOUNDS, value) ? /** @type {SoundName} */ (value) : 'synth');

/** @param {string} label @param {SoundName} sound */
export const withSound = (label, sound) => (sound === 'synth' ? label : `${label} · ${SOUNDS[sound].label}`);

/** The tabla is free to use as long as its player is named. @param {SoundName} sound */
export const creditFor = (sound) => (/** @type {Sound} */ (SOUNDS[sound]).beat === 'tabla' ? 'If you publish it, add this credit: tabla recorded by sankalp (Freesound), CC BY 4.0.' : '');

/** File names: the pitch of each note, or how high the drum is. @type {Record<SetName, (number | string)[]>} */
export const SETS = {
  piano: [35, 42, 47, 51, 57, 63, 69, 75, 81, 90],
  guitar: [33, 40, 45, 50, 55, 60, 65, 70, 75, 81],
  drums: ['low', 'mid', 'high'],
  tabla: ['low', 'mid', 'high'],
};

/** Voices a recording can replace: how far to move the note, and the gain that matches the synth voice. Singing, bowing, flute and bass stay with the synth. */
/** @type {Partial<Record<VoiceName, {up: number, gain: number}>>} */
const TUNED = {
  string: { up: 0, gain: 1 }, bell: { up: 12, gain: 0.87 }, buzz: { up: -12, gain: 0.5 },
  piano: { up: 0, gain: 1.25 }, keys: { up: 0, gain: 1.6 }, guitar: { up: 0, gain: 1.4 },
};
/** Gains of the drums, by how high they are. */
const BEAT = { drum: { low: 1.2, mid: 0.45, high: 0.6 }, hand: { low: 1.25, mid: 0.7, high: 0.7 } };

/** The recording for a note, and how fast to play it. Null when the synth plays it. @param {Note} note @param {SoundName} sound */
export function sampleFor({ voice, midi, y }, sound) {
  const { tune, beat } = /** @type {Sound} */ (SOUNDS[sound]);
  const tuned = TUNED[voice];
  if (tune && tuned) {
    const wanted = midi + tuned.up;
    const file = /** @type {number[]} */ (SETS[tune]).reduce((best, note) => (Math.abs(note - wanted) < Math.abs(best - wanted) ? note : best));
    return { set: tune, file, rate: 2 ** ((wanted - file) / 12), gain: tuned.gain };
  }
  if (!beat || (voice !== 'drum' && voice !== 'hand')) return null;
  const file = voice === 'hand' ? (y > 0.7 ? 'low' : 'mid') : y > 0.62 ? 'low' : y > 0.32 ? 'mid' : 'high';
  return { set: beat, file, rate: 1, gain: BEAT[voice][file] };
}

/** @typedef {{buffer: AudioBuffer, from: number}} Recording from skips the silence some decoders add in front */
/** @type {Map<string, Recording>} */ const ready = new Map();
/** @type {Map<SetName, Promise<void>>} */ const loading = new Map();

/** Undefined until the whole instrument is there. @param {SetName} set @param {number | string} file */
export const recordingOf = (set, file) => ready.get(`${set}/${file}`);

/** Where the sound begins, in seconds. @param {Float32Array} data @param {number} rate */
export function startOf(data, rate) {
  const first = data.findIndex((v) => Math.abs(v) > 0.01);
  return Math.max(0, first / rate - 0.002);
}

/** @param {SetName} set */
async function load(set) {
  const decoder = new OfflineAudioContext(1, 1, 44100); // needs no click, unlike a live one
  const found = await Promise.all(SETS[set].map(async (file) => {
    const response = await fetch(new URL(`../samples/${set}/${file}.mp3`, import.meta.url), { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`${set}/${file}: ${response.status}`);
    const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
    return /** @type {const} */ ([`${set}/${file}`, { buffer, from: startOf(buffer.getChannelData(0), buffer.sampleRate) }]);
  }));
  for (const [name, recording] of found) ready.set(name, recording);
}

/** Each instrument is fetched once. After a failure the next call tries again. @param {SoundName} sound @returns {Promise<boolean>} false when the synth has to fill in */
export async function loadSound(sound) {
  const { tune, beat } = /** @type {Sound} */ (SOUNDS[sound]);
  const results = await Promise.allSettled([tune, beat].filter((set) => set !== undefined).map((set) => {
    const started = loading.get(set) ?? load(set);
    loading.set(set, started);
    return started.catch((error) => { loading.delete(set); throw error; });
  }));
  for (const result of results) if (result.status === 'rejected') console.warn('Recording not loaded.', result.reason);
  return results.every(({ status }) => status === 'fulfilled');
}
