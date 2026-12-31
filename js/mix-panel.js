/** The choices of how a song is played, and the list of mixes worth keeping. */
/** @import {Kept} from './memory.js' */
/** @import {Mix} from './styles.js' */
import { lineText, toLines } from './lyrics.js';
import { loadMixes, readKept, saveMixes } from './memory.js';
import { withSound } from './samples.js';
import { LEADS, mixLabel, readMix, STYLES } from './styles.js';

const MOST_KEPT = 12;
const SURPRISE_TUNES = 9;

/** @param {object} choices */
const pickName = (choices) => { const names = Object.keys(choices); return names[Math.floor(Math.random() * names.length)]; };

/**
 * @param {{
 *   $: (id: string) => any, changed: (mix: Mix) => void, current: () => Kept | null,
 *   replay: (kept: Kept) => void, download: (kept: Kept) => void, share: (kept: Kept) => void,
 *   shared: Kept | null,
 * }} app
 */
export function setUpMix({ $, changed, current, replay, download, share, shared }) {
  const stored = shared ? { mix: shared.mix } : loadMixes(); // a visitor's own list is left alone
  const store = () => { if (!shared) saveMixes({ mix, kept }); };
  let mix = readMix(stored.mix);
  let kept = (Array.isArray(stored.kept) ? stored.kept : []).flatMap((item) => readKept(item) ?? []).slice(0, MOST_KEPT);

  /** @param {'style' | 'lead'} name @param {Record<string, {label: string}>} choices */
  function chips(name, choices) {
    $(name).insertAdjacentHTML('beforeend', Object.entries(choices).map(([key, { label }]) =>
      `<label class="chip"><input type="radio" name="${name}" value="${key}"><span>${label}</span></label>`).join(''));
    $(name).addEventListener('change', (/** @type {any} */ event) => choose({ ...mix, [name]: event.target.value }));
  }

  function show() {
    for (const name of /** @type {const} */ (['style', 'lead'])) $(name).querySelector(`[value="${mix[name]}"]`).checked = true;
    $('tune').textContent = `Tune ${mix.tune}`;
    $('tuneBack').disabled = mix.tune === 1;
    $('mixNow').textContent = mixLabel(mix);
  }

  /** Shows a mix without telling the app. @param {Mix} next */
  function set(next) {
    mix = readMix(next);
    show();
    $('keeping').textContent = '';
    store();
  }

  /** @param {Mix} next */
  function choose(next) { set(next); changed(mix); }

  /** @param {string} text @param {string} label @param {() => void} act */
  function button(text, label, act) {
    const made = document.createElement('button');
    made.textContent = text;
    made.setAttribute('aria-label', label);
    made.addEventListener('click', act);
    return made;
  }

  function list() {
    $('keptTitle').hidden = !kept.length;
    $('kept').replaceChildren(...kept.map((item) => {
      const row = document.createElement('div');
      const words = lineText(toLines(item.text).lines[0]), label = withSound(mixLabel(item.mix), item.sound), name = `${label}, ${words}`;
      const play = button('', `Play ${name}`, () => replay(item));
      const line = document.createElement('small');
      line.textContent = words;
      play.append(label, line);
      row.append(play, button('Download', `Download ${name}`, () => download(item)), button('Share', `Share ${name}`, () => share(item)), button('Remove', `Remove ${name}`, () => {
        kept = kept.filter((other) => other !== item);
        store();
        list();
        $('keep').focus();
      }));
      return row;
    }));
  }

  function keep() {
    const item = current();
    if (!item) return;
    const same = kept.some((other) => JSON.stringify(other) === JSON.stringify(item));
    const full = !same && kept.length >= MOST_KEPT;
    if (!same && !full) kept = [item, ...kept];
    store();
    list();
    $('keeping').textContent = full ? `You can keep ${MOST_KEPT} mixes. Remove one first.` : same ? 'You already kept this one.' : `Kept ${withSound(mixLabel(item.mix), item.sound)}.`;
  }

  chips('style', STYLES);
  chips('lead', LEADS);
  $('tuneNext').addEventListener('click', () => choose({ ...mix, tune: mix.tune + 1 }));
  $('tuneBack').addEventListener('click', () => choose({ ...mix, tune: mix.tune - 1 }));
  $('surpriseMix').addEventListener('click', () => {
    let next = mix;
    while (next.style === mix.style) next = /** @type {Mix} */ ({ style: pickName(STYLES), lead: pickName(LEADS), tune: 1 + Math.floor(Math.random() * SURPRISE_TUNES) });
    choose(next);
  });
  $('keep').addEventListener('click', keep);
  show();
  list();

  return { get mix() { return mix; }, set };
}
