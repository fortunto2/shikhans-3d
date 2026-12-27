// Working buffers that only the GPU fills (lists, the depth pyramid, the visibility buffer). three makes a buffer from an array and
// maps it at creation: a page then holds the zeros twice, 280 MB of them on a phone, at the moment it needs the most.
import * as THREE from 'three/webgpu';

const sizes = new WeakMap<THREE.BufferAttribute, number>();

/** A storage buffer of `words` 32-bit words, `item` to an element, without an array: zeroed by WebGPU, never written from the page. */
export function gpuOnly(words: number, item: number): THREE.StorageBufferAttribute {
  const attr = new THREE.StorageBufferAttribute(new Uint32Array(0), item);
  Object.assign(attr, { count: words / item });
  sizes.set(attr, words * 4);
  return attr;
}

/** Teaches `renderer` to make them; called before its first buffer. */
export function allowGpuOnly(renderer: THREE.WebGPURenderer): void {
  const backend = renderer.backend as unknown as {
    device: GPUDevice; get(a: THREE.BufferAttribute): { buffer?: GPUBuffer }; createStorageAttribute(a: THREE.BufferAttribute): void;
  }, make = backend.createStorageAttribute;
  backend.createStorageAttribute = function (a) {
    const size = sizes.get(a);
    if (size === undefined) return make.call(this, a);
    this.get(a).buffer ??= this.device.createBuffer({ label: a.name, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  };
}
