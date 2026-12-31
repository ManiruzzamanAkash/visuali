/** The Lyrics panel: words in, then either the built-in synth or a sung recording. */
/** @import {MoodName} from './music.js' */
/** @import {Stroke} from './types.js' */
/** @import {LyricView, Song, SongPlayer} from './song.js' */
/** @import {Word} from './lyrics.js' */
/** @import {Kept} from './memory.js' */
/** @import {Mix} from './styles.js' */
/** @import {SoundName} from './samples.js' */
import { MAX_LINES, sungSeconds, surprise, toLines } from './lyrics.js';
import { isLocal } from './config.js';
import { setUpMix } from './mix-panel.js';
import { clamp } from './music.js';
import { arrange, fileName, render } from './recording.js';
import { creditFor } from './samples.js';
import { linkTo } from './share.js';
import { compose, feelingOf } from './song.js';
import { isFamous, SONGBOOK } from './songbook.js';
import { LEADS, STYLES } from './styles.js';

/**
 * @param {{
 *   $: (id: string) => any, player: SongPlayer, startSound: () => Promise<void>, remember: () => void, now: () => number,
 *   settings: () => {mood: MoodName, tempo: number, sound: SoundName}, choose: (chosen: {mood: MoodName, tempo: number, sound?: SoundName}) => void, clearDemo: () => void,
 *   loops: () => Stroke[], aspect: () => number, say: (message: string) => void,
 *   shared: Kept | null,
 * }} app
 */
export function setUpLyrics({ $, player, startSound, remember, now, settings, choose, clearDemo, loops, aspect, say, shared }) {
  const panel = $('words'), text = $('lyrics'), said = $('singing');
  const track = /** @type {HTMLAudioElement} */ ($('track'));
  /** Words of the recording, when we know them. @type {Song | null} */ let trackSong = null;
  /** @type {{ready: boolean, name: string, perMinute: number} | null} */ let singer = null;
  /** What is being performed, which may no longer be what is in the box. */ let performed = '';
  /** @type {Word[][]} */ let performing = [];
  /** The newest sung version, until something else is played. @type {{audio: Blob, mix: Mix} | null} */ let sung = null;
  /** A tempo set by hand is never replaced by the one a style suggests. */ let tempoIsMine = false;
  let ownFile = false, saving = false;
  let making = false;

  /** The visitor's own words, kept while a famous song is in the box. */ let mine = '';

  const read = () => toLines(text.value);

  /** @param {string} words */
  function put(words) {
    if (!isFamous(text.value)) mine = text.value;
    text.value = words;
    refresh();
  }

  for (const [language, songs] of Object.entries(SONGBOOK)) {
    const group = document.createElement('div'), name = document.createElement('strong');
    group.className = 'chips';
    name.textContent = language;
    group.append(name, ...songs.map(({ title, by, words }) => {
      const button = document.createElement('button');
      button.textContent = title;
      button.title = by;
      button.addEventListener('click', () => { put(words); remember(); playAsMusic(); });
      return button;
    }));
    $('songs').append(group);
  }

  function refresh() {
    $('sing').hidden = !isLocal();
    const { lines, cut } = read();
    $('fit').textContent = !lines.length ? '' : cut ? `Only the first ${MAX_LINES} lines fit. The rest is left out.`
      : `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}. The same words and tune number always give the same melody.`;
    $('play').disabled = !lines.length;
    $('mine').hidden = !mine.trim() || !isFamous(text.value);
    $('sing').disabled = !lines.length || !singer?.ready || making;
    const seconds = sungSeconds(lines.length);
    if (!singer) $('price').textContent = 'A real sung vocal only works in the copy of Visuali on your own computer, started with npm start.';
    else if (!singer.ready) {
      $('price').innerHTML = 'A real sung vocal needs an ElevenLabs key from a paid plan. Put this line in a file named <code>.env</code> in the visuali folder, then open this panel again: <code>ELEVENLABS_API_KEY=your key</code>';
    } else {
      $('price').textContent = `About ${seconds} seconds, about $${(seconds / 60 * singer.perMinute).toFixed(2)} from your ${singer.name} account, for ${sungLabel()}. Your lyrics are sent to ${singer.name}. Bangla singing may not sound right. Each new style or lead is a new song to pay for. The same one again is free.`;
    }
  }

  async function open() {
    $('intro').close();
    $('songs').open = !text.value.trim() || isFamous(text.value);
    panel.show();
    refresh();
    singer = isLocal() && await fetch('/api/sing/status').then((r) => (r.ok ? r.json() : null)).catch(() => null) || null;
    refresh();
  }

  function stop() {
    player.stop();
    track.pause();
    $('stopSong').hidden = $('mixNow').hidden = true;
  }

  /** @param {string} words @param {Mix} mix */
  const tempoFor = (words, { style }) => Math.round(clamp(feelingOf(words).tempo * STYLES[style].tempo, 50, 150));

  /** Tune numbers mean nothing to a singing service. */
  const sungLabel = () => [STYLES[mixes.mix.style].label, LEADS[mixes.mix.lead].words && `with ${LEADS[mixes.mix.lead].words}`].filter(Boolean).join(' ');

  /** The song as it is chosen now, whether or not it is playing. @returns {Kept | null} */
  function current() {
    const heard = performing.length > 0, words = heard ? performed : text.value, { mix } = mixes;
    if (!read().lines.length && !heard) return null;
    return {
      text: words, mix, mood: heard ? settings().mood : feelingOf(words).mood,
      tempo: tempoIsMine ? settings().tempo : tempoFor(words, mix), sound: settings().sound,
    };
  }

  /** @param {Kept} wanted @param {{once?: boolean, soon?: boolean, from?: number}} how */
  function perform({ text: words, mix, mood, tempo, sound }, how = {}) {
    startSound();
    stop();
    clearDemo();
    choose({ mood, tempo, sound });
    performed = words;
    performing = toLines(words).lines;
    sung = null;
    ownFile = false;
    changed();
    player.play(compose(performing, mood, mix.tune), now(), mix, how);
    $('stopSong').hidden = $('mixNow').hidden = false;
    panel.close();
  }

  /** @param {Mix} mix */
  function mixChanged(mix) {
    refresh();
    if (!player.playing) return;
    const tempo = tempoFor(performed, mix);
    player.change({
      mix, song: compose(performing, settings().mood, mix.tune),
      then: () => { if (!tempoIsMine) choose({ mood: settings().mood, tempo }); },
    });
  }

  function playAsMusic() {
    if (!read().lines.length) return;
    const words = text.value, { mix } = mixes;
    perform({ text: words, mix, mood: feelingOf(words).mood, tempo: tempoIsMine ? settings().tempo : tempoFor(words, mix), sound: settings().sound });
  }

  /** @param {Blob} audio @param {Song | null} song */
  async function playTrack(audio, song) {
    stop();
    clearDemo();
    if (track.src) URL.revokeObjectURL(track.src);
    track.src = URL.createObjectURL(audio);
    track.hidden = false;
    trackSong = song;
    await startSound();
    await track.play();
    panel.close();
  }

  async function sing() {
    const { lines } = read(), words = text.value, { mix } = mixes;
    // From the words and style, not the sliders, so the same choice is never paid for twice.
    const { mood } = feelingOf(words), tempo = tempoFor(words, mix);
    making = true;
    refresh();
    said.textContent = 'Making your song. This can take a few minutes, and you can keep playing.';
    startSound();
    try {
      const response = await fetch('/api/sing', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: words, mood, tempo, style: mix.style, lead: mix.lead }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? `The server answered ${response.status}.`);
      const audio = await response.blob();
      said.textContent = 'Your song is ready. Its player is at the bottom of the page.';
      choose({ mood, tempo });
      performed = words;
      performing = lines;
      sung = { audio, mix };
      ownFile = false;
      changed();
      await playTrack(audio, compose(lines, mood));
    } catch (error) {
      said.textContent = error instanceof Error ? error.message : 'That did not work. Try again.';
    }
    making = false;
    refresh();
  }

  const mixes = setUpMix({
    $, shared, changed: mixChanged, current, share,
    replay(kept) {
      mixes.set(kept.mix);
      tempoIsMine = kept.tempo !== tempoFor(kept.text, kept.mix);
      put(kept.text);
      perform(kept);
    },
    download,
  });

  const buttons = [$('download'), $('save')];

  /** @param {string} label */
  const label = (label) => buttons.forEach((button) => { button.textContent = label; });

  /** Keeps the two Download buttons, and the reason they are off, up to date. */
  function changed() {
    const reason = ownFile ? 'You already have this audio file.'
      : sung || performing.length || loops().length ? '' : 'Play a song or draw a looping line first, then you can download it.';
    for (const button of buttons) { button.disabled = saving || Boolean(reason); button.title = reason; }
    if (!saving) $('saving').textContent = reason;
  }

  /** @param {Kept | null} song @param {Stroke[]} drawn */
  function record(song, drawn) {
    const { mood, tempo, sound } = song ?? settings();
    return render(arrange({
      song: song && compose(toLines(song.text).lines, mood, song.mix.tune), mix: song?.mix,
      loops: drawn, start: player.start, mood, tempo, aspect: aspect(),
    }), sound, (fraction) => label(`Saving ${Math.round(fraction * 100)}%`));
  }

  /** Every choice that differs from the usual one is in the name, so mixes can be told apart. @param {Mix} mix @param {SoundName} sound */
  const mixParts = ({ style, lead, tune }, sound) => [style, ...(lead === 'voice' ? [] : [lead]), ...(tune > 1 ? [`tune${tune}`] : []), ...soundParts(sound)];
  /** @param {SoundName} sound */
  const soundParts = (sound) => (sound === 'synth' ? [] : [sound]);

  /** What is playing now, or one from the kept list. @param {Kept} [kept] */
  async function download(kept) {
    if (saving) return;
    const song = kept ?? (performing.length ? current() : null);
    const ready = kept ? null : sung;
    let result = '';
    saving = true;
    changed();
    label('Preparing…');
    try {
      const { sound } = song ?? settings();
      const { audio, type, complete } = ready ? { audio: ready.audio, type: 'mp3', complete: true } : await record(song, kept ? [] : loops());
      const link = document.createElement('a');
      link.href = URL.createObjectURL(audio);
      link.download = fileName(song ? toLines(song.text).lines[0] : undefined, type, ready ? [ready.mix.style, 'sung'] : song ? mixParts(song.mix, sound) : soundParts(sound));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      result = type === 'wav' ? 'MP3 did not work here, so this was saved as a WAV file. It is larger.' : `Saved ${link.download}`;
      if (!complete) result += '. The recorded instruments did not load, so the synth plays in it.';
      else if (!ready && creditFor(sound)) result += `. ${creditFor(sound)}`;
    } catch (error) {
      console.error(error);
      result = 'The download did not work. Try again.';
    }
    saving = false;
    label('Download');
    changed();
    $('saving').textContent = result;
    if (!panel.open) say(result);
  }

  /** The share sheet on a phone, a copied link elsewhere. @param {Kept} [kept] */
  async function share(kept) {
    const song = kept ?? current();
    if (!song) { open(); $('saving').textContent = 'Type some lyrics first, then you can share them.'; return; }
    const { url, everywhere } = await linkTo(song);
    let result = everywhere ? 'Link copied. Anyone who has it can play the song and read the lyrics.'
      : 'Link copied, but it only opens on this computer until Visuali is online.';
    if (!kept && (sung || ownFile)) result += ' It plays the free version. To share this recording, use Download.';
    else if (!kept && loops().length) result += ' Your drawn loops are not in it.';
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'A song for you', url }); return; }
      await navigator.clipboard.writeText(url);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return; // the share sheet was closed
      prompt('Copy this link', url);
      result = result.replace('Link copied', 'Copy the link');
    }
    $('saving').textContent = result;
    say(result);
  }

  for (const button of buttons) button.addEventListener('click', () => download());
  for (const id of ['share', 'shareWords']) $(id).addEventListener('click', () => share());
  $('openWords').addEventListener('click', () => (panel.open ? panel.close() : open()));
  $('mixNow').addEventListener('click', open);
  $('tempo').addEventListener('input', () => { tempoIsMine = true; });
  $('fromIntro').addEventListener('click', open);
  $('closeWords').addEventListener('click', () => panel.close());
  $('surprise').addEventListener('click', () => { text.value = surprise(); refresh(); remember(); });
  $('mine').addEventListener('click', () => { text.value = mine; refresh(); remember(); });
  $('play').addEventListener('click', playAsMusic);
  $('stopSong').addEventListener('click', stop);
  $('sing').addEventListener('click', sing);
  $('pick').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', async () => {
    const [file] = $('file').files;
    $('file').value = '';
    if (!file) return;
    said.textContent = '';
    try {
      await playTrack(file, null);
      ownFile = true;
      changed();
    } catch { said.textContent = 'This file could not be played. Try an MP3, M4A or WAV.'; }
  });
  text.addEventListener('input', () => { refresh(); remember(); });
  track.addEventListener('play', () => { startSound(); player.stop(); $('stopSong').hidden = false; $('mixNow').hidden = true; });
  track.addEventListener('pause', () => { if (!player.playing) $('stopSong').hidden = true; });

  if (shared) {
    performed = shared.text;
    performing = toLines(performed).lines;
    tempoIsMine = shared.tempo !== tempoFor(performed, shared.mix);
    changed();
  }

  return {
    changed, perform, stop,
    /** What to remember: never a famous song in place of the visitor's own words. */
    draft: () => (isFamous(text.value) ? mine : text.value),
    moodChanged() {
      if (player.playing) player.replace(compose(performing, settings().mood, mixes.mix.tune));
    },
    /** A recording has no word timings, so its lines are spread evenly over it. @returns {LyricView | undefined} */
    trackView() {
      if (!trackSong || track.paused || !track.duration) return;
      const { lines } = trackSong;
      const i = Math.min(lines.length - 1, Math.floor((track.currentTime / track.duration) * lines.length));
      return { line: lines[i], next: lines[i + 1], at: -1 };
    },
  };
}
