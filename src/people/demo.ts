import type { Person } from './pose.ts';
import { horse } from './horse.ts';
import { accessories, fireside } from './props.ts';
import * as T from 'three/webgpu';
import { createPeople, looks } from './index.ts';
import { SEED } from '../seed.ts';
import type { Ground } from './walk.ts';
export async function demoPeople(world: T.Scene, camera: T.PerspectiveCamera, h: Ground, params: URLSearchParams) {
  const scene = new T.Group();
  world.add(scene);
  const people = await createPeople(scene, h);
  let seed = SEED;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const x = 1460, z = 1110;
  const woman = people.add('woman', x - .46, z, .16), man = people.add('man', x + .46, z, -.18);
  const dye = () => [0xffd8ae, 0xb2cfe6, 0xffecd6, 0xb6cebc, 0xd4a6ba, 0xfffffd][Math.floor(random() * 6)];
  const cast = Array.from({ length: 40 }, (_, i) => {
    const p = people.add(
      looks[i === 15 ? 4 : i % 7],
      x + (i - 19.5) * 1.08 + .22 * (random() - .5),
      z - 5 - random() * 1.45,
      1.87 * (random() - .5),
      .95 + .1 * random(),
      .93 + .14 * random(),
      dye(),
    );
    p.time = random() * 9;
    if (i % 6 === 0) p.act('sit');
    if (i % 9 === 0) p.act('wave');
    return p;
  });
  for (let i = 0; i < 150; i++) {
    // Gather in loose groups on the slope, turning toward a common centre.
    const group = Math.floor(i / 5);
    const angle = i * 2.4 + .24 * random(), radius = 1.08 + .56 * random();
    const p = people.add(
      looks[Math.floor(random() * 7)],
      x + (group % 10 - 4.5) * 5.1 + Math.sin(angle) * radius,
      z - 31 - Math.floor(group / 10) * 5.3 - 2 * Math.cos(group) + Math.cos(angle) * radius,
      angle + Math.PI,
      .92 + .16 * random(),
      .93 + .16 * random(),
      dye(),
    );
    p.time = random() * 10;
  }
  const saddle = params.has('saddle');
  const rider = saddle ? man : cast[15];
  if (saddle) {
    rider.x = x + 1.15;
    rider.z = z;
    rider.facing = rider.yaw = Math.PI;
    rider.feet = [rider.foot(-1), rider.foot(1)];
    rider.act('mount');
  } else {
    rider.mount = 1;
    rider.act('ride');
  }
  const mount = horse(scene, rider);
  cast[18].act('carry');
  const props = accessories(scene, cast[16], cast[18], params.has('peoplehands') || params.has('fire'));
  cast[16].act('staff');
  cast[13].act('lie');
  cast[21].act('hands', cast[22]);
  cast[22].act('hands', cast[21]);
  const fire = params.has('fire') ? fireside(scene, x, z + .82, h) : undefined;
  // Keep the linked pair within reach on this slope.
  const [left, right] = [cast[21], cast[22]];
  right.x = left.x + .82;
  right.z = left.z;
  for (const p of [left, right]) {
    p.facing = p.yaw = 0;
    p.feet = [p.foot(-1), p.foot(1)];
  }
  const pair = params.has('hug');
  if (pair) {
    woman.x = x - .18;
    man.x = x + .18;
    for (const p of [woman, man]) {
      p.facing = p.yaw = p === woman ? Math.PI / 2 : -Math.PI / 2;
      p.feet = [p.foot(-1), p.foot(1)];
      p.act('embrace', p === woman ? man : woman);
    }
  }
  const hands = params.has('peoplehands');
  if (hands) {
    for (const [i, p] of [woman, man, cast[16]].entries()) {
      p.x = x + [-.41, .41, 2][i];
      p.z = z;
      p.yaw = p.facing = 0;
      p.feet = [p.foot(-1), p.foot(1)];
    }
    woman.act('hands', man);
    man.act('hands', woman);
  }
  const pass = params.has('pass');
  if (pass) {
    woman.x = x - 3.4;
    woman.yaw = woman.facing = Math.PI / 2;
    woman.feet = [woman.foot(-1), woman.foot(1)];
    woman.go(x + 5, z);
    man.go(x + 4, z - 3);
  }
  if (!params.has('harness')) {
    camera.position.set(x, h(x, z + 4) + 1.53, z + 4);
    camera.lookAt(x, h(x, z) + 1, z);
  }
  let t = 0, stage = -1;
  return (dt: number, visible = true) => {
    scene.visible = visible;
    if (!visible) return;
    t += dt;
    const next = Math.floor(t / 5) % 6;
    if (!hands && !pass && !saddle && !pair && !fire && !params.has('peoplepair') && stage !== next) {
      stage = next;
      if (stage === 0) {
        woman.act('stand');
        man.act('stand');
      }
      if (stage === 1) {
        woman.go(x - 2, z - 2);
        man.go(x + 2, z - 2);
      }
      if (stage === 2) {
        woman.act('sit');
        man.act('kneel');
      }
      if (stage === 3) {
        woman.go(x - .185, z);
        man.go(x + .185, z);
      }
      if (stage === 4) {
        woman.turn(Math.PI / 2);
        man.turn(-Math.PI / 2);
        woman.act('embrace', man);
        man.act('embrace', woman);
      }
      if (stage === 5) {
        woman.go(x - .46, z);
        man.go(x + .46, z);
      }
    }
    if (stage === 0) {
      woman.turn(.16);
      man.turn(-.18);
    }
    if (fire && stage < 0) {
      stage = 2;
      woman.act('sit');
      man.act('kneel');
      woman.seat = man.kneel = 1;
    }
    const elapsed = saddle ? Math.max(0, Math.min(Math.PI * 8, t - 1.5)) : t;
    const circuit = elapsed / 4;
    circuitPose(rider, saddle, x, z, circuit, t);
    rider.gait = elapsed * 1.52;
    people.update(dt, camera);
    mount(elapsed);
    props();
    fire?.(t);
  };
}

function circuitPose(rider: Person, saddle: boolean, x: number, z: number, circuit: number, t: number) {
  if (saddle) {
    rider.x = x + 5.15 - 4 * Math.cos(circuit);
    rider.z = z - 4 * Math.sin(circuit);
    rider.yaw = rider.facing = Math.PI - circuit;
    if (t > Math.PI * 8 + 1.5 && rider.action === 'ride') rider.act('dismount');
  } else {
    rider.x = x - 8 + 4 * Math.sin(circuit);
    rider.z = z + .25 + 4 * Math.cos(circuit);
    rider.yaw = rider.facing = circuit + Math.PI / 2;
  }
}
