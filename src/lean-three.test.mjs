// The lean walk of a node graph: node src/lean-three.test.mjs
import { T } from './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location.href = 'http://x/';
const own = T.Node.prototype._getChildren, walk = T.Node.prototype.getChildren;
const { Fn, If, float, struct, vec3, uniform, select } = await import('three/tsl');
const roots = [
  vec3(uniform(1), float(2).add(uniform(3)), 4).mul(select(uniform(0).greaterThan(1), 2, uniform(5))),
  Fn(([p]) => { const v = p.toVar(); If(v.x.greaterThan(0), () => { v.y.assign(v.z); }).Else(() => { v.assign(vec3(1)); }); return v; })(vec3(uniform(1))),
  struct({ a: 'float', b: 'vec3' }, 'Pair')(uniform(1), vec3(2)),
];
const graph = new Set();
for (const root of roots) root.traverse((n) => graph.add(n));
const before = new Map([...graph].map((n) => [n, { list: n._getChildren(), kids: [...walk.call(n)] }]));
await import('./lean-three.ts');

test('every node names the same children in the same order as before', () => {
  assert.ok(graph.size > 25, `${graph.size} nodes`);
  assert.notEqual(T.Node.prototype._getChildren, own);
  let children = 0;
  for (const [node, { list, kids }] of before) {
    const now = node._getChildren();
    assert.deepEqual(now.map((c) => [c.property, c.index]), list.map((c) => [c.property, c.index]), node.type);
    assert.ok(now.every((c, i) => c.childNode === list[i].childNode), node.type);
    const lean = [...node.getChildren()];
    assert.ok(lean.length === kids.length && lean.every((c, i) => c === kids[i]), node.type);
    children += kids.length;
  }
  assert.ok(children > 25, `${children} children`);
});
