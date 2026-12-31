/** Everything drawn on the canvas. Reads the score, never changes the music. */
/** @import {Hand, InkPoint, Note, Point, Stroke, VoiceName} from './types.js' */
/** @import {Score} from './score.js' */
/** @import {LyricView} from './song.js' */
import { pointAt } from './ink.js';
import { heightOf, midiAt, midiOf, noteCount, noteName } from './music.js';

/** @type {Record<VoiceName, string>} */
export const INK = {
  string: '#ffd98a', bell: '#7fe6df', buzz: '#ff6f59', drum: '#ff9fd2', voice: '#c9b6ff', bass: '#8f7bff', piano: '#fff0d0', keys: '#9fd0ff',
  bowed: '#ffb27a', flute: '#a8f0b8', guitar: '#ff8a73', hand: '#e0a878',
};
const MAX_SPARKS = 260;
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];

/** @typedef {{x: number, y: number, vx: number, vy: number, born: number, life: number, color: string}} Spark */

export class Painter {
  /** @type {Spark[]} */ #sparks = [];
  /** @type {Note[]} */ #pending = [];
  #canvas;
  #ctx;
  /** The stroke a tip is about gets a ring where it starts. @type {Stroke | undefined} */ marked;
  #w = 1;
  #h = 1;
  #calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.#canvas = canvas;
    this.#ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  }

  /** @returns {number} the new aspect ratio */
  resize() {
    const { clientWidth: w, clientHeight: h } = this.#canvas;
    const scale = Math.min(devicePixelRatio || 1, 2);
    this.#w = w || 1;
    this.#h = h || 1;
    this.#canvas.width = this.#w * scale;
    this.#canvas.height = this.#h * scale;
    this.#ctx.setTransform(scale, 0, 0, scale, 0, 0);
    return this.#w / this.#h;
  }

  /** Notes are scheduled slightly early, so hold each one until it is heard. @param {Note} note */
  show(note) { this.#pending.push(note); }

  /** @param {Score} score @param {Iterable<Hand>} hands @param {number} t @param {LyricView} [lyric] */
  paint(score, hands, t, lyric) {
    const c = this.#ctx;
    this.#pending = this.#pending.filter((note) => note.when > t || void this.#burst(note, t));
    c.clearRect(0, 0, this.#w, this.#h);
    if (score.sketches.size) this.#guides(score);
    c.lineCap = c.lineJoin = 'round';
    c.globalCompositeOperation = 'lighter';
    for (const stroke of score.strokes) this.#stroke(stroke, score.progress(stroke, t), t);
    for (const { path } of score.sketches.values()) {
      this.#glow(path.map((p) => this.#px(p)), '#ffffff', 1);
    }
    if (lyric) this.#melody(lyric, t);
    this.#paintSparks(t);
    c.globalCompositeOperation = 'source-over';
    if (this.marked) this.#ring(this.#px(this.marked.points[0]));
    for (const { string } of score.holds.values()) this.#label(string, score);
    for (const hand of hands) this.#hand(hand, score);
  }

  /** @param {Point} p @returns {Point} */
  #px(p) { return { x: p.x * this.#w, y: p.y * this.#h }; }

  /** @param {Note} note @param {number} t */
  #burst(note, t) {
    const { stroke, voice, index = 0, power } = note;
    if (stroke) stroke.kicks = [...stroke.kicks.slice(-5), { index, t, power }];
    if (this.#calm) return;
    const at = this.#px(note);
    const count = Math.round(3 + power * power * 16);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2, speed = (30 + Math.random() * 190) * power;
      this.#sparks.push({
        ...at, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40,
        born: t, life: 0.3 + Math.random() * 0.6, color: INK[voice],
      });
    }
    this.#sparks = this.#sparks.slice(-MAX_SPARKS);
  }

  /** @param {Stroke} stroke @param {number} progress @param {number} t */
  #stroke(stroke, progress, t) {
    const color = INK[stroke.voice];
    stroke.kicks = stroke.kicks.filter((k) => t - k.t < 1.2);
    if (stroke.voice === 'drum') return this.#dot(stroke, progress, t);
    const heat = stroke.kicks.reduce((sum, k) => sum + k.power * Math.exp(-5 * (t - k.t)), 0);
    this.#glow(this.#vibrate(stroke, t), color, 0.75 + Math.min(0.9, heat));
    if (stroke.tone !== undefined) return this.#pins(stroke.points[0], stroke.points[stroke.points.length - 1], color);
    const head = this.#px(pointAt(stroke, progress));
    this.#light(head, 20, color, 0.9);
    this.#light(head, 6, '#ffffff', 1);
  }

  /** The tune of the line, with a light on the note being sung. The words are in caption.js. @param {LyricView} view @param {number} t */
  #melody({ line: { stroke, notes }, at }, t) {
    stroke.kicks = stroke.kicks.filter((k) => t - k.t < 1.2);
    this.#glow(this.#vibrate(stroke, t), INK.voice, 0.8);
    const note = notes.findLast((n) => n.step <= at);
    if (!note) return;
    this.#light(this.#px(note), 26, INK.string, 0.9);
    this.#light(this.#px(note), 8, '#ffffff', 1);
  }

  /** @param {Point} at */
  #ring(at) {
    const c = this.#ctx;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.setLineDash([7, 6]);
    c.beginPath();
    c.arc(at.x, at.y, 32, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
  }

  /** @param {Point} a @param {Point} b @param {string} color */
  #pins(a, b, color) {
    for (const end of [a, b]) this.#light(this.#px(end), 11, color, 1);
  }

  /** The note of a string while it is held. @param {Stroke} string @param {Score} score */
  #label(string, { mood }) {
    const c = this.#ctx;
    const at = this.#px(pointAt(string, 0.5));
    c.font = '600 22px Figtree, sans-serif';
    c.fillStyle = '#ffffff';
    c.fillText(noteName(midiAt(string.tone ?? at.y, mood)), at.x - 14, at.y - 16);
  }

  /** @param {Stroke} stroke @param {number} progress @param {number} t */
  #dot(stroke, progress, t) {
    const at = this.#px(stroke.points[0]);
    const hit = stroke.kicks.reduce((max, k) => Math.max(max, k.power * Math.exp(-7 * (t - k.t))), 0);
    this.#light(at, 24 + hit * 46, INK.drum, 0.65 + hit * 0.35);
    this.#light(at, 8 + hit * 8, '#ffffff', 0.9);
    const c = this.#ctx;
    c.strokeStyle = INK.drum;
    c.lineWidth = 2;
    c.globalAlpha = 0.6;
    c.beginPath();
    c.arc(at.x, at.y, 17, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;
  }

  /** The line in pixels, pushed sideways where it was struck. @param {Stroke} stroke @param {number} t */
  #vibrate({ points, kicks }, t) {
    const px = points.map((p) => this.#px(p));
    if (this.#calm || !kicks.length) return px;
    return px.map((p, i) => {
      let push = 0;
      for (const k of kicks) {
        const age = t - k.t;
        push += k.power * 15 * Math.exp(-4.5 * age - ((i - k.index) / 14) ** 2) * Math.sin(age * 62);
      }
      const a = px[Math.max(0, i - 1)], b = px[Math.min(px.length - 1, i + 1)];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: p.x - ((b.y - a.y) / length) * push, y: p.y + ((b.x - a.x) / length) * push };
    });
  }

  /** Stacked widths look like glow and cost far less than shadowBlur. @param {Point[]} px @param {string} color @param {number} strength */
  #glow(px, color, strength) {
    const c = this.#ctx;
    c.beginPath();
    px.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    if (px.length === 1) c.lineTo(px[0].x, px[0].y);
    for (const [width, alpha, ink] of /** @type {[number, number, string][]} */ ([
      [26, 0.07, color], [13, 0.16, color], [5.5, 0.75, color], [1.8, 0.85, '#ffffff'],
    ])) {
      c.lineWidth = width;
      c.globalAlpha = Math.min(1, alpha * strength);
      c.strokeStyle = ink;
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  /** @param {Point} at @param {number} radius @param {string} color @param {number} alpha */
  #light(at, radius, color, alpha) {
    const c = this.#ctx;
    const fill = c.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius);
    fill.addColorStop(0, color);
    fill.addColorStop(1, color + '00');
    c.globalAlpha = alpha;
    c.fillStyle = fill;
    c.beginPath();
    c.arc(at.x, at.y, radius, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }

  /** @param {number} t */
  #paintSparks(t) {
    const c = this.#ctx;
    this.#sparks = this.#sparks.filter((s) => t - s.born < s.life);
    for (const s of this.#sparks) {
      const age = t - s.born;
      c.globalAlpha = 1 - age / s.life;
      c.fillStyle = s.color;
      c.fillRect(s.x + s.vx * age, s.y + s.vy * age + 160 * age * age, 2.5, 2.5);
    }
    c.globalAlpha = 1;
  }

  /** Faint pitch lines, only while someone is drawing. @param {Score} score */
  #guides({ mood }) {
    const c = this.#ctx;
    c.font = '13px Figtree, sans-serif';
    for (let degree = 0; degree < noteCount(mood); degree++) {
      const y = heightOf(degree, mood) * this.#h;
      const midi = midiOf(degree, mood);
      const isRoot = midi % 12 === midiOf(0, mood) % 12;
      c.fillStyle = `rgb(255 255 255 / ${isRoot ? 0.3 : 0.1})`;
      c.fillRect(0, y, this.#w, 1);
      if (!isRoot) continue;
      c.fillStyle = 'rgb(255 255 255 / .75)';
      c.fillText(noteName(midi), 12, y - 5);
    }
  }

  /** @param {Hand} hand @param {Score} score */
  #hand({ id, x, y, mode, gap, landmarks }, score) {
    const c = this.#ctx;
    const at = this.#px({ x, y });
    if (landmarks) {
      const px = landmarks.map((p) => this.#px(p));
      c.strokeStyle = 'rgb(255 255 255 / .38)';
      c.lineWidth = 1.5;
      c.beginPath();
      for (const bone of BONES) bone.forEach((j, i) => (i ? c.lineTo(px[j].x, px[j].y) : c.moveTo(px[j].x, px[j].y)));
      c.stroke();
    }
    c.strokeStyle = mode === 'erase' ? INK.buzz : '#ffffff';
    c.lineWidth = 2.5;
    c.beginPath();
    // The ring tightens as the fingers close, which shows how near a pinch is.
    const radius = mode === 'erase' ? 0.07 * this.#h : mode === 'draw' ? 7 : 7 + Math.min(1.2, gap ?? 0.3) * 20;
    c.arc(at.x, at.y, radius, 0, Math.PI * 2);
    c.stroke();
    if (mode !== 'draw' || score.holds.has(id)) return;
    c.font = '600 18px Figtree, sans-serif';
    c.fillStyle = '#ffffff';
    c.fillText(noteName(midiAt(y, score.mood)), at.x + 16, at.y - 14);
  }
}
