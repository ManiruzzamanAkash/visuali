/** The lesson: five steps as data, and tips worked out from what was drawn. No DOM and no sound. */
/** @import {Stroke} from './types.js' */
/** @import {MoodName} from './music.js' */
import { STEPS_PER_BEAT } from './clock.js';
import { makeStroke, pointAt } from './ink.js';
import { notesPerBar } from './score.js';

const LOW = 0.6; // lines below this height are bass
const FEW = 6; // notes in a bar that still sound calm
const ROOMY = 10; // notes in a bar, all lines together

/** before is the drawing as it was when the step began. @typedef {{strokes: Stroke[], before: Stroke[], mood: MoodName, moodPicked: boolean}} Work */
/** done means the step has been understood. Nobody has to get there to go on. wrong is the one stroke to take away, if there is one. @typedef {{done: boolean, text: string, wrong?: Stroke}} Tip */
/** shift moves an example onto the beat of the dots that are there. @typedef {(aspect: number, shift: number) => Stroke[]} Example */
/** @typedef {{title: string, task: string, example?: Example, exampleMood?: MoodName, tip: (work: Work) => Tip}} Step */

const later = (/** @type {string} */ text, /** @type {Stroke | undefined} */ wrong = undefined) => ({ done: false, text, wrong });
const good = (/** @type {string} */ text) => ({ done: true, text });

/** @param {Stroke[]} strokes */
const dotsOf = (strokes) => strokes.filter((s) => s.voice === 'drum');
/** @param {Stroke[]} strokes */
const linesOf = (strokes) => strokes.filter((s) => s.voice !== 'drum' && s.tone === undefined);
/** @param {Stroke} stroke */
const heightOf = ({ points }) => points.reduce((sum, p) => sum + p.y, 0) / points.length;
/** @param {Stroke[]} strokes @param {MoodName} mood */
const busyness = (strokes, mood) => Math.round(strokes.reduce((sum, s) => sum + notesPerBar(s, mood), 0));
/** @param {number} a @param {number} b */
const sameBeat = (a, b) => (a - b) % STEPS_PER_BEAT === 0;

/**
 * The first dot that is out of step with most of the others. In a draw, the ones on the lights are right.
 * @param {Stroke[]} dots @returns {Stroke | undefined}
 */
export function offBeatDot(dots) {
  const isOdd = (/** @type {Stroke} */ s) => s.startStep % 2 !== 0;
  const odd = dots.filter(isOdd), even = dots.filter((s) => !isOdd(s));
  return odd.length > even.length ? even[0] : odd[0] && even.length ? odd[0] : undefined;
}

/** @param {Work} work @returns {Tip} */
export function beatTip({ strokes }) {
  const dots = dotsOf(strokes);
  const times = [...new Set(dots.map((s) => s.startStep % 16))];
  if (!dots.length) return later('Tap a dot each time a light comes on. Four is plenty.');
  if (times.length < 3) return later(dots.length > times.length ? 'Some dots land at the same moment. Tap the next one on a different light.' : 'Good start. Add another dot on a different light.');
  const wrong = offBeatDot(dots);
  if (wrong) return later('The ringed dot lands between the others, so the beat stumbles. Remove it, then tap again with a light.', wrong);
  const isLow = (/** @type {Stroke} */ s) => s.points[0].y > 0.62;
  if (dots.every(isLow) || !dots.some(isLow)) return good('That is steady. Try some dots low and some higher up: low is the big drum, higher is a lighter one.');
  return good('That is a steady beat, with a big drum and a lighter one answering it.');
}

/** @param {Work} work @returns {Tip} */
export function bassTip({ strokes, mood }) {
  const lines = linesOf(strokes), bass = lines.findLast((s) => heightOf(s) > LOW), dots = dotsOf(strokes);
  if (!bass) return later(lines.length ? 'That line is high up. Bass lives in the bottom third.' : 'Draw one slow, nearly flat line near the bottom.');
  if (notesPerBar(bass, mood) > FEW) return later('This bass plays a lot of notes. Remove the ringed line and draw a flatter one: fewer notes sound stronger.', bass);
  if (!dots.length) return later('Good bass. Add a few dots, so that it has a beat to land on.');
  if (!dots.some((dot) => sameBeat(dot.startStep, bass.startStep))) return later('The ringed line starts between the beats. Remove it, and begin a new one just as a dot flashes.', bass);
  return good('Your bass lands with the beat. That is what makes people nod along.');
}

/** How a line moves, as heights around its middle. @param {Stroke} line @param {number} from @param {number} to */
function shapeOf(line, from, to) {
  const heights = Array.from({ length: 16 }, (_, i) => pointAt(line, from + ((to - from) * (i + 0.5)) / 16).y);
  const middle = heights.reduce((sum, y) => sum + y, 0) / heights.length;
  return heights.map((y) => y - middle);
}
/** @param {number[]} values */
const size = (values) => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);

/** @param {Work} work @returns {Tip} */
export function melodyTip({ strokes }) {
  const tune = linesOf(strokes).findLast((s) => heightOf(s) <= LOW);
  if (!tune) return later('In the upper half, draw a short wave, then the same wave again without letting go.');
  const first = shapeOf(tune, 0, 0.5), second = shapeOf(tune, 0.5, 1);
  if (size(shapeOf(tune, 0, 1)) < 0.03) return later('This tune hardly moves. Let the line go up and down.');
  const change = size(first.map((y, i) => y - second[i])) / Math.max(size(first), size(second));
  if (change < 0.15) return later('Both halves are the same. Change only the ending of the second one, so it feels like an answer.');
  if (change > 1.1) return later('The two halves are quite different. Repeat the first one, and change only its ending.');
  return good('You repeated your tune and changed a little. That is how most songs stay in your head.');
}

/** @param {Work} work @returns {Tip} */
export function spaceTip({ strokes, before, mood }) {
  const now = busyness(strokes, mood), then = busyness(before, mood);
  if (now < then) return good(`${then - now} fewer notes in every bar. The ones you kept are easier to hear.`);
  if (now > then) return later('That added notes. This time take something away.');
  if (now <= ROOMY) return good(`Only ${now} notes in a bar. Your music already has room, so you can leave it.`);
  return later(`You have ${now} notes in every bar. Take a line away: Undo removes the newest, Shift and drag or a fist rubs out any.`);
}

/** @param {Work} work @returns {Tip} */
export function finishTip({ strokes, moodPicked }) {
  if (!strokes.length) return later('There is nothing to save yet. Go back a step and draw something.');
  if (!moodPicked) return later('Pick a mood. Your lines stay the same and the notes change.');
  return good('Download makes an MP3 you can send to anyone.');
}

/** @param {[number, number][]} corners @param {number} startStep @param {number} steps @param {number} aspect */
function line(corners, startStep, steps, aspect) {
  const path = Array.from({ length: 64 }, (_, i) => {
    const at = (i / 63) * (corners.length - 1), from = Math.min(corners.length - 2, Math.floor(at)), k = at - from;
    const [a, b] = [corners[from], corners[from + 1]], ease = (1 - Math.cos(k * Math.PI)) / 2;
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * ease, u: i / 63 };
  });
  return makeStroke(path, startStep, steps, aspect);
}

/** @type {Step[]} */
export const LESSON = [
  {
    title: 'Beat', task: 'Everything stands on a steady beat. Draw a few dots, one with each light.', tip: beatTip,
    example: (aspect, shift) => [[0.2, 0.9], [0.4, 0.5], [0.6, 0.9], [0.8, 0.5]].map(([x, y], i) => makeStroke([{ x, y, u: 0 }], shift + i * STEPS_PER_BEAT, 1, aspect)),
  },
  {
    title: 'Bass', task: 'Bass is a few low notes that land with the beat. Draw a calm line near the bottom.', tip: bassTip,
    example: (aspect, shift) => [line([[0.1, 0.86], [0.45, 0.86], [0.55, 0.78], [0.9, 0.78]], shift, 32, aspect)],
  },
  {
    title: 'Melody', task: 'A tune sticks when it comes back. Draw a wave twice in one line, and end the second one differently.', tip: melodyTip,
    example: (aspect, shift) => [line([0.42, 0.24, 0.4, 0.3, 0.42, 0.24, 0.4, 0.3, 0.2].map((y, i) => [0.08 + i * 0.1, y]), shift, 64, aspect)],
  },
  {
    title: 'Space', task: 'The example adds too many lines. Stop it and hear the air come back. Then take one of your own lines away.', tip: spaceTip,
    example: (aspect, shift) => [0.2, 0.42, 0.64].map((y, n) => line(Array.from({ length: 9 }, (_, i) => [0.06 + i * 0.11, y + (i % 2 ? 0.14 : -0.06)]), shift + n, 16, aspect)),
  },
  { title: 'Finish', task: 'The mood changes how it feels. The example plays your music in another one. Pick yours, then save it.', tip: finishTip, exampleMood: 'midnight' },
];

/** The beat of the dots that are there, so an example fits them. @param {Stroke[]} strokes */
export const beatOf = (strokes) => (dotsOf(strokes)[0]?.startStep ?? 0) % STEPS_PER_BEAT;

const HOLD = 1.1; // seconds

/** Presses a button on the picture when a hand stays on it. */
export class Hold {
  /** @type {Map<string, number>} */ #since = new Map();

  /** @param {string} id @param {boolean} isOn @param {number} t @returns {number} 0 to 1, and 1 only once */
  move(id, isOn, t) {
    if (!isOn) { this.#since.delete(id); return 0; }
    const since = this.#since.get(id) ?? t;
    this.#since.set(id, since);
    if (since === Infinity) return 0; // pressed already; the hand has to leave first
    if (t - since < HOLD) return (t - since) / HOLD;
    this.#since.set(id, Infinity);
    return 1;
  }
}
