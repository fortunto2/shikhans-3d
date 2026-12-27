import './nanite-lib/startup-audit.ts';
// One layer of a texture array (textures.ts) off the main thread: an image fetched, decoded and drawn at the array's
// size (as a canvas on the page did), the models' marble (stone.ts), or leaves from a seed with the coverage-preserving alpha
// scales and the alpha mask the leaf DAG counts coverage with. All layers load in parallel from the top of loading.
import { grab } from './grab.ts';
import { fillTransparent } from './texture-pixels.ts';
// (straight from the module, not the library's index: a worker's bundle takes only what it imports)
import { coverageScales, maskOf } from './nanite-lib/alpha.ts';
import { growSprig, leafPixels, SMALL } from './forge/leaves.ts';
import { stonePixels } from './stone.ts';
import { kept } from './kept.ts';
import type { LayerJob, LayerMessage } from './texture-pixels.ts';
import type { LeafMask } from './nanite-lib/dag/types.ts';

self.onmessage = async (e: MessageEvent<LayerJob>) => {
  const { url, size, leaf } = e.data;
  const post = (msg: LayerMessage, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(msg, transfer);
  try {
    let px: Uint8ClampedArray<ArrayBuffer>;
    if (leaf) {
      let mask: LeafMask | undefined;
      const out = await kept(e.data, () => {
        const sprig = growSprig(leaf.kind, leaf.seed);
        post({ mask: (mask = maskOf(sprig.small, SMALL)) });
        px = leafPixels(sprig, size);
        fillTransparent(px);
        return { px, alphaScales: coverageScales(px, size, Math.log2(size) + 1), mask };
      });
      if (!mask) post({ mask: out.mask });
      return post(out, [out.px.buffer]);
    }
    if (url === 'stone') px = stonePixels(size);
    else {
      const res = await grab(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      const img = await createImageBitmap(await res.blob());
      const canvas = new OffscreenCanvas(size, size);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('No 2D canvas context in a worker.');
      ctx.drawImage(img, 0, 0, size, size);
      px = ctx.getImageData(0, 0, size, size).data;
    }
    post({ px, alphaScales: [], mask: null }, [px.buffer]);
  } catch (err) {
    post({ error: String(err instanceof Error ? err.message : err) });
  }
};
