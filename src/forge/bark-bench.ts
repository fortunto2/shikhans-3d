// The bark's bench (dev only, bark.html): every kind lit by a low sun, as large as life, and its mean colour (linear).
import { BARKS, forgeBark, type BarkKind } from './bark.ts';
const q = new URLSearchParams(location.search), SIZE = Number(q.get('size') ?? 1024), kinds = (q.get('kinds')?.split(',') ?? Object.keys(BARKS)) as BarkKind[], zoom = Number(q.get('zoom') ?? 1);
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
if (!adapter) throw new Error('no adapter');
const device = await adapter.requestDevice();
device.addEventListener('uncapturederror', (e) => { document.title = 'ERR ' + e.error.message.slice(0, 900); console.error(e.error.message.slice(0, 900)); });
const { texture, ms } = await forgeBark(device, kinds, SIZE, Number(q.get('seed') ?? 1)), read = async (l: number): Promise<Uint8Array> => {
  const b = device.createBuffer({ size: SIZE * SIZE * 4, usage: 9 }), e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture, origin: [0, 0, l] }, { buffer: b, bytesPerRow: SIZE * 4 }, [SIZE, SIZE]); device.queue.submit([e.finish()]); await b.mapAsync(1); return new Uint8Array(b.getMappedRange());
};
const canvas = document.querySelector('canvas')!, cols = Math.min(3, kinds.length), W = canvas.width / cols, ctx = canvas.getContext('2d')!, lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), report: Record<string, object> = {};
for (const [l, kind] of kinds.entries()) {
  const px = await read(l), im = ctx.createImageData(W, W), mean = [0, 0, 0], N = SIZE * SIZE, depth = BARKS[kind].depth;
  for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) mean[k] += lin(px[i + k] / 255) / N;
  const at = (x: number, y: number): number => px[((((y % SIZE) + SIZE) % SIZE) * SIZE + (((x % SIZE) + SIZE) % SIZE)) * 4 + 3] / 255, cell = 1.5 / SIZE;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = Math.floor((x / W / zoom) * SIZE), v = Math.floor(((W - 1 - y) / W / zoom) * SIZE), gx = ((at(u + 1, v) - at(u - 1, v)) * depth) / cell / 2, gy = ((at(u, v + 1) - at(u, v - 1)) * depth) / cell / 2, n = 1 / Math.hypot(gx, gy, 1);
    const lit = Math.max(0, (gx * 0.72 - gy * 0.3 + 0.62) * n) * 1.35 + 0.22, i = (v * SIZE + u) * 4, o = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) { const c = lin(px[i + k] / 255) * lit; im.data[o + k] = 255 * (c / (c + 0.6) * 1.35) ** (1 / 2.2); }
    im.data[o + 3] = 255;
  }
  ctx.putImageData(im, (l % cols) * W, Math.floor(l / cols) * W);
  report[kind] = mean.map((v) => +v.toFixed(4));
}
Object.assign(window, { __forge: { ms, report } });
