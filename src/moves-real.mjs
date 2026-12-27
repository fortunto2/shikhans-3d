import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
const text = (s) => ({ format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(s)}` });
registerHooks({ load: (url, ctx, next) => url.endsWith('?raw') ? text(readFileSync(new URL(url.slice(0, -4)), 'utf8')) : url.endsWith('?url&inline') ? text(`data:;base64,${readFileSync(new URL(url.split('?')[0])).toString('base64')}`) : next(url, ctx) });
globalThis.location = { search: process.env.MOVES_PHONE ? '?touch=1' : '' }; globalThis.matchMedia = () => ({ matches: false }); globalThis.self = globalThis; globalThis.addEventListener = () => {};
const v = await import('./valley.ts');
const f = async (n) => { const b = readFileSync(new URL(`../public/valley/${n}`, import.meta.url)); return v.unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const [strip, hill, cover, road, detail] = await Promise.all(['strip.bin','hill.bin','cover.bin','road.bin','detail.bin'].map(f));
Object.assign(v.WIDE, v.stripGrid(strip)); v.installFine('toratau', hill, detail); v.COVER.d = new Uint8Array(cover); v.ROAD.d = new Uint8Array(road);
const { bank, course, makeCourse, receive } = await import('./river/course.ts');
receive(await f('banks.bin'));
makeCourse(readFileSync(new URL('../public/valley/course.json', import.meta.url)), (x,z) => v.wideAt(v.WIDE,x,z));
const T = await import('three/webgpu');
const {vec4} = await import("three/tsl");
globalThis.fetch = async url => new Response(readFileSync(new URL("../public/"+url,import.meta.url)));
globalThis.createImageBitmap = async () => ({close(){}});
globalThis.Worker = class { postMessage(){} addEventListener(){} };
const dom = { baseURI:import.meta.url, addEventListener(){}, removeEventListener(){}, querySelector:()=>null, getElementById:()=>null };
globalThis.window = globalThis.document = dom;
const { Rides, wet } = await import('./ride/controller.ts');
const { FlyControls } = await import('./controls.ts');
const { Loose } = await import('./ride/akbuzat/loose.ts');
const land = { floor:v.heightAt, road:v.roadDistance, wet, river:course, tops:(x,z)=>v.coverAt(x,z,0),
  water(x,z) { const b = bank(x,z); return b && b.d < -2 ? b.level : NaN; } };
function controls(x,z,yaw) {
  const c = new FlyControls(new T.PerspectiveCamera(65,1.5,.3,1e4),dom);
  Object.assign(c,{ walking:true, yaw, groundAt:land.floor });
  c.camera.position.set(x,land.floor(x,z)+c.eye,z);
  // No page, GPU or village streaming. Keep the actual controller, camera and vehicle factories.
  c.rides = Object.assign(Object.create(Rides.prototype),{ c, cameraY:0, seatY:0, scene:new T.Scene(), land, built:new Map(),
    cover:vec4(0), updateVillage(){} });
  c.rides.loose = new Loose(c.rides);
  return c;
}
export { T, land, controls, bank };
