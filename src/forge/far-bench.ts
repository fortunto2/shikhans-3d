// far.html: two repeats each way at one texel per canvas pixel. Readback is outside the forge timing.
import { FAR, forgeFar } from './far.ts';
import { SEED } from '../seed.ts';

const size = new URLSearchParams(location.search).get('size') === '512' ? 512 : 1024;
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
if (!adapter) throw new Error('no adapter');
const device = await adapter.requestDevice();
device.addEventListener('uncapturederror', (e) => { document.title = 'ERR ' + e.error.message.slice(0, 900); console.error(e.error.message); });
const texture = device.createTexture({
  size: [size, size, 8], format: 'rgba8unorm', mipLevelCount: Math.log2(size) + 1,
  usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
});
const ms = await forgeFar(device, texture, SEED);
const count = size * size, bytes = count * 4;
const buffer = device.createBuffer({ size: bytes * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
const enc = device.createCommandEncoder();
enc.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: size * 4, rowsPerImage: size }, [size, size, 8]);
device.queue.submit([enc.finish()]);
await buffer.mapAsync(GPUMapMode.READ);
const px = new Uint8Array(buffer.getMappedRange());
const canvas = document.querySelector('canvas')!;
canvas.width = 8 * size;
canvas.height = 2 * size;
const ctx = canvas.getContext('2d')!, report: Record<string, object> = {};
const linear = Array.from({ length: 256 }, (_, i) => i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4);

for (const [l, name] of Object.keys(FAR).entries()) {
  const im = ctx.createImageData(size, size);
  const sum = [0, 0, 0, 0, 0], squares = sum.slice();
  for (let i = 0; i < bytes; i += 4) {
    const p = l * bytes + i, t = p + 4 * bytes;
    const x = px[t] / 127.5 - 1, y = px[t + 1] / 127.5 - 1;
    const z = Math.sqrt(Math.max(0, 1 - x*x - y*y));
    const light = 0.22 + 1.25 * Math.max(0, -0.72*x + 0.3*y + 0.62*z);
    for (let k = 0; k < 5; k++) {
      const v = k < 3 ? linear[px[p + k]] : k === 3 ? x : y;
      sum[k] += v;
      squares[k] += v*v;
      if (k < 3) im.data[i + k] = 255 * (v * light) ** (1 / 2.2);
    }
    im.data[i + 3] = 255;
  }
  const mean = sum.map((s) => s / count), deviation = squares.map((s, k) => Math.sqrt(s / count - mean[k] ** 2));
  report[name] = { mean: mean.slice(0, 3), deviation: deviation.slice(0, 3) };
  report[name + '_n'] = { mean: mean.slice(3), deviation: deviation.slice(3) };
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) ctx.putImageData(im, (2*l + x)*size, y*size);
}
buffer.destroy();
texture.destroy();
Object.assign(window, { __forge: { ms, report } });
