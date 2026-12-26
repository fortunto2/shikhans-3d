import { grab } from '../grab.ts';
import * as T from 'three/webgpu';
import {
  attribute,
  cos,
  float,
  Fn,
  fwidth,
  mix,
  normalLocal,
  positionLocal,
  sin,
  smoothstep,
  storage,
  uint,
  vec3,
  vec4,
} from 'three/tsl';
export const stride = 22;
export const limit = 192;
export async function wardrobe() {
  const response = await grab('./people/valley.bin');
  if (!response.ok) throw Error('Failed to load the people mesh (' + response.status + ')');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 1500000) throw Error('Oversize people mesh');
  const view = new DataView(bytes);
  let cursor = 0;
  const palette = new T.StorageBufferAttribute(new Float32Array(limit * stride * 16), 16);
  const bones = storage(palette, 'mat4', limit * stride).toReadOnly();
  const mat = new T.MeshStandardNodeMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .88 });
  // Work in the cutting pattern's coordinates, so seams follow the skin.
  // Fade the stitch lines before they become subpixel and shimmer.
  mat.colorNode = Fn(() => {
    const v = attribute('pattern', 'vec3');
    const across = v.x.add(v.z.mul(.62)).mul(89);
    const grain = v.y.mul(86);
    const line = cos(across.add(grain)).max(cos(across.sub(grain)));
    const stitch = smoothstep(.76, .997, line);
    const resolve = float(1).sub(smoothstep(.55, 2.5, fwidth(grain).add(fwidth(across))));
    const wool = sin(v.x.mul(531).add(v.z.mul(397))).mul(sin(v.y.mul(488)));
    const value = float(1.05).sub(stitch.mul(.23)).add(wool.mul(.065));
    const coat = smoothstep(.41, .51, v.y).mul(float(1).sub(smoothstep(1.42, 1.475, v.y)));
    const tint = attribute('dye', 'vec3');
    return mix(vec3(1), tint.mul(mix(1, value, resolve)), coat);
  })();
  mat.positionNode = Fn(() => {
    const joint = attribute('joint', 'vec3'), base = uint(attribute('actor', 'float')).mul(uint(stride));
    const a = bones.element(base.add(uint(joint.x))), b = bones.element(base.add(uint(joint.y)));
    const p = vec4(positionLocal, 1), n = vec4(normalLocal, 0);
    normalLocal.assign(mix(a.mul(n).xyz, b.mul(n).xyz, joint.z).normalize());
    return mix(a.mul(p).xyz, b.mul(p).xyz, joint.z);
  })();
  const groups = Array.from({ length: 14 }, () => {
    const g = new T.InstancedBufferGeometry();
    const count = view.getUint32(cursor, true), indices = view.getUint32(cursor + 4, true);
    cursor += 8;
    if (count > 65535 || indices % 3 || cursor + count * 12 + indices * 2 > bytes.byteLength) throw Error('Invalid people mesh');
    const xyz = new Float32Array(3 * count), rgb = xyz.slice(), joints = xyz.slice();
    const col = new T.Color();
    for (let i = 0; i < count; i++, cursor += 12) {
      for (let j = 0; j < 3; j++) {
        xyz[3 * i + j] = view.getInt16(cursor + 2 * j, true) / 14000;
        joints[3 * i + j] = view.getUint8(cursor + 9 + j) / (j === 2 ? 255 : 1);
      }
      col.setRGB(view.getUint8(cursor + 6) / 255, view.getUint8(cursor + 7) / 255, view.getUint8(cursor + 8) / 255, T.SRGBColorSpace)
        .toArray(rgb, 3 * i);
    }
    g.setAttribute('position', new T.BufferAttribute(xyz, 3));
    g.setAttribute('pattern', g.getAttribute('position'));
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.setAttribute('joint', new T.BufferAttribute(joints, 3));
    g.setIndex(new T.BufferAttribute(new Uint16Array(bytes, cursor, indices), 1));
    cursor += indices * 2;
    g.computeVertexNormals();
    const actor = new T.InstancedBufferAttribute(new Float32Array(limit), 1);
    g.setAttribute('actor', actor);
    const dye = new T.InstancedBufferAttribute(new Float32Array(limit * 3), 3);
    g.setAttribute('dye', dye);
    g.instanceCount = 0;
    const mesh = new T.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    return { mesh, g, actor, dye };
  });
  if (cursor !== bytes.byteLength) throw Error('Unexpected people mesh layout');
  return { groups, palette };
}
