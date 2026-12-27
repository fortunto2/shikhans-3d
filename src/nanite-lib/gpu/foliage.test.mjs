import assert from 'node:assert/strict';
// Evaluate the shader expression with scalar inputs.
globalThis.location ??= { search: '' };
const { leafDivisor } = await import('./foliage.ts');
class Scalar extends Number {
  sub(x) { return new Scalar(this - x); }
  add(x) { return new Scalar(+this + x); }
  mul(x) { return new Scalar(this * x); }
  max(x) { return new Scalar(Math.max(this, x)); }
  clamp(a, b) { return new Scalar(Math.min(b, Math.max(a, this))); }
}
const lit = (g, t) => g / leafDivisor(new Scalar(g), new Scalar(t));
for (const t of [0, .45, .75]) assert.equal(lit(.5, t), .5);
assert.equal(lit(.16, 1.35), .16);
assert.ok(Math.abs(lit(.41, 1.35) - .41 / 1.375) < 1e-6);
assert.ok(lit(.41, 1.35) - lit(.31, 1.35) > .04);
assert.ok(lit(.9, 1.35) > lit(.41, 1.35));
