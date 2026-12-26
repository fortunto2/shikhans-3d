import { Vector3 } from 'three/webgpu';
import type { Parts } from './bugs-parts.ts';
import { type Stem, only, mode } from './bugs-flowers.ts';

const p = new Vector3(), q = new Vector3();
const black = 0x231c16;
function jumper(draw:Parts, open:number) {
  draw.oval(0,0,-4,3.6,3.8,14,0x877834);
  draw.oval(0,0,7,4.1,4.2,7,0x81963e);
  draw.oval(0,1,13,3.5,4.5,4,0xa1af4a);
  for(const s of [-1,1]) {
    draw.oval(3*s,2,14,1.3,1.9,1.3,black);
    draw.oval(4*s,4,20,.26,.24,9,black,s*.27,-.35);
    draw.oval(5*s,2,-4,1.8,2,10,0xb3ae58,-s*.19,.49);
    draw.oval(7*s,0,-11,.65,.65,11,0x734823,s*.18,-.88);
    for (const z of [5,10]) draw.oval(s*4,-3,z,.56,.56,5,0x836634,s*.76,.91);
    if (open>0) draw.oval(s*12*open,2,-7,9*open,.48,15,0xe46129,-s*open);
    draw.oval(s*2,3,-6,1.8,.81,12,0x736e33,-s*open);
  }
}

export function small(draw:Parts, kind:string) {
  const ant = kind==='ant', lady = kind==='ladybird';
  draw.oval(0,0,-1,ant?1.35:3.8,ant?1.3:3.4,ant?2:lady?4:6,lady?0xf63512:ant?0x351c13:0x205448);
  draw.oval(0,0,ant?1.6:3,ant?.86:2.6,ant?.94:2,1.6,black);
  draw.oval(0,0,ant?3.4:5,1.3,1.2,1.4,black);
  for (const s of [-1,1]) {
    draw.oval(1.4*s,0,6,.15,.15,2,black,s*.53);
    for(let j=-1;j<=1;j++) {
      draw.oval((ant?1.6:3)*s,-1.1,1+j*2,.23,.25,2.2,black,s*(1.5-j*.73),.24);
      if(lady) draw.oval((j===0?2.65:1.47)*s,2.4,-1+j*2,.76,.68,.75,black);
    }
  }
  if(!ant) draw.oval(0,3.34,-1,.17,.12,lady?3:4,black);
}

export class Meadow {
  private jumps = new Map<number,{ start: number; landing: Stem }>();
  readonly source = new Vector3();
  update(draw:Parts, stems:Stem[], eye:Vector3, t:number, wind:number, night:boolean) {
    const dense = mode && mode!=='1';
    let distance = 6;
    for (let i=0;i<stems.length;i++) {
      const a = stems[i], d = a.root.distanceTo(eye);
      if (d>5.5 || d<.27) continue;
      const r = a.visitor;
      if (night) {
        if (only('cricket') && d<distance && r<.25) { distance=d; this.source.copy(a.root); }
        continue;
      }
      if (d<1.9 && (dense || r<.21)) {
        const kind = dense?mode:r<.08?'ladybird':r<.16?'ant':'beetle';
        if (kind==='ladybird' || kind==='ant' || kind==='beetle') {
          a.point(p,t,wind,.67+.22*Math.sin(t*(kind==='ant'?1.1:.45)+37*a.seed));
          p.x += .0035;
          draw.body(p,0,1.1,-1.57);
          small(draw,kind);
        }
      }
      if (!only('grasshopper') || (!dense && r>.14)) continue;
      if (d<distance) { distance=d; this.source.copy(a.root); }
      if (d<1.4 && !this.jumps.has(a.id)) {
        const landing = stems.find(b=>a.root.distanceToSquared(b.root)>.64 && a.root.distanceToSquared(b.root)<2.25);
        if (landing) this.jumps.set(a.id,{start:t+.17+.52*r,landing});
      }
      const jump = this.jumps.get(a.id);
      if (!jump) continue;
      const age = t-jump.start;
      if (age>6) { if(d>2) this.jumps.delete(a.id); continue; }
      const b = jump.landing;
      const u = Math.min(1,Math.max(0,age/.64));
      a.point(p,t,wind,.14);
      b.point(q,t,wind,.69);
      const yaw = Math.atan2(q.x-p.x,q.z-p.z);
      p.lerp(q,u);
      p.y += 2.65*u*(1-u);
      draw.body(p,yaw,1.13,u===1?-1.38:u-.5);
      jumper(draw,u===1?0:Math.sin(Math.PI*u));
    }
    if(this.jumps.size>64) this.jumps.clear();
    return distance<6?this.source:undefined;
  }
}

