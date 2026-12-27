import { smoothstep } from 'three/tsl';
import { canopy } from '../light/film.ts';
import { sunPath } from '../sky/hours.ts';
// Guessed understory cover. Full daylight adaptation under crowns is .2.
export const woodFloor = smoothstep(.25, .33, sunPath.y).mul(smoothstep(0, .2, canopy));
