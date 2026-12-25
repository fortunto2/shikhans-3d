import { evening } from './sky/solar.ts';
import { key, manual, setHour } from './sky/hours.ts';
const q = new URLSearchParams(location.search);
export const SUN_DIR = key;
/** Degrees, with the same compass convention as ?sun and ?from. */
export function setSun(height: number, azimuth: number): void {
  if (Number.isFinite(height + azimuth)) manual(height, azimuth);
}
setSun(evening.height, evening.azimuth);
if (q.has('sun') || q.has('from')) setSun(Number(q.get('sun') ?? evening.height), Number(q.get('from') ?? evening.azimuth));
if (q.has('hour')) setHour(Number(q.get('hour')));
