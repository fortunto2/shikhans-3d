// What grows in the valley: light-seeking shoots and leaves (species.ts), summer. Willow stands by the river only.
import type { TreeVariant } from './trees.ts';

const all: TreeVariant[] = [
  { preset: 'Oak Stand', seed: 712, height: 17, bark: 'oak', leaf: 'oak', impGain: { side: [0.89, 0.8, 0.85], top: [0.83, 0.89, 0.72] }, impCov: [1.23, 0.77] },
  { preset: 'Oak Open', seed: 949, height: 13, bark: 'oak', leaf: 'oak', impGain: { side: [1.81, 1.7, 1.87], top: [0.49, 0.55, 0.57] }, impCov: [0.93, 0.83] },
  { preset: 'Birch Old', seed: 1186, height: 22, bark: 'birch', leaf: 'birch', impGain: { side: [0.37, 0.37, 0.42], top: [1.3, 1.27, 1.14] }, impCov: [1.57, 1.79] },
  { preset: 'Aspen Tall', seed: 1423, height: 21, bark: 'aspen', leaf: 'aspen', impGain: { side: [0.32, 0.3, 0.33], top: [1.59, 1.52, 1.17] }, impCov: [1.73, 1.16] },
  { preset: 'Pine Scots', seed: 1660, height: 23, bark: 'pine', leaf: 'pine', impGain: { side: [0.61, 0.55, 0.55], top: [0.63, 0.56, 0.64] }, impCov: [1.98, 2.13] },
  { preset: 'Pine Hill', seed: 1897, height: 8, bark: 'pine', leaf: 'pine', impGain: { side: [0.2, 0.28, 0.16], top: [0.74, 0.78, 0.62] }, impCov: [1.2, 1.1] },
  { preset: 'Birch Young', seed: 2134, height: 12, bark: 'birch', leaf: 'birch', impGain: { side: [0.48, 0.51, 0.41], top: [0.84, 0.74, 0.76] }, impCov: [2.13, 3.16] },
  { preset: 'Lime Small', seed: 2371, height: 21, bark: 'lime', leaf: 'lime', impGain: { side: [0.48, 0.5, 0.55], top: [1.07, 0.99, 0.97] }, impCov: [1.35, 1.37] },
  { preset: 'Maple Norway', seed: 2608, height: 16, bark: 'lime', leaf: 'maple', impGain: { side: [0.66, 0.63, 0.66], top: [0.94, 0.91, 0.89] }, impCov: [1.4, 1.91] },
  { preset: 'Bush Spiraea', seed: 2845, height: 1.2, bark: 'willow', leaf: 'spiraea', impGain: { side: [2.03, 2.16, 2.07], top: [0.42, 0.52, 0.55] }, impCov: [1.4, 0.67] },
  { preset: 'Bush Hazel', seed: 3082, height: 3, bark: 'lime', leaf: 'hazel', impGain: { side: [1.6, 1.65, 1.78], top: [0.95, 0.7, 0.9] }, impCov: [1.0, 1.39] },
  { preset: 'Bush Willow', seed: 3319, height: 2.5, bark: 'willow', leaf: 'willow', impGain: { side: [0.85, 0.95, 0.71], top: [0.22, 0.23, 0.34] }, impCov: [1.0, 1.31] },
  { preset: 'Willow River', seed: 3556, height: 18, bark: 'willow', leaf: 'willow', impGain: { side: [0.85, 0.81, 0.77], top: [1.12, 1.04, 0.94] }, impCov: [1.1, 1.34] },
  { preset: 'Oak Sapling', seed: 3793, height: 9, bark: 'oak', leaf: 'oak', impGain: { side: [0.73, 0.69, 0.71], top: [0.84, 0.92, 0.79] }, impCov: [0.75, 0.82] },
  { preset: 'Bird Cherry', seed: 4030, height: 8, bark: 'willow', leaf: 'lime', impGain: { side: [0.9, 0.93, 0.74], top: [0.71, 0.7, 0.76] }, impCov: [1.3, 1.7] },
  { preset: 'Aspen Young', seed: 4267, height: 9, bark: 'aspen', leaf: 'aspen', impGain: { side: [0.6, 0.6, 0.42], top: [0.67, 0.65, 0.67] }, impCov: [1.35, 1.6] },
  { preset: 'Maple Young', seed: 4504, height: 9, bark: 'lime', leaf: 'maple', impGain: { side: [0.71, 0.7, 0.47], top: [0.46, 0.52, 0.53] }, impCov: [1.25, 1.79] },
  { preset: 'Snag', seed: 4741, height: 14, bark: 'aspen', leaf: 'oak', impGain: { side: [0.78, 0.61, 0.66], top: [1.0, 1.0, 1.0] }, impCov: [1.72, 2.11] },
];

// Two half-float atlases with mips at 128 × 256 per elevation take
// 40 MiB for 15 types. Smaller neighbours still inherit the stand's species.
const compact = typeof matchMedia !== 'undefined' &&
  (matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1');
export const VARIANTS = compact
  ? all.filter(v => !['Bird Cherry', 'Aspen Young', 'Maple Young'].includes(v.preset))
  : all;
