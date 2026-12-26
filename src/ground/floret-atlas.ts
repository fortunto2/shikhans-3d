import * as THREE from 'three/webgpu';
import { SEED } from '../seed.ts';

let atlas: THREE.DataTexture | undefined;
export function floretAtlas() {
  if (atlas) return atlas;
  const pixels = new Uint8Array(512 * 512 * 4);
  const map = atlas = new THREE.DataTexture(pixels, 512, 512);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipMapLinearFilter;
  map.generateMipmaps = true;
  const worker = new Worker(new URL('./floret-worker.ts', import.meta.url), { type: 'module' });
  worker.onerror = worker.onmessageerror = () => {
    worker.terminate();
    console.warn('Flower atlas bake failed');
  };
  worker.onmessage = ({ data }: MessageEvent<Uint8Array>) => {
    pixels.set(data);
    map.needsUpdate = true;
    worker.terminate();
  };
  worker.postMessage(SEED);
  return map;
}

