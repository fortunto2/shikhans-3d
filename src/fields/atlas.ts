import { audit } from '../nanite-lib/startup-audit.ts';
// One read-only buffer shared by the floor and grass compute. The near
// material has no spare samplers. See land/fields.py for the byte layout.
import { StorageBufferAttribute } from 'three/webgpu';
import { If, float, mix, select, smoothstep, storage, uint, uniform, vec2 } from 'three/tsl';
import type { Float, Vec2 } from '../types.ts';
import { grab } from '../grab.ts';
import { SALT } from '../seed.ts';
import { mulberry32 } from '../noise.ts';
import { hill } from '../hill.ts';
import { pits } from '../built/pitdata.ts';

const N = 1024, cuts = N*N + 512*1792/4, fileWords = cuts+256;
// Runtime-only contact layer in the same parcel grid. Only the 8 x 6 km
// harvesting area needs a byte per cell and one position per bale.
const centres = fileWords + 640*480/4;
const cells = new Uint32Array(centres+256);
const buffer = new StorageBufferAttribute(cells, 1);
const map = storage(buffer, 'uint', cells.length).toReadOnly();
/** 1 while the straw rolls lie on the stubble, 0 in the years before the round baler: their shadows go with them. */
export const lying = uniform(1);
// One bit a cell: standing wheat well inside its field. The atlas itself goes back to the system once the GPU holds it
// (free-memory.ts), and a rider still has to feel the wheat after that.
const wheat = new Uint8Array(N*N/8);

// (Node's tests read the rules without a page: nothing to download from)
export const fieldsReady = typeof document === 'undefined' ? Promise.resolve() : grab('./valley/fields.bin').then(async packed => {
  const endFieldsStream = audit?.begin('decode', 'fields stream');
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader(), whole = new Uint8Array(fileWords*4);
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    whole.set(value,offset);
    offset += value.length;
  }
  if (offset !== whole.length) throw new Error('Unexpected field atlas size');
  endFieldsStream?.();
  const endFieldsGrid = audit?.begin('parse', 'fields grid');
  fill(whole);
  endFieldsGrid?.();
}).catch((e: unknown) => {
  // (fields are decoration: without them the plain stays wild meadow, and the page goes on)
  console.warn('No fields:', e);
});

/** Takes the unpacked survey of this visit in. */
export function fill(survey: Uint8Array) {
  const target = new Uint8Array(cells.buffer,0,fileWords*4);
  target.set(survey);
  // Seed 1 is July 2012. On another visit a different subset of the
  // cereal fields has been cut. Keep the field edges fixed in all workers.
  if (SALT) {
    const random = mulberry32(SALT);
    const swap = Uint8Array.from({length:256}, () => random()<.37 ? 1 : 0);
    for (let i=0;i<N*N*4;i+=4) {
      if ((target[i]===1 || target[i]===2) && swap[target[i+1]]) target[i] = 3-target[i];
    }
  }
  ploughRound(target);
  rememberWheat();
  buffer.needsUpdate = true;
}
/** No plough goes into a sinkhole: the field's edge runs round each one deeper than a metre, and the meadow stays inside. */
function ploughRound(target: Uint8Array) {
  for (const [x,z,r,depth] of pits) if (depth>1) {
    const reach = r+50, from = (v: number) => Math.max(0,Math.ceil((v-reach)/12.5+N/2-.5)), to = (v: number) => Math.min(N-1,Math.floor((v+reach)/12.5+N/2-.5));
    for (let j=from(z);j<=to(z);j++) for (let i=from(x);i<=to(x);i++) {
      const away = Math.hypot((i-N/2+.5)*12.5-x,(j-N/2+.5)*12.5-z)-r-1, at = (j*N+i)*4+3;
      if (away<target[at]) target[at] = Math.max(0,away);
    }
  }
}
/** The processor's copy, empty once the start is over. */
export const bytes = () => cells;

function rememberWheat() {
  wheat.fill(0);
  for (let j=0,k=0;j<N;j++) for (let i=0;i<N;i++,k++) {
    const word = plot((i-N/2+.5)*12.5-hill.at[0],(j-N/2+.5)*12.5-hill.at[1]);
    if ((word&255)===1 && word>>>24>=12) wheat[k>>3] |= 1<<(k&7);
  }
}
/** Is this deep in standing wheat? Holds after the atlas is gone. */
export function inWheat(x: number, z: number) {
  const i = Math.floor((x+hill.at[0])/12.5)+N/2, j = Math.floor((z+hill.at[1])/12.5)+N/2;
  return i>=0 && j>=0 && i<N && j<N && (wheat[j*N+i>>3]>>((j*N+i)&7)&1)===1;
}

// The flower list needs only a cheap rejection before its full keep
// pass. Leave wildflowers along the fields' edges and a few in pasture.
export function flowerShare(p: Vec2) {
  const world = p.add(vec2(...hill.at));
  const ij = world.div(12.5).floor().add(N/2).clamp(0,N-1);
  const word = map.element(uint(ij.x.add(ij.y.mul(N)))).toVar();
  const crop = word.bitAnd(255);
  const open = crop.equal(0).or(word.shiftRight(24).lessThan(7))
    .or(world.x.abs().max(world.y.abs()).greaterThanEqual(6400));
  return select(open,float(1),select(crop.equal(5),float(.42),float(.008)));
}

export function fieldAt(p: Vec2) {
  const world = p.add(vec2(...hill.at)).toVar();
  const grid = world.div(12.5).add(N/2-.5).clamp(0,N-1.001).toVar();
  const near = grid.add(.5).floor().toVar();
  const value = map.element(uint(near.x.add(near.y.mul(N)))).toVar();
  const inside = world.x.abs().max(world.y.abs()).lessThan(6400);
  const crop = select(inside, float(value.bitAnd(255)), float(0)).toVar();
  // Several branches read these: made in one of them they would be 0 in the others.
  const parcel = float(value.shiftRight(8).bitAnd(255)).toVar();
  const angle = float(value.shiftRight(16).bitAnd(255)).mul(Math.PI/256).toVar();
  // Only interpolate distance. Leave the hill, meadow and straight
  // interior passes at one read. Pasture has a wider, softer transition.
  const edge = float(value.shiftRight(24)).toVar();
  If(crop.greaterThan(0).and(edge.lessThan(50).or(crop.equal(5))), () => {
    const other = grid.floor().mul(2).add(1).sub(near);
    const t = grid.sub(near).abs();
    const distance = (x: Float, y: Float) => {
      const word = map.element(uint(x.add(y.mul(N)))).toVar();
      return select(word.bitAnd(65280).equal(value.bitAnd(65280)),float(word.shiftRight(24)),float(-6));
    };
    const a = mix(edge,distance(other.x,near.y),t.x);
    const b = mix(distance(near.x,other.y),distance(other.x,other.y),t.x);
    edge.assign(mix(a,b,t.y).max(0));
  });
  // A partially harvested field has a surveyed direction and one
  // combine station. Expose the same crop to blades and ground.
  If(crop.equal(129), () => {
    const across = world.y.mul(angle.cos()).sub(world.x.mul(angle.sin()));
    const along = world.x.mul(angle.cos()).add(world.y.mul(angle.sin()));
    const station = float(map.element(uint(parcel).add(cuts))).sub(10000);
    const swept = across.add(along.mul(.007).sin().mul(2.4)).greaterThan(station);
    const border = edge.lessThan(along.mul(.061).sin().mul(2.3).add(18));
    crop.assign(select(swept.or(border),float(2),float(1)));
  });
  return { world, crop, parcel, angle, edge, contact: contactAt(world,crop,angle) };
}
export type Field = ReturnType<typeof fieldAt>;


/** Read directly on the page, after fieldsReady. Same packed data as the GPU. */
export function plot(x: number, z: number, fullOnly = false) {
  const i = Math.floor((x+hill.at[0])/12.5)+512, j = Math.floor((z+hill.at[1])/12.5)+512;
  if (i<0 || j<0 || i>=N || j>=N) return 0;
  const word = cells[j*N+i];
  if ((word&255)!==129) return word;
  if (fullOnly) return 0; // no bales until the whole field is harvested
  const theta = (word>>16&255)*Math.PI/256, c=Math.cos(theta), s=Math.sin(theta);
  const u=x+hill.at[0], v=z+hill.at[1], along=u*c+v*s;
  const station = cells[cuts+(word>>8&255)]-10000;
  const cut = v*c-u*s+Math.sin(along*.007)*2.4>station || (word>>>24)<18+Math.sin(along*.061)*2.3;
  return ((word&~255)|(cut?2:1))>>>0;
}

/** The shoal map occupies the tail, four 16 m samples per word.
 * Skip the lookup east of the river. Interpolate in the corridor. */
export function shoalMargin(world: Vec2) {
  const uv = world.add(vec2(7680,24000)).div(16).clamp(vec2(0),vec2(510.99,1790.99)).toVar();
  const cell = uv.floor(), f = uv.fract();
  const i = uint(cell.x.add(cell.y.mul(512))).toVar();
  const read = (offset: number) => {
    const k = i.add(offset).toVar();
    const word = map.element(k.shiftRight(2).add(N*N));
    return float(word.shiftRight(k.bitAnd(3).mul(8)).bitAnd(255));
  };
  const margin = float(0).toVar();
  If(world.x.lessThan(-500).and(world.y.lessThan(-11600).or(world.x.lessThan(-2300))).and(world.x.greaterThan(-7680)).and(world.y.lessThan(4660)).and(world.y.greaterThan(-24000)), () => {
    margin.assign(mix(mix(read(0),read(1),f.x),mix(read(512),read(513),f.x),f.y));
  });
  return margin;
}

export function resetRolls() {
  cells.fill(0,fileWords);
  buffer.needsUpdate = true;
}

// Reserve every cell the shadow touches before accepting this roll.
// Two combine runs can otherwise leave intersecting rolls on some seeds.
export function markRoll(x: number, z: number, id: number) {
  const u=x+hill.at[0]+3700, v=z+hill.at[1]+2600;
  const left=Math.floor((u-1.65)/12.5), right=Math.floor((u+1.65)/12.5);
  const top=Math.floor((v-1.65)/12.5), bottom=Math.floor((v+1.65)/12.5);
  if (left<0 || right>=640 || top<0 || bottom>=480) return false;
  const bytes = new Uint8Array(cells.buffer,fileWords*4,640*480);
  for (let j=top;j<=bottom;j++)
    for (let i=left;i<=right;i++) if (bytes[j*640+i]) return false;
  for (let j=top;j<=bottom;j++)
    for (let i=left;i<=right;i++) bytes[j*640+i] = id;
  // Coordinates relative to the harvest extent, at 1/8 metre precision.
  cells[centres+id] = Math.round(u*8) | (Math.round(v*8)<<16);
  return true;
}

function contactAt(world: Vec2, crop: Float, angle: Float) {
  const shade = float(1).toVar();
  If(crop.equal(2), () => {
    const xy = world.add(vec2(3700,2600));
    const ij = xy.div(12.5).floor().clamp(vec2(0),vec2(639,479));
    const i = uint(ij.x.add(ij.y.mul(640))).toVar();
    const word = map.element(i.shiftRight(2).add(fileWords));
    const slot = word.shiftRight(i.bitAnd(3).mul(8)).bitAnd(255).toVar();
    If(slot.greaterThan(0), () => {
      const at = map.element(slot.add(centres)).toVar();
      const delta = xy.sub(vec2(float(at.bitAnd(65535)),float(at.shiftRight(16))).mul(.125));
      const axis = vec2(angle.cos(),angle.sin());
      const side = delta.dot(vec2(axis.y.negate(),axis.x)).abs();
      const outside = delta.dot(axis).abs().sub(.61).max(0);
      shade.assign(mix(1,smoothstep(.21,.96,vec2(side,outside.mul(1.6)).length()).mul(.86).add(.14),lying));
    });
  });
  return shade;
}
