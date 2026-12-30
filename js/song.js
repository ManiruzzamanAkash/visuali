/** Lyrics to a tune with bass and drums, and the player that performs it. Pure: no DOM or audio. */
/** @import {Hand, InkPoint, Note, Stroke, Vowel} from './types.js' */
/** @import {Clock} from './clock.js' */
/** @import {MoodName} from './music.js' */
/** @import {Word} from './lyrics.js' */
/** @import {Mix, Style} from './styles.js' */
import { STEPS_PER_BAR, STEPS_PER_BEAT } from './clock.js';
import { crossing, distance } from './ink.js';
import { lineText, vowelOf } from './lyrics.js';
import { clamp, heightOf, midiOf, MOODS } from './music.js';
import { PLUCK_REST, PLUCK_SPEED } from './score.js';
import { FIRST_MIX, LEADS, STYLES } from './styles.js';

/** One syllable. step counts sixteenths from the start of the song, x and y are its place on the stage. */
/** @typedef {{text: string, vowel: Vowel, word: number, step: number, length: number, degree: number, x: number, y: number}} SungNote */
/** @typedef {{text: string, notes: SungNote[], end: number, stroke: Stroke}} SungLine */
/** @typedef {{lines: SungLine[], mood: MoodName, steps: number}} Song */
/** The line being performed. at is the current step; everything before it has been sung. */
/** @typedef {{line: SungLine, next?: SungLine, at: number}} LyricView */

/** One chord root per bar, as degrees of the scale. @type {Record<MoodName, number[]>} */
const CHORDS = { dreamy: [0, 4, 1, 3], midnight: [0, 2, 1, 3], desert: [0, 1, 0, 6], floating: [0, 1, 5, 4] };
const NOTES_PER_BAR = 7;
const WORD_GAP = 1.1; // letters
const CURVE = 8; // curve points between two syllables

/** @type {{words: RegExp, mood: MoodName, tempo: number}[]} */
const FEELINGS = [
  { words: /\b(?:sad|cry|tears?|alone|lonely|night|dark|rain|cold|goodbye|lost)\b|রাত|বৃষ্টি|কান্না|একা|দুঃখ|অন্ধকার|সন্ধ্যা|रात|बारिश|आँसू|अकेल/giu, mood: 'midnight', tempo: 78 },
  { words: /\b(?:fire|sand|desert|sun|burn|gold|heat|storm|thunder)\b|আগুন|মরু|রোদ|ঝড়|সূর্য|धूप|सूरज|रेत/giu, mood: 'desert', tempo: 98 },
  { words: /\b(?:dream|sky|cloud|float|star|stars|moon|sea|fly|drift)\b|আকাশ|মেঘ|তারা|চাঁদ|স্বপ্ন|নদী|आकाश|बादल|चाँद|सपन/giu, mood: 'floating', tempo: 86 },
  { words: /\b(?:happy|dance|dancing|love|smile|laugh|play|sing|joy)\b|ভালো|হাসি|নাচ|গান|আনন্দ|সুর|प्रेम|प्यार|गीत|नाच|ख़?ुश/giu, mood: 'dreamy', tempo: 104 },
];

/** The scale and tempo that suit the words. @param {string} text @returns {{mood: MoodName, tempo: number}} */
export function feelingOf(text) {
  let best = { mood: /** @type {MoodName} */ ('dreamy'), tempo: 92 }, most = 0;
  for (const { words, mood, tempo } of FEELINGS) {
    const count = text.match(words)?.length ?? 0;
    if (count > most) { most = count; best = { mood, tempo }; }
  }
  return best;
}

/** A random source that always gives the same numbers for the same text. @param {string} text */
function seeded(text) {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ /** @type {number} */ (char.codePointAt(0)), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {number} bar @param {MoodName} mood */
const chordAt = (bar, mood) => CHORDS[mood][bar % CHORDS[mood].length];

/** The closest degree that belongs to the chord. @param {number} degree @param {number} root @param {number} size */
function toChord(degree, root, size) {
  for (let away = 0; away < size; away++) {
    for (const d of [degree - away, degree + away]) {
      const above = (((d - root) % size) + size) % size;
      if (above === 0 || above === 2) return d;
    }
  }
  return degree;
}

/** Lengths in eighths. Word endings get the spare time, and the line's last note is held. @param {boolean[]} endsWord @param {number} slots */
function rhythm(endsWord, slots) {
  const lengths = endsWord.map(() => 1);
  let spare = slots - lengths.length;
  const last = lengths.length - 1;
  const hold = Math.min(spare, 2);
  lengths[last] += hold;
  spare -= hold;
  for (let i = 0; i < last && spare > 0; i++) if (endsWord[i]) { lengths[i]++; spare--; }
  return lengths;
}

/** Width in Latin letters. Marks above or below take no room, but Bangla and Hindi vowel signs beside a letter do. @param {string} text */
function widthOf(text) {
  const beside = text.match(/\p{Mc}/gu)?.length ?? 0;
  const letters = text.replace(/\p{M}/gu, '').length;
  return Math.max(1.4, letters * (/[\p{Script=Bengali}\p{Script=Devanagari}]/u.test(text) ? 1.4 : 1) + beside * 0.8);
}

/** @param {{x: number, y: number}[]} at */
function curveThrough(at) {
  const path = [{ x: at[0].x - 0.05, y: at[0].y }, ...at, { x: at[at.length - 1].x + 0.05, y: at[at.length - 1].y }];
  /** @type {InkPoint[]} */ const points = [];
  for (let i = 0; i <= (path.length - 1) * CURVE; i++) {
    const from = Math.min(path.length - 2, Math.floor(i / CURVE)), k = i / CURVE - from;
    const a = path[from], b = path[from + 1], ease = (1 - Math.cos(k * Math.PI)) / 2;
    points.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * ease, u: i / ((path.length - 1) * CURVE) });
  }
  return points;
}

/**
 * The same words, mood and tune number always give the same song. The style is not part of it,
 * so arrangements of one melody can be compared. Tunes share their timing, so they can be swapped mid-song.
 * @param {Word[][]} words @param {MoodName} mood @param {number} tune @returns {Song}
 */
export function compose(words, mood, tune = 1) {
  const texts = words.map(lineText);
  const size = MOODS[mood].steps.length;
  const low = size - 1, high = size * 2 + 2;
  let step = STEPS_PER_BAR; // one bar of music before the first word
  const lines = words.map((line, n) => {
    const flat = line.flatMap((word, w) => word.syllables.map((text, i) => ({ text, word: w, ends: i === word.syllables.length - 1 })));
    const bars = Math.ceil(flat.length / NOTES_PER_BAR);
    const lengths = rhythm(flat.map((s) => s.ends), bars * 8 - 1);
    // Lines go A A B A, and a repeated line keeps the tune it had the first time.
    const first = texts.indexOf(texts[n]);
    const random = seeded(texts.join('\n') + (first % 4 === 2 ? 'B' : 'A') + (tune > 1 ? tune : ''));
    const isClosing = n % 2 === 1 || n === words.length - 1;

    const total = flat.reduce((sum, s) => sum + widthOf(s.text) + (s.ends ? WORD_GAP : 0), 0);
    const unit = Math.min(0.84 / total, 0.025);
    let x = 0.5 - (total * unit) / 2, at = step;
    let degree = size + Math.floor(random() * 3);
    const notes = flat.map(({ text, word, ends }, i) => {
      const rise = i < flat.length / 2 ? 0.62 : 0.36; // up, then back down
      degree = clamp(degree + (random() < rise ? 1 : -1) * Math.floor(random() * 3), low, high);
      if (at % 8 === 0) degree = clamp(toChord(degree, chordAt(at / STEPS_PER_BAR | 0, mood), size), low, high);
      if (i === flat.length - 1) degree = isClosing ? size : size + 2;
      const width = widthOf(text);
      /** @type {SungNote} */
      const note = { text, vowel: vowelOf(text), word, step: at, length: lengths[i] * 2, degree, x: x + (width * unit) / 2, y: heightOf(degree, mood) };
      x += (width + (ends ? WORD_GAP : 0)) * unit;
      at += note.length;
      return note;
    });
    step += bars * STEPS_PER_BAR;
    /** @type {Stroke} */
    const stroke = { points: curveThrough(notes), voice: 'voice', startStep: 0, steps: STEPS_PER_BAR, kicks: [] };
    return { text: texts[n], notes, end: step, stroke };
  });
  return { lines, mood, steps: step };
}

/** @typedef {{song?: Song, mix?: Mix, then?: () => void}} Change */

export class SongPlayer {
  /** @type {Song | null} */ #song = null;
  /** @type {Mix} */ #mix = FIRST_MIX;
  /** Waits for the next bar. @type {Change | null} */ #change = null;
  #once = false;
  /** Steps of the song to skip, when it continues after a pause. */ #from = 0;
  #start = 0;
  #clock;
  #onNote;
  /** @type {Map<string, Hand>} */ #last = new Map();
  #restUntil = 0;

  /** @param {Clock} clock @param {(note: Note) => void} onNote */
  constructor(clock, onNote) {
    this.#clock = clock;
    this.#onNote = onNote;
  }

  /** The step on which the song began, which places drawn loops against it. */
  get start() { return this.#start; }

  get playing() { return this.#song !== null; }

  /**
   * Starts on the next bar, to fit drawn loops, or on the next beat when soon is set. Repeats unless once is set.
   * from is a place that position() gave.
   * @param {Song} song @param {number} now @param {Mix} mix @param {{once?: boolean, soon?: boolean, from?: number}} how
   */
  play(song, now, mix = FIRST_MIX, { once = false, soon = false, from = 0 } = {}) {
    const unit = soon ? STEPS_PER_BEAT : STEPS_PER_BAR;
    this.#start = Math.ceil((this.#clock.stepAt(now) + 2) / unit) * unit - from;
    this.#from = from;
    this.#song = song;
    this.#mix = mix;
    this.#change = null;
    this.#once = once;
  }

  /** The start of the bar being played, as a step of the song. @param {number} now */
  position(now) {
    const since = Math.max(this.#from, this.#clock.stepAt(now) - this.#start);
    return this.#song ? Math.floor((since % this.#song.steps) / STEPS_PER_BAR) * STEPS_PER_BAR : 0;
  }

  /**
   * Another arrangement or tune of the same words, from the next bar and without losing the place.
   * then runs at that moment. @param {Change} change
   */
  change(change) { if (this.#song) this.#change = { ...this.#change, ...change }; }

  /** The same words and tune in another mood, at once. @param {Song} song */
  replace(song) {
    if (!this.#song) return;
    this.#song = song;
    delete this.#change?.song;
  }

  stop() { this.#song = null; this.#change = null; }

  /** @param {number} step @param {number} when */
  playStep(step, when) {
    if (!this.#song || step < this.#start + this.#from) return;
    if (this.#once && step >= this.#start + this.#song.steps) return this.stop();
    if ((step - this.#start) % STEPS_PER_BAR === 0 && this.#change) {
      const { song = this.#song, mix = this.#mix, then } = this.#change;
      this.#song = song;
      this.#mix = mix;
      this.#change = null;
      then?.();
    }
    const song = this.#song, style = STYLES[this.#mix.style];
    const at = (step - this.#start) % song.steps;
    const swung = at % 4 === 2 ? when + style.swing * this.#clock.stepLength : when;
    this.#playBacking(song, style, at, swung);
    for (const line of song.lines) {
      const i = line.notes.findIndex((note) => note.step === at);
      if (i >= 0) this.#lead(song, line, i, swung, style.lead);
    }
  }

  /** @param {number} t @returns {LyricView | undefined} */
  view(t) {
    if (!this.#song) return;
    const { lines, steps } = this.#song;
    const since = Math.max(this.#from - 1, this.#clock.stepAt(t) - this.#start);
    const at = since < 0 ? since : since % steps;
    const i = Math.max(0, lines.findIndex((line) => at < line.end));
    return { line: lines[i], next: lines[i + 1], at };
  }

  /** A flick through the line plays that word again. @param {Hand} hand @param {number} aspect */
  move(hand, aspect) {
    const last = this.#last.get(hand.id);
    this.#last.set(hand.id, hand);
    const view = this.view(hand.t);
    if (!view || !this.#song || last?.mode !== 'open' || hand.mode !== 'open' || hand.t < this.#restUntil) return;
    if (distance(last, hand, aspect) / Math.max(hand.t - last.t, 0.001) < PLUCK_SPEED) return;
    const hit = crossing(view.line.stroke, last, hand, aspect);
    if (!hit) return;
    this.#restUntil = hand.t + PLUCK_REST;
    const { notes } = view.line;
    const { word } = notes[clamp(Math.round(hit.index / CURVE) - 1, 0, notes.length - 1)];
    const first = notes.findIndex((note) => note.word === word);
    notes.forEach((note, i) => {
      if (note.word === word) this.#lead(/** @type {Song} */ (this.#song), view.line, i, hand.t + (note.step - notes[first].step) * this.#clock.stepLength, 0.95);
    });
  }

  /** @param {string} id */
  release(id) { this.#last.delete(id); }

  /** @param {Song} song @param {SungLine} line @param {number} i @param {number} when @param {number} power */
  #lead({ mood }, { notes, stroke }, i, when, power) {
    const { degree, vowel, length, x, y } = notes[i];
    this.#onNote({
      voice: LEADS[this.#mix.lead].voice, midi: midiOf(degree, mood), from: midiOf(notes[Math.max(0, i - 1)].degree, mood), vowel,
      length: length * this.#clock.stepLength, when, power, x, y, stroke, index: (i + 1) * CURVE,
    });
  }

  /** @param {Song} song @param {Style} style @param {number} at @param {number} when */
  #playBacking({ mood }, { hits, parts }, at, when) {
    const beat = at % STEPS_PER_BAR;
    for (const { voice, y, steps, power } of hits) {
      if (steps.includes(beat)) this.#onNote({ voice, midi: 0, when, power, x: 0.3 + y * 0.2, y });
    }
    const root = chordAt(Math.floor(at / STEPS_PER_BAR), mood);
    for (const { voice, steps, tones, octave, power, length, arpeggio } of parts) {
      const turn = steps.indexOf(beat);
      if (turn < 0) continue;
      for (const tone of arpeggio ? [tones[turn % tones.length]] : tones) {
        this.#onNote({
          voice, midi: midiOf(root + tone, mood) + octave, length: length * this.#clock.stepLength,
          when, power, x: 0.45 + tone * 0.04, y: 0.94,
        });
      }
    }
  }
}
