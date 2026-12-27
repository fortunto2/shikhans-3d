import { Matrix4, Vector3 } from 'three/webgpu';

export const gripCentre = (s: number) => new Vector3(s * .194, .739, 0);
const offset = new Matrix4(), rotate = new Matrix4();
export function curl(m: Matrix4[], s: number, grip: number) {
  const palm = s < 0 ? 18 : 19, first = s < 0 ? 23 : 26;
  const bend = (bone: number, parent: number, y: number, angle: number) => {
    const x = s * .223;
    m[bone].copy(m[parent]).multiply(offset.makeTranslation(x, y, 0))
      .multiply(rotate.makeRotationZ(-s * angle)).multiply(offset.makeTranslation(-x, -y, 0));
  };
  bend(first, palm, .731, .09 + .95 * grip);
  bend(first + 1, first, .696, .22 + 1.17 * grip);
  const x = s * .199;
  m[first + 2].copy(m[palm]).multiply(offset.makeTranslation(x, .774, .032))
    .multiply(rotate.makeRotationX(.16 + .72 * grip))
    .multiply(rotate.makeRotationZ(-s * .31 * grip))
    .multiply(offset.makeTranslation(-x, -.774, -.032));
}
