import { DataTexture, LinearFilter, Vector2 } from 'three/webgpu';
import { float, vec2, texture, uniform } from 'three/tsl';
import type { Vec2 } from '../types.ts';
import { coverAt, maskVersion, masksChanged, relief, reliefVersion } from '../valley.ts';

// A world-aligned window, built again when he is well out of its middle or when the land under it has come in.
// Terrain is low passed over 80 m, the edge wake samples two upwind crowns.
const n = 64, step = 8, extent = n * step;
const bytes = new Uint8Array(n * n * 4);
const map = new DataTexture(bytes, n, n);
map.magFilter = map.minFilter = LinearFilter;
const centre = uniform(new Vector2());
let ready = false, reliefSeen = 0, masksSeen = 0;
const LEASH = 88; // m from the middle: more than half a block, or a walk along a block's edge builds it at every step across

export function followWind(x: number, z: number) {
  const at = centre.value, far = !ready || Math.max(Math.abs(x - at.x), Math.abs(z - at.y)) > LEASH;
  if (!far && reliefSeen === reliefVersion && !masksChanged(at.y, extent / 2 + 40, masksSeen)) return;
  if (far) at.set(Math.round(x / 128) * 128, Math.round(z / 128) * 128);
  [reliefSeen, masksSeen] = [reliefVersion, maskVersion];
  const { x: cx, y: cz } = at;
  const h = (x: number, z: number) => relief(x, z, false);
  const crown = (x: number, z: number) => Math.min(1, coverAt(x,z,0) / 9);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    const a = cx + (i + .5) * step - extent / 2, b = cz + (j + .5) * step - extent / 2;
    const lee = .54*crown(a,b) + .31*crown(a+14,b+6) + .15*crown(a+30,b+13);
    const east = h(a+40,b), west = h(a-40,b), north = h(a,b-40), south = h(a,b+40);
    const ridge = Math.max(-1, Math.min(1, (4*h(a,b)-east-west-north-south)/22));
    const slope = (east-west)*.922 + (south-north)*.388;
    const lateral = (south-north)*.922 - (east-west)*.388;
    const turn = -slope*lateral / (144+slope*slope+lateral*lateral);
    bytes[k] = Math.round(180*(1+.31*ridge)*(1-.69*lee));
    bytes[k+1] = Math.round(128+turn*230);
  }
  ready = true;
  map.needsUpdate = true;
}

export function terrainWind(p: Vec2) {
  const d = p.sub(centre).div(extent);
  const edge = float(1).sub(d.x.abs().max(d.y.abs()).sub(.32).mul(6).clamp(0,1));
  return texture(map, d.add(.5)).level(float(0)).xy.mul(255).sub(vec2(180,128)).mul(edge);
}

export function shelterAt(x: number, z: number): Vector2 {
  if (!ready) return new Vector2();
  const u = (x-centre.value.x)/extent, v = (z-centre.value.y)/extent;
  const edge = Math.min(1,1-(Math.max(Math.abs(u), Math.abs(v))-.32)*6);
  if (edge <= 0) return new Vector2();
  const a = (u+.5)*n-.5, b = (v+.5)*n-.5, i = Math.floor(a), j = Math.floor(b);
  const f = a-i, g = b-j;
  const channel = (c: number) => {
    const k = (j*n+i)*4+c, l = k+n*4;
    return (bytes[k]*(1-f)+bytes[k+4]*f)*(1-g)+(bytes[l]*(1-f)+bytes[l+4]*f)*g;
  };
  return new Vector2(channel(0)-180, channel(1)-128).multiplyScalar(edge);
}
