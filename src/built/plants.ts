import { Batch, ground, type P } from './batch.ts';
import { places } from './places.ts';
import { pits } from './pitdata.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';
import { coverAt, kindAt } from '../valley.ts';
import { hill } from '../hill.ts';

const leaf=[0x597037,0x465f2a,0x6b8040,0x757f3c];

function shrub(b:Batch,x:number,y:number,z:number,h:number,rand:()=>number) {
  // Slender willow switches. Narrow leaves alternate along the outer
  // twigs, with their pale undersides turned in different directions.
  const tone=.72+.29*rand();
  for(let j=0;j<7;j++) {
    const a=j*2.4+rand(),s=Math.sin(a),c=Math.cos(a),w=h*(.22+rand()*.25);
    const top=h*(.53+.47*rand());
    const stem=(t:number):P=>[x+s*w*t,y+top*t,z+c*w*t];
    b.beam([x,y-.08,z],stem(1),.006*h,0x675238,.001);
    for(let k=0;k<3;k++) {
      const f=k*2.4+a,r=h*(.09+.1*rand()),u=Math.sin(f)*r,v=Math.cos(f)*r;
      const root=stem(.38+.19*k);
      const at=(t:number):P=>[root[0]+t*u,root[1]+t*r,root[2]+t*v];
      b.beam(root,at(1),.003,0x706338,.001);
      for(let n=0;n<7;n++) {
        const [X,Y,Z]=at(.23+.12*n),theta=f+2.4*n;
        const l=.055+.063*rand(),dx=l*Math.cos(theta),dz=l*Math.sin(theta);
        const rise=l*(rand()-.2),twist=(rand()-.5)*.022;
        b.face([X,Y,Z],[X+.48*dx-.105*dz,Y+.5*rise+twist,Z+.48*dz+.105*dx],
          [X+dx,Y+rise,Z+dz],[X+.48*dx+.105*dz,Y+.5*rise-twist,Z+.48*dz-.105*dx],
          leaf[n%4],-1,tone*(.7+.14*k+.28*rand()));
      }
    }
  }
}

export function thicket() {
  const b=new Batch(),rand=mulberry32(SALT^931);
  for(const [name,x,z,,scale] of places) {
    if(/^(shrub|young)/.test(name)) shrub(b,x,ground(x,z),z,scale,rand);
  }
  return b.mesh('Ruin thicket');
}

const earth=ground;
// Follow the fractional wet cover used by the lake shader. Tufts grow
// in lobes across the waterline. Exposed gaps keep the sky reflection.
function sedges(b:Batch,x:number,z:number,r:number,rand:()=>number) {
  for(let i=0;i<9600;i++) {
    const u=x+(rand()-.5)*r*3.5,v=z+(rand()-.5)*r*3;
    const wet=coverAt(u-hill.at[0],v-hill.at[1],3)/255;
    if(wet<.16 || wet>.77) continue;
    const stand=Math.sin(u*.26+Math.sin(v*.54))+.73*Math.cos(v*.33-u*.24);
    const y=earth(u,v),a=rand()*6.28;
    if(wet<.54 && rand()<.68) {
      const s=.75+rand()*1.08;
      const at=(theta:number):P=>{
        const f=s*(1+.19*Math.sin(3*theta+u));
        const X=u+f*Math.cos(theta),Z=v+.6*f*Math.sin(theta);
        return [X,earth(X,Z)-.018,Z];
      };
      const gain=.77+.23*rand();
      for(let k=0;k<4;k++) {
        const t=a+k*Math.PI/2;
        b.face([u,y+.047,v],at(t),at(t+.7854),at(t+Math.PI/2),wet>.35?0x64553e:0x837246,3,gain);
      }
    }
    if(stand<.4-rand()*.37) continue;
    for(let j=0;j<9;j++) {
      const t=a+2.4*j,w=.009+.008*rand();
      const h=(.45+.62*rand())*(1+.31*stand),d=.14+.34*rand();
      b.blade(u,y-.12,v,t,h,d,w,j%4===0?0xb19a5b:0x74823b,.62+.46*rand());
    }
  }
}
export function hollow(i:number) {
  const [x,z,r,depth,kind,density]=pits[i], b=new Batch(),rand=mulberry32(SALT^Math.imul(i+1,372817));
  const pond=kind===3;
  const water=kindAt(x-hill.at[0],z-hill.at[1])===4;
  // Keep the lake and its island. Only the inferred pond on dry ground
  // needs a water sheet. Cap the level below the lowest escape route.
  if(pond && water) sedges(b,x,z,r,rand);
  if(pond && !water) {
    let low=Infinity;
    for(let j=0;j<40;j++) low=Math.min(low,earth(x+r*Math.sin(.15708*j),z+r*Math.cos(.15708*j)));
    const y=Math.min(low-.32,earth(x,z)+1.68);
    for(let j=0;j<48;j++) {
      const edge=(a:number):P=>[x+r*Math.sin(a),y,z+r*Math.cos(a)];
      b.face([x,y,z],edge(j*Math.PI/24),edge((j+.5)*Math.PI/24),edge((j+1)*Math.PI/24),0x425f59);
    }
  }
  // Leave the smaller grass funnels open.
  if(r>8) for(let j=0;j<Math.min(6,Math.ceil(r*density*.66));j++) {
    const a=rand()*6.28,d=r*(.36+rand()*.39),u=x+d*Math.sin(a),v=z+d*Math.cos(a);
    if(kindAt(u-hill.at[0],v-hill.at[1])!==4) shrub(b,u,earth(u,v),v,.52+rand()*.94,rand);
  }
  // Pool tall, dark grass towards the damp floor. Strands of tussocks
  // running down the flanks expose the drier shoulders between them.
  const deep=depth>2 && !pond;
  for(let j=0;j<Math.min(deep?960:750,r*r*(deep?5:4));j++) {
    const a=rand()*6.28,d=r*(pond ? .5+.43*rand():deep ? rand()*(.67+.19*Math.sin(a*5+i)):Math.sqrt(rand())*.95);
    const u=x+d*Math.sin(a),v=z+d*Math.cos(a),y=earth(u,v)-.09;
    if(kindAt(u-hill.at[0],v-hill.at[1])===4) continue;
    for(let k=0;k<5;k++) {
      const f=k*2.4+a,h=.47+.73*rand(),lean=.12+.37*rand();
      const width=.008+.007*rand();
      b.blade(u,y,v,f,h,lean,deep?width*1.33:width,leaf[k%3],(deep ? .45+.42*d/r : .68)+.32*rand());
    }
  }
  return b.mesh('Doline '+i,false);
}
