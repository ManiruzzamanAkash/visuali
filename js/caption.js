/** The words of the song as plain text in one fixed place, with the word being sung marked. */
/** @import {LyricView, SungLine} from './song.js' */

export class Caption {
  /** @type {SungLine | null} */ #line = null;
  /** @type {{element: HTMLElement, step: number}[]} */ #words = [];
  #box;

  /** @param {HTMLElement} box */
  constructor(box) { this.#box = box; }

  /** Cheap enough for every frame: the page only changes when the line or the word does. @param {LyricView} [view] */
  show(view) {
    this.#box.hidden = !view;
    if (!view) { this.#line = null; return; }
    if (view.line !== this.#line) this.#write(view);
    // A word stays marked through the rest after it, so the eye always has a place to look.
    const now = this.#words.findLastIndex(({ step }) => step <= view.at);
    this.#words.forEach(({ element }, i) => {
      const state = i === now ? 'now' : i < now ? 'sung' : '';
      if (element.className !== state) element.className = state;
    });
  }

  /** @param {LyricView} view */
  #write({ line, next }) {
    this.#line = line;
    this.#words = [];
    const current = document.createElement('p');
    line.notes.forEach((note, i) => {
      if (note.word === line.notes[i - 1]?.word) { /** @type {HTMLElement} */ (current.lastElementChild).append(note.text); return; }
      const element = document.createElement('span');
      element.append(note.text);
      current.append(...(i ? [' ', element] : [element]));
      this.#words.push({ element, step: note.step });
    });
    const after = document.createElement('small');
    after.textContent = next?.text ?? '';
    current.normalize();
    this.#box.replaceChildren(current, after);
  }
}
