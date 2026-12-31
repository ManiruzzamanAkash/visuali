/** The instrument itself: takes hands in, keeps the strokes, gives notes out. No DOM, audio or camera. */
/** @import {Hand, InkPoint, Note, Point, Stroke} from './types.js' */
/** @import {Clock} from './clock.js' */
/** @import {MoodName} from './music.js' */
import { STEPS_PER_BAR, STEPS_PER_BEAT } from './clock.js';
import { crossing, distance, isDot, makeString, makeStroke, pointAt, touches } from './ink.js';
import { clamp, midiAt } from './music.js';

export const MAX_STROKES = 16;
export const PLUCK_SPEED = 0.45; // stage heights per second
export const PLUCK_REST = 0.11; // seconds before the same stroke can be plucked again
const AFTER_DRAWING = 0.35; // no plucking while the fingers are still letting go
const LIVE_NOTE_GAP = 0.08;
const ERASE_RADIUS = 0.07;
const MIN_STRING = 0.1; // letting go closer than this makes no string
const GRAB_RADIUS = 0.14;
const TOGETHER = 0.6; // seconds between two pinches that still count as both hands

/** @param {Stroke} stroke @returns {[Point, Point]} */
const endsOf = ({ points }) => [points[0], points[points.length - 1]];

/**
 * What a looping stroke plays at one step of its loop, if anything: every beat, and in between when the pitch changes.
 * @param {Stroke} stroke @param {number} local @param {MoodName} mood
 */
function noteAt(stroke, local, mood) {
  if (stroke.tone !== undefined || (stroke.voice === 'drum' && local !== 0)) return null; // one hit per bar
  const at = pointAt(stroke, local / stroke.steps), onBeat = local % STEPS_PER_BEAT === 0;
  if (!onBeat && midiAt(pointAt(stroke, (local - 1) / stroke.steps).y, mood) === midiAt(at.y, mood)) return null;
  return { at, power: local === 0 ? 0.75 : onBeat ? 0.6 : 0.42 };
}

/** @param {Stroke} stroke @param {MoodName} mood */
export const notesPerBar = (stroke, mood) =>
  Array.from({ length: stroke.steps }, (_, local) => noteAt(stroke, local, mood)).filter(Boolean).length * STEPS_PER_BAR / stroke.steps;

/** @typedef {{path: InkPoint[], startedAt: number, lastMidi: number, lastNoteAt: number}} Sketch */

export class Score {
  /** @type {Stroke[]} */ strokes = [];
  /** @type {Map<string, Sketch>} */ sketches = new Map();
  /** Strings held by an end, by hand. @type {Map<string, {string: Stroke, end: 0 | 1}>} */ holds = new Map();
  /** @type {MoodName} */ mood = 'dreamy';
  aspect = 16 / 9;

  /** @type {Map<string, Hand>} */ #last = new Map();
  /** @type {Map<string, number>} */ #restUntil = new Map();
  /** @type {WeakMap<Stroke, number>} */ #pluckedAt = new WeakMap();
  #clock;
  #onNote;
  #onChange;

  /** @param {Clock} clock @param {(note: Note) => void} onNote @param {() => void} onChange */
  constructor(clock, onNote, onChange = () => {}) {
    this.#clock = clock;
    this.#onNote = onNote;
    this.#onChange = onChange;
  }

  /** @param {Hand} seen */
  move(seen) {
    const hand = this.#isPlucking(seen) ? { ...seen, mode: /** @type {const} */ ('open') } : seen;
    const last = this.#last.get(hand.id);
    if (last?.mode === 'draw' && hand.mode !== 'draw') this.#finish(hand.id, hand.t);
    if (hand.mode === 'draw') this.#draw(hand);
    else if (hand.mode === 'erase') this.#erase(hand);
    else if (last?.mode === 'open') this.#pluck(last, hand);
    this.#last.set(hand.id, hand);
  }

  /** The hand left the picture. @param {string} id @param {number} t */
  release(id, t) {
    if (this.#last.get(id)?.mode === 'draw') this.#finish(id, t);
    this.#last.delete(id);
    this.#restUntil.delete(id);
  }

  /**
   * Play every note the loops owe between now and now + ahead. The clock gives out each step
   * once, so the steps are returned for anything else that keeps time.
   * @param {number} now @param {number} ahead
   */
  tick(now, ahead) {
    const steps = this.#clock.due(now, ahead);
    for (const { step, when } of steps) {
      for (const stroke of this.strokes) this.#playStep(stroke, step, when);
    }
    return steps;
  }

  /** How far through its loop a stroke is, 0 to 1. @param {Stroke} stroke @param {number} t */
  progress(stroke, t) {
    const local = this.#clock.stepAt(t) - stroke.startStep;
    return (((local % stroke.steps) + stroke.steps) % stroke.steps) / stroke.steps;
  }

  /** Takes away the newest line. An example that is playing goes first, and is not counted. */
  undo() {
    const own = this.strokes.filter((s) => !s.demo);
    this.strokes = (own.length ? own : this.strokes).slice(0, -1);
    this.#onChange();
  }

  /** @param {Stroke} stroke */
  remove(stroke) {
    this.strokes = this.strokes.filter((s) => s !== stroke);
    this.#onChange();
  }

  clear() {
    this.strokes = [];
    this.#onChange();
  }

  /** @param {Stroke} stroke @param {number} step @param {number} when */
  #playStep(stroke, step, when) {
    const local = (((step - stroke.startStep) % stroke.steps) + stroke.steps) % stroke.steps;
    const note = noteAt(stroke, local, this.mood);
    if (note) this.#sound(stroke, note.at, when, note.power);
  }

  /** @param {Stroke} stroke @param {{x: number, y: number, index: number}} at @param {number} when @param {number} power */
  #sound(stroke, at, when, power) {
    this.#onNote({
      voice: stroke.voice, midi: midiAt(stroke.tone ?? at.y, this.mood), when, power,
      x: at.x, y: at.y, stroke, index: at.index,
    });
  }

  /** @param {Hand} hand */
  #draw(hand) {
    const { id, x, y, t } = hand;
    if (!this.sketches.has(id) && !this.holds.has(id)) this.#join(hand);
    if (this.holds.has(id)) return this.#stretch(hand);
    let sketch = this.sketches.get(id);
    if (!sketch) {
      sketch = { path: [], startedAt: t, lastMidi: -1, lastNoteAt: 0 };
      this.sketches.set(id, sketch);
    }
    sketch.path.push({ x, y, u: t });
    if (isDot(sketch.path, this.aspect)) return;
    const midi = midiAt(y, this.mood);
    if (midi === sketch.lastMidi || t - sketch.lastNoteAt < LIVE_NOTE_GAP) return;
    sketch.lastMidi = midi;
    sketch.lastNoteAt = t;
    this.#onNote({ voice: 'string', midi, when: t, power: 0.6, x, y });
  }

  /** While one hand holds a string, the other plucks: fingers often touch in a flick. @param {Hand} hand */
  #isPlucking(hand) {
    if (hand.mode !== 'draw' || !this.holds.size) return false;
    return !this.holds.has(hand.id) && !this.sketches.has(hand.id) && !this.#endNear(hand);
  }

  /** The free string end within reach. @param {Point} at @returns {{string: Stroke, end: 0 | 1} | undefined} */
  #endNear(at) {
    const held = [...this.holds.values()];
    for (const string of this.strokes.filter((s) => s.tone !== undefined)) {
      for (const end of /** @type {const} */ ([0, 1])) {
        const isFree = !held.some((h) => h.string === string && h.end === end);
        if (isFree && distance(endsOf(string)[end], at, this.aspect) < GRAB_RADIUS) return { string, end };
      }
    }
  }

  /** A new pinch takes a string by its end, or starts one with the other hand if that just pinched too. @param {Hand} hand */
  #join(hand) {
    const near = this.#endNear(hand);
    if (near) return void this.holds.set(hand.id, near);
    for (const [other, { path, startedAt }] of this.sketches) {
      if (hand.t - startedAt > TOGETHER && !isDot(path, this.aspect)) continue;
      const string = makeString(path[path.length - 1], hand, this.aspect);
      this.sketches.delete(other);
      this.holds.set(other, { string, end: 0 }).set(hand.id, { string, end: 1 });
      return this.#keep(string);
    }
  }

  /** @param {Hand} hand */
  #stretch({ id, x, y }) {
    const { string, end } = /** @type {{string: Stroke, end: 0 | 1}} */ (this.holds.get(id));
    const ends = endsOf(string);
    ends[end] = { x, y };
    const { points, tone } = makeString(ends[0], ends[1], this.aspect);
    Object.assign(string, { points, tone });
  }

  /** The end stays where the hand let go. @param {string} id @param {number} t */
  #letGo(id, t) {
    const { string } = /** @type {{string: Stroke}} */ (this.holds.get(id));
    this.holds.delete(id);
    const stillHeld = [...this.holds.values()].some((hold) => hold.string === string);
    if (stillHeld || !this.strokes.includes(string)) return;
    const [a, b] = endsOf(string);
    if (distance(a, b, this.aspect) < MIN_STRING) this.strokes = this.strokes.filter((s) => s !== string);
    else this.#sound(string, pointAt(string, 0.5), t, 0.5);
    this.#onChange();
  }

  /** @param {Stroke} stroke */
  #keep(stroke) {
    this.strokes = [...this.strokes.filter((s) => !s.demo), stroke].slice(-MAX_STROKES);
    this.#onChange();
  }

  /** @param {string} id @param {number} t */
  #finish(id, t) {
    const sketch = this.sketches.get(id);
    this.sketches.delete(id);
    this.#restUntil.set(id, t + AFTER_DRAWING);
    if (this.holds.has(id)) return this.#letGo(id, t);
    if (!sketch) return;
    const { path, startedAt } = sketch;
    const length = path[path.length - 1].u - startedAt || 1;
    const timed = path.map((p) => ({ ...p, u: (p.u - startedAt) / length }));
    const from = this.#clock.stepAt(startedAt);
    const stroke = makeStroke(timed, Math.round(from), this.#clock.stepAt(t) - from, this.aspect);
    this.#keep(stroke);
    if (stroke.voice === 'drum') this.#sound(stroke, { ...stroke.points[0], index: 0 }, t, 0.7);
  }

  /** @param {Hand} from @param {Hand} to */
  #pluck(from, to) {
    if (to.t < (this.#restUntil.get(to.id) ?? 0)) return;
    const speed = distance(from, to, this.aspect) / Math.max(to.t - from.t, 0.001);
    if (speed < PLUCK_SPEED) return;
    for (const stroke of this.strokes) {
      if (to.t - (this.#pluckedAt.get(stroke) ?? -1) < PLUCK_REST) continue;
      const hit = crossing(stroke, from, to, this.aspect);
      if (!hit) continue;
      this.#pluckedAt.set(stroke, to.t);
      this.#sound(stroke, hit, to.t, clamp(speed / 4, 0.4, 1));
    }
  }

  /** @param {Point} at */
  #erase(at) {
    const kept = this.strokes.filter((s) => !touches(s, at, ERASE_RADIUS, this.aspect));
    if (kept.length === this.strokes.length) return;
    this.strokes = kept;
    this.#onChange();
  }
}
