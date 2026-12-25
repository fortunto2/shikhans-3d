// node --experimental-strip-types src/ground/fracture.check.mjs
import assert from 'node:assert/strict';
globalThis.location = { search: '' };
globalThis.self = new EventTarget(); // noise.ts also exports the valley worker entry point.
const { fracture } = await import('./fracture.ts');
let aspect = 0, peak = 0;
for (let seed = 1; seed <= 20; seed++) for (let i = 0; i < 12; i++) {
  for (const fine of [false, true]) {
    const { position, offset, indices } = fracture(i, fine, Math.imul(seed - 1, 0x2545f491));
    for (const morph of fine ? [0, .5, 1] : [0]) {
      const vertices = Array.from({length: position.length / 4}, (_, j) =>
        [0, 1, 2].map(k => position[j * 4 + k] + morph * offset[j * 3 + k]));
      const axes = [0, 1, 2].map(k => {
        const values = vertices.map(v => v[k]);
        return Math.max(...values) - Math.min(...values);
      });
      aspect = Math.max(aspect, Math.max(...axes) / Math.min(...axes));
      // Remove the bed's aspect before comparing radial profiles.
      const radii = vertices.map(v => Math.hypot(...v.map((x, k) => x / axes[k])));
      const neighbours = vertices.map(() => new Set());
      for (let t = 0; t < indices.length; t += 3) {
        const tri = indices.slice(t, t + 3);
        // Every face must point away from the centre, even while morphing.
        const [[x,y,z], [u,v,w], [r,s,h]] = tri.map(j => vertices[j]);
        assert(x*(v*h-w*s) + y*(w*r-u*h) + z*(u*s-v*r) > 0, JSON.stringify({seed,i,fine,morph,tri}));
        for (const a of tri) for (const b of tri) if (a !== b) neighbours[a].add(b);
      }
      neighbours.forEach((ring, j) => {
        const mean = [...ring].reduce((s, k) => s + radii[k], 0) / ring.size;
        peak = Math.max(peak, radii[j] / mean);
      });
      assert(aspect < 3 && peak <= 1.35, JSON.stringify({seed, i, fine, morph, aspect, peak}));
    }
  }
}
console.log({aspect, peak});

