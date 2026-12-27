import { Batch, ground, type P } from './batch.ts';
import { ways, type Point } from './data.ts';

export interface Span { kind:number; a:Point; b:Point; start:boolean; end:boolean; offset:number; first:number; last:number; terminal:boolean }
export function divide(add:(x:number,z:number,s:Span)=>void) {
  const linked=new Map<string,number>();
  for(const {kind,points} of ways) {
    if(kind>=18 || kind===14 || kind===15) continue;
    let offset=0;
    for(let i=1;i<points.length;i++) {
      const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z;
      const length=Math.hypot(dx,dz);
      if(length<.1) continue;
      const n=kind>=16 ? 1 : Math.ceil(length/40);
      for(let k=0;k<n;k++) {
        const a:Point=[x+dx*k/n,z+dz*k/n],b:Point=[x+dx*(k+1)/n,z+dz*(k+1)/n];
        const start=!linked.has(String(a)),end=!linked.has(String(b));
        const angle=Math.atan2(dz,dx);
        const terminal=k===n-1 && i===points.length-1;
        let first=angle,last=angle;
        if(kind>=16) {
          if(start) linked.set(String(a),angle);
          if(end) linked.set(String(b),angle);
          first=linked.get(String(a))!;
          last=linked.get(String(b))!;
        } else if(k===n-1 && !terminal) {
          last=Math.atan2(points[i+1][1]-b[1],points[i+1][0]-b[0]);
        }
        add((a[0]+b[0])/2,(a[1]+b[1])/2,{kind,a,b,start,end,offset,first,last,terminal});
        offset+=length/n;
      }
    }
  }
  for(const {kind,points:[a]} of ways) if((kind===14||kind===15) && !linked.has(String(a)))
    add(...a,{kind,a,b:a,start:true,end:false,offset:0,first:0,last:0,terminal:true});
}

// Two crossing strips keep narrow members visible from every bearing.
export function beam(b:Batch,p:P,q:P,r:number,color:number) {
  const [x,y,z]=p,[u,v,w]=q;
  b.face(color,[x-r,y,z+r],[u-r,v,w+r],[u+r,v,w-r],[x+r,y,z-r]);
  if(Math.abs(v-y)>Math.hypot(u-x,w-z))
    b.face(color,[x-r,y,z-r],[u-r,v,w-r],[u+r,v,w+r],[x+r,y,z+r]);
  else b.face(color,[x,y-r,z],[u,v-r,w],[u,v+r,w],[x,y+r,z]);
}

function tower(b:Batch,x:number,y:number,near:boolean) {
  const steel=0x484745;
  for(let i=0;i<4;i++) {
    const corner=(k:number,h:number,r:number):P=>[x+((k+1)&2?r:-r),y+h,k&2?r:-r];
    beam(b,corner(i,-.6,2.65),corner(i,25,.48),.115,steel);
    const n=near?9:4;
    for(let j=0;j<n;j++) {
      const at=(k:number,t:number)=>corner(k,t*25/n,2.65-t*2.17/n);
      beam(b,at(i,j),at(i+1,j+1),.058,steel);
      if(near) beam(b,at(i+1,j),at(i,j+1),.042,steel);
    }
  }
  for(const h of [19,24]) {
    b.box(x-.02,y+h,0,.37,.3,10.4,steel);
    for(const z of [-4.8,4.8]) {
      beam(b,[x,y+h+1.7,0],[x,y+h,z],.09,steel);
      b.box(x,y+h-1,z,.21,1,.21,0x1a302e);
    }
  }
}

// y=a cosh((x-x0)/a)+c. Solve x0 from the unequal heights of the two supports.
function wire(b:Batch,length:number,y:number,end:number,sag:number,r:number) {
  const a=length*length/(8*sag),mid=length/2-a*Math.asinh((end-y)/(2*a*Math.sinh(length/(2*a))));
  const c=y-a*Math.cosh(mid/a);
  let p:P=[0,y,0];
  const n=Math.max(5,Math.ceil(length/14));
  for(let j=1;j<=n;j++) {
    const x=j*length/n,q:P=[x,c+a*Math.cosh((x-mid)/a),0];
    beam(b,p,q,r,0x100f0e);
    p=q;
  }
}

// Each support keeps its own crossarm direction through a bend. Transform
// both insulators before solving the catenary along the actual wire span.
function anchor([x,z]:Point,angle:number,d:number):Point {
  return [x-Math.sin(angle)*d,z+Math.cos(angle)*d];
}
function strand(b:Batch,[x,z]:Point,[u,v]:Point,y:number,end:number,sag:number,r:number) {
  const len=Math.hypot(u-x,v-z);
  if(len<.1) return;
  b.frame(x,0,z,Math.atan2(v-z,u-x));
  wire(b,len,y,end,sag,r);
}

export function power(b:Batch,s:Span,lod:number) {
  const [x,z]=s.a,[u,v]=s.b,length=Math.hypot(u-x,v-z);
  const high=s.kind===16 || s.kind===14;
  if(!high && lod>=2) return;
  b.frame(x,0,z,Math.atan2(v-z,u-x));
  const y=ground(x,z),end=ground(u,v);
  function support(i:number,h:number) {
    if(high) tower(b,i,h,lod<2);
    else b.box(i,h-.3,0,.24,8,.24,0x504636);
  }
  if(s.start) support(0,y);
  if(s.end) support(length,end);
  if(!length || lod>=2) return;
  for(const dz of high?[-4.8,4.8]:[0]) for(const h of high?[18,23]:[7.5])
    strand(b,anchor(s.a,s.first,dz),anchor(s.b,s.last,Math.cos(s.first-s.last)<0?-dz:dz),y+h,end+h,Math.min(9,length*.027),.034);
}

export function streetWire(b:Batch,s:Span,z:number) {
  const a=s.first,c=s.last;
  const p=anchor(s.a,a,z),q=anchor(s.b,c,z);
  const y=ground(...p),end=ground(...q);
  function post([x,v]:Point,angle:number,h:number,lamp:boolean) {
    b.frame(x,h,v,angle);
    b.box(0,-.4,0,.19,7.6,.19,0x605647);
    b.box(0,6.78,0,.105,.12,1.68,0x382f27);
    for(const dz of [-.68,.68]) b.box(0,6.86,dz,.11,.19,.11,0x182a28);
    if(lamp) {
      beam(b,[0,5.1,0],[0,5.76,-1.43],.05,0x434241);
      b.box(0,5.64,-1.52,.3,.15,.68,0x2ddd4af);
    }
  }
  post(p,a,y,Math.floor(s.offset/40)%3===0);
  if(s.terminal) post(q,c,end,false);
  const sag=Math.hypot(q[0]-p[0],q[1]-p[1])*.022;
  for(const dz of [-.68,.68])
    strand(b,anchor(p,a,dz),anchor(q,c,Math.cos(a-c)<0?-dz:dz),y+7.03,end+7.03,sag,.018);
}
