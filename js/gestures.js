/** Hand landmarks in, gestures out: pinch draws, fist erases, open hand plucks. Pure, no camera. */
/** @import {Hand, Mode, Point} from './types.js' */
import { distance } from './ink.js';

const WRIST = 0, THUMB_TIP = 4, INDEX_TIP = 8, MIDDLE_KNUCKLE = 9;
const FINGERS = [[8, 6], [12, 10], [16, 14], [20, 18]]; // [tip, middle joint]
const PINCH_ON = 0.33, PINCH_OFF = 0.48; // finger gap relative to hand size
const PINCH_HOLD = 0.07; // seconds, so a finger flick off the thumb is not a drawing
const FIST_HOLD = 0.2; // seconds
const FIST_GAP = 0.7; // a thumb sticking out is a thumbs up, not a fist
const LOST_AFTER = 0.25; // seconds a hand may vanish without breaking its stroke
const SAME_HAND = 0.35; // furthest a hand can move between frames, in stage heights

/** One Euro filter: steady when still, quick when flicking. */
class Smoother {
  #value = NaN;
  #speed = 0;
  #t = 0;

  /** @param {number} value @param {number} t */
  next(value, t) {
    if (Number.isNaN(this.#value)) {
      this.#value = value;
    } else {
      const dt = Math.max(t - this.#t, 0.001);
      const ease = (/** @type {number} */ cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
      this.#speed += ((value - this.#value) / dt - this.#speed) * ease(1);
      this.#value += (value - this.#value) * ease(1.6 + 7 * Math.abs(this.#speed));
    }
    this.#t = t;
    return this.#value;
  }
}

/** @typedef {{id: string, palm: Point, seen: number, mode: Mode, pinchSince: number, fistSince: number, sx: Smoother, sy: Smoother}} Track */

export class GestureReader {
  /** @type {Track[]} */ #tracks = [];
  #count = 0;

  /**
   * @param {Point[][]} found landmarks of each hand, in stage coordinates
   * @param {number} t @param {number} aspect
   * @returns {{hands: Hand[], lost: string[]}}
   */
  read(found, t, aspect) {
    const free = new Set(this.#tracks);
    const hands = found.map((landmarks) => {
      const track = this.#match(landmarks[MIDDLE_KNUCKLE], free, t, aspect);
      return this.#interpret(track, landmarks, t, aspect);
    });
    const lost = this.#tracks.filter((k) => t - k.seen > LOST_AFTER).map((k) => k.id);
    this.#tracks = this.#tracks.filter((k) => !lost.includes(k.id));
    return { hands, lost };
  }

  /** The model may swap hand order between frames, so follow positions. @param {Point} palm @param {Set<Track>} free @param {number} t @param {number} aspect */
  #match(palm, free, t, aspect) {
    let best = null, reach = SAME_HAND;
    for (const track of free) {
      const d = distance(track.palm, palm, aspect);
      if (d < reach) { best = track; reach = d; }
    }
    if (best) free.delete(best);
    else {
      best = { id: `hand-${++this.#count}`, palm, seen: t, mode: /** @type {Mode} */ ('open'), pinchSince: 0, fistSince: 0, sx: new Smoother(), sy: new Smoother() };
      this.#tracks.push(best);
    }
    best.palm = palm;
    best.seen = t;
    return best;
  }

  /** @param {Track} track @param {Point[]} l @param {number} t @param {number} aspect @returns {Hand} */
  #interpret(track, l, t, aspect) {
    const size = distance(l[WRIST], l[MIDDLE_KNUCKLE], aspect) || 1;
    const gap = distance(l[THUMB_TIP], l[INDEX_TIP], aspect) / size;
    const curled = FINGERS.every(([tip, joint]) =>
      distance(l[tip], l[WRIST], aspect) < distance(l[joint], l[WRIST], aspect));

    const fist = curled && gap < FIST_GAP && track.mode !== 'draw';
    const pinch = !fist && gap < (track.mode === 'draw' ? PINCH_OFF : PINCH_ON);
    track.pinchSince = pinch ? track.pinchSince || t : 0;
    track.fistSince = fist ? track.fistSince || t : 0;

    /** @type {Mode} */ let mode = 'open';
    if (pinch && t - track.pinchSince >= PINCH_HOLD) mode = 'draw';
    else if (fist && t - track.fistSince >= FIST_HOLD) mode = 'erase';

    // Changing gesture changes which point we follow, so start smoothing afresh.
    if (mode !== track.mode) { track.sx = new Smoother(); track.sy = new Smoother(); }
    track.mode = mode;
    const thumb = l[THUMB_TIP], index = l[INDEX_TIP];
    const at = mode === 'draw' ? { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 }
      : mode === 'erase' ? l[MIDDLE_KNUCKLE] : index;
    return { id: track.id, mode, x: track.sx.next(at.x, t), y: track.sy.next(at.y, t), t, gap, landmarks: l };
  }
}
