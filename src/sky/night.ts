import { equatorial } from './astronomy.ts';
import { Fn, If, mix, smoothstep, vec2, vec3 } from 'three/tsl';
import { noiseAt } from '../noise-map.ts';
import type { Vec3 } from '../types.ts';
import { moon, stars, skyRotation } from './hours.ts';

export function nightSky(n: Vec3): Vec3 {
  return Fn(() => {
    const result = vec3(0).toVar();
    If(stars.greaterThan(0), () => {
      // J2000 galactic basis. Sample in the rotating frame so the rift
      // follows Cygnus as the sky turns. No seam across zero longitude.
      const pole = skyRotation.mul(vec3(...equatorial(192.86, 27.13)));
      const centre = skyRotation.mul(vec3(...equatorial(266.4, -28.94)));
      const lat = n.dot(pole).toVar(), core = n.dot(centre).toVar();
      const longitude = n.dot(pole.cross(centre)).toVar();
      // Crossfade two orthogonal projections before either stretches at its limb.
      const dust = (scale: number) => mix(noiseAt(vec2(core, lat).mul(scale), 0),
        noiseAt(vec2(longitude, lat).mul(scale), 0), smoothstep(0.42, 0.88, core.abs()));
      const warp = dust(7);
      const knots = dust(22).add(dust(69).mul(0.52)).add(dust(170).mul(0.3));
      const lane = lat.add(warp.mul(0.072)).add(knots.mul(0.02)).sub(0.025);
      const rift = smoothstep(0.003, 0.058, lane.abs()).mul(0.83).add(0.17);
      const band = lat.mul(lat).mul(-58).exp().add(lat.mul(lat).mul(-12).exp().mul(0.22));
      const glow = band.mul(rift).mul(knots.mul(0.55).add(warp.mul(0.42)).add(0.72).max(0));
      const sky = mix(vec3(0.58, 0.72, 1), vec3(1, 0.84, 0.69), smoothstep(0.35, 1, core))
        .mul(glow).mul(core.mul(0.012).add(0.026));
      const d = n.sub(moon).length().toVar();
      const maria = noiseAt(n.xz.mul(105), 0).mul(0.55).add(1);
      const halo = d.mul(-14).exp().mul(0.19).add(d.mul(-66).exp().mul(0.48));
      result.assign(mix(sky.add(vec3(0.65, 0.8, 1).mul(halo)), vec3(2.8, 2.75, 2.5).mul(maria), smoothstep(0.010, 0.011, d).oneMinus())
        .mul(stars).mul(smoothstep(0.025, 0.28, n.y)));
    });
    return result;
  })();
}
