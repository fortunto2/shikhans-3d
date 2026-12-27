import { ancient } from './years/index.ts';
/** A jump to another hill within the page: the old view stays on the screen, drifting closer, until the ground and the nearest woods of
 * the new place are in, then dissolves into it. (Shown at once, a quarry stood bare for three seconds before its grass came: 2026-12-26.) */
/** On while a jump covers the picture: the streams then upload as fast as they can instead of a slice a frame. */
export const haste = { on: false };
/** What must be in before the new place is shown (terrain-stream.ts, land-window.ts, forest-window.ts). */
export const waits: { name: string; ready(x: number, z: number): boolean }[] = [];

let draws = 0;
export function sceneDrawn() { draws++; }

const frame = (): Promise<number> => new Promise(requestAnimationFrame);

/** The canvas as it is now. A WebGPU canvas can be read only in the frame that drew it: some frames are skipped, so it tries again. */
async function still(canvas: HTMLCanvasElement): Promise<HTMLCanvasElement | null> {
  const copy = document.createElement('canvas');
  copy.width = canvas.clientWidth;
  copy.height = canvas.clientHeight;
  const ctx = copy.getContext('2d', { willReadFrequently: true });
  for (let n = 0; ctx && n < 12; n++) {
    await frame();
    ctx.drawImage(canvas, 0, 0, copy.width, copy.height);
    if (ctx.getImageData(copy.width >> 1, copy.height >> 1, 1, 1).data[3]) return copy;
  }
  return null;
}

/** `move` puts the camera at the new place and says where that is. */
export async function jump(canvas: HTMLCanvasElement, move: () => { x: number; z: number }): Promise<void> {
  const cover = (await still(canvas)) ?? document.createElement('div');
  cover.id = 'jump';
  cover.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;background:#101519;z-index:1;pointer-events:none';
  canvas.after(cover);
  const drift = cover.animate({ transform: ['scale(1)', 'scale(1.09)'], filter: ['blur(0)', 'blur(6px)'] }, { duration: 4000, easing: 'ease-out', fill: 'forwards' });
  haste.on = true;
  try {
    const { x, z } = move(), since = performance.now();
    let missing;
    do {
      await frame();
      missing = waits.filter(w => !(ancient() && w.name.startsWith('forest')) && !w.ready(x, z));
    } while (missing.length && performance.now() - since < 6000);
    if (missing.length) console.warn('Jump timed out waiting for', missing.map(w => w.name));
    move(); // (on the fine relief now)
    const goal = draws + 8, deadline = performance.now() + 2000;
    while (draws < goal && performance.now() < deadline) await frame();
    if (draws < goal) console.warn('Jump timed out waiting for scene draws', goal - draws);
    haste.on = false;
    await cover.animate({ opacity: [1, 0] }, { duration: 450, fill: 'forwards' }).finished;
  } finally {
    haste.on = false;
    drift.cancel();
    cover.remove();
  }
}
