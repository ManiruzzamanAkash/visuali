/** Writes MP3 away from the page, so nothing freezes. The only file that knows which encoder is used. */
import { Mp3Encoder } from '../vendor/lamejs.js';

const KBPS = 192;
const FRAME = 1152; // samples in one MP3 frame
const REPORT_EVERY = 200; // frames

/** @param {Float32Array} data */
const toInt16 = (data) => Int16Array.from(data, (v) => Math.max(-1, Math.min(1, v)) * 32767);

addEventListener('message', ({ data: { channels, rate } }) => {
  const [left, right] = channels.map(toInt16);
  const encoder = new Mp3Encoder(2, rate, KBPS);
  /** @type {Uint8Array<ArrayBuffer>[]} */ const parts = [];
  for (let i = 0, frame = 0; i < left.length; i += FRAME, frame++) {
    parts.push(new Uint8Array(encoder.encodeBuffer(left.subarray(i, i + FRAME), right.subarray(i, i + FRAME))));
    if (frame % REPORT_EVERY === 0) postMessage({ progress: i / left.length });
  }
  parts.push(new Uint8Array(encoder.flush()));
  postMessage({ audio: new Blob(parts, { type: 'audio/mpeg' }) });
});
