import { Vector3 } from 'three/webgpu';
import { bank } from '../river/course.ts';
import { coverAt, heightAt, kindAt } from '../valley.ts';
import type { Parts } from './bugs-parts.ts';
import { mode, only, random, strength } from './bugs-flowers.ts';

const { sin, cos } = Math;
const p = new Vector3();
const ink = 0x171811;
function dragon(draw:Parts, damselfly:boolean, perched:boolean, t:number) {
  const hue = damselfly ? 0x18b9ec : 0xb84019;
  draw.oval(0,0,0,3,3,7,0x225544);
  draw.oval(0,.5,7,4,2.7,2.7,0x3f6850);
  for (let i=0;i<8;i++) draw.oval(0,0,-8-i*4,1.54,1.51,2.36,i%3?hue:ink);
  for (const s of [-1,1]) {
    draw.oval(2.5*s,1,8,2,2,2,ink);
    for(const j of [-1,1]) {
      const a = perched ? .14 : 1.55+j*.26;
      const x = s*16*sin(a), z = j*3-16*cos(a);
      draw.oval(x,3,z,4,.32,17,0xe2faff,-s*a,.13*sin(73*t),true);
      draw.oval(1.75*x,3,z*1.75,.84,.32,1.8,ink,-s*a);
    }
  }
}

function strider(draw:Parts, t:number) {
  draw.oval(0,3,0,1.45,1.6,9,ink);
  for(const s of [-1,1]) for (let j=-1;j<=1;j++) {
    const a = s*(1.37-j*.98+.21*sin(t));
    const l = j===1 ? 5:12;
    draw.oval(l*sin(a),2,l*cos(a),.34,.29,l+.5,ink,a,.12);
    const x = 2*l*sin(a), z = 2*l*cos(a);
    draw.oval(x,0,z,2.5,.22,3.6,0x22332a,a);
    draw.oval(x+.91,.32,z,1.44,.15,2.8,0xeafaff,a,0,true);
  }
}

// A dry meadow should not pay for 25 bank and cover lookups per frame.
const last = new Vector3(Infinity,0,0);
let nearWater = false;
export function waterside(draw:Parts,eye:Vector3,t:number,wind:number,hour:number) {
  if(hour<6 || hour>21 || !(only('dragonfly')||only('damselfly')||only('strider'))) return;
  if (last.distanceToSquared(eye)>1) {
    last.copy(eye);
    nearWater = false;
    for (let i=-1;i<=1 && !nearWater;i++) for (let j=-1;j<=1;j++) {
      const x = eye.x+6*i, z = eye.z+6*j;
      if (coverAt(x,z,3)>1 || kindAt(x,z)===4 || bank(x,z)) {
        nearWater = true;
        break;
      }
    }
  }
  if (!nearWater) return;
  const dense = mode && mode!=='1', cell = dense?1.2:2.8;
  const cx = Math.floor(eye.x/cell), cz = Math.floor(eye.z/cell);
  for (let i=cx-2;i<=cx+2;i++) for(let j=cz-2;j<=cz+2;j++) {
    const id = Math.imul(i,1234567)^j;
    const r = random(id), x = (i+r)*cell, z = (j+random(id+13))*cell;
    if ((eye.x-x)**2+(eye.z-z)**2>36) continue;
    const b = bank(x,z), water = coverAt(x,z,3);
    const still = (!b || b.d>10) && (water>128 || kindAt(x,z)===4);
    const reeds = b && b.d<10 ? Math.abs(b.d)<2 : water>32 && water<150;
    if (!still && !reeds && !(b && b.d<0)) continue;
    const phase = t+43*r;
    const y = b && b.d<0 ? b.level:heightAt(x,z);
    if (still && only('strider') && (dense||r<.63)) {
      for(let k=0;k<3;k++) {
        const u = phase+k*1.94;
        p.set(x+.14*Math.tanh(4*sin(u))+.68*sin(k*4),y,z+.06*cos(u)+.58*cos(k*4));
        const d = p.distanceToSquared(eye);
        if (d>6 || d<.09 || coverAt(p.x,p.z,3)<126) continue;
        p.y = heightAt(p.x,p.z)+.006;
        draw.body(p,u,1.35);
        strider(draw,u*5);
      }
    }
    const damsel = reeds && (mode==='damselfly' || r<.34);
    if (!only(damsel?'damselfly':'dragonfly') || (!dense && !reeds && r>.21)) continue;
    // One slender emergent culm at the damselfly's perch. The landing
    // and tip share the same gust so neither can slip sideways.
    const drift = strength(x,z,t)*wind;
    const move = damsel ? Math.max(0,sin(phase))*Math.max(0,Math.min(1,(.94-drift)*6)) : 1;
    const sway = damsel?.12*drift:0;
    const perch = .62+.37*r;
    if (damsel) {
      p.set(x+sway/2,y+perch/2-.07,z);
      draw.body(p,Math.PI/2);
      draw.oval(0,0,0,1.7,1.7,500*Math.hypot(perch+.14,sway),0x828038,0,-Math.atan2(perch+.14,sway));
      draw.oval(0,perch*210,500*sway+70,4,7,230,0x87913c,0,-1.23);
      draw.oval(0,perch*140,500*sway-100,4,6,247,0x636733,0,1.08);
      draw.oval(0,perch*340,500*sway,3,5,140,0x919044,0,-1.16);
    }
    const dash = Math.tanh(2.3*sin(phase*1.36));
    p.set(x+sway+move*(.73*dash+.24*drift),y+perch+move*.14*sin(4*phase),z+move*.58*cos(phase*1.87));
    if (p.distanceToSquared(eye)>64) continue;
    draw.body(p,Math.atan2(cos(phase*1.36),-sin(phase*1.87)),damsel?.74:1.21,move===0?-.91:0);
    dragon(draw,damsel,move===0,phase);
  }
}

