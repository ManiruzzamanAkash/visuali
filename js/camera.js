/** Webcam and MediaPipe. This is the only file that knows either exists. */
/** @import {Hand, Point} from './types.js' */
import { GestureReader } from './gestures.js';

const VENDOR = new URL('../vendor/', import.meta.url).href;
const MODEL = { url: VENDOR + 'hand_landmarker.bin', bytes: 7819105 };
const WASM = { url: VENDOR + 'vision_wasm_internal.wasm', bytes: 9574032 };

/** @param {string} url @param {(bytes: number) => void} onBytes */
async function download(url, onBytes) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not load ${url} (${response.status})`);
  const reader = response.body.getReader();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** Some links serve the page without its model file. Only the headers are fetched. */
export async function canTrackHands() {
  const abort = new AbortController();
  try {
    return (await fetch(MODEL.url, { signal: abort.signal })).ok;
  } catch {
    return false;
  } finally {
    abort.abort();
  }
}

/** @param {(fraction: number) => void} onProgress */
async function loadModel(onProgress) {
  let got = 0;
  const count = (/** @type {number} */ n) => onProgress(Math.min(1, (got += n) / (MODEL.bytes + WASM.bytes)));
  const [{ HandLandmarker }, model, wasm] = await Promise.all([
    import('../vendor/vision_bundle.js'),
    download(MODEL.url, count),
    download(WASM.url, count),
  ]);
  const wasmUrl = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
  const files = { wasmLoaderPath: VENDOR + 'vision_wasm_internal.js', wasmBinaryPath: wasmUrl };
  const make = (/** @type {'GPU' | 'CPU'} */ delegate) => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: model.slice(), delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    // Below the 0.5 defaults, so hands that are far away or badly lit still count.
    minHandDetectionConfidence: 0.35,
    minHandPresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
  });
  try {
    return await make('GPU');
  } catch (error) {
    console.warn('No GPU hand tracking, using the CPU.', error);
    return await make('CPU');
  } finally {
    URL.revokeObjectURL(wasmUrl);
  }
}

export class CameraHands {
  #video;
  #detector = /** @type {any} */ (null);
  #reader = new GestureReader();
  #lastFrame = -1;

  /** @param {HTMLVideoElement} video */
  constructor(video) { this.#video = video; }

  /** Call from a click. @param {(fraction: number) => void} onProgress */
  async start(onProgress) {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
    });
    try {
      this.#video.srcObject = stream;
      await this.#video.play();
      this.#detector ??= await loadModel(onProgress);
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  stop() {
    const stream = /** @type {MediaStream | null} */ (this.#video.srcObject);
    stream?.getTracks().forEach((track) => track.stop());
    this.#video.srcObject = null;
  }

  /**
   * Hands in the newest camera frame, or null when there is no new frame.
   * @param {number} t @param {number} aspect
   * @returns {{hands: Hand[], lost: string[]} | null}
   */
  read(t, aspect) {
    const video = this.#video;
    if (!this.#detector || !video.srcObject || video.readyState < 2 || video.currentTime === this.#lastFrame) return null;
    this.#lastFrame = video.currentTime;
    /** @type {{landmarks: Point[][]}} */
    const { landmarks } = this.#detector.detectForVideo(video, t * 1000);
    const toStage = this.#stageMapper(aspect);
    return this.#reader.read(landmarks.map((hand) => hand.map(toStage)), t, aspect);
  }

  /** Match CSS object-fit: cover, and mirror. @param {number} aspect */
  #stageMapper(aspect) {
    const ratio = this.#video.videoWidth / this.#video.videoHeight / aspect;
    const w = Math.min(1, 1 / ratio), h = Math.min(1, ratio); // visible share of the frame
    return (/** @type {Point} */ p) => ({ x: 1 - (p.x - (1 - w) / 2) / w, y: (p.y - (1 - h) / 2) / h });
  }
}
