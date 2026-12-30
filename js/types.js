/**
 * Everything on the stage uses normalised coordinates: x and y run from 0 to 1,
 * with y = 0 at the top. That keeps music independent of the window size.
 *
 * @typedef {{x: number, y: number}} Point
 *
 * What every input source (webcam, mouse, touch) reports. The rest of the app
 * only knows this shape, never where it came from.
 * @typedef {'open' | 'draw' | 'erase'} Mode
 * @typedef {{id: string, mode: Mode, x: number, y: number, t: number,
 *            gap?: number, landmarks?: Point[]}} Hand
 *
 * The first four can be drawn; a song adds the others.
 * @typedef {'string' | 'bell' | 'buzz' | 'drum' | 'voice' | 'bass'
 *   | 'piano' | 'keys' | 'bowed' | 'flute' | 'guitar' | 'hand'} VoiceName
 * @typedef {'a' | 'e' | 'i' | 'o' | 'u'} Vowel
 *
 * A stroke point. u is when it was drawn, from 0 (start) to 1 (end).
 * @typedef {{x: number, y: number, u: number}} InkPoint
 *
 * A short vibration at one place on a stroke.
 * @typedef {{index: number, t: number, power: number}} Kick
 *
 * A stroke with a tone is a pulled string: one fixed pitch, silent until plucked.
 * @typedef {{points: InkPoint[], voice: VoiceName, startStep: number,
 *            steps: number, tone?: number, demo?: boolean, kicks: Kick[]}} Stroke
 *
 * Held instruments use length (seconds). Only the singing voice uses vowel and from, the pitch it glides from.
 * @typedef {{voice: VoiceName, midi: number, when: number, power: number,
 *            x: number, y: number, stroke?: Stroke, index?: number,
 *            vowel?: Vowel, length?: number, from?: number}} Note
 */
export {};
