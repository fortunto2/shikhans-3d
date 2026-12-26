import { Vector4 } from 'three/webgpu';
import { Fn, If, Loop, cameraPosition, float, int, mix, positionWorld, smoothstep, uniformArray, vec2, vec3 } from 'three/tsl';
import { groundNode, reliefNode } from '../ground-map.ts';
import type { Sky } from '../ground/floor.ts';
import { hill } from '../hill.ts';
import { noiseAt } from '../noise-map.ts';
import type { Float, Vec3 } from '../types.ts';
import { grove } from './grove.ts';

const crowns = uniformArray<'vec4'>(grove.map(([x, z, h]) => new Vector4(x, z, h, h === 20 ? 3 : 6)), 'vec4');

// Trace the reflected ray against the survey instead of drawing the scene
// a second time. Increasing spacing keeps distant ridges affordable.
export function mirror(n: Vec3, wet: Float, sky: Sky): Vec3 {
  return Fn(() => {
    const light = vec3(0).toVar();
    If(wet.greaterThan(0.001), () => {
      const v = positionWorld.sub(cameraPosition).normalize().toVar();
      const r = v.sub(n.mul(v.dot(n).mul(2))).toVar();
      const f = float(1).sub(v.dot(n).negate().clamp()).pow(5).mul(0.66).add(0.032);
      const horizon = sky(vec3(r.x, r.y.max(0.025), r.z).normalize()).toVar();
      const shade = float(0).toVar(), t = float(18).toVar();
      If(r.y.lessThan(0.42), () => {
        Loop(6, () => {
          const p = positionWorld.add(r.mul(t)).toVar();
          const g = groundNode(p.xz, 0, false).toVar();
          // Feather in angle as well as metres. A fixed darkening per
          // distance step leaves parallel contour lines across a ridge.
          const leaves = noiseAt(p.xz.mul(0.19), 0).toVar();
          const delta = reliefNode(p.xz).sub(p.y).add(g.x.mul(leaves.mul(8).add(19)));
          const blur = t.mul(0.009).add(0.55);
          const hit = smoothstep(blur.negate(), blur, delta).mul(float(1).sub(smoothstep(0.4, 0.7, g.z)));
          const tone = g.x.mul(0.09).add(leaves.mul(0.032)).add(0.81);
          shade.assign(shade.max(hit.mul(tone)));
          t.mulAssign(2.4);
        });
        shade.mulAssign(float(1).sub(smoothstep(0.31, 0.42, r.y)));
      });
      // Individual island crowns are smaller than the survey spacing.
      const local = positionWorld.xz.add(vec2(...hill.at)).toVar();
      If(r.y.lessThan(0.83).and(local.sub(vec2(330, -1352)).length().lessThan(240)), () => {
        const grain = noiseAt(local.mul(2.8), 0).toVar();
        Loop(6, ({ i }) => {
          const c = crowns.element(int(i)), d = c.xy.sub(local);
          const along = d.dot(r.xz).div(r.xz.dot(r.xz).max(0.01));
          const across = d.sub(r.xz.mul(along)).length();
          const y = along.mul(r.y).div(c.z);
          const shape = vec2(across.div(c.w), y.sub(0.63).mul(2.6)).length().add(grain.mul(0.68));
          const trunk = smoothstep(0.6, 0.09, across).mul(smoothstep(0.46, 0.22, y));
          const leaf = smoothstep(1.12, 0.53, shape).mul(grain.mul(0.24).add(0.84));
          shade.assign(shade.max(leaf.max(trunk).mul(smoothstep(0, 1, along))));
        });
      });
      light.assign(mix(horizon, horizon.mul(vec3(0.067, 0.126, 0.135)), shade).mul(f).mul(wet));
    });
    return light;
  })();
}
