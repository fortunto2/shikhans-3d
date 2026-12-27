import { T } from '../moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { vec3, vec4 } = await import('three/tsl');
const { applyFarFloor } = await import('../ground/floor.ts');

test('distant ground emits the dated haul and modern bench paths within the storage limit', () => {
  const r = new T.WebGPURenderer({canvas:{width:1,height:1,addEventListener(){},style:{}}});
  r.hasFeature = () => false;
  const m = new T.Mesh(new T.PlaneGeometry(), new T.MeshStandardNodeMaterial());
  applyFarFloor(m.material,vec4(0),() => vec3(0));
  const b = r.backend.createNodeBuilder(m,r);
  b.camera = new T.PerspectiveCamera();
  b.scene = new T.Scene();
  b.build();
  const code = b.fragmentShader;
  assert.ok((code.match(/var<storage/g) ?? []).length <= 8);
  assert.equal(code.includes('2000.0, 2600.0'), !process.env.MOVES_PHONE);
  assert.equal(code.includes('0.414, 0.394, 0.35'), !process.env.MOVES_PHONE);
});
