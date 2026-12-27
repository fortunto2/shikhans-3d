// The processor's copies of what the GPU holds: three keeps the array of every buffer and picture it uploads (582 MB in Safari
// as a phone, half of what the page took), and nothing reads them again. After the start they go back to the system.
import type { BuiltTree } from './trees.ts';
import * as THREE from 'three/webgpu';

const LEAST = 1.5e6; // bytes: smaller ones stay (some are written again: the litter map, the terrain's patches)
/** Gives an array's memory back at once: Safari collects late, and a start makes hundreds of MB of these in seconds. Nobody may read it after. */
export const release = (...views: (ArrayBufferView | null | undefined)[]): void => {
  for (const v of views) if (v?.byteLength && v.buffer instanceof ArrayBuffer) (v.buffer as Movable).transfer?.(0);
};

// The growing promise keeps the worker replies alive. Once the atlas
// has been submitted, all draws use the renderer’s own combined buffers.
// Late models are still being filled and never pass through the bake.
export function releaseBaked(trees: BuiltTree[]) {
  for (const t of trees) {
    if (t.later || t.noImpostor) continue;
    const { bark, leaves } = t.src;
    release(t.vtx, t.idx, t.rec, t.meta, bark.pos, bark.nrm, bark.uv, bark.idx, leaves.pos, leaves.nrm, leaves.uv);
  }
}

type Uploads = Record<'createAttribute' | 'createStorageAttribute' | 'createIndirectStorageAttribute', (a: THREE.BufferAttribute) => void> & Record<'createTexture' | 'updateTexture', (t: THREE.Texture, o: unknown) => void>;
type Movable = ArrayBuffer & { transfer?: (size: number) => ArrayBuffer };

/** Notes what `renderer` uploads from here on; the returned call frees it all but `keep`'s arrays and says how many MB went. */
export function noteUploads(renderer: THREE.WebGPURenderer): (keep: ArrayBufferView[], last?: boolean) => number {
  let tracking = true;
  const backend = renderer.backend as unknown as Uploads, buffers = new Set<THREE.BufferAttribute>(), pictures = new Set<THREE.Texture>();
  for (const k of ['createAttribute', 'createStorageAttribute', 'createIndirectStorageAttribute'] as const) {
    const make = backend[k];
    backend[k] = function (a) {
      make.call(this, a);
      if (tracking) buffers.add(a);
    };
  }
  const update = backend.updateTexture;
  backend.updateTexture = function (t, o) {
    update.call(this, t, o);
    if (tracking) pictures.add(t);
  };
  return (keep, last) => {
    if (last) tracking = false;
    const kept = new Set<ArrayBufferLike>(keep.map((a) => a.buffer));
    let freed = 0;
    const drop = (view: unknown): void => {
      const b = ArrayBuffer.isView(view) ? (view.buffer as Movable) : null;
      if (!b || !(b instanceof ArrayBuffer) || b.byteLength < LEAST || kept.has(b)) return;
      if (!b.transfer) return;
      const size = b.byteLength;
      b.transfer(0);
      freed += size; // (every view of it is empty from here: whoever holds one, holds nothing)
    };
    for (const a of buffers) if (a.usage !== THREE.DynamicDrawUsage) drop(a.array);
    for (const t of pictures) {
      const image = t.image as { data?: unknown; close?: () => void } | null;
      if (image?.close) image.close();
      else drop(image?.data);
    }
    buffers.clear();
    pictures.clear();
    return freed / 1e6;
  };
}
/** Frees the bake's multisampled canvases of a target that is only read from now on (three keeps them for its next drawing). */
export function endDrawing(renderer: THREE.WebGPURenderer, target: THREE.RenderTarget): void {
  const own = (renderer.backend as unknown as { get(t: THREE.Texture): { msaaTexture?: GPUTexture } }).get(target.texture);
  own.msaaTexture?.destroy();
  delete own.msaaTexture;
  target.depthTexture?.dispose();
}
