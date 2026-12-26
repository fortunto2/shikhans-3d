import { addCost, probe } from './bugs-perf.ts';
import { orbWeb, swarm } from './bugs-air.ts';
import { waterside } from './bugs-water.ts';
import { RockLife } from './bugs-rocks.ts';
import { Meadow } from './bugs-meadow.ts';
import { insectSounds } from './bugs-sound.ts';
import { Butterflies, type Species } from './bugs-wings.ts';
import { kindAt } from '../valley.ts';
import { HILL_KEY } from '../hill.ts';
import { pressed } from './bugs-nod.ts';
import { Vector3 } from 'three/webgpu';
import type { FrameContext } from '../webgpu-frame.ts';
import { localHour } from '../sky/hours.ts';
import { Flowers, mode, only, visit, random } from './bugs-flowers.ts';
import { Parts } from './bugs-parts.ts';

const { sin, cos, PI } = Math;
const p = new Vector3(), q = new Vector3(), forward = new Vector3();

function bee(draw: Parts, big: boolean, flying: boolean, detail: boolean, time: number) {
  const black = 0x261915, gold = big ? 0xffbf3c : 0xf2a239;
  draw.oval(0,0,-4,3.4,3.3,5.3,black);
  draw.oval(0,0,2,3.6,3.7,3.9,big ? gold : 0x986138);
  draw.oval(0,-.7,6,2.7,2.6,2.5,black);
  draw.oval(0,0,-4,3.55,3.45,1.35,gold);
  draw.oval(0,0,-7.5,2.7,2.6,1.95,big ? 0xf3e6cd : gold);
  if (!big) {
    draw.oval(0,0,-1.6,3.24,3.16,.88,gold);
    draw.oval(0,0,-6,3.27,3.14,.82,gold);
  }
  if (detail) {
    // A broken silhouette along the pile of the thorax.
    for (let i=0; i<13; i++) {
      const a = i*2.4;
      draw.oval(3.38*cos(a),3.42*sin(a),1.8+1.7*sin(i*7),.53,.52,1.2,i%3?gold:0x60442a,a);
    }
    for (const side of [-1,1]) {
      draw.oval(side*2,-.1,7,1.1,1.6,1.2,0x130f0b);
      for (let j=-1;j<=1;j++) draw.oval(side*2.6,-3,1+j*4,.43,.45,3,black,side*.6,j*.7);
      draw.oval(side*1.65,1,9,.19,.21,2.1,black,side*.34,-.64);
      draw.oval(side*3.2,-3.6,-2.3,.91,1.15,1.2,0xffa311);
      // Integrate the stroke to a translucent disc. Only its glint oscillates.
      const glint = .83+.17*sin(2*PI*200*time);
      draw.oval(side*(flying?7:1.7),3.4,flying?1:-3,flying?5:1.9,flying?1.25:.35,
        6.8*glint,0xfff7d8,side*(flying?1.5:-.2),0,true);
    }
  }
}

export function createBugs(c: FrameContext) {
  // Harness A/B: two extra turns show the same camera without insect draws.
  const pair = new URLSearchParams(location.search).get('bugspair')==='1';
  if (mode === '0') return () => {};
  const rocks = new RockLife();
  let heavy = 0;
  const meadow = new Meadow(), sound = insectSounds(c.music), buzz = new Vector3();
  const wings = new Butterflies(c.scene);
  const flowers = new Flowers(), draw = new Parts(c.scene);
  return (t: number, altitude: number) => {
    const start = probe ? performance.now() : 0;
    draw.begin();
    wings.begin();
    pressed.value.z = 0;
    let nearest = 3, passing = 1.5, chirp: Vector3 | undefined;
    const cheap = (c.auto.tier ?? 0)>=5;
    const eye = c.camera.position, wind = c.forest.u.wind.value, hour = localHour.value;
    if ((!pair || c.controls.yaw < 2*PI) && altitude < 8 && c.grass.group.visible && (!cheap || hour>=7 && hour<21)) {
      c.camera.getWorldDirection(forward);
      void flowers.sample(c.renderer,c.grass,eye,t,c.controls.yaw);
      if (hour>=8 && hour<20 && only('bee')) {
        let target = 0;
        for (const route of flowers.bees) {
          const { yaw, flying, a, load } = visit(route,p,q,t,wind);
          const d = p.distanceTo(eye);
          if (d>6 || d<.26) continue;
          if (!cheap && flying && d<passing) {
            passing = d;
            buzz.copy(p);
          }
          if (q.subVectors(p,eye).dot(forward)<-.03) continue;
          if (route.big && load>0 && d<nearest) {
            target = a.id;
            nearest = d;
          }
          if (route.big && load>0 && heavy===a.id) {
            const depth = .012*load;
            pressed.value.set(a.root.x,a.root.z,depth);
            p.y -= depth;
          }
          draw.body(p,yaw,route.big?1.38:1,flying?-.15:.22);
          bee(draw,route.big,flying,d<1.55,t+route.phase);
        }
        heavy = target;
      }
      if (hour>=7 && hour<21 && only('butterfly')) {
        for (const route of flowers.flies) {
          const {yaw,flying} = visit(route,p,q,t,wind,true);
          const d = p.distanceTo(eye);
          if (d>7.8 || d<.26 || q.subVectors(p,eye).dot(forward)<-.16) continue;
          const r = random(route.stops[0].id+26);
          const root = route.stops[0].root;
          const rock = HILL_KEY==='toratau' && [1,2].includes(kindAt(root.x,root.z));
          const kind: Species = rock && r<.44 ? 'apollo' :
            r<.49?'blue':r<.76?'white':r<.96?'fritillary':'swallowtail';
          wings.show(draw,kind,p,yaw,t+31*route.phase,flying);
          if (kind==='blue' && d<5) {
            // Companions take the same route with staggered departures.
            for (let j=1;j<=2;j++) {
              const mate = visit(route,p,q,t,wind,true,j);
              if (p.distanceToSquared(eye)>.09) wings.show(draw,kind,p,mate.yaw,t+route.phase+j,mate.flying);
            }
          }
        }
      }
      if (!cheap) {
        if (hour>=4 && hour<8) orbWeb(draw,flowers.stems,eye,t,wind,c.lighting.sunDir,forward);
        swarm(draw,eye,hour,t,wind,c.lighting.sunDir);
        waterside(draw,eye,t,wind,hour);
        const night = hour<6 || hour>=21;
        chirp = meadow.update(draw,flowers.stems,eye,t,wind,night);
        if (!night && altitude<2) rocks.show(draw,c.stones,eye,t);
      }
    }
    sound(c.camera,passing<1.5?buzz:undefined,chirp,hour<6 || hour>=21);
    wings.end();
    draw.end();
    if (probe && c.controls.yaw<2*PI) addCost(start,true);
  };
}

