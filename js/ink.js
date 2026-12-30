/** Stroke geometry: turning raw hand movement into a playable, pluckable line. */
/** @import {InkPoint, Point, Stroke, VoiceName} from './types.js' */
const SAMPLES = 96;
const LOOP_LENGTHS = [8, 16, 32, 64];
const DOT_SIZE = 0.06;

/** Distance in stage heights. @param {Point} a @param {Point} b @param {number} aspect */
export const distance = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

/** @param {number} a @param {number} b @param {number} k */
const mix = (a, b, k) => a + (b - a) * k;

/**
 * Evenly spaced points along the path, each keeping the time it was drawn.
 * @param {InkPoint[]} path @param {number} count @param {number} aspect @returns {InkPoint[]}
 */
export function resample(path, count, aspect) {
  const along = [0];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + distance(path[i - 1], path[i], aspect));
  const total = along[along.length - 1];
  if (!total) return Array.from({ length: count }, (_, i) => ({ ...path[0], u: i / (count - 1) }));
  const out = [];
  for (let i = 0, j = 1; i < count; i++) {
    const target = (total * i) / (count - 1);
    while (j < path.length - 1 && along[j] < target) j++;
    const k = (target - along[j - 1]) / (along[j] - along[j - 1] || 1);
    const a = path[j - 1], b = path[j];
    out.push({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), u: mix(a.u, b.u, k) });
  }
  return out;
}

/** Diagonal of the box around the path. @param {Point[]} path @param {number} aspect */
export function extent(path, aspect) {
  const xs = path.map((p) => p.x), ys = path.map((p) => p.y);
  return Math.hypot((Math.max(...xs) - Math.min(...xs)) * aspect, Math.max(...ys) - Math.min(...ys));
}

/** @param {Point[]} path @param {number} aspect */
export const isDot = (path, aspect) => extent(path, aspect) < DOT_SIZE;

/**
 * The shape picks the instrument: dot = drum, loop = bell, zigzag = buzz, anything else = string.
 * @param {InkPoint[]} path @param {number} aspect @returns {VoiceName}
 */
export function voiceFor(path, aspect) {
  if (isDot(path, aspect)) return 'drum';
  const p = resample(path, 40, aspect);
  const turns = [];
  for (let i = 2; i < p.length - 2; i++) {
    const before = Math.atan2(p[i].y - p[i - 2].y, (p[i].x - p[i - 2].x) * aspect);
    const after = Math.atan2(p[i + 2].y - p[i].y, (p[i + 2].x - p[i].x) * aspect);
    turns.push(Math.atan2(Math.sin(after - before), Math.cos(after - before)));
  }
  let corners = 0;
  for (let i = 0; i < turns.length; i++) {
    const size = Math.abs(turns[i]);
    const isPeak = size >= Math.abs(turns[i - 1] ?? 0) && size > Math.abs(turns[i + 1] ?? 0);
    if (size > 1.2 && isPeak) corners++;
  }
  // Each turn is measured over two samples, so the sum counts every bend twice.
  const winding = Math.abs(turns.reduce((sum, turn) => sum + turn, 0)) / 2;
  const closed = distance(p[0], p[p.length - 1], aspect) < 0.3 * extent(path, aspect);
  if (closed && corners <= 4 && winding > 3) return 'bell';
  if (corners >= 3) return 'buzz';
  return winding > 4.8 ? 'bell' : 'string';
}

/**
 * @param {InkPoint[]} path @param {number} startStep @param {number} drawnSteps
 * @param {number} aspect @returns {Stroke}
 */
export function makeStroke(path, startStep, drawnSteps, aspect) {
  const voice = voiceFor(path, aspect);
  const wanted = Math.log(Math.max(1, drawnSteps));
  const nearest = LOOP_LENGTHS.reduce((best, n) =>
    Math.abs(Math.log(n) - wanted) < Math.abs(Math.log(best) - wanted) ? n : best);
  return {
    points: resample(path, voice === 'drum' ? 2 : SAMPLES, aspect),
    voice,
    startStep,
    steps: voice === 'drum' ? 16 : nearest,
    kicks: [],
  };
}

const SHORTEST = 0.2, LONGEST = 1; // string lengths in stage heights, three octaves apart

/**
 * A string between two points, silent until plucked. Shorter is higher. Its pitch is kept
 * as a stage height, so it follows the mood. @param {Point} a @param {Point} b @param {number} aspect @returns {Stroke}
 */
export function makeString(a, b, aspect) {
  const tone = (distance(a, b, aspect) - SHORTEST) / (LONGEST - SHORTEST);
  const points = Array.from({ length: SAMPLES }, (_, i) => {
    const u = i / (SAMPLES - 1);
    return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), u };
  });
  return { points, voice: 'string', startStep: 0, steps: 16, tone: Math.min(1, Math.max(0, tone)), kicks: [] };
}

/** Where the loop is at time u. @param {Stroke} stroke @param {number} u */
export function pointAt({ points }, u) {
  let i = 1;
  while (i < points.length - 1 && points[i].u < u) i++;
  const a = points[i - 1], b = points[i];
  const k = Math.min(1, Math.max(0, (u - a.u) / (b.u - a.u || 1)));
  return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), index: i - 1 + k };
}

/** Distance from p to the segment ab, in stage heights. @param {Point} p @param {Point} a @param {Point} b @param {number} aspect */
export function distanceToSegment(p, a, b, aspect) {
  const dx = (b.x - a.x) * aspect, dy = b.y - a.y;
  const k = ((p.x - a.x) * aspect * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const c = Math.min(1, Math.max(0, k));
  return distance(p, { x: mix(a.x, b.x, c), y: mix(a.y, b.y, c) }, aspect);
}

/**
 * Where the move from a to b crosses the stroke, or null. It tests the whole move,
 * so a fast flick can't jump over a line between two camera frames.
 * @param {Stroke} stroke @param {Point} a @param {Point} b @param {number} aspect
 */
export function crossing({ points, voice }, a, b, aspect) {
  if (voice === 'drum') {
    return distanceToSegment(points[0], a, b, aspect) < DOT_SIZE * 0.7 ? { ...points[0], index: 0 } : null;
  }
  const rx = b.x - a.x, ry = b.y - a.y;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    const sx = q.x - p.x, sy = q.y - p.y;
    const cross = rx * sy - ry * sx;
    if (!cross) continue;
    const along = ((p.x - a.x) * sy - (p.y - a.y) * sx) / cross;
    const across = ((p.x - a.x) * ry - (p.y - a.y) * rx) / cross;
    if (along > 0 && along <= 1 && across >= 0 && across < 1) {
      return { x: p.x + sx * across, y: p.y + sy * across, index: i - 1 + across };
    }
  }
  return null;
}

/** @param {Stroke} stroke @param {Point} p @param {number} radius @param {number} aspect */
export const touches = ({ points }, p, radius, aspect) =>
  points.some((q, i) => i > 0 && distanceToSegment(p, points[i - 1], q, aspect) < radius);
