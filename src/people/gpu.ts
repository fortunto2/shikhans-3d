import { day, lightDirection } from '../sky/hours.ts';
import { ditherAt } from '../nanite-lib/index.ts';
import { features } from './heads.ts';
import { release } from '../free-memory.ts';
import { grab } from '../grab.ts';
import * as T from 'three/webgpu';
import {
  attribute,
  float,
  Fn,
  fwidth,
  mix,
  normalLocal,
  normalWorld,
  positionLocal,
  screenCoordinate,
  select,
  sin,
  smoothstep,
  storage,
  uint,
  vec3,
  vec4,
} from 'three/tsl';
import { stride } from './measure.ts';
export { stride };
export const limit = 192;
export async function wardrobe() {
  const response = await grab('./people/valley.bin');
  if (!response.ok) throw Error('Failed to load the people mesh (' + response.status + ')');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 2200000) throw Error('Oversize people mesh');
  const view = new DataView(bytes);
  let cursor = 0;
  const palette = new T.StorageBufferAttribute(new Float32Array(limit * stride * 16), 16);
  const bones = storage(palette, 'mat4', limit * stride).toReadOnly();
  const mat = new T.MeshStandardNodeMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .88 });
  // Loose fibres seen at grazing light. Vary the phase along each yarn
  // and roll off the contrast before either axis approaches a pixel.
  mat.colorNode = Fn(() => {
    const v = attribute('pattern', 'vec3');
    const along = v.x.add(v.z.mul(.74));
    const width = fwidth(v.y).add(fwidth(along));
    // Mottling in the nap. Hash rest-space samples, keeping them on the
    // garment as the hem swings. Fade before TAA sees subpixel fibres.
    const yarn = along.mul(934).add(v.y.mul(95)).floor();
    const row = v.y.mul(686).add(v.z.mul(136)).floor();
    const fibre = yarn.mul(.06711056).add(row.mul(.00583715)).fract().mul(52.9829189).fract().sub(.5);
    const grain = sin(along.mul(148).add(sin(v.y.mul(56)).mul(3.14)).add(v.z.mul(91)));
    const value = fibre.mul(.46).mul(float(1).sub(smoothstep(.001, .0033, width)))
      .add(grain.mul(.041).mul(float(1).sub(smoothstep(.003, .011, width)))).add(1);
    const coat = smoothstep(.36, .49, v.y).mul(float(1).sub(smoothstep(1.425, 1.49, v.y)));
    return mix(vec3(1), attribute('dye', 'vec3').mul(value), coat);
  })();
  // A small warm diffuse wrap in the facial terminator. Use the skin
  // colour itself to leave pupils and hair dark, and fade with daylight.
  mat.emissiveNode = Fn(() => {
    const p = attribute('pattern', 'vec3');
    const bare = smoothstep(1.46, 1.53, p.y).mul(float(1).sub(smoothstep(1.645, 1.68, p.y)));
    const side = normalWorld.dot(lightDirection);
    const wrap = float(1).sub(smoothstep(.08, .73, side.abs()));
    return attribute('color', 'vec3').mul(vec3(.215, .126, .092)).mul(wrap).mul(bare).mul(day);
  })();
  // Both meshes test the same sample. Even a covered silhouette has
  // exactly one depth writer while its two levels overlap.
  const fade = attribute('actor', 'vec3').yz;
  const sample = ditherAt(screenCoordinate.xy);
  mat.maskNode = select(fade.y.greaterThan(.5), sample.lessThan(fade.x), sample.greaterThanEqual(fade.x));
  mat.positionNode = Fn(() => {
    const joint = attribute('joint', 'vec3'), base = uint(attribute('actor', 'vec3').x).mul(uint(stride));
    const a = bones.element(base.add(uint(joint.x))), b = bones.element(base.add(uint(joint.y)));
    const delta = attribute('face', 'vec4').mul(attribute('identity', 'vec4'));
    const p = vec4(positionLocal.add(vec3(delta.x.add(delta.y), delta.z, delta.w)), 1), n = vec4(normalLocal, 0);
    normalLocal.assign(mix(a.mul(n).xyz, b.mul(n).xyz, joint.z).normalize());
    return mix(a.mul(p).xyz, b.mul(p).xyz, joint.z);
  })();
  const groups = Array.from({ length: 21 }, () => {
    const g = new T.InstancedBufferGeometry();
    const count = view.getUint32(cursor, true), indices = view.getUint32(cursor + 4, true);
    cursor += 8;
    if (count > 65535 || indices % 3 || cursor + count * 12 + indices * 2 > bytes.byteLength) throw Error('Invalid people mesh');
    const xyz = new Float32Array(3 * count), rgb = xyz.slice(), joints = xyz.slice();
    const face = new Float32Array(4 * count);
    const col = new T.Color();
    for (let i = 0; i < count; i++, cursor += 12) {
      for (let j = 0; j < 3; j++) {
        xyz[3 * i + j] = view.getInt16(cursor + 2 * j, true) / 14000;
        joints[3 * i + j] = view.getUint8(cursor + 9 + j) / (j === 2 ? 255 : 1);
      }
      if (joints[i * 3] === 2 || joints[i * 3] === 20 || joints[i * 3] === 21) {
        face.set(features(xyz[i * 3], xyz[i * 3 + 1] - 1.64, xyz[i * 3 + 2]), i * 4);
      }
      col.setRGB(view.getUint8(cursor + 6) / 255, view.getUint8(cursor + 7) / 255, view.getUint8(cursor + 8) / 255, T.SRGBColorSpace)
        .toArray(rgb, 3 * i);
    }
    const identity = new T.InstancedBufferAttribute(new Float32Array(limit * 4), 4);
    g.setAttribute('identity', identity);
    g.setAttribute('face', new T.BufferAttribute(face, 4));
    g.setAttribute('position', new T.BufferAttribute(xyz, 3));
    g.setAttribute('pattern', g.getAttribute('position'));
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.setAttribute('joint', new T.BufferAttribute(joints, 3));
    g.setIndex(new T.BufferAttribute(new Uint16Array(bytes, cursor, indices).slice(), 1));
    cursor += indices * 2;
    g.computeVertexNormals();
    // Broad diffuse lobe through thin facial tissue. Keep the hard normals
    // on hair, embroidery and eyes. No second pass or screen-space blur.
    const normal = g.getAttribute('normal'), n = new T.Vector3(), cheek = new T.Vector3();
    for (let i = 0; i < count; i++) {
      const k = i * 3, x = xyz[k], y = xyz[k + 1] - 1.64, z = xyz[k + 2];
      if (joints[k] !== 2 || y < -.116 || y > .022 || z < .034 || rgb[k] < .14) continue;
      const w = .275 - .16 * Math.exp(-((x / .025) ** 2));
      n.fromBufferAttribute(normal, i);
      cheek.set(x * 1.45, y * .65, z).normalize();
      n.lerp(cheek, w).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    const actor = new T.InstancedBufferAttribute(new Float32Array(limit * 3), 3);
    g.setAttribute('actor', actor);
    const dye = new T.InstancedBufferAttribute(new Float32Array(limit * 3), 3);
    g.setAttribute('dye', dye);
    g.instanceCount = 0;
    const mesh = new T.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    return { mesh, g, actor, dye, identity };
  });
  if (cursor !== bytes.byteLength) throw Error('Unexpected people mesh layout');
  release(view); // Only the indices survive. Each group owns its slice.
  return { groups, palette };
}
