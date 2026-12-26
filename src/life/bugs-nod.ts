import { uniform } from 'three/tsl';
import { Vector3 } from 'three/webgpu';

// Match by immutable root, never by the append order of the compute pass.
export const pressed = uniform(new Vector3(0,0,0));

