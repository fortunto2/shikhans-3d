import type { FlyControls } from '../controls.ts';
import { HILLS, hill, type HillKey } from '../hill.ts';
import { put } from '../menu.ts';
import { course } from '../river/course.ts';
import { T } from '../text.ts';
import { heightAt } from '../valley.ts';
import { today, type Valley } from './wire.ts';

/** The round land of the map, metres from Toratau: all four hills, a little left of the middle to leave room for their names. North is up. */
export const middle = { x:1100, z:-10400 }, radius = 13400;
const grain = 180;
const keys = Object.keys(HILLS) as HillKey[];

/** From the page's metres (counted from the hill it was opened at) to the map, -1..1 from its middle; what lies outside comes to the rim. */
export function place(x:number, z:number, from:readonly number[] = hill.at) {
  let u = (x+from[0]-middle.x)/radius, v = (z+from[1]-middle.z)/radius;
  const r = Math.hypot(u, v), out = r>.96;
  if (out) { u *= .96/r; v *= .96/r; }
  return { u, v, out };
}

/** Akbuzat on the map, `since` seconds after a call: rings run out from him at first (he may stand under one's own arrow), then only his
 * white dot stays until he is caught. */
export const ring = (since:number) => since<6 ? { r:4+15*(since/1.1%1), alpha:1-since/1.1%1 } : undefined;

export function map(into:HTMLElement, c:FlyControls, net:Valley) {
  const view = put(into, 'canvas');
  view.setAttribute('role', 'img');
  view.setAttribute('aria-label', T.map);
  const g = view.getContext('2d'), land = document.createElement('canvas');
  land.width = land.height = grain;
  let drawn = false, calls = 0, called = 0;

  /** The page's own relief, lit from the north-west: rough and drawn once, it stands for the place and does not follow its changes. */
  function draw() {
    const to = land.getContext('2d');
    drawn = true;
    if (!to) return;
    const step = 2*radius/grain, image = to.createImageData(grain, grain), d = image.data;
    // Heights with one more row above and one more column to the left: the light compares a point with its north-west neighbour.
    const wide = grain+1, h = new Float32Array(wide*wide);
    for (let j = 0; j<wide; j++) for (let i = 0; i<wide; i++)
      h[j*wide+i] = heightAt(middle.x-hill.at[0]+(i-.5)*step-radius, middle.z-hill.at[1]+(j-.5)*step-radius);
    for (let j = 0; j<grain; j++) for (let i = 0; i<grain; i++) {
      const here = h[(j+1)*wide+i+1], light = Math.max(-1, Math.min(1, (here-h[j*wide+i])/22)), k = (j*grain+i)*4;
      const up = Math.max(0, Math.min(1, (here-125)/170)); // (the river's meadows to the tops)
      d[k] = 62+104*up+62*light;
      d[k+1] = 88+62*up+62*light;
      d[k+2] = 58+52*up+54*light;
      d[k+3] = 255;
    }
    to.putImageData(image, 0, 0);
  }

  return { step() {
    if (!g || !view.clientWidth) return;
    if (!drawn) draw();
    const dense = Math.min(2, devicePixelRatio), size = Math.round(view.clientWidth*dense), R = size/2;
    if (view.width!==size) view.width = view.height = size;
    const spot = (x:number, z:number, from?:readonly number[]) => {
      const p = place(x, z, from);
      return [R+p.u*R, R+p.v*R, p.out] as const;
    };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(land, 0, 0, size, size);
    g.beginPath();
    let on = false;
    for (let i = 0; i<course.length; i += 4) {
      const [x, y, out] = spot(course[i].x, course[i].z);
      if (out) on = false;
      else if (on) g.lineTo(x, y);
      else { g.moveTo(x, y); on = true; }
    }
    g.strokeStyle = '#7fb2cf';
    g.lineWidth = 1.6*dense;
    g.lineJoin = 'round';
    g.stroke();
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `600 ${(view.clientWidth<130 ? 9 : 11)*dense}px Inter, system-ui, sans-serif`;
    for (const key of keys) {
      const [x, y] = spot(0, 0, HILLS[key].at), s = 4*dense;
      g.fillStyle = '#fff5dc';
      g.beginPath();
      g.moveTo(x, y-s); g.lineTo(x+s, y+s*.8); g.lineTo(x-s, y+s*.8);
      g.fill();
      if (view.clientWidth<100) continue; // (a phone lying: no room for names)
      g.strokeStyle = 'rgb(20 24 28 / 80%)';
      g.lineWidth = 3*dense;
      g.strokeText(T.hills[key], x+s*1.8, y);
      g.fillText(T.hills[key], x+s*1.8, y);
    }
    g.lineWidth = 1.5*dense;
    g.strokeStyle = '#14181c';
    for (const p of net.peers.values()) if (p.row[9]===today) {
      const [x, y] = spot(p.row[1], p.row[2]);
      g.beginPath();
      g.arc(x, y, 3.6*dense, 0, 7);
      g.fillStyle = '#ffb84d';
      g.fill();
      g.stroke();
    }
    const loose = c.rides?.loose, horse = loose?.sought;
    if (horse) {
      const now = performance.now()/1000, [x, y] = spot(horse.x, horse.z);
      if (calls!==loose!.calls) { calls = loose!.calls; called = now; }
      const wave = ring(now-called);
      if (wave) {
        g.beginPath();
        g.arc(x, y, wave.r*dense, 0, 7);
        g.lineWidth = 2*dense;
        g.strokeStyle = `rgb(255 255 255 / ${wave.alpha})`;
        g.stroke();
        g.lineWidth = 1.5*dense;
        g.strokeStyle = '#14181c';
      }
      g.beginPath();
      g.arc(x, y, 3.2*dense, 0, 7);
      g.fillStyle = '#fff';
      g.fill();
      g.stroke();
    }
    const p = c.camera.position, [x, y] = spot(p.x, p.z);
    g.translate(x, y);
    g.rotate(-c.yaw);
    g.beginPath();
    g.moveTo(0, -8*dense); g.lineTo(5*dense, 5*dense); g.lineTo(0, 2.4*dense); g.lineTo(-5*dense, 5*dense);
    g.closePath();
    g.fillStyle = '#b9d37a';
    g.fill();
    g.stroke();
  } };
}
