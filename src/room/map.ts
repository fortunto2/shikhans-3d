import type { FlyControls } from '../controls.ts';
import { HILLS, hill, type HillKey } from '../hill.ts';
import { put } from '../menu.ts';
import { course } from '../river/course.ts';
import { T } from '../text.ts';
import { heightAt, reliefVersion } from '../valley.ts';
import { today, type Valley } from './wire.ts';

/** The round land of the map, metres from Toratau: all four hills, a little left of the middle to leave room for their names. North is up. */
export const middle = { x:1100, z:-10400 }, radius = 13400;
const grain = 180, rows = 5;
const keys = Object.keys(HILLS) as HillKey[];

/** From the page's metres (counted from the hill it was opened at) to the map, -1..1 from its middle; what lies outside comes to the rim. */
export function place(x:number, z:number, from:readonly number[] = hill.at) {
  let u = (x+from[0]-middle.x)/radius, v = (z+from[1]-middle.z)/radius;
  const r = Math.hypot(u, v), out = r>.96;
  if (out) { u *= .96/r; v *= .96/r; }
  return { u, v, out };
}

export function map(into:HTMLElement, c:FlyControls, net:Valley, visit:(id:number)=>void) {
  const view = put(into, 'canvas');
  view.setAttribute('role', 'img');
  view.setAttribute('aria-label', T.map);
  const g = view.getContext('2d'), land = document.createElement('canvas');
  land.width = land.height = grain;
  let version = -1, row = grain;

  /** The page's own relief, lit from the north-west: a few rows at a time, or the picture would stop for it. */
  function draw() {
    if (version!==reliefVersion) { version = reliefVersion; row = 0; }
    const to = land.getContext('2d');
    if (!to || row>=grain) return;
    const step = 2*radius/grain, n = Math.min(rows, grain-row), image = to.createImageData(grain, n), d = image.data;
    for (let j = 0; j<n; j++) for (let i = 0; i<grain; i++) {
      const x = middle.x-hill.at[0]+(i+.5)*step-radius, z = middle.z-hill.at[1]+(row+j+.5)*step-radius;
      const h = heightAt(x, z), light = Math.max(-1, Math.min(1, (h-heightAt(x-step, z-step))/22)), k = (j*grain+i)*4;
      const up = Math.max(0, Math.min(1, (h-125)/170)); // (the river's meadows to the tops)
      d[k] = 62+104*up+62*light;
      d[k+1] = 88+62*up+62*light;
      d[k+2] = 58+52*up+54*light;
      d[k+3] = 255;
    }
    to.putImageData(image, 0, row);
    row += n;
  }

  /** What one can press: people first, they are why one looks. */
  function under(e:MouseEvent) {
    const box = view.getBoundingClientRect(), R = box.width/2, near = c.touchMode ? 20 : 12;
    const far = (x:number, z:number, from?:readonly number[]) => {
      const p = place(x, z, from);
      return Math.hypot(R+p.u*R-(e.clientX-box.left), R+p.v*R-(e.clientY-box.top));
    };
    const people = [...net.peers.values()].filter((p) => p.row[9]===today).map((p) => ({ id:p.id, d:far(p.row[1], p.row[2]) }));
    const hills = keys.map((key) => ({ key, d:far(0, 0, HILLS[key].at) }));
    const best = <A extends { d:number }>(all:A[]) => all.filter((a) => a.d<near).sort((a, b) => a.d-b.d)[0] as A | undefined;
    return { person:best(people), hill:best(hills) };
  }
  view.addEventListener('click', (e) => {
    const at = under(e);
    if (at.person) visit(at.person.id);
    else if (at.hill) window.dispatchEvent(new CustomEvent('hill-go', { detail:at.hill.key }));
  });
  view.addEventListener('pointermove', (e) => {
    const at = under(e);
    view.style.cursor = at.person || at.hill ? 'pointer' : '';
  });

  return { step() {
    if (!g || !view.clientWidth) return;
    draw();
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
