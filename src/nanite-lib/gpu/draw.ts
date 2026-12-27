import { patchArgs } from './constants.ts';
import { clusterId, patchShare, PATCH_START } from './sprig-list.ts';
import { patchVertex, PATCH_INDEX } from './sprigs.ts';
// NaniteRenderer methods: the cluster meshes (vertex pulling from the draw lists) and their materials.
import * as THREE from 'three/webgpu';
import {
  Fn, If, positionWorld, storage, instanceIndex, vertexIndex, uint, float, vec2, vec3, vec4, uvec2, select, max, min, varying,
  normalLocal, texture, sin, mix, hash, length, dot, clamp, smoothstep, normalViewGeometry, mrt, cameraProjectionMatrix,
  cameraViewMatrix, positionView, normalView, normalFlat,
} from 'three/tsl';
import { FADE_HI, MAX_TRIS, LIST_CAP, ARGS, minU } from './constants.ts';

/** Added to a bark vertex's texture layer for a type that unfolds (NaniteType.unfold): layers stay under it. */
const UNFOLD = 256;
import type { NaniteRenderer } from './renderer.ts';
import type { Bool, Float, Uint, Vec3 } from '../types.ts';
import type { ClusterVertex, CullSet, View } from './types.ts';
import { setEmissive } from '../three-gaps.ts';
import { FoliageMaterial, leafThin, leafWax, leafSide, sprayNormal } from './foliage.ts';
import { LEAF_GLOW } from './shading.ts';
import { makeLeafAlpha, a2cDither, dither, nearEye, typeId, switchPx, mipBias, unfold, FOLD_FIX } from './shading.ts';

/**
 * The leaf draws' index buffer, shared by every leaf cluster: a cluster's cards are quads from its first vertex
 * (dag/build.ts packs them so), and indexed, the GPU shades the two corners a card's triangles share once: 4 vertex
 * shader runs a card instead of 6.
 */
// (?ids=1: debug 6 writes each pixel's tree and cluster into the wind target, for --probe=visible; compiled in only
// then: a varying more on every tree vertex otherwise)
const IDS = new URLSearchParams(location.search).get('ids') === '1';
const PACK = new URLSearchParams(location.search).get('pack') !== '0'; // (?pack=0: the varyings one by one, as before)

const LEAF_INDEX = new THREE.BufferAttribute(Uint16Array.from({ length: MAX_TRIS * 3 }, (_, i) => {
  const t = Math.floor(i / 3), q = (t >> 1) * 4;
  return q + (t & 1 ? [0, 2, 3] : [0, 1, 2])[i % 3];
}), 1);

export const drawMethods = {
  // ------------------------------------------------------------------ draw
  /**
   * Vertex k (its slot in the cluster's index list) of cluster c of tree inst: curved world position (with the
   * look's motion), normal (the instance's rotation only) and uv. `leaf`: true / false, or a bool node when it's only
   * known per cluster. `prevWorld`: the same with last frame's motion (the motion vectors of temporal anti-aliasing).
   */
  _vertex(this: NaniteRenderer, inst: Uint, c: Uint, k: Uint, leaf: boolean | Bool, vertex?: Uint): ClusterVertex {
    const u = this.u;
    const vi = vertex ?? this.idx.element(this._meta(c).x.add(k)); // (`vertex`: the vertex itself, not slot k)
    const va = this._vtx(vi, 0), vb = this._vtx(vi, 1);
    const a = this._a(inst), b = this._b(inst);
    const type = uint(b.z);
    const ti = this.typeInfo.element(type);
    const s = a.w;
    const rot = (v: Vec3): Vec3 => vec3(v.x.mul(b.x).sub(v.z.mul(b.y)), v.y, v.x.mul(b.y).add(v.z.mul(b.x)));
    const p = rot(va.xyz).mul(s);
    const base = a.xyz.add(p);
    const curve = this.look.curve;
    // the look's motion (the forest's wind), at this and last frame's time
    // Both halves of a folded card share one wind phase, including the
    // close replacement. Align the part with its first quad.
    const quad = vi.sub(this.idx.element(this._meta(c).x)).div(4);
    const stride = this.look.sprigs?.stride;
    const part = (stride && leaf !== false
      ? select(stride.element(type).equal(8), quad.bitAnd(0xfffffffe), quad)
      : quad).add(c.mul(64));
    const motion = this.look.motion?.({ local: va.xyz, height: ti.w, a, b, type, card: leaf, part });
    const half = this.impFrame.element(type).x.mul(0.5);
    return {
      open: this.look.open({ local: va.xyz, height: ti.w, half, a, b, type, card: leaf }),
      world: curve(motion ? base.add(motion(u.time)) : base),
      prevWorld: curve(motion ? base.add(motion(u.prevTime)) : base),
      normal: rot(vb.xyz), uv: vec2(va.w, vb.w), type,
    };
  },

  /** Share of tree inst drawn as geometry (1, or less in the impostor cross-fade band): by its projected height. */
  _geometryShare(this: NaniteRenderer, inst: Uint, view?: View): Float {
    const u = this.u;
    const lodPos = (view ?? this.main).lodPos;
    const a = this._a(inst), b = this._b(inst);
    const ti = this.typeInfo.element(uint(b.z));
    const dCam = length(a.xyz.add(vec3(0, ti.w.mul(0.5).mul(a.w), 0)).sub(lodPos));
    const px = ti.w.mul(a.w).mul(u.projScale).div(max(dCam, 0.1)); // (same as the instance pass)
    const sw = switchPx(u, inst, this.impPxOf.element(uint(b.z)));
    return smoothstep(sw, sw.mul(FADE_HI), px);
  },

  /**
   * Debug colours: 1 = cluster, 2 = DAG level, 3 = tree instance, 4 = tree type (unlit, see TYPE_IDS),
   * 5 = rasterizer (hardware grey-green; the software rasterizer's pixels are orange, see softraster.js).
   */
  _debugColour(this: NaniteRenderer, inst: Uint, c: Uint, type: Uint): Vec3 {
    const u = this.u;
    const level = this._meta(c).z;
    const dbgSeed = select(u.debug.equal(1), c, select(u.debug.equal(2), level.mul(7919).add(3), inst));
    const palette = vec3(hash(dbgSeed), hash(dbgSeed.add(17)), hash(dbgSeed.add(43)));
    const levelRamp = mix(vec3(0.1, 0.9, 0.2), vec3(1.0, 0.15, 0.1), clamp(float(level).div(8), 0, 1));
    return select(u.debug.equal(5), vec3(0.25, 0.4, 0.25), select(u.debug.equal(4), typeId(type), select(u.debug.equal(2), levelRamp, palette)));
  },

  /** `afterPrepass`: the leaves drawn after their depth prepass (prepass.ts), which writes their depth. */
  _buildMesh(this: NaniteRenderer, kind: 0 | 1, view: View, set: CullSet, shadowOnly: boolean, afterPrepass = false, phase?: number): THREE.Mesh {
    const patches = phase !== undefined ? this.look.sprigs : undefined;
    const tone = varying(float(1), 'vBladeTone');
    const u = this.u;
    const textures = this.textures;
    const list = storage(set.listAttr, 'uvec2', LIST_CAP * 2).toReadOnly(); // (bark, then leaves)
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_TRIS * 3 * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(MAX_TRIS * 3 * 3), 3));
    if (kind === 1) geo.setIndex(patches ? PATCH_INDEX : LEAF_INDEX);
    geo.setIndirect(set.ctr.attr, (phase !== undefined ? patchArgs(phase) : set.base + (kind === 0 ? ARGS.bark : ARGS.leaf)) * 4); // (byte offset)

    // Varyings packed in vec4s: each varying is a location of 4 floats, and with clusters of tiny triangles (a zoomed
    // crown: ~10 leaf triangles a pixel) the vertex outputs cost (11 locations, now 7). vA: uv and the wind's offset
    // since last frame (world x, y), vC: the debug colour and the offset's z (the fragment projects its view position
    // with and without it: the wind's motion on screen, for TAA); vB: texture layer, the share drawn as geometry
    // (impostor cross-fade), the look's tint and cardValue (the forest's autumn; solid triangles: solidValue).
    const vA = varying(vec4(0), 'vA'), vB = varying(vec4(0, 1, 1, 0), 'vB'), vC = varying(vec4(0, 0, 0, 1), 'vC');
    const uUv = varying(vec2(0), 'vUv'), uLayer = varying(float(0), 'vLayer'), uTint = varying(float(1), 'vTint');
    const uAutumn = varying(float(0), 'vAutumn'), uFade = varying(float(1), 'vFade');
    const uDebug = varying(vec3(0), 'vDebug');
    // clip positions with this and last frame's wind (same camera): the wind's motion on screen, for TAA
    const vClip = varying(vec4(0, 0, 0, 1), 'vClip'), vPrevClip = varying(vec4(0, 0, 0, 1), 'vPrevClip');
    // (tree and cluster in 11-bit pieces: exact in a half float; the cluster's high piece + 1, so 0 is "no tree")
    const motionOut = this.look.motionOutput; // (the scene's MRT output for them; none: not written)
    const vId = IDS && !shadowOnly && motionOut ? varying(vec4(0), 'vId') : null;

    const position = Fn(() => {
      const batch = patches ? list.element(instanceIndex.add(PATCH_START)) : undefined;
      const entry = list.element(batch ? batch.x : kind === 0 ? instanceIndex : instanceIndex.add(LIST_CAP));
      const inst = entry.x, c = clusterId(entry.y);
      const patch = batch ? patchVertex(this, inst, c, batch.y) : undefined;
      if (patch) tone.assign(select(patch.twig, patch.tone.negate(), patch.tone));
      const m = this._meta(c);
      // (leaves, indexed: vertexIndex is the vertex of the cluster's quads, 2 triangles to 4 vertices)
      const valid = patch ? patch.valid : kind === 0 ? vertexIndex.div(3).lessThan(m.y) : vertexIndex.div(2).lessThan(m.y);
      const vx = patch ? patch : kind === 0
        ? this._vertex(inst, c, minU(vertexIndex, m.y.mul(3).sub(1)), false)
        : this._vertex(inst, c, uint(0), true, this.idx.element(m.x).add(minU(vertexIndex, m.y.mul(2).sub(1))));
      const type = vx.type;
      normalLocal.assign(vx.normal);
      // (bark: + UNFOLD for a scan's types, NaniteType.unfold: packed with the layer, a varying fewer)
      // (and the share of the sky it sees, in the layer's fraction: a varying fewer)
      const layer0 = kind === 0 ? float(textures.barkLayerOf(type)).add(this.unfoldOf.element(type).mul(UNFOLD)) : textures.leafLayerOf(type);
      const layer = shadowOnly ? layer0 : float(layer0).add(vx.open.sub(0.5).mul(0.8));
      let fade: Float = float(1), near: Float = float(1), tint: Float = float(1), value: Float = float(0), debug: Vec3 = vec3(0);
      let back: Vec3 = vec3(0); // (last frame's position minus this one's: the wind's offset)
      if (!shadowOnly) {
        fade = this._geometryShare(inst, view);
        if (kind && this.look.sprigs) fade = fade.sub(patchShare(entry.y));
        near = kind === 1 ? nearEye(vx.world) : near;
        tint = this.look.tint(inst, this._a(inst), this._b(inst));
        value = kind === 0 ? (this.look.solidValue?.(inst, this._b(inst), type) ?? float(0)) : this.look.cardValue(inst, this._b(inst));
        const colour = vec3(0).toVar();
        If(u.debug.greaterThan(0), () => { colour.assign(this._debugColour(inst, c, type)); });
        debug = colour;
        const viewProj = cameraProjectionMatrix.mul(cameraViewMatrix);
        if (motionOut) {
          if (PACK) back = vx.prevWorld.sub(vx.world);
          else {
            vClip.assign(viewProj.mul(vec4(vx.world, 1)));
            vPrevClip.assign(viewProj.mul(vec4(vx.prevWorld, 1)));
          }
        }
        vId?.assign(vec4(float(inst.bitAnd(2047)), float(inst.shiftRight(11)), float(c.bitAnd(2047)), float(c.shiftRight(11).add(1))));
      }
      if (PACK) {
        vA.assign(vec4(vx.uv, back.xy));
        // (a spray shows where the dither is past the share, the leaves where it is under it)
        vB.assign(vec4(layer, patches ? mix(float(1), fade, near) : fade.mul(near), tint, value));
        if (!shadowOnly) vC.assign(vec4(debug, back.z));
      } else {
        uUv.assign(vx.uv);
        uLayer.assign(layer);
        uFade.assign(patches ? mix(float(1), fade, near) : fade.mul(near));
        uTint.assign(tint);
        uAutumn.assign(value);
        if (!shadowOnly) uDebug.assign(debug);
      }
      const visible = kind === 1 && !shadowOnly && !patches && this.look.sprigs ? valid.and(fade.greaterThan(0)) : valid;
      return select(visible, vx.world, vec3(0));
    })();
    const vUv = PACK ? vA.xy : uUv, vLayer = PACK ? vB.x : uLayer, vFade = PACK ? vB.y : uFade;
    const vTint = PACK ? vB.z : uTint, vAutumn = PACK ? vB.w : uAutumn, vDebug = PACK ? vC.xyz : uDebug;

    const leafAlpha = makeLeafAlpha(textures.leaf, vUv);
    // the layer index must be exact: an interpolated 2.9999 truncates to the wrong texture (aspen speckles on pines,
    // shimmering from frame to frame)
    const layerRaw = vLayer.round(), open = clamp(vLayer.sub(layerRaw).div(0.8).add(0.5), 0, 1);
    const unfolds = kind === 0 && FOLD_FIX ? layerRaw.greaterThanEqual(UNFOLD) : null;
    const layerI = kind === 0 ? select(layerRaw.greaterThanEqual(UNFOLD), layerRaw.sub(UNFOLD), layerRaw) : layerRaw;
    let mat;
    if (shadowOnly) {
      // depth-only caster: just the alpha cut-out for leaves
      mat = new THREE.MeshBasicNodeMaterial({ side: kind === 1 ? THREE.DoubleSide : THREE.FrontSide, alphaTest: kind === 1 ? 0.5 : 0 });
      if (kind === 1) mat.colorNode = vec4(1, 1, 1, leafAlpha(texture(textures.leaf, vUv).depth(uint(layerI)).bias(mipBias).a, layerI));
    } else if (kind === 0) {
      mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, alphaTest: 0.5 });
      const { solidTexel, solidNormal } = this.look, texel = texture(textures.bark, vUv).depth(uint(layerI)).bias(mipBias).rgb;
      const col = this.look.solidColour(solidTexel ? solidTexel(texel, vUv, layerI) : texel, vTint, vAutumn);
      const facing: Vec3 = solidNormal ? solidNormal(textures.bark, vUv, layerI, mipBias) : normalView;
      mat.colorNode = vec4(select(u.debug.equal(4), vec3(0), select(u.debug.greaterThan(0), vDebug, col)), select(dither().lessThan(vFade), float(1), float(0)));
      mat.emissiveNode = select(u.debug.equal(4), vDebug, vec3(0));
      mat.aoNode = open;
      if (unfolds) mat.normalNode = select(unfolds, unfold(normalView, normalFlat, positionView.negate()), facing); // (folds of a scan: shading.ts)
      else if (solidNormal) mat.normalNode = facing;
    } else {
      // Lambert: no specular sheen on leaves, and cheaper for the heavy foliage overdraw
      const leaves = new FoliageMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
      leaves.through = leafThin(open);
      leaves.wax = leafWax();
      mat = leaves;
      mat.aoNode = open;
      mat.alphaToCoverage = textures.alphaToCoverage; // with MSAA: smooth cut-outs instead of sparkling leaves
      // The colour's Fn is built first: it samples the texture once and works out the alpha, then the colour only for pixels it
      // keeps; the emissive reads its var, and the shadow's 5 taps are skipped for the rest (a position off the map): a
      // discard doesn't stop the shader. Written plainly, as a select of these, a pixel sampled the leaf 3 times (--probe=wgsl).
      const plainLayer = textures.leaf.userData.slopeLayersExcept;
      const slope = typeof plainLayer === 'number' ? vec2(0).toVar() : undefined;
      const alphaV = float(0).toVar(), colV = vec3(0).toVar();
      mat.colorNode = Fn(() => {
        const layer = layerI.toVar();
        const sample = texture(patches?.blades ?? textures.leaf, vUv).depth(uint(layer)).bias(mipBias);
        const tex = patches ? select(tone.lessThan(0), vec4(.5,.5,.32,1), sample).toVar() : sample.toVar();
        slope?.assign(select(layer.equal(plainLayer), vec2(0), tex.rg.sub(.5).mul(2.44)));
        // (without MSAA, under TAA: alpha to coverage against a moving dither, see a2cDither)
        const coverage = patches ? tex.a : leafAlpha(tex.a, layer);
        const alpha = textures.leafDither ? a2cDither(coverage) : coverage;
        alphaV.assign(select(patches ? dither().greaterThanEqual(vFade) : dither().lessThan(vFade), alpha, float(0)));
        colV.assign(vec3(0));
        If(alphaV.greaterThan(0), () => {
          const colour = this.look.cardColour(patches ? tex.rgb.mul(tone.abs()) : tex.rgb, layer, vTint, vAutumn, open);
          colV.assign(slope ? colour.mul(leafSide()) : colour);
        });
        return vec4(select(u.debug.equal(4), vec3(0), select(u.debug.greaterThan(0), vDebug, colV)), alphaV);
      })();
      mat.receivedShadowPositionNode = select(alphaV.greaterThan(0), positionWorld, vec3(1e7));
      // (the outward crown normal on both faces, and near the eye each spray's own: the default flips it on back faces => black leaves)
      mat.normalNode = sprayNormal(vUv, slope);
      // light passing through leaves
      setEmissive(mat, select(u.debug.equal(4), vDebug, select(u.debug.greaterThan(0), vec3(0), colV.mul(LEAF_GLOW))));
    }
    mat.positionNode = position;
    if (afterPrepass) mat.depthWrite = false;
    if (!shadowOnly && motionOut) {
      // (uv units, y down: what the demo's TAA resolve subtracts from its camera reprojection, src/taa.ts)
      // (packed: both from the interpolated view position, so with no wind they cancel exactly; the pixel's own position,
      // screenUV, differed from an interpolated one by float noise that the TAA's history fetch picked up, ~0.5/255
      // changes on many pixels with no wind at all)
      const clip = cameraProjectionMatrix.mul(vec4(positionView, 1));
      const prevClip = cameraProjectionMatrix.mul(vec4(positionView.add(cameraViewMatrix.mul(vec4(vA.zw, vC.w, 0)).xyz), 1));
      const motion = PACK ? clip.xy.div(clip.w).sub(prevClip.xy.div(prevClip.w)).mul(vec2(0.5, -0.5)) : vClip.xy.div(vClip.w).sub(vPrevClip.xy.div(vPrevClip.w)).mul(vec2(0.5, -0.5));
      mat.mrtNode = mrt({ [motionOut]: vId ? select(u.debug.equal(6), vId.round(), vec4(motion, 0, 1)) : vec4(motion, 0, 1) });
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    if (shadowOnly) {
      mesh.castShadow = true;
      mesh.layers.set(1); // only the shadow camera renders these
    } else {
      mesh.receiveShadow = true;
    }
    mesh.name = `nanite-${kind === 0 ? 'bark' : patches ? 'sprigs' : 'leaves'}-${view.name}`;
    return mesh;
  },
};
