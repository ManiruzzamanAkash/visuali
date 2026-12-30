/** A small tune shown at first load. It disappears with your first stroke. */
/** @import {Stroke} from './types.js' */
import { makeStroke } from './ink.js';

/** @param {number} aspect @returns {Stroke[]} */
export function demoStrokes(aspect) {
  const path = (/** @type {(u: number) => [number, number]} */ f) =>
    Array.from({ length: 80 }, (_, i) => ({ x: f(i / 79)[0], y: f(i / 79)[1], u: i / 79 }));
  const dot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ step) =>
    makeStroke([{ x, y, u: 0 }], step, 1, aspect);
  const zig = [0.8, 0.62, 0.78, 0.58, 0.74, 0.55];
  return [
    makeStroke(path((u) => [0.06 + u * 0.88, 0.3 + 0.14 * Math.sin(u * 9.5) - u * 0.08]), 0, 32, aspect),
    makeStroke(path((u) => [0.84 + (0.15 / aspect) * Math.cos(u * 6.28), 0.55 + 0.15 * Math.sin(u * 6.28)]), 0, 16, aspect),
    makeStroke(zig.map((y, i) => ({ x: 0.06 + i * 0.05, y, u: i / 5 })), 0, 16, aspect),
    dot(0.2, 0.92, 0), dot(0.42, 0.92, 8), dot(0.8, 0.1, 4), dot(0.9, 0.12, 12),
  ].map((stroke) => ({ ...stroke, demo: true }));
}
