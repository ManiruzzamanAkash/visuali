/** Web Audio. One function per instrument: to add one, write it here and give it a shape in ink.js. */
/** @import {Note, Vowel, VoiceName} from './types.js' */
/** @import {SoundName} from './samples.js' */
import { frequency } from './music.js';
import { recordingOf, sampleFor } from './samples.js';

const LEVEL = 0.8;
const RING = 2.4; // seconds a recorded note may last
/** Soft clipping, as an overdriven amplifier does it. */
const DRIVE = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 5));
/** The mouth's resonances for each vowel: [frequency, loudness]. @type {Record<Vowel, [number, number][]>} */
const FORMANTS = {
  a: [[800, 1], [1150, 0.6], [2900, 0.2]],
  e: [[430, 1], [1750, 0.45], [2700, 0.25]],
  i: [[320, 1], [2150, 0.35], [2900, 0.25]],
  o: [[460, 1], [820, 0.6], [2800, 0.12]],
  u: [[330, 1], [700, 0.4], [2500, 0.08]],
};

export class Synth {
  /** @type {Map<number, AudioBuffer>} */ #strings = new Map();
  #offset = NaN;
  #muted = false;
  /** Recordings that replace some voices once they are loaded. @type {SoundName} */ sound = 'synth';

  /** An offline context renders to a file instead of the speakers. @param {AudioContext | OfflineAudioContext} ctx */
  constructor(ctx = new AudioContext({ latencyHint: 'interactive' })) {
    this.ctx = ctx;
    this.noise = this.#makeNoise(1);
    this.master = new GainNode(ctx, { gain: LEVEL });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -16, ratio: 8, attack: 0.004, release: 0.18 });
    this.master.connect(limiter).connect(ctx.destination);
    this.space = new GainNode(ctx, { gain: 0.32 });
    const reverb = new ConvolverNode(ctx, { buffer: this.#makeRoom(2.4) });
    this.space.connect(reverb).connect(this.master);
  }

  /** Seconds between playing a note and hearing it. Bluetooth headphones can add a fifth of a second. */
  get delay() { return /** @type {AudioContext} */ (this.ctx).outputLatency || 0; }

  resume() { return this.ctx.resume(); }
  suspend() { return /** @type {AudioContext} */ (this.ctx).suspend(); }

  /** Send an audio element through the same mixer, so Mute and the limiter cover it. Once per element. @param {HTMLAudioElement} element */
  attach(element) { /** @type {AudioContext} */ (this.ctx).createMediaElementSource(element).connect(this.master); }

  /** @param {boolean} muted */
  mute(muted) {
    this.#muted = muted;
    this.master.gain.setTargetAtTime(muted ? 0 : LEVEL, this.ctx.currentTime, 0.02);
  }

  /** @param {Note} note */
  play(note) {
    if (!this.#muted && this.ctx.state === 'running') this.schedule(note, this.#toAudioTime(note.when));
  }

  /** @param {Note} note @param {number} at seconds on the audio clock */
  schedule(note, at) {
    const pan = new StereoPannerNode(this.ctx, { pan: Math.max(-0.8, Math.min(0.8, note.x * 1.6 - 0.8)) });
    pan.connect(this.master);
    pan.connect(this.space);
    const source = this.#recorded(note, at, pan) ?? this.#voices[note.voice](note, at, pan);
    source.onended = () => pan.disconnect();
  }

  /** Null when there is no recording for this note, or not yet. @param {Note} note @param {number} at @param {AudioNode} out */
  #recorded(note, at, out) {
    const sample = sampleFor(note, this.sound);
    const recording = sample && recordingOf(sample.set, sample.file);
    if (!recording) return null;
    const source = new AudioBufferSourceNode(this.ctx, { buffer: recording.buffer, playbackRate: sample.rate });
    source.connect(this.#hold(at, RING - 0.6, note.power * sample.gain, 0.002, 0.6)).connect(out);
    source.start(at, recording.from);
    source.stop(at + RING);
    return source;
  }

  /** Page time to audio time, smoothed because currentTime moves in blocks. @param {number} when */
  #toAudioTime(when) {
    const now = this.ctx.currentTime;
    const offset = now - performance.now() / 1000;
    if (!(Math.abs(offset - this.#offset) < 0.05)) this.#offset = offset;
    this.#offset += (offset - this.#offset) * 0.05;
    return Math.max(now, when + this.#offset);
  }

  /** @type {Record<VoiceName, (note: Note, at: number, out: AudioNode) => AudioScheduledSourceNode>} */
  #voices = {
    string: ({ midi, power }, at, out) => {
      const source = new AudioBufferSourceNode(this.ctx, { buffer: this.#string(midi) });
      const tone = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: 1200 + power * 6000 });
      source.connect(tone).connect(new GainNode(this.ctx, { gain: power * 0.95 })).connect(out);
      source.start(at);
      return source;
    },
    bell: ({ midi, power }, at, out) => {
      const f = frequency(midi + 12);
      const amp = this.#fade(at, power * 0.3, 0.012, 2.2);
      amp.connect(out);
      const ring = new OscillatorNode(this.ctx, { frequency: f });
      const shimmer = new OscillatorNode(this.ctx, { frequency: f * 3.01 });
      const depth = this.#fade(at, f * 1.3 * power, 0.002, 0.5);
      shimmer.connect(depth).connect(ring.frequency);
      ring.connect(amp);
      for (const osc of [shimmer, ring]) { osc.start(at); osc.stop(at + 2.3); }
      return ring;
    },
    buzz: ({ midi, power }, at, out) => {
      const f = frequency(midi - 12);
      const filter = new BiquadFilterNode(this.ctx, { type: 'lowpass', Q: 7, frequency: 200 });
      filter.frequency.setValueAtTime(300 + 3200 * power, at);
      filter.frequency.exponentialRampToValueAtTime(180, at + 0.28);
      const amp = this.#fade(at, power * 0.2, 0.005, 0.34);
      const saw = new OscillatorNode(this.ctx, { type: 'sawtooth', frequency: f, detune: 6 });
      const square = new OscillatorNode(this.ctx, { type: 'square', frequency: f, detune: -6 });
      for (const osc of [square, saw]) { osc.connect(filter); osc.start(at); osc.stop(at + 0.4); }
      filter.connect(amp).connect(out);
      return saw;
    },
    // A buzzing "throat" through three filters makes an ooh or aah. It has no consonants.
    voice: ({ midi, from = midi, vowel = 'a', length = 0.4, power }, at, out) => {
      const end = at + Math.max(0.16, length);
      const throat = new OscillatorNode(this.ctx, { type: 'sawtooth', frequency: frequency(from) });
      throat.frequency.setValueAtTime(frequency(from), at);
      throat.frequency.exponentialRampToValueAtTime(frequency(midi), at + 0.06);
      this.#vibrato(throat, at, end - at, 22);
      const amp = this.#hold(at, end - at - 0.05, power, 0.04, 0.13);
      for (const [f, loudness] of FORMANTS[vowel]) {
        const mouth = new BiquadFilterNode(this.ctx, { type: 'bandpass', frequency: f, Q: 6 });
        throat.connect(mouth).connect(new GainNode(this.ctx, { gain: loudness })).connect(amp);
      }
      amp.connect(out);
      throat.start(at);
      throat.stop(end + 0.1);
      return throat;
    },
    piano: ({ midi, power }, at, out) => this.#partials(midi, power * 0.48, at, out, [[1, 1, 1.8], [2, 0.45, 1.1], [3, 0.2, 0.7], [4.02, 0.1, 0.4]]),
    // An electric piano: nearly pure, with a short chime on top.
    keys: ({ midi, power }, at, out) => this.#partials(midi, power * 0.7, at, out, [[1, 1, 2.2], [2, 0.15, 1.2], [7, 0.06, 0.25]]),
    bowed: ({ midi, length = 0.5, power }, at, out) => {
      const f = frequency(midi);
      const amp = this.#hold(at, length, power * 0.28, Math.min(0.12, length * 0.3), 0.18);
      const body = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: Math.min(5000, f * 5) });
      body.connect(amp).connect(out);
      const strings = [-5, 6].map((detune) => new OscillatorNode(this.ctx, { type: 'sawtooth', frequency: f, detune }));
      for (const osc of strings) { osc.connect(body); this.#vibrato(osc, at, length, 12); osc.start(at); osc.stop(at + length + 0.25); }
      return strings[0];
    },
    flute: ({ midi, length = 0.4, power }, at, out) => {
      const f = frequency(midi + 12);
      const amp = this.#hold(at, length, power * 0.42, 0.05, 0.1);
      amp.connect(out);
      const tone = new OscillatorNode(this.ctx, { type: 'triangle', frequency: f });
      this.#vibrato(tone, at, length, 16);
      tone.connect(amp);
      const breath = new AudioBufferSourceNode(this.ctx, { buffer: this.noise, loop: true });
      breath.connect(new BiquadFilterNode(this.ctx, { type: 'bandpass', frequency: f * 2, Q: 2 })).connect(new GainNode(this.ctx, { gain: 0.12 })).connect(amp);
      for (const source of [breath, tone]) { source.start(at); source.stop(at + length + 0.15); }
      return tone;
    },
    // A power chord: root and fifth together through an overdriven amplifier.
    guitar: ({ midi, length = 0.3, power }, at, out) => {
      const amp = this.#hold(at, length, power * 0.32, 0.004, 0.08);
      const drive = new WaveShaperNode(this.ctx, { curve: DRIVE, oversample: '2x' });
      const cabinet = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: 2600 });
      drive.connect(cabinet).connect(amp).connect(out);
      const strings = [0, 7].map((up) => new OscillatorNode(this.ctx, { type: 'sawtooth', frequency: frequency(midi + up), detune: up }));
      for (const osc of strings) { osc.connect(new GainNode(this.ctx, { gain: 0.5 })).connect(drive); osc.start(at); osc.stop(at + length + 0.12); }
      return strings[0];
    },
    // A hand drum: low strokes ring, high ones are a tap near the edge.
    hand: ({ y, power }, at, out) => {
      const low = y > 0.7, f = low ? 92 : 260, length = low ? 0.4 : 0.14;
      const osc = new OscillatorNode(this.ctx, { frequency: f });
      osc.frequency.setValueAtTime(f * 1.5, at);
      osc.frequency.exponentialRampToValueAtTime(f, at + 0.05);
      osc.connect(this.#fade(at, power * (low ? 1 : 0.6), 0.002, length)).connect(out);
      osc.start(at);
      osc.stop(at + length + 0.05);
      return osc;
    },
    bass: ({ midi, power }, at, out) => {
      const amp = this.#fade(at, power * 0.45, 0.008, 0.5);
      const tone = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: 700 });
      const osc = new OscillatorNode(this.ctx, { type: 'triangle', frequency: frequency(midi) });
      osc.connect(tone).connect(amp).connect(out);
      osc.start(at);
      osc.stop(at + 0.55);
      return osc;
    },
    // Low dots are kicks, middle ones are snares, high ones are hats.
    drum: ({ y, power }, at, out) => {
      if (y > 0.62) {
        const amp = this.#fade(at, power * 1.1, 0.002, 0.32);
        const osc = new OscillatorNode(this.ctx, { frequency: 150 });
        osc.frequency.setValueAtTime(150, at);
        osc.frequency.exponentialRampToValueAtTime(42, at + 0.12);
        osc.connect(amp).connect(out);
        osc.start(at);
        osc.stop(at + 0.36);
        return osc;
      }
      const snare = y > 0.32;
      const source = new AudioBufferSourceNode(this.ctx, { buffer: this.noise });
      const tone = new BiquadFilterNode(this.ctx, snare
        ? { type: 'bandpass', frequency: 1900, Q: 0.6 } : { type: 'highpass', frequency: 7500 });
      source.connect(tone).connect(this.#fade(at, power * (snare ? 0.6 : 0.3), 0.001, snare ? 0.17 : 0.06)).connect(out);
      source.start(at, Math.random() * 0.5, 0.25);
      return source;
    },
  };

  /** Struck strings: each partial is [multiple, loudness, seconds]. @param {number} midi @param {number} power @param {number} at @param {AudioNode} out @param {[number, number, number][]} partials */
  #partials(midi, power, at, out, partials) {
    const all = partials.map(([multiple, loudness, seconds]) => {
      const osc = new OscillatorNode(this.ctx, { frequency: frequency(midi) * multiple });
      osc.connect(this.#fade(at, power * loudness, 0.004, seconds)).connect(out);
      osc.start(at);
      osc.stop(at + seconds + 0.05);
      return osc;
    });
    return all[0]; // the longest
  }

  /** @param {OscillatorNode} osc @param {number} at @param {number} length @param {number} cents */
  #vibrato(osc, at, length, cents) {
    const wobble = new OscillatorNode(this.ctx, { frequency: 5.4 });
    const depth = new GainNode(this.ctx, { gain: 0 });
    depth.gain.setValueAtTime(0, at + 0.12);
    depth.gain.linearRampToValueAtTime(cents, at + 0.45);
    wobble.connect(depth).connect(osc.detune);
    wobble.start(at);
    wobble.stop(at + length + 0.25);
  }

  /** Full while the note is held. @param {number} at @param {number} length @param {number} peak @param {number} attack @param {number} release */
  #hold(at, length, peak, attack, release) {
    const node = new GainNode(this.ctx, { gain: 0 });
    const end = at + Math.max(length, attack + 0.02);
    node.gain.setValueAtTime(0, at);
    node.gain.linearRampToValueAtTime(peak, at + attack);
    node.gain.setValueAtTime(peak, end - 0.01);
    node.gain.linearRampToValueAtTime(0, end + release);
    return node;
  }

  /** @param {number} at @param {number} peak @param {number} attack @param {number} length */
  #fade(at, peak, attack, length) {
    const node = new GainNode(this.ctx, { gain: 0 });
    node.gain.setValueAtTime(0, at);
    node.gain.linearRampToValueAtTime(peak, at + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, at + length);
    return node;
  }

  /** Karplus-Strong: a burst of noise circling a short delay turns into a plucked string. @param {number} midi */
  #string(midi) {
    const known = this.#strings.get(midi);
    if (known) return known;
    const { sampleRate } = this.ctx;
    // The averaging below adds half a sample to the loop, so tune with the buffer's sample rate.
    const period = Math.round(sampleRate / frequency(midi));
    const rate = frequency(midi) * (period + 0.5);
    const buffer = new AudioBuffer({ length: Math.floor(sampleRate * 1.8), sampleRate: rate });
    const data = buffer.getChannelData(0);
    for (let i = 0; i < period; i++) data[i] = Math.random() * 2 - 1;
    for (let i = 1; i < period; i++) data[i] = (data[i] + data[i - 1]) / 2;
    for (let i = period + 1; i < data.length; i++) {
      data[i] = 0.498 * (data[i - period] + data[i - period - 1]);
    }
    const tail = 2000;
    for (let i = 0; i < tail; i++) data[data.length - 1 - i] *= i / tail;
    this.#strings.set(midi, buffer);
    return buffer;
  }

  /** @param {number} seconds */
  #makeNoise(seconds) {
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Decaying stereo noise makes a convincing room. @param {number} seconds */
  #makeRoom(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (const channel of [0, 1]) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    return buffer;
  }
}
