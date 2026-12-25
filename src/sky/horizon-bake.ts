import { heightAt } from '../valley.ts';

// Along a scan line only the upper convex hull can be visible. Drop points
// hidden by a nearer ridge once, instead of marching a ray from every texel.
export function bakeHorizons(n: number, spans: number[]) {
  const h = new Float32Array(n*n), pixels = new Uint8Array(n*n*8*spans.length);
  const heights = new Float32Array(n), distances = new Int32Array(n);
  for (const [layer, span] of spans.entries()) {
    const step = span / n;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++)
      h[z*n+x] = heightAt((x+0.5)*step-span/2, (z+0.5)*step-span/2);
    for (let a = 0; a < 8; a++) {
      const dx = Math.round(Math.cos(a*Math.PI/4)), dz = Math.round(Math.sin(a*Math.PI/4));
      const spacing = step * Math.hypot(dx, dz), offset = layer*8*n*n+a;
      function scan(x: number, z: number) {
        let count = 0;
        for (let i = 0; x>=0 && x<n && z>=0 && z<n; x-=dx, z-=dz, i++) {
          const k = z*n+x, y = h[k];
          while (count > 1 && (heights[count-1]-y)*(i-distances[count-2]) <= (heights[count-2]-y)*(i-distances[count-1])) count--;
          if (count) {
            const slope = Math.max(0, heights[count-1]-y) / ((i-distances[count-1])*spacing);
            pixels[offset+k*8] = Math.round(255*slope/Math.sqrt(1+slope*slope));
          }
          heights[count] = y;
          distances[count++] = i;
        }
      }
      const x0 = dx > 0 ? n-1 : 0, z0 = dz > 0 ? n-1 : 0;
      for (let i = 0; i < n; i++) {
        if (dx) scan(x0, i);
        if (dz && (!dx || i !== x0)) scan(i, z0);
      }
    }
  }
  return pixels;
}
