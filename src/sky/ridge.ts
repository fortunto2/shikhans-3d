// Each sample holds eight solar bearings. A single high horizon in a
// 10 m cell casts a round spot after bilinear interpolation. Limit it to
// the strongest neighbouring ridge in the same direction, with a margin.
export function trimPeaks(pixels: Uint8Array, n: number) {
  const row = n*8, source = pixels.slice(0, n*row);
  for (let z=1; z<n-1; z++) for (let x=1; x<n-1; x++) {
    const k = z*row+x*8;
    for (let i=k; i<k+8; i++) {
      const ridge = Math.max(source[i-8], source[i+8], source[i-row], source[i+row],
        source[i-row-8], source[i-row+8], source[i+row-8], source[i+row+8]);
      pixels[i] = Math.min(source[i], ridge+5);
    }
  }
}
