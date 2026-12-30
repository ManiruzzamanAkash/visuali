/** Height to pitch. Every mood is a scale, so nothing you draw can sound wrong. */

export const MOODS = {
  dreamy: { label: 'Dreamy', root: 48, steps: [0, 2, 4, 7, 9] },
  midnight: { label: 'Midnight', root: 45, steps: [0, 3, 5, 7, 10] },
  desert: { label: 'Desert', root: 50, steps: [0, 1, 4, 5, 7, 8, 10] },
  floating: { label: 'Floating', root: 48, steps: [0, 2, 4, 6, 7, 9, 11] },
};
/** @typedef {keyof typeof MOODS} MoodName */

const OCTAVES = 3;
const MARGIN = 0.06;
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** @param {number} v @param {number} lo @param {number} hi */
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Number of playable notes from the bottom to the top. @param {MoodName} mood */
export const noteCount = (mood) => MOODS[mood].steps.length * OCTAVES + 1;

/** @param {number} degree @param {MoodName} mood */
export function midiOf(degree, mood) {
  const { root, steps } = MOODS[mood];
  return root + 12 * Math.floor(degree / steps.length) + steps[degree % steps.length];
}

/** @param {number} y @param {MoodName} mood */
export function midiAt(y, mood) {
  const height = clamp((1 - MARGIN - y) / (1 - 2 * MARGIN), 0, 1);
  return midiOf(Math.round(height * (noteCount(mood) - 1)), mood);
}

/** The height at which a degree sits, the inverse of midiAt. @param {number} degree @param {MoodName} mood */
export const heightOf = (degree, mood) =>
  1 - MARGIN - (degree / (noteCount(mood) - 1)) * (1 - 2 * MARGIN);

/** @param {number} midi */
export const noteName = (midi) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);

/** @param {number} midi */
export const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);
