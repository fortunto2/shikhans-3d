import { MathUtils } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { touch } from '../crew.ts';
import { SALT, SEED } from '../seed.ts';
import { localHour } from '../sky/hours.ts';

// sky/weather.ts keeps shower private. Follow its civil-hour schedule
// without stepping the clouds a second time. Drain after the squall,
// including when the clock is scrubbed backwards. The road keeps its
// own puddles at every hour; this is only what the squall adds.
const arrival = 18 + (SALT % 1009) / 1009 * .85;
const wetDay = !touch && SEED % 4 === 1 && Number(new URLSearchParams(location.search).get('tier')) < 3;
export const roadWater = uniform(0).onFrameUpdate(() => {
  if (!wetDay) return 0;
  const elapsed = localHour.value - arrival;
  return MathUtils.smoothstep(elapsed,-.42,.19) * (1 - MathUtils.smoothstep(elapsed,.75,2.35));
});
