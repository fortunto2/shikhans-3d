import { float, Fn, mix, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import * as T from 'three/webgpu';
import type { Person } from './pose.ts';
import type { Ground } from '../../people/walk.ts';

export function fireside(scene: T.Object3D, x: number, z: number, h: Ground) {
  const group = new T.Group();
  group.position.set(x, h(x, z), z);
  scene.add(group);
  const bark = new T.MeshStandardMaterial({ color: 0x392620 });
  for (let i = 0; i < 7; i++) {
    const log = new T.Mesh(new T.CylinderGeometry(.043, .064, .64, 8), bark);
    log.position.set(.087 * Math.sin(i), .049 + i * .019, .08 * Math.cos(i));
    log.rotation.set(Math.PI * .5, i * 2.4, 0, 'YXZ');
    group.add(log);
  }
  const light = new T.PointLight(0xff8032, 6, 5);
  light.position.y = .41;
  group.add(light);
  const clock = uniform(0);
  // Crossed ribbons keep the flame's depth when seen from the side.
  // Oscillations increase toward the tip, anchored at the charred wood.
  const hot = new T.MeshBasicNodeMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const intensity = Fn(() => {
    const y = uv().y, x = uv().x.sub(.5).mul(2), t = clock;
    const w = x.add(y.mul(sin(y.mul(11).sub(t.mul(6))).mul(.26)))
      .add(sin(y.mul(17).sub(t.mul(9)).add(x.mul(5))).mul(.085));
    const tongues = sin(w.mul(13).add(y.mul(4)).sub(t.mul(3)))
      .add(sin(w.mul(22).sub(y.mul(12)).add(t.mul(7))));
    const edge = float(.84).sub(w.abs().mul(.87)).sub(y.mul(1.07)).add(tongues.mul(.107));
    return smoothstep(-.13, .43, edge).mul(smoothstep(0, .12, y));
  })();
  hot.colorNode = mix(vec3(2, .095, .008), vec3(5, 2.3, .38), intensity.pow(3));
  hot.opacityNode = intensity;
  const plane = new T.PlaneGeometry(.71, .59);
  for (let i = 0; i < 3; i++) {
    const flame = new T.Mesh(plane, hot);
    flame.position.y = .396;
    flame.rotation.y = i * Math.PI / 3;
    group.add(flame);
  }
  return (t: number) => {
    clock.value = t;
    light.intensity = 5 + .77 * Math.sin(t * 17) + .51 * Math.sin(t * 23);
  };
}
export function accessories(scene: T.Object3D, shepherd: Person, carrier: Person) {
  const wood = new T.MeshStandardMaterial({ color: 0x704732 });
  const staff = new T.Mesh(new T.CylinderGeometry(.017, .024, 1.77, 8), wood);
  const load = new T.Mesh(new T.CylinderGeometry(.212, .18, .32, 14), new T.MeshStandardMaterial({ color: 0x975a32 }));
  staff.castShadow = load.castShadow = true;
  scene.add(staff, load);
  return () => {
    staff.position.set(.206, .752, .039).applyMatrix4(shepherd.matrices[19]);
    staff.position.y = shepherd.h(staff.position.x, staff.position.z) + .885;
    load.position.set(0, 1.125, .371).applyMatrix4(carrier.matrices[1]);
    load.visible = carrier.action === 'carry';
  };
}
