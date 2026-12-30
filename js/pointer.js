/** Mouse, pen and touch, reported as if they were hands. Drag draws, hovering plucks, Shift erases. */
/** @import {Hand} from './types.js' */

/** @param {HTMLElement} stage @param {(hand: Hand) => void} onMove @param {(id: string, t: number) => void} onLost */
export function listenToPointer(stage, onMove, onLost) {
  const id = (/** @type {PointerEvent} */ e) => `pointer-${e.pointerId}`;
  const report = (/** @type {PointerEvent} */ e) => {
    const box = stage.getBoundingClientRect();
    onMove({
      id: id(e),
      mode: e.buttons ? (e.shiftKey ? 'erase' : 'draw') : 'open',
      x: (e.clientX - box.left) / box.width,
      y: (e.clientY - box.top) / box.height,
      t: performance.now() / 1000,
    });
  };
  const lost = (/** @type {PointerEvent} */ e) => onLost(id(e), performance.now() / 1000);
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); report(e); });
  stage.addEventListener('pointermove', report);
  stage.addEventListener('pointerup', (e) => (e.pointerType === 'mouse' ? report(e) : lost(e)));
  stage.addEventListener('pointercancel', lost);
  stage.addEventListener('pointerleave', lost);
}
