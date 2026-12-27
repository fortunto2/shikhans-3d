// The scene-pixel footprint, before temporal upscaling. Apply only to
// this demo's generated trees, never the library's arbitrary meshes.
import { Vector4 } from 'three/webgpu';
import { float, fwidth, select, smoothstep, uniformArray, vec3, vec4 } from 'three/tsl';
import { NaniteRenderer } from '../nanite-lib/index.ts';
import { profiles } from '../species.ts';
import { VARIANTS } from '../variants.ts';

const width = Number(new URLSearchParams(location.search).get('stempx') ?? 1.14);

// The fourth component holds the height where the leader enters its
// crown. All values in unscaled model metres, shared by both paths.
const stems = uniformArray<'vec4'>(VARIANTS.map(v => {
  const profile = profiles[v.preset];
  if (!profile || v.preset.startsWith('Bush')) return new Vector4(0, 1, 0, 0);
  const [dbh, , start, bend] = profile;
  return new Vector4(dbh, v.height, bend, v.height * Math.min(.84, start + .13));
}), 'vec4');

const base = NaniteRenderer.prototype;
type Stages = Pick<NaniteRenderer, '_vertex' | '_impostorQuad'>;

const stages: Stages = {
  _vertex(this: NaniteRenderer, inst, c, k, leaf, vertex) {
    const v = base._vertex.call(this, inst, c, k, leaf, vertex);
    if (leaf === true) return v;
    // Negative U tags just the bole, including in simplified clusters.
    // Its horizontal normals in species.ts point out from the bent axis.
    const a = this._a(inst), profile = stems.element(v.type);
    const pixel = a.xyz.sub(this.u.camPos).length().div(this.u.projScale.max(1));
    const y = v.world.y.sub(this.look.curve(a.xyz).y).div(a.w.max(.01));
    const h = y.sub(1.3).div(profile.y.sub(1.3).max(1)).clamp();
    const diameter = profile.x.mul(a.w).mul(h.mul(-.79).add(1));
    const extra = pixel.mul(width).sub(diameter).max(0).mul(.5)
      .mul(smoothstep(profile.w, profile.w.add(2), y).oneMinus());
    const mask = v.uv.x.lessThan(0).and(profile.x.greaterThan(0));
    const shift = vec3(v.normal.x, 0, v.normal.z).mul(select(mask, extra, float(0)));
    // The same offset in both positions keeps camera motion out of wind.
    return { ...v, world: v.world.add(shift), prevWorld: v.prevWorld.add(shift) };
  },

  _impostorQuad(this: NaniteRenderer, atlas, list, dirOf, screen) {
    const q = base._impostorQuad.call(this, atlas, list, dirOf, screen);
    if (!screen) return q;
    // Supply missing coverage in the premultiplied side tile. The normal
    // dither, depth prepass and geometry cross-fade all read this sample.
    const sample = q.sample;
    q.sample = lod => {
      const t = sample(lod);
      const profile = stems.element(q.tile);
      const span = atlas.frameW.element(q.tile);
      const y = q.uv.y.oneMinus().mul(span).mul(2);
      const pixel = fwidth(q.uv.x).max(.00001);
      const axis = y.div(profile.y).mul(profile.z).mul(2.18).div(span);
      const d = q.uv.x.sub(.5).sub(axis).abs().div(pixel);
      const line = float(.5 + width * .5).sub(d).clamp();
      const side = smoothstep(.12, .30, q.vDir.y.abs()).oneMinus();
      const reach = smoothstep(profile.w, profile.w.add(.65), y).oneMinus();
      const support = line.mul(side).mul(reach).mul(smoothstep(.04, .10, profile.x))
        .mul(smoothstep(.38, .68, pixel).oneMinus());
      const add = support.sub(t[0].a).max(0);
      t[0] = t[0].add(vec4(vec3(.105, .082, .061), 1).mul(add));
      return t;
    };
    return q;
  },
};

// Same prototype mixin convention as renderer.ts, scoped to NaniteForest.
export function installStemWidth(target: Stages) {
  if (width > 0 && Number.isFinite(width)) Object.assign(target, stages);
}
