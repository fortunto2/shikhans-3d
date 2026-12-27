// Keep the pure ride rules independent of the renderer. The page supplies
// a sampling function once its survey has loaded.
export interface Rider { x: number; z: number; yaw: number; turn: number }
type Estimate = (p: Rider, horse: boolean) => { speed: number; heading: number };
let estimate: Estimate | undefined;
export function useTracks(sample: Estimate) { estimate = sample; }

export function fieldSpeed(p: Rider, horse: boolean, dt: number, drive: number) {
  if (!estimate || drive <= 0) return 1;
  const sample = estimate(p,horse);
  if (horse && Math.abs(p.turn) < .13) p.yaw += sample.heading * (1 - Math.exp(-dt*2.4));
  return sample.speed;
}
