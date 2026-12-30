/** The only file that knows ElevenLabs exists. Another singer needs the same shape: see Provider in sing.js. */
/** @import {Provider} from './sing.js' */
import { lineText } from '../js/lyrics.js';
import { LEADS, STYLES } from '../js/styles.js';

const MODEL = 'music_v2_5';
const PER_MINUTE = 0.15; // US dollars, from their price list in December 2026

/** Mood and key, in English as they ask, whatever the lyrics are. */
const MOOD_WORDS = {
  dreamy: ['warm and dreamy', 'C major'],
  midnight: ['moody and late night', 'A minor'],
  desert: ['desert colours', 'D phrygian dominant'],
  floating: ['airy and floating', 'C lydian'],
};

/** @param {import('./sing.js').Request} request */
export function plan({ lines, mood, tempo, seconds, style, lead }) {
  const solo = LEADS[lead].words;
  return {
    model_id: MODEL,
    composition_plan: {
      chunks: [{
        text: ['[Verse]', ...lines.map(lineText)].join('\n'),
        duration_ms: seconds * 1000,
        // Tempo and key are requests: the service has no exact setting for them.
        positive_styles: [
          ...STYLES[style].words, ...MOOD_WORDS[mood], `${tempo} BPM`,
          `clear expressive lead vocal${solo && ` with ${solo}`}`, 'vocals start early',
        ],
        negative_styles: ['spoken word', 'long intro'],
      }],
    },
  };
}

/** Their errors come in a few shapes. @param {any} detail @returns {string} */
const messageOf = (detail) => (Array.isArray(detail) ? detail.map((d) => d?.msg).filter(Boolean).join('. ')
  : typeof detail === 'string' ? detail : detail?.message) || 'No reason was given';

/** @param {string} url @returns {Provider} */
export const elevenLabs = (url = process.env.ELEVENLABS_URL || 'https://api.elevenlabs.io/v1/music') => ({
  name: 'ElevenLabs',
  perMinute: PER_MINUTE,
  async sing(request, key) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(plan(request)),
      redirect: 'error', // never carry the key to another address
      signal: AbortSignal.timeout(280_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(`ElevenLabs answered ${response.status}: ${messageOf(body?.detail)}`);
    }
    return Buffer.from(await response.arrayBuffer());
  },
});
