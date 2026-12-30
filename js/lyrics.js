/** Text to lines, words and syllables, in English, Bangla, Hindi or a mix. Pure, and shared with the server. */
/** @import {Vowel} from './types.js' */

export const MAX_LINES = 16;
export const MAX_TEXT = 2000;
const MAX_SYLLABLES = 14; // more than this in one line is too small to read
const MAX_PIECE = 12; // letters in one syllable, for input like "zzzzzzzzzzzzzzzz"

/** @typedef {{text: string, syllables: string[]}} Word */

const LATIN_VOWEL = 'aeiouyà-æè-ïò-öù-ýÿ';
const LATIN_GROUP = new RegExp(`[${LATIN_VOWEL}]+`, 'gi');
const TOGETHER = /(?:th|ch|sh|ph|wh|ck|[bcdfgkpt][rl])$/i; // consonants that start a syllable as a pair
const graphemes = new Intl.Segmenter('bn', { granularity: 'grapheme' });

/** @param {string} word @returns {string[]} */
function latinSyllables(word) {
  const groups = [...word.matchAll(LATIN_GROUP)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  if (groups.length > 1) {
    const letters = word.replace(/[^\p{L}]+$/u, '');
    const silent = /[^aeiouyl]e$/i.test(letters) || /[aeiouy]le$/i.test(letters)
      || /[^aeiouytd]ed$/i.test(letters) || /[^aeiouyszxcgh]es$/i.test(letters);
    if (silent) groups.pop();
  }
  const cuts = [0];
  for (let i = 1; i < groups.length; i++) {
    const between = word.slice(groups[i - 1].to, groups[i].from);
    cuts.push(groups[i].from - (between.length > 1 && TOGETHER.test(between) ? 2 : 1));
  }
  return cuts.map((cut, i) => word.slice(cut, cuts[i + 1]));
}

const VOWEL_SIGN = /[\u09be-\u09cc\u09d7\u093e-\u094c]/; // a written vowel sign, Bangla or Hindi
const OWN_VOWEL = /^[\u0985-\u0994\u0904-\u0914]/; // a vowel standing on its own
const HASANTA = /[\u09cd\u094d][\u200c\u200d]?$/; // joins a consonant to the next

/** A consonant with no vowel sign closes the syllable before it when it ends the word or a voiced one follows. @param {string} word */
function indicSyllables(word) {
  /** @type {string[]} */ const units = [];
  for (const { segment } of graphemes.segment(word)) {
    const last = units.length - 1;
    // Conjuncts stay whole, and punctuation stays with its letter.
    if (last >= 0 && (HASANTA.test(units[last]) || !/\p{L}/u.test(segment) || !/\p{L}/u.test(units[last]))) units[last] += segment;
    else units.push(segment);
  }
  const voiced = (/** @type {string | undefined} */ unit) => !!unit && (VOWEL_SIGN.test(unit) || OWN_VOWEL.test(unit));
  /** @type {string[]} */ const out = [];
  let closed = false;
  units.forEach((unit, i) => {
    const isLast = i === units.length - 1;
    const bare = !voiced(unit) && (isLast || (voiced(units[i - 1]) && voiced(units[i + 1])));
    const glide = isLast && /^[ইউ]/.test(unit);
    if (i && !closed && (bare || glide || HASANTA.test(unit))) { out[out.length - 1] += unit; closed = true; }
    else { out.push(unit); closed = false; }
  });
  return out;
}

/** Other scripts: one note per character where characters are syllables, otherwise per pair. @param {string} word */
function otherSyllables(word) {
  const units = Array.from(graphemes.segment(word), (s) => s.segment);
  const size = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word) ? 1 : 2;
  return Array.from({ length: Math.ceil(units.length / size) }, (_, i) => units.slice(i * size, (i + 1) * size).join(''));
}

/** The pieces always join back to the word. @param {string} word @returns {string[]} */
export function syllables(word) {
  const split = /[\p{Script=Bengali}\p{Script=Devanagari}]/u.test(word) ? indicSyllables
    : /\p{Script=Latin}/u.test(word) || !/\p{L}/u.test(word) ? latinSyllables : otherSyllables;
  return split(word).flatMap((piece) => {
    const letters = [...piece];
    if (letters.length <= MAX_PIECE) return [piece];
    return Array.from({ length: Math.ceil(letters.length / MAX_PIECE) }, (_, i) =>
      letters.slice(i * MAX_PIECE, (i + 1) * MAX_PIECE).join(''));
  });
}

/** @type {[RegExp, Vowel][]} */
const VOWELS = [
  [/[\u09be\u0986]/, 'a'], [/[\u09bf\u09c0\u09c3\u0987\u0988\u098b]/, 'i'], [/[\u09c1\u09c2\u0989\u098a]/, 'u'],
  [/[\u09c7\u098f]/, 'e'], [/\p{Script=Bengali}/u, 'o'], // the unwritten Bangla vowel is close to "o"
  [/[\u093f\u0940\u0943\u0907\u0908\u090b]/, 'i'], [/[\u0941\u0942\u0909\u090a]/, 'u'], [/[\u0947\u0948\u090f\u0910]/, 'e'], [/[\u094b\u094c\u0913\u0914]/, 'o'],
  [/oo|ew|ue/i, 'u'], [/ee|ea|ie|[iyì-ï]/i, 'i'], [/ou|ow|[aà-æ]/i, 'a'], [/[oò-ö]/i, 'o'], [/[eè-ë]/i, 'e'],
];

/** The mouth shape for a syllable. @param {string} syllable @returns {Vowel} */
export const vowelOf = (syllable) => VOWELS.find(([pattern]) => pattern.test(syllable))?.[1] ?? 'a';

/**
 * Long lines are split, and headings such as [Chorus] are not sung.
 * @param {string} text @returns {{lines: Word[][], cut: boolean}} cut is true when some text did not fit
 */
export function toLines(text) {
  /** @type {Word[][]} */ const lines = [];
  for (const row of text.slice(0, MAX_TEXT).normalize('NFC').split(/\r?\n/)) {
    if (/^\s*\[.*\]\s*$/.test(row)) continue;
    /** @type {Word[]} */ let line = [];
    let count = 0;
    const end = () => { if (line.length) lines.push(line); line = []; count = 0; };
    for (const raw of row.split(/\s+/)) {
      if (!/[\p{L}\p{N}]/u.test(raw)) continue;
      const all = syllables(raw);
      for (let i = 0; i < all.length; i += MAX_SYLLABLES) {
        const part = all.slice(i, i + MAX_SYLLABLES);
        if (count + part.length > MAX_SYLLABLES) end();
        line.push({ text: part.join(''), syllables: part });
        count += part.length;
      }
    }
    end();
  }
  return { lines: lines.slice(0, MAX_LINES), cut: lines.length > MAX_LINES || text.length > MAX_TEXT };
}

/** @param {Word[]} line */
export const lineText = (line) => line.map((word) => word.text).join(' ');

/** How long a sung version should be. @param {number} lineCount */
export const sungSeconds = (lineCount) => Math.min(60, Math.max(10, 4 + lineCount * 4));

/** All of these were written for Visuali. Couplets rhyme, so any two fit together. */
const BANK = [
  {
    verses: [
      ['My kettle hums a sailor tune', 'The spoons are dancing with the moon'],
      ['A paper boat sails down the street', 'With puddle drums beneath its feet'],
      ['The night bus glows like amber tea', 'And every window waves at me'],
      ['I painted thunder on the wall', 'It giggled softly down the hall'],
      ['The city yawns in silver light', 'A yellow kite has pulled it tight'],
      ['My shadow learned to play guitar', 'It borrowed strings from one small star'],
    ],
    choruses: [
      ['Wave your hand and wake the air', 'Little songs are hiding there'],
      ['Pull a string across the blue', 'Hear the colours answer you'],
      ['Oh the sky is ours to play', 'Draw a line and drift away'],
    ],
  },
  {
    verses: [
      ['জানালার কাচে রোদ এসে বসে', 'চায়ের কাপে মেঘ যেন হাসে'],
      ['ছাদের কোণে ঘুড়ি একা ওড়ে', 'পুরোনো গলি গল্প জোড়ে'],
      ['নদীর বুকে আলো কাঁপে ধীরে', 'নৌকা ফেরে সন্ধ্যার তীরে'],
      ['বৃষ্টি নামে টিনের চালে', 'মন দোলে আজ তালে তালে'],
      ['রাতের শহর জেগে থাকে', 'জোনাকি তার ছবি আঁকে'],
    ],
    choruses: [
      ['হাত বাড়ালেই সুর আসে', 'আকাশ জুড়ে রং ভাসে'],
      ['আমার আঙুল সুর বোনে', 'তারারা সব চুপে শোনে'],
    ],
  },
];

/** Random original lyrics: verse, chorus, verse, chorus. @param {() => number} random */
export function surprise(random = Math.random) {
  const pick = (/** @type {any[]} */ list) => list[Math.floor(random() * list.length)];
  const { verses, choruses } = pick(BANK);
  const first = pick(verses);
  const second = pick(verses.filter((/** @type {string[]} */ v) => v !== first));
  const chorus = pick(choruses).join('\n');
  return [first.join('\n'), chorus, second.join('\n'), chorus].join('\n\n');
}
