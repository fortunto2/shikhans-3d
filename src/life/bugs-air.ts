import { Vector3 } from 'three/webgpu';
import { coverAt, heightAt } from '../valley.ts';
import { bank } from '../river/course.ts';
import type { Parts } from './bugs-parts.ts';
import { only, mode, type Stem, random, strength } from './bugs-flowers.ts';

const { sin, cos, PI } = Math;
const p = new Vector3(), q = new Vector3(), hub = new Vector3(), span = new Vector3();
const a = new Vector3(), b = new Vector3();
function thread(draw:Parts, from:Vector3, to:Vector3, light:number) {
  p.addVectors(from,to).multiplyScalar(.5);
  q.subVectors(to,from);
  draw.body(p,Math.atan2(q.x,q.z),1,-Math.atan2(q.y,Math.hypot(q.x,q.z)));
  draw.oval(0,0,0,.61,.61,510*q.length(),light,0,0,true);
}

export function orbWeb(draw:Parts,stems:Stem[],eye:Vector3,t:number,wind:number,sun:Vector3, forward:Vector3) {
  if(!only('web')) return;
  let nearest = 3, first, second;
  for(const stem of stems) {
    const d = stem.root.distanceToSquared(eye);
    if (stem.lean.y<.56 || d>=nearest || (!mode && random(stem.id+31)>.12)) continue;

    const other = stems.find(x=>x.lean.y>.53 && x.root.distanceToSquared(stem.root)>.12 && x.root.distanceToSquared(stem.root)<.48);
    if(!other) continue;
    stem.point(a,t,wind,.81);
    other.point(b,t,wind,.83);
    hub.addVectors(a,b).multiplyScalar(.5);
    hub.y -= .077;
    const range = hub.distanceTo(eye);
    if(range<.4 || range>2.1 || q.subVectors(hub,eye).normalize().dot(forward)<.81) continue;
    span.subVectors(a,b);
    if(span.lengthSq()<.075 || span.lengthSq()>.88 || Math.abs(span.normalize().dot(q))>.8) continue;
    first = stem;
    second = other;
    nearest = d;
  }
  if(!first || !second) return;
  first.point(a,t,wind,.81);
  second.point(b,t,wind,.83);
  hub.addVectors(a,b).multiplyScalar(.5);
  hub.y -= .077;
  const backlight = Math.max(0,q.subVectors(hub,eye).normalize().dot(sun));
  span.subVectors(b,a).multiplyScalar(.35);
  if(span.lengthSq()<.006 || span.lengthSq()>.14) return;
  const color = backlight>.58?0xfffefa:0xaaa79a;
  const polar = (v:Vector3,i:number,r:number) => {
    const angle = i*PI/6;
    v.copy(hub).addScaledVector(span,r*cos(angle));
    v.y += r*.145*sin(angle);
    return v;
  };
  for(let i=0;i<12;i++) {
    polar(a,i,1);
    thread(draw,hub,a,color);
    if(i===1||i===5||i===7||i===11) {
      (i===1||i===11?second:first).point(b,t,wind,i<6?.89:.48);
      thread(draw,a,b,color);
    }
    for(let j=1;j<=5;j++) {
      const r = .1+(j+i/12)*.15;
      polar(a,i,r);
      polar(b,i+1,r+.008);
      thread(draw,a,b,color);
      if (random(i*31+j)<.42) {
        draw.body(a,0,.76+random(i+j)*.62);
        draw.oval(0,0,0,1.62,1.96,1.62,backlight>.35?0xfffbee:0xd6e4eb,0,0,true);
      }
    }
  }
}

export function swarm(draw:Parts,eye:Vector3,hour:number,t:number,wind:number,sun:Vector3) {
  const glow = hour>=22.5 || hour<2;
  if (!glow && (hour<17 || hour>22)) return;
  if(!only(glow?'firefly':'midge')) return;
  const cx = Math.floor(eye.x/4), cz = Math.floor(eye.z/4);
  for(let i=cx-1;i<=cx+1;i++) for(let j=cz-1;j<=cz+1;j++) {
    const id = Math.imul(i,628391)^j, r = random(id);
    if (!mode && r>(glow?.36:.29)) continue;
    const x = (i+random(id+7))*4, z = (j+random(id+9))*4;
    const cover = coverAt(x,z,0), water = coverAt(x,z,3), river = bank(x,z);
    const shore = water>2 && water<196 || river && Math.abs(river.d)<12;
    const edge = cover>.65 && cover<10;
    if (!edge && !shore || glow && !(edge && (shore || coverAt(x+12,z,3)>2 || coverAt(x-12,z,3)>2))) continue;
    const y = heightAt(x,z), gust = strength(x,z,t)*wind;
    if(gust>.94 && !glow) continue;
    const lit = q.set(x,y+1,z).sub(eye).normalize().dot(sun);
    for(let k=0;k<(glow?2:17);k++) {
      const time = t*(1+random(id+k)*.26)+k*2.4+37*r;
      const w = glow?.76:.17;
      p.set(x+.45*gust+w*(sin(2*time)+.32*sin(11*time)), y+(glow?.69:1.25)+.46*sin(time)+.11*sin(time*6),z+w*cos(3*time));
      const d = p.distanceTo(eye);
      if(d<.3 || d>8) continue;
      const pulse = glow ? Math.pow(Math.max(0,sin(2.4*time)),4):1;
      if(pulse<.05) continue;
      draw.body(p,time,Math.min(1,8-d)*pulse);
      if(glow) {
        draw.oval(0,0,0,9,8,8,0xd0ff72,0,0,true);
        draw.oval(0,0,0,4,4,4,0xffffa1,0,0,true);
      } else draw.oval(0,0,0,1.45,1.7,2.5,lit>.32?0xffefd8:0x382c21,0,0,lit>.32);
    }
  }
}

