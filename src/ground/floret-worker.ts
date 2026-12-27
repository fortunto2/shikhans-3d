import '../nanite-lib/startup-audit.ts';
// Four variants per row. RG packs the rounded surface slope, B the
// brightness inside a throat, A coverage. Premultiply for small mips.
self.onmessage = ({ data: seed }: MessageEvent<number>) => {
  const data = new Uint8Array(512 * 512 * 4);
  let state = seed;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let tile = 0; tile < 16; tile++) {
    const row = tile >> 2;
    function dab(x: number, y: number, a: number, b: number, angle: number, value: number) {
      const c = Math.cos(angle), s = Math.sin(angle), r = Math.ceil(Math.max(a, b));
      for (let j = Math.max(3, Math.floor(y) - r); j <= Math.min(124, y + r); j++) {
        for (let i = Math.max(3, Math.floor(x) - r); i <= Math.min(124, x + r); i++) {
          const u = ((i - x) * c + (j - y) * s) / a, v = ((j - y) * c - (i - x) * s) / b;
          const d = u * u + v * v;
          if (d > 1) continue;
          const p = ((row * 128 + j) * 512 + (tile % 4) * 128 + i) * 4;
          data[p] = 128 + 118 * (c * u - s * v);
          data[p + 1] = 128 + 118 * (s * u + c * v);
          data[p + 2] = value * (1 - 0.34 * d);
          data[p + 3] = 255;
        }
      }
    }
    if (row === 3) {
      // Blade profiles in the same coordinate system as the curved strips.
      // The serrations end at secondary veins. A folded midrib carries
      // small ridges between them, softer on parallel-veined blades.
      const kind = tile % 4, phase = rand() * 6.28;
      for (let j = 2; j < 126; j++) {
        const y = (j - 2) / 124;
        for (let i = 1; i < 127; i++) {
          const x = (i - 64) / 62, u = Math.abs(x);
          const h = y - u * (0.19 + y * 0.11) + x * 0.033;
          const f = kind === 0 || kind === 3 ? x * 4 : h * (kind === 1 ? 6 : 9);
          const wave = Math.sin(6.28 * f);
          const tooth = kind === 1 || kind === 2 ? (f - Math.floor(f)) ** 3 * 0.15 : 0;
          const width = Math.sin(Math.PI * y) ** [0.48, 0.72, 0.62, 0.55][kind];
          if (u > width * (1 - tooth - 0.028 * Math.sin(phase + y * 28 + x))) continue;
          const vein = Math.max(0, 1 - Math.abs(wave) * 2.8);
          const mid = Math.max(0, 1 - u * 20);
          const p = ((384 + j) * 512 + (tile % 4) * 128 + i) * 4;
          data[p] = 128 + 32 * x + wave * 13;
          data[p + 1] = 128 + 19 * wave;
          data[p + 2] = 171 + 47 * mid + 19 * vein + wave * 9 + (rand() - 0.5) * 13;
          data[p + 3] = 255;
        }
      }
      continue;
    }
    if (row === 1) {
      // Pea flower seen from its landing lip. A folded standard,
      // two wings and a pale keel projecting towards the viewer.
      const skew = rand() * 12 - 6;
      dab(64, 65, 16, 48, 0, 98);
      for (const side of [-1, 1]) {
        dab(64 + skew + side * 18, 88, 26, 30, -side * 0.48, 197);
        dab(64 + side * 23, 54, 13, 31, -side * 0.63, 161);
        dab(64 + side * 6, 39, 8, 29, side * 0.18, 247);
      }
      continue;
    }
    if (row === 2) {
      // Two open corollas per side of the whorl, with separate
      // hood and lower landing lip, dark where the tube recedes.
      for (const side of [-1, 1]) {
        const x = 64 + side * (25 + rand() * 6);
        dab(64 + side * 15, 69, 24, 9, side * 0.47, 98);
        dab(x, 80, 14, 31, -side * 0.36, 203);
        dab(x, 64, 11, 14, 0, 77);
        for (let k = -1; k <= 1; k++) dab(x + k * 11, 46 + Math.abs(k) * 8, 10, 19, k * 0.51, 227);
        // A light nectar guide on the lower lip, flecked either
        // side of its centre. The two fine anthers leave the hood.
        dab(x, 54, 6, 11, 0, 255);
        for (const sign of [-1, 1]) {
          for (let d = 0; d < 3; d++) dab(x + sign * (4 + d * 2), 55 - d * 5, 2, 2, 0, 76);
          dab(x + sign * 5, 74, 1.5, 12, -sign * 0.32, 232);
          dab(x + sign * 8, 84, 2.5, 3, 0, 252);
        }
      }
      continue;
    }
    for (let k = 0; k < 13; k++) {
      const a = k * 2.4 + rand() * 0.45, r = Math.sqrt(k / 12) * 46;
      const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
      const size = 4 + rand() * 3;
      dab((x + 64) / 2, (y + 64) / 2, r / 2 + 1, 1.65, a, 77);
      for (let j = 0; j < 4; j++) {
        const t = a + j * 1.571;
        dab(x + size * Math.cos(t), y + size * Math.sin(t), size, size * 0.78, t, 168 + rand() * 86);
      }
      dab(x, y, 3, 3, 0, 115);
    }
  }
  postMessage(data, { transfer: [data.buffer] });
};
export {};

