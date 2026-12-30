/** Sixteenth-note clock. Changing tempo keeps the current position, so loops never jump. */
export const STEPS_PER_BEAT = 4;
export const STEPS_PER_BAR = 16;

export class Clock {
  #step = 0;
  #time;
  #bpm;
  #next = 0;

  /** @param {number} now @param {number} bpm */
  constructor(now, bpm) {
    this.#time = now;
    this.#bpm = bpm;
  }

  get stepLength() { return 60 / this.#bpm / STEPS_PER_BEAT; }

  /** Fractional step at a moment. @param {number} t */
  stepAt(t) { return this.#step + (t - this.#time) / this.stepLength; }

  /** @param {number} step */
  timeOf(step) { return this.#time + (step - this.#step) * this.stepLength; }

  /** @param {number} bpm @param {number} now */
  setTempo(bpm, now) {
    this.#step = this.stepAt(now);
    this.#time = now;
    this.#bpm = bpm;
  }

  /**
   * Steps that fall before `now + ahead` and were not returned yet. Steps missed
   * while the tab slept are skipped, not played in a burst.
   * @param {number} now @param {number} ahead
   */
  due(now, ahead) {
    this.#next = Math.max(this.#next, Math.ceil(this.stepAt(now - 0.03)));
    const steps = [];
    while (this.timeOf(this.#next) < now + ahead) {
      steps.push({ step: this.#next, when: this.timeOf(this.#next) });
      this.#next++;
    }
    return steps;
  }
}
