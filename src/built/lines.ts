import { station } from './station.ts';
import { Batch, ground, type P } from './batch.ts';
import { lifts, pistes, type Line } from './ropeway.ts';

const iron=0x503c33, zinc=0x929390;

function tower(b:Batch,x:number,z:number,y:number,dx:number,dz:number) {
  const point=(u:number,h:number,w=0):P=>[x-dz*u+dx*w,y+h,z+dx*u+dz*w];
  const h=y-ground(x,z);
  b.beam(point(0,-h-1),point(0,-h+.35),.47,0x928977);
  b.beam(point(0,-h+.35),point(0,-h+1.63),.27,0xae482e);
  b.beam(point(0,-h-.6),point(0,0),.22,0x698688,.16);
  b.beam(point(-2.86,0),point(2.86,0),.16,zinc);
  for(const side of [-1,1]) {
    b.beam(point(0,-1.7),point(2.1*side,0),.09,zinc);
    b.beam(point(2.6*side,0,-.9),point(2.6*side,0,.9),.13,iron);
  }
  // Narrow service ladder on the uphill side.
  for(const w of [-.22,.22]) b.beam(point(w,-h+.5,.32),point(w,-.5,.32),.028,zinc);
  for(let y=.7;y<h-.5;y+=.34) b.beam(point(-.22,y-h,.32),point(.22,y-h,.32),.02,zinc);
}

// The haul rope returns around the horizontal wheel at either terminal.
function bullwheel(b:Batch,x:number,z:number,y:number) {
  const point=(a:number):P=>[x+2.6*Math.sin(a),y+.14,z+2.6*Math.cos(a)];
  for(let j=0;j<24;j++) {
    const a=j*Math.PI/12;
    b.beam(point(a),point(a+Math.PI/12),.13,iron);
    if(j%3===0) b.beam([x,y+.14,z],point(a),.076,0xa6502d);
  }
  b.beam([x,y-.3,z],[x,y+.45,z],.32,iron);
}

// The long straight OSM spans have no intermediate posts. Keep every
// surveyed bend and interpolate only the missing supports.
function stringLine(b:Batch,line:Line) {
  const supports:Line=[line[0]];
  for(let i=1;i<line.length;i++) {
    const [a,c]=line[i-1],u=line[i][0]-a,v=line[i][1]-c;
    const n=Math.ceil(Math.hypot(u,v)/75);
    for(let j=1;j<=n;j++) supports.push([a+u*j/n,c+v*j/n]);
  }
  const levels=supports.map(([x,z])=>ground(x,z)+9.3);
  for(let i=1;i<supports.length;i++) {
    const [x,z]=supports[i-1],u=supports[i][0]-x,v=supports[i][1]-z;
    const len=Math.hypot(u,v),sag=1.2;
    let lift=0;
    for(let j=1;j<12;j++) {
      const t=j/12, y=levels[i-1]*(1-t)+levels[i]*t-4*t*(1-t)*sag;
      lift=Math.max(lift,ground(x+t*u,z+t*v)+5-y);
    }
    levels[i-1]+=lift; levels[i]+=lift;
  }
  for(let i=1;i<supports.length;i++) {
    const [x,z]=supports[i-1],[a,c]=supports[i],u=a-x,v=c-z;
    const len=Math.hypot(u,v),dx=u/len,dz=v/len;
    tower(b,x,z,levels[i-1],dx,dz);
    if(i===1) bullwheel(b,x,z,levels[0]);
    if(i===supports.length-1) bullwheel(b,a,c,levels[i]);
    if(i===supports.length-1) tower(b,a,c,levels[i],dx,dz);
    for(const s of [-1,1]) {
      const w=s*2.6;
      const at=(t:number):P=>[x+u*t-w*dz,levels[i-1]*(1-t)+levels[i]*t-4*t*(1-t)*1.2+.14,z+v*t+w*dx];
      const steps=10;
      for(let k=0;k<steps;k++) b.beam(at(k/steps),at((k+1)/steps),.043,0x292725);
    }
  }
}

// Offset the two edges along the bisector at each bend so adjoining
// strips meet without a triangle of tall grass between them.
function run(b:Batch,line:Line,width:number) {
  const edges=line.map(([x,z],j)=>{
    const [a,c]=line[Math.max(j-1,0)],[d,e]=line[Math.min(j+1,line.length-1)];
    const len=Math.hypot(d-a,e-c);
    return [(c-e)/len,(d-a)/len];
  });
  for(let i=1;i<line.length;i++) {
    const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z;
    const n=Math.ceil(Math.hypot(dx,dz)/2.6);
    const at=(j:number,k:number):P=>{
      const t=j/n,w=k*width/3,u=x+dx*t,v=z+dz*t;
      const offset=w*(1+.13*Math.sin(.038*u+.065*v)+.055*Math.cos(.171*u));
      const a=u+offset*((1-t)*edges[i-1][0]+t*edges[i][0]);
      const c=v+offset*((1-t)*edges[i-1][1]+t*edges[i][1]);
      return [a,ground(a,c)+(Math.abs(k)===3?-.04:.053),c];
    };
    for(let j=0;j<n;j++) for(let k=-3;k<3;k++)
      b.face(at(j,k),at(j+1,k),at(j+1,k+1),at(j,k+1),
        Math.abs(k+.5)>2?0x929147:0xaaa855,3,.9+.075*Math.sin(x+j*.31+k*2.4));
  }
}

export function cables() {
  const b=new Batch();
  station(b);
  for(const line of lifts) stringLine(b,line);
  pistes.forEach((line,i)=>run(b,line,i===1?7:12));
  return b.mesh('Kushtau lifts');
}
