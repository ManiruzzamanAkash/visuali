/** Wires inputs to the score, and the score to sound, picture and storage. */
/** @import {Hand, Note} from './types.js' */
/** @import {MoodName} from './music.js' */
import { CameraHands, canTrackHands } from './camera.js';
import { Caption } from './caption.js';
import { Clock } from './clock.js';
import { demoStrokes } from './demo.js';
import { forStorage, setUpLesson } from './lesson-panel.js';
import { setUpLyrics } from './lyric-panel.js';
import { lineText, toLines } from './lyrics.js';
import { load, save } from './memory.js';
import { MOODS } from './music.js';
import { Painter } from './painter.js';
import { listenToPointer } from './pointer.js';
import { loadSound, readSound, SOUNDS, withSound } from './samples.js';
import { Score } from './score.js';
import { fromHash, hasSong } from './share.js';
import { SongPlayer } from './song.js';
import { mixLabel } from './styles.js';
import { Synth } from './synth.js';

const LOOKAHEAD = 0.12;
const $ = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));
const now = () => performance.now() / 1000;

/** A song from a share link. The visitor's own work is then neither shown nor changed. */
const shared = hasSong(location.hash) ? await fromHash(location.hash) : null;
const saved = shared ? { mood: shared.mood, tempo: shared.tempo, sound: shared.sound, lyrics: shared.text } : load();
const stage = $('stage'), intro = $('intro'), status = $('status');
const mood = $('mood'), tempo = $('tempo'), sound = $('sound'), view = $('view');

mood.innerHTML = Object.entries(MOODS).map(([key, { label }]) => `<option value="${key}">${label}</option>`).join('');
sound.innerHTML = Object.entries(SOUNDS).map(([key, { label }]) => `<option value="${key}">${label}</option>`).join('');
sound.value = readSound(saved.sound);
if (saved.mood && saved.mood in MOODS) mood.value = saved.mood;
if (saved.tempo) tempo.value = String(saved.tempo);
if (saved.view) view.value = saved.view;

const clock = new Clock(now(), Number(tempo.value));
const painter = new Painter($('ink'));
const caption = new Caption($('caption'));
const camera = new CameraHands($('video'));
/** @type {Synth | null} */ let synth = null;
/** @type {Map<string, Hand>} */ const hands = new Map();

const perform = (/** @type {Note} */ note) => { synth?.play(note); if (!document.hidden) painter.show(note); };
const score = new Score(clock, perform, remember);
const player = new SongPlayer(clock, perform);
score.aspect = painter.resize();
score.strokes = saved.strokes?.length
  ? saved.strokes.map((s) => ({ ...s, kicks: [] })) : shared ? [] : demoStrokes(score.aspect);

/** @type {ReturnType<typeof setUpLyrics> | undefined} */ let lyrics;
/** @type {ReturnType<typeof setUpLesson> | undefined} */ let lesson;
let cardHidden = saved.cardHidden === true;
const privacy = status.textContent;

const settings = () => ({ mood: /** @type {MoodName} */ (mood.value), tempo: Number(tempo.value), sound: readSound(sound.value) });

/** @param {{mood: MoodName, tempo: number, sound?: string}} chosen */
function choose(chosen) {
  sound.value = chosen.sound ?? sound.value;
  mood.value = chosen.mood;
  tempo.value = String(chosen.tempo);
  applySettings();
}

function remember() {
  if (shared) return;
  const drawing = lesson?.earlier ?? { strokes: forStorage(score.strokes), ...settings() };
  save({ ...drawing, view: view.value, lyrics: lyrics?.draft() ?? $('lyrics').value, cardHidden });
  lyrics?.changed();
  $('undo').disabled = $('clear').disabled = !score.strokes.length;
  lesson?.changed();
}

let chosenSound = '';
/** The synth plays until the recordings are there. */
async function chooseSound() {
  const wanted = sound.value;
  if (wanted === chosenSound) return; // the other controls come through here too
  chosenSound = wanted;
  if (synth) synth.sound = wanted;
  if (!(await loadSound(wanted)) && sound.value === wanted) say('The recorded instruments did not load, so the synth is playing. Check your connection, then choose another sound and this one again.');
}

function applySettings() {
  score.mood = /** @type {MoodName} */ (mood.value);
  clock.setTempo(Number(tempo.value), now());
  $('bpm').textContent = tempo.value;
  stage.dataset.view = view.value;
  chooseSound();
  lyrics?.moodChanged();
  remember();
}

/** @param {Hand} hand */
function moveHand(hand) { hands.set(hand.id, hand); score.move(hand); player.move(hand, score.aspect); if (hand.landmarks) lesson?.move(hand); }

/** @param {string} id @param {number} t */
function loseHand(id, t) { hands.delete(id); score.release(id, t); player.release(id); }

const SEEN = ['Camera is on. Hold a hand up, palm to the camera', '1 hand found. Pinch to draw', '2 hands found. Pinch both to pull a string'];
let seenAt = 0;

/** Says what the camera sees, so a missing hand is never a mystery. @param {number} count */
function showSeen(count) {
  if (count) seenAt = now();
  else if (now() - seenAt < 0.8) return; // ignore brief dropouts
  $('seen').textContent = SEEN[count];
  $('seen').classList.toggle('found', count > 0);
}

/** Browsers only allow sound after a click, so this runs from the start buttons. */
function startSound() {
  if (!synth) {
    synth = new Synth();
    synth.sound = sound.value;
    synth.attach($('track'));
  }
  return synth.resume();
}

let quiet = 0;
/** A short message over the stage. @param {string} message */
function say(message) {
  $('said').textContent = message;
  $('said').hidden = false;
  clearTimeout(quiet);
  quiet = setTimeout(() => { $('said').hidden = true; }, 6000);
}

$('lyrics').value = saved.lyrics ?? '';
lyrics = setUpLyrics({
  $, player, startSound, remember, now, say, shared,
  settings, choose,
  loops: () => score.strokes.filter((s) => s.tone === undefined && !s.demo),
  aspect: () => score.aspect,
  /** The opening tune would play over the song. */
  clearDemo() { score.strokes = score.strokes.filter((s) => !s.demo); },
});

lesson = setUpLesson({
  $, score, settings, choose, remember, hidden: Boolean(shared), mark: (stroke) => { painter.marked = stroke; },
  begin() { startSound(); intro.close(); $('words').close(); lyrics?.stop(); },
});

/** @param {unknown} error */
function explain(error) {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return 'The camera is blocked. Click the icon left of the address and allow the camera. On a Mac, also check System Settings, Privacy & Security, Camera.';
  if (name === 'NotFoundError') return 'No camera found. You can still play with a mouse or finger.';
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it and try again.';
  return 'Hand tracking could not load. Check your connection and try again, or use a mouse or finger.';
}

$('hands').addEventListener('click', async () => {
  $('hands').disabled = true;
  status.textContent = 'Waiting for the camera…';
  try {
    startSound();
    await camera.start((fraction) => {
      status.textContent = fraction < 1 ? `Loading hand tracking, ${Math.round(fraction * 100)}%` : 'Warming up hand tracking…';
    });
    stage.classList.add('live');
    $('seen').textContent = SEEN[0];
    $('seen').hidden = false;
    $('stop').hidden = $('camera').hidden = false;
    status.textContent = privacy;
    intro.close();
  } catch (error) {
    console.error(error);
    status.textContent = explain(error);
  }
  $('hands').disabled = false;
});

// Drawing needs no choice first: the first press starts the sound and clears the card away.
$('ink').addEventListener('pointerdown', () => { startSound(); intro.close(); });
$('mouse').addEventListener('click', () => { startSound(); intro.close(); });
$('help').addEventListener('click', () => {
  if (intro.open) return hideCard();
  $('words').close();
  $('guide').open = true;
  intro.show();
  $('help').setAttribute('aria-expanded', 'true');
  cardHidden = false;
  remember();
});
intro.addEventListener('close', () => $('help').setAttribute('aria-expanded', 'false'));

/** Put away by choice, so it stays away on the next visit. */
function hideCard() {
  intro.close();
  cardHidden = true;
  remember();
  $('help').focus();
}
$('stop').addEventListener('click', () => {
  camera.stop();
  stage.classList.remove('live');
  $('stop').hidden = $('camera').hidden = $('seen').hidden = true;
  for (const id of [...hands.keys()]) if (id.startsWith('hand')) loseHand(id, now());
});
$('undo').addEventListener('click', () => score.undo());
$('clear').addEventListener('click', () => score.clear());
$('mute').addEventListener('click', () => {
  const muted = $('mute').getAttribute('aria-pressed') !== 'true';
  $('mute').setAttribute('aria-pressed', String(muted));
  $('mute').textContent = muted ? 'Unmute' : 'Mute';
  synth?.mute(muted);
});
for (const control of [mood, tempo, sound, view]) control.addEventListener('input', applySettings);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && intro.open) hideCard();
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); score.undo(); }
});
// Music goes on in another tab. With nothing to hear, the sound engine rests.
document.addEventListener('visibilitychange', () => {
  const silent = !player.playing && !score.strokes.length && $('track').paused;
  if (document.hidden && silent) synth?.suspend(); else synth?.resume();
  if (document.hidden) for (const id of [...hands.keys()]) loseHand(id, now()); // a line half drawn ends here
});
new ResizeObserver(() => { score.aspect = painter.resize(); }).observe(stage);
listenToPointer($('ink'), moveHand, loseHand);

function playDue() {
  for (const { step, when } of score.tick(now(), LOOKAHEAD)) player.playStep(step, when);
}
const ticker = new Worker(new URL('./ticker.js', import.meta.url), { type: 'module' });
ticker.addEventListener('message', playDue);
ticker.addEventListener('error', () => setInterval(playDue, 25), { once: true });

requestAnimationFrame(function frame() {
  const seen = camera.read(now(), score.aspect);
  seen?.hands.forEach(moveHand);
  seen?.lost.forEach((id) => loseHand(id, now()));
  if (seen) showSeen(seen.hands.length);
  const view = player.view(now() - (synth?.delay ?? 0)) ?? lyrics?.trackView();
  painter.paint(score, hands.values(), now(), view);
  caption.show(view);
  lesson?.pulse(clock.stepAt(now()));
  stage.classList.toggle('singing', Boolean(view));
  if (shared) { $('gift').hidden = player.playing; $('pause').hidden = !player.playing; }
  requestAnimationFrame(frame);
});

if (shared) {
  document.body.classList.add('shared');
  intro.close();
  $('giftTitle').textContent = toLines(shared.text).lines.slice(0, 1).map(lineText).join('');
  $('giftMix').textContent = withSound(mixLabel(shared.mix), shared.sound);
  let from = 0;
  const play = () => { lyrics?.perform(shared, { once: true, soon: true, from }); from = 0; $('again').hidden = true; };
  $('giftPlay').addEventListener('click', play);
  $('pause').addEventListener('click', () => {
    from = player.position(now());
    lyrics?.stop();
    $('again').hidden = !from;
    $('giftPlay').focus();
  });
  $('again').addEventListener('click', () => { from = 0; play(); });
}
$('own').addEventListener('click', () => { history.replaceState(null, '', location.pathname); location.reload(); });
addEventListener('hashchange', () => location.reload());

applySettings();
const isBroken = !shared && hasSong(location.hash);
if (cardHidden && !isBroken) intro.close();
if (isBroken) status.textContent = 'This song link is damaged or incomplete. Ask for it again.';
if (!shared && !(await canTrackHands())) {
  $('hands').disabled = true;
  status.textContent = 'Hand tracking is not available on this link. You can still draw with a mouse or finger.';
}
