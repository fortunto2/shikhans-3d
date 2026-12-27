import test from 'node:test';
import assert from 'node:assert/strict';
import { colonies, plants, slots, FRUIT } from './colonies.ts';
import { habitats, plantZones } from './plant-zones.ts';

test('every planted species has evidence or an explicit guess in each habitat', () => {
  const names = new Set();
  for (const [zone, row] of Object.entries(colonies)) {
    assert.ok(row.length);
    for (const [name, source] of row.flat()) {
      assert.match(source, /^(P\d+|Plantarium 13321|Y2011|guess)$/, zone + ' ' + name);
      names.add(name);
    }
  }
  assert.deepEqual(names, new Set(plants.map(p => p.name)));
  assert.deepEqual(new Set(slots.flat()), new Set(plants.keys()));
  assert.deepEqual(new Set(colonies.foot.flat().map(([name]) => name)), new Set([
    'Filipendula vulgaris', 'Lathyrus tuberosus', 'Securigera varia', 'Stachys recta',
  ]));
  let index = 0;
  for (const zone of habitats) for (const pair of colonies[zone]) {
    const ids = slots[index++];
    ids.forEach((id, i) => {
      if (id === FRUIT) assert.ok(zone === 'middle' && i % 2 === 1);
      if (zone === 'summit' && i % 2 === 0)
        assert.ok(['Campanula sibirica', 'Galium verum'].includes(plants[id].name));
    });
  }
});

test('packed strip slots reproduce by seed, survive alpha writes and stay inside photo bounds', () => {
  const h = new Uint16Array(641*1681).fill(90*64);
  const k = 840*641+320;
  h.fill(250*64,k-2,k+3);
  h[k-641] = h[k+641] = h[k];
  const atlas = new Uint8Array(1282*2962*4).fill(127);
  const labels = new Uint8Array(h.length);
  plantZones(h, atlas, 0, labels);
  assert.equal(habitats[labels[k]], 'summit');
  const original = atlas.slice();
  plantZones(h, atlas, 0, labels);
  assert.ok(original.every((v,i) => v === atlas[i]));
  const zones = Object.entries(colonies).flatMap(([name,row]) => row.map(() => name));
  for (let j=0; j<1681; j++) for (let i=0; i<641; i++) {
    const o = ((1281+j)*1282+641+i)*4;
    const [r,g,b,a] = [atlas[o],atlas[o+1],atlas[o+2],atlas[o+3]];
    assert.ok(r>=126 && g>=126 && b>=124 && a===127);
    atlas[o+3] = 0;
    assert.equal(zones[(r&1)+2*(g&1)+4*(b&3)], habitats[labels[j*641+i]]);
    if (!i) assert.equal(atlas[o-4],127);
  }
  assert.ok(atlas.subarray(0,1281*1282*4).every(v => v===127));
  plantZones(h, atlas, 1);
  assert.ok(original.some((v,i) => i%4!==3 && v!==atlas[i]));
});
