import assert from 'node:assert/strict';
import { leafBounce, manual, setHour } from './hours.ts';

setHour(1);
assert.equal(leafBounce(), 0);
setHour(3);
assert.ok(leafBounce() > 0 && leafBounce() < 0.03);
for (const hour of [4, 5, 12, 21, 22, 23]) {
  setHour(hour);
  assert.equal(leafBounce(), 0.03);
}
setHour(1);
manual(0, 180);
assert.equal(leafBounce(), 0.03);
