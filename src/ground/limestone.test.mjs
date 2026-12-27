import { T } from '../moves-real.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { Fn, vec3, vec4, float, positionWorld } = await import('three/tsl');
const { layStone } = await import('./stone.ts');
const { closeVars } = await import('./close-stone.ts');

test('near limestone emits a bounded WGSL program with explicit tile gradients', () => {
  const r = new T.WebGPURenderer({canvas:{width:1,height:1,addEventListener(){},style:{}}});
  r.hasFeature = () => false;
  const m = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicNodeMaterial());
  m.material.colorNode = Fn(() => {
    const colour = vec3(0).toVar(), lean = vec3(0).toVar();
    layStone(positionWorld.xz, vec3(0,1,0), float(.7), vec4(0,1,0,0), vec3(.2),
      positionWorld.length(), colour, lean, closeVars());
    return colour.add(lean);
  })();
  const b = r.backend.createNodeBuilder(m,r);
  b.camera = new T.PerspectiveCamera();
  b.scene = new T.Scene();
  b.build();
  assert.match(b.fragmentShader, /textureSampleGrad/);
  assert.match(b.fragmentShader, /0\.17\b/);
  assert.ok((b.fragmentShader.match(/var<storage/g) ?? []).length <= 8);
});
