import { cycle } from './sky/hours.ts';
// Half-resolution effects share one target and the scene's temporal resolve.
// RGB stores added light. Alpha attenuates the original full-resolution colour,
// so a blurred foreground silhouette never subtracts the sky from a dark leaf.
import { groundNode, heightNode } from './ground-map.ts';
import { contact } from './light/contact.ts';
import { aerial } from './sky/mist.ts';
import * as THREE from 'three/webgpu';
import { Fn, If, smoothstep, Loop, uniform, texture, textureLoad, ivec2, vec2, vec3, vec4, float, int, screenUV, screenCoordinate, select, exp, max, length } from 'three/tsl';
import { ditherAt } from './nanite-lib/index.ts';
import type { Vec2, Vec3 } from './types.ts';

const params = new URLSearchParams(location.search);
const SAMPLES = 40;

export class GodRays {
  readonly renderer: THREE.WebGPURenderer;
  readonly sunDir: THREE.Vector3;
  enabled: boolean;
  readonly rt: THREE.RenderTarget;
  readonly u;
  rich = true;
  readonly intensity: number;
  readonly decay: number;
  readonly quad: THREE.QuadMesh;
  /** The light it adds at `uv` (linear HDR, before the TAA resolve and tone mapping). */
  readonly at: (uv: Vec2) => Vec3;
  readonly _v = new THREE.Vector3();
  readonly _fwd = new THREE.Vector3();

  /** `depth`: the scene's (MSAA) depth texture; `sunDir`: unit vector towards the sun. */
  constructor(renderer: THREE.WebGPURenderer, depth: THREE.DepthTexture, colour: THREE.Texture, sunDir: THREE.Vector3, { enabled = true, touch = false } = {}) {
    this.renderer = renderer;
    this.sunDir = sunDir;
    this.enabled = enabled;
    this.rt = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.u = {
      rich: uniform(1),
      depthToW: uniform(new THREE.Vector2()),
      eye: uniform(new THREE.Vector3()),
      viewRay: uniform(new THREE.Matrix4()),
      sunUv: uniform(new THREE.Vector2(0.5, 0.5)),
      aspect: uniform(1),
      strength: uniform(0), // 0 when the sun is behind the camera or far off screen, else `intensity`
      depthSize: uniform(new THREE.Vector2(1, 1)),
    };
    this.intensity = Number(params.get('rays') ?? 0.48);
    this.decay = Number(params.get('raydecay') ?? 0.97);
    const falloff = Number(params.get('rayfall') ?? 4.2);
    const u = this.u;
    const mat = new THREE.NodeMaterial();
    mat.fragmentNode = Fn(() => {
      const uv = screenUV;
      // march at most halfway across the screen: past that the shafts are faint and the samples sparse
      const toSun = u.sunUv.sub(uv);
      const span = length(toSun.mul(vec2(u.aspect, 1)));
      const step = toSun.mul(float(0.5).div(max(span, 0.5))).div(SAMPLES);
      // (each pixel starts its march at a random fraction of a step, moving every frame: TAA averages away the
      // stair-steps the fixed sample positions leave along the shafts)
      const sum = float(0).toVar(), w = float(1).toVar(), p = uv.add(step.mul(ditherAt(screenCoordinate.xy))).toVar();
      If(u.strength.greaterThan(0), () => {
        Loop(SAMPLES, () => {
          p.addAssign(step);
          const d = textureLoad(depth, ivec2(p.clamp(0, 0.9999).mul(u.depthSize)), int(0)).x;
          // open sky near the sun's disc glows (the halo the shafts carry); far from it, nothing
          const off = length(p.sub(u.sunUv).mul(vec2(u.aspect, 1)));
          sum.addAssign(select(d.greaterThanEqual(1), exp(off.mul(-6)), float(0)).mul(w));
          w.mulAssign(this.decay);
        });
      });
      // (fading with the pixel's distance from the sun: the whole screen below a sun just out of view washed out)
      const light = vec3(1, 0.86, 0.66).mul(sum.mul(u.strength).mul(exp(span.mul(-falloff))).div(SAMPLES * 0.4)).toVar();
      const attenuation = float(0).toVar();
      if (!touch) If(u.rich.greaterThan(0), () => {
        // A rotating cross gathers only bright rims. TAA integrates the taps into a soft halo.
        const angle = ditherAt(screenCoordinate.xy).mul(6.283185);
        const axis = vec2(angle.cos(), angle.sin()).mul(4);
        for (const d of [axis, vec2(axis.y, axis.x.negate())]) {
          for (const sign of [-1, 1]) {
            const tap = texture(colour, uv.add(d.mul(sign).div(u.depthSize))).level(float(0)).rgb;
            light.addAssign(tap.sub(0.95).max(0).min(4).mul(0.012));
          }
        }
        const z = textureLoad(depth, ivec2(uv.mul(u.depthSize)), int(0)).x;
        const clip = vec4(uv.mul(2).sub(1).mul(vec2(1, -1)), z, 1);
        const ray = u.viewRay.mul(clip);
        If(ray.w.greaterThan(1/48), () => {
          attenuation.assign(contact(depth, u.depthSize, u.depthToW, uv, ray.w.reciprocal(), ditherAt(screenCoordinate.xy)));
        });
        const delta = ray.xyz.div(ray.w.max(0.000001));
        // Shade the space below the surveyed canopy, leaving the top of each crown open.
        If(ray.w.greaterThan(1/240), () => {
          const pos = u.eye.add(delta), canopy = groundNode(pos.xz, 0).x.mul(25.5);
          const under = canopy.sub(pos.y.sub(heightNode(pos.xz)));
          const floor = smoothstep(1, 10, under).mul(smoothstep(90, 240, delta.length()).oneMinus());
          // Skylight filters into the shade from gaps between crowns.
          attenuation.addAssign(floor.mul(0.15));
          light.addAssign(vec3(0.002, 0.0035, 0.005).mul(floor));
        });
        light.addAssign(aerial(delta, u.eye, attenuation));
      });
      return vec4(light, attenuation);
    })();
    this.quad = new THREE.QuadMesh(mat);
    const tex = texture(this.rt.texture);
    this.at = (uv) => {
      const effects = tex.sample(uv);
      return effects.rgb.sub(texture(colour, uv).rgb.mul(effects.a.mul(u.rich)));
    };
  }

  /** After the scene is drawn. */
  render(camera: THREE.Camera, width: number, height: number): void {
    const u = this.u;
    u.rich.value = this.rich ? 1 : 0;
    u.eye.value.copy(camera.position);
    u.viewRay.value.copy(camera.matrixWorld).setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse);
    const projection = camera.projectionMatrixInverse.elements;
    u.depthToW.value.set(projection[11], projection[15]);
    camera.getWorldDirection(this._fwd);
    const facing = this._fwd.dot(this.sunDir);
    const v = this._v.copy(camera.position).addScaledVector(this.sunDir, 1e5).project(camera);
    u.sunUv.value.set(v.x * 0.5 + 0.5, 0.5 - v.y * 0.5);
    // fade out as the sun leaves the screen (and turn off behind the camera)
    const off = Math.max(Math.abs(v.x), Math.abs(v.y));
    u.strength.value = this.enabled && facing > 0 ? cycle.shafts * this.intensity * THREE.MathUtils.smoothstep(1.6 - off, 0, 0.6) : 0;
    u.aspect.value = width / height;
    u.depthSize.value.set(width, height);
    const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1);
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    if (this.rich || u.strength.value > 0) this.quad.render(r);
    else r.clear();
    r.setRenderTarget(null);
  }
}
