import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Clock } from '../js/clock.js';
import { lineText, MAX_LINES, sungSeconds, surprise, syllables, toLines, vowelOf } from '../js/lyrics.js';
import { MOODS } from '../js/music.js';
import { compose, feelingOf, SongPlayer } from '../js/song.js';
import { isFamous, SONGBOOK } from '../js/songbook.js';

const split = (word) => syllables(word).join('|');

test('English syllables', () => {
  const cases = { love: 'love', hello: 'hel|lo', 'moon,': 'moon,', dreamed: 'dreamed', painted: 'pain|ted', little: 'lit|tle', paper: 'pa|per', window: 'win|dow', "don't": "don't", beneath: 'be|neath', smiles: 'smiles', wishes: 'wi|shes', the: 'the', 42: '42' };
  for (const [word, want] of Object.entries(cases)) assert.equal(split(word), want);
});

test('Bangla syllables keep conjuncts whole and close on final consonants', () => {
  const cases = { আমার: 'আ|মার', আকাশ: 'আ|কাশ', বৃষ্টি: 'বৃ|ষ্টি', ভালোবাসা: 'ভা|লো|বা|সা', গান: 'গান', মন: 'মন', চাঁদের: 'চাঁ|দের', ভাই: 'ভাই', সন্ধ্যা: 'স|ন্ধ্যা', 'রাত।': 'রাত।' };
  for (const [word, want] of Object.entries(cases)) assert.equal(split(word), want);
  assert.deepEqual(['গান', 'তু', 'মন', 'moon', 'star', 'see'].map(vowelOf), ['a', 'u', 'o', 'u', 'a', 'i']);
});

test('Hindi syllables close on final consonants', () => {
  const cases = { माखन: 'मा|खन', रतन: 'र|तन', राम: 'राम', नैना: 'नै|ना', मस्त: 'मस्त', पायो: 'पा|यो', प्रभु: 'प्र|भु', चाँद: 'चाँद' };
  for (const [word, want] of Object.entries(cases)) assert.equal(split(word), want);
  assert.deepEqual(['राम', 'की', 'तू', 'मे', 'को'].map(vowelOf), ['a', 'i', 'u', 'e', 'o']);
});

test('every famous song fits whole, keeps its line breaks and is known again', () => {
  const songs = Object.values(SONGBOOK).flat();
  assert.equal(new Set(songs.map((song) => song.words)).size, 12);
  for (const { title, words } of songs) {
    const { lines, cut } = toLines(words);
    assert.ok(!cut && isFamous(words), title);
    assert.equal(lines.length, words.split('\n').length, title);
  }
  assert.ok(!isFamous('') && !isFamous('my own words'));
});

test('any text is safe, and nothing is lost inside a word', () => {
  for (const text of ['', '   \n\n', '...!!! ---', '[Chorus]', '😀 😀']) assert.deepEqual(toLines(text).lines, []);
  for (const word of ['z'.repeat(300), 'a'.repeat(300), 'বাংলাmix', 'こんにちは', 'привет', '্ক', "'"]) assert.equal(syllables(word).join(''), word);
  const { lines, cut } = toLines('la la la la la la la la la la la la la la la la la la\n'.repeat(30));
  assert.equal(lines.length, MAX_LINES);
  assert.ok(cut);
  assert.ok(lines.every((line) => line.flatMap((w) => w.syllables).length <= 14 && lineText(line).length <= 200));
  assert.equal(toLines('[Verse]\nআমি sing গান').lines.length, 1);
  assert.equal(sungSeconds(16), 60);
});

const TEXT = 'Wave your hand and wake the air\nLittle songs are hiding there\nবৃষ্টি নামে টিনের চালে\nWave your hand and wake the air';

test('the same words give the same tune, in range, in time, ending on the root', () => {
  const { lines } = toLines(TEXT);
  for (const mood of Object.keys(MOODS)) {
    const song = compose(lines, mood);
    assert.deepEqual(song, compose(lines, mood));
    const notes = song.lines.flatMap((l) => l.notes);
    assert.equal(notes.length, lines.flat().flatMap((w) => w.syllables).length);
    notes.forEach((note, i) => {
      assert.ok(note.y > 0.1 && note.y < 0.9 && note.x > 0.05 && note.x < 0.95);
      if (i) assert.ok(note.step >= notes[i - 1].step + notes[i - 1].length, 'no overlap');
    });
    for (const line of song.lines) assert.ok(line.notes.at(-1).step + line.notes.at(-1).length <= line.end);
    assert.equal(notes.at(-1).degree % MOODS[mood].steps.length, 0);
    assert.equal(song.steps % 16, 0);
  }
  assert.notDeepEqual(compose(lines, 'dreamy').lines[0].notes.map((n) => n.degree), compose(toLines('Some other words are written here').lines, 'dreamy').lines[0].notes.map((n) => n.degree));
});

test('words choose the mood', () => {
  assert.equal(feelingOf('I cry alone in the rain').mood, 'midnight');
  assert.equal(feelingOf('আকাশ আর মেঘ').mood, 'floating');
  assert.equal(feelingOf('table').mood, 'dreamy');
});

test('surprise lyrics always fit', () => {
  for (let i = 0; i < 50; i++) { const { lines, cut } = toLines(surprise()); assert.equal(lines.length, 8); assert.ok(!cut); }
});

test('the player sings every syllable once per round, and a flick repeats one word', () => {
  const notes = [];
  const clock = new Clock(0, 120);
  const player = new SongPlayer(clock, (n) => notes.push(n));
  const song = compose(toLines('Hello window').lines, 'dreamy');
  player.play(song, 0);
  for (const { step, when } of clock.due(0, (16 + song.steps - 1) * clock.stepLength)) player.playStep(step, when);
  assert.equal(notes.filter((n) => n.voice === 'voice').length, 4);
  assert.ok(notes.some((n) => n.voice === 'bass') && notes.some((n) => n.voice === 'drum'));
  notes.length = 0;
  const { x } = song.lines[0].notes[2]; // "win"
  player.move({ id: 'f', mode: 'open', x, y: 0.05, t: 1 }, 16 / 9);
  player.move({ id: 'f', mode: 'open', x, y: 0.95, t: 1.03 }, 16 / 9);
  assert.equal(notes.length, 2);
  assert.ok(notes[1].when > notes[0].when);
  player.stop();
  player.playStep(500, 60);
  assert.equal(notes.length, 2);
  assert.equal(player.view(60), undefined);
});

test('late ticks skip what was missed, without a burst, and keep the beat', () => {
  const clock = new Clock(0, 120), heard = [];
  let t = 0;
  for (const pause of [0.025, 0.025, 1, 0.025, 5, 0.025, 0.4]) {
    t += pause;
    const steps = clock.due(t, 0.12);
    assert.ok(steps.length <= 2, `${steps.length} steps at once`);
    for (const { step, when } of steps) {
      assert.ok(when > t - 0.031 && Math.abs(when - step * 0.125) < 1e-9);
      heard.push(step);
    }
  }
  assert.deepEqual(heard, [...new Set(heard)].sort((a, b) => a - b));
});
