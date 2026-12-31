/** The Learn strip above the picture. The drawing from before is set aside and never saved over. */
/** @import {Hand, Stroke} from './types.js' */
/** @import {Drawing} from './memory.js' */
/** @import {Score} from './score.js' */
/** @import {MoodName} from './music.js' */
/** @import {SoundName} from './samples.js' */
import { beatOf, Hold, LESSON } from './lesson.js';
import { loadLesson, saveLesson } from './memory.js';
import { MOODS } from './music.js';

const CALM = 80; // a tempo that is easy to tap along with

/** @typedef {{mood: MoodName, tempo: number, sound: SoundName}} Settings */

/** @param {Stroke[]} strokes */
const own = (strokes) => strokes.filter((s) => !s.demo);
/** @param {Stroke[]} strokes @returns {Drawing['strokes']} */
export const forStorage = (strokes) => own(strokes).map(({ kicks, ...stroke }) => stroke);

/**
 * @param {{
 *   $: (id: string) => any, score: Score, settings: () => Settings, choose: (chosen: Settings) => void,
 *   begin: () => void, remember: () => void, hidden: boolean, mark: (stroke?: Stroke) => void,
 * }} app mark rings a stroke on the picture; begin starts the sound and clears away anything else that plays
 */
export function setUpLesson({ $, score, settings, choose, begin, remember, hidden, mark }) {
  /** What was on the canvas before the lesson. @type {(Settings & {strokes: Stroke[]}) | null} */ let earlier = null;
  let at = 0, moodPicked = false;
  /** The mood when the step began: choosing another one in the footer counts too. */ let moodAtStart = '';
  /** @type {Stroke[]} */ let before = [];
  /** The mood to go back to when the example of another mood ends. @type {MoodName | null} */ let moodBefore = null;
  /** The stroke the tip is about. @type {Stroke | undefined} */ let wrong;
  const hold = new Hold();
  const isExample = () => moodBefore !== null || score.strokes.some((s) => s.demo);

  $('learn').hidden = hidden;
  $('moods').append(...Object.entries(MOODS).map(([mood, { label }]) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.mood = mood;
    button.addEventListener('click', () => pickMood(/** @type {MoodName} */ (mood)));
    return button;
  }));

  function show() {
    if (!earlier) return;
    const step = LESSON[at], isLast = at === LESSON.length - 1, { mood } = settings();
    const tip = step.tip({ strokes: own(score.strokes), before, mood, moodPicked: moodPicked || (!moodBefore && mood !== moodAtStart) });
    $('lessonTitle').textContent = `${at + 1} of ${LESSON.length}: ${step.title}`;
    $('task').textContent = step.task;
    if ($('tip').textContent !== tip.text) $('tip').textContent = tip.text; // said aloud only when it changes
    $('tip').classList.toggle('done', tip.done);
    wrong = tip.wrong;
    mark(wrong);
    $('removeWrong').hidden = !wrong;
    $('example').textContent = isExample() ? 'Stop example' : 'Play example';
    $('lessonBack').disabled = at === 0;
    $('lessonNext').hidden = isLast;
    $('moods').hidden = $('lessonSave').hidden = $('keepMusic').hidden = !isLast;
    $('lessonSave').disabled = $('download').disabled;
    $('keepMusic').textContent = own(earlier.strokes).length ? 'Keep this, replace my old drawing' : 'Done';
    for (const button of $('moods').children) button.setAttribute('aria-pressed', String(button.dataset.mood === mood));
    $('holdLabel').textContent = isLast ? 'Next mood' : 'Next step';
  }

  function stopExample() {
    score.strokes = own(score.strokes);
    if (moodBefore) { const mood = moodBefore; moodBefore = null; choose({ ...settings(), mood }); }
  }

  function playExample() {
    const { example, exampleMood } = LESSON[at], { mood } = settings();
    if (example) score.strokes = [...own(score.strokes), ...example(score.aspect, beatOf(own(score.strokes))).map((s) => ({ ...s, demo: true }))];
    if (exampleMood) {
      moodBefore = mood;
      choose({ ...settings(), mood: exampleMood === mood ? 'dreamy' : exampleMood });
    }
  }

  /** @param {number} next */
  function go(next) {
    stopExample();
    at = next;
    moodPicked = false;
    before = [...score.strokes];
    moodAtStart = settings().mood;
    playExample();
    remember();
  }

  /** @param {MoodName} mood */
  function pickMood(mood) {
    moodBefore = null;
    moodPicked = true;
    choose({ ...settings(), mood });
  }

  function open() {
    if (earlier) return leave();
    earlier = { ...settings(), strokes: score.strokes };
    const { strokes = [], step = 0, ...chosen } = loadLesson();
    begin();
    score.strokes = strokes.map((s) => ({ ...s, kicks: [] }));
    const { mood, sound } = settings();
    choose({ mood, tempo: CALM, sound: sound === 'synth' ? 'piano-drums' : sound, ...chosen });
    $('lesson').hidden = $('holdNext').hidden = false;
    $('learn').setAttribute('aria-expanded', 'true');
    $('learn').textContent = own(earlier.strokes).length ? 'Back to my drawing' : 'Leave lesson';
    document.body.classList.add('learning');
    go(LESSON[step] ? step : 0);
    $('lessonTitle').focus();
  }

  function close() {
    earlier = null;
    mark();
    $('lesson').hidden = $('holdNext').hidden = true;
    $('learn').setAttribute('aria-expanded', 'false');
    $('learn').textContent = 'Learn';
    document.body.classList.remove('learning');
    $('learn').focus();
  }

  /** The progress stays, and the drawing from before comes back. */
  function leave() {
    if (!earlier) return;
    stopExample();
    const { strokes, ...chosen } = earlier;
    remember();
    close();
    score.strokes = strokes;
    choose(chosen);
  }

  function keep() {
    stopExample();
    close();
    saveLesson({});
    remember();
  }

  const next = () => (at < LESSON.length - 1 ? go(at + 1) : nextMood());
  function nextMood() {
    const names = /** @type {MoodName[]} */ (Object.keys(MOODS));
    pickMood(names[(names.indexOf(settings().mood) + 1) % names.length]);
  }

  $('learn').addEventListener('click', open);
  $('removeWrong').addEventListener('click', () => { if (wrong) score.remove(wrong); $('example').focus(); });
  $('lessonNext').addEventListener('click', next);
  $('lessonBack').addEventListener('click', () => go(at - 1));
  $('example').addEventListener('click', () => { if (isExample()) stopExample(); else playExample(); remember(); });
  $('lessonSave').addEventListener('click', () => { stopExample(); remember(); $('download').click(); });
  $('keepMusic').addEventListener('click', keep);

  return {
    /** What to save as the visitor's own drawing while the lesson is open. @returns {Drawing | null} */
    get earlier() { return earlier && { ...earlier, strokes: forStorage(earlier.strokes) }; },
    changed() {
      if (!earlier) return;
      const { mood, tempo, sound } = settings();
      saveLesson({ step: at, strokes: forStorage(score.strokes), mood: moodBefore ?? mood, tempo, sound });
      show();
    },
    /** Lights up the beat. @param {number} step */
    pulse(step) {
      if (!earlier) return;
      const beat = Math.floor(step / 4) % 4, isNear = step % 4 < 1.6;
      [...$('lights').children].forEach((light, i) => light.classList.toggle('on', i === beat && isNear));
    },
    /** A camera hand resting on the round button presses it. @param {Hand} hand */
    move({ id, mode, x, y, t }) {
      if (!earlier) return;
      const stage = $('stage').getBoundingClientRect(), box = $('holdNext').getBoundingClientRect();
      const px = stage.left + x * stage.width, py = stage.top + y * stage.height;
      const part = hold.move(id, mode === 'open' && px > box.left && px < box.right && py > box.top && py < box.bottom, t);
      $('holdNext').style.setProperty('--part', String(part));
      if (part === 1) next();
    },
  };
}
