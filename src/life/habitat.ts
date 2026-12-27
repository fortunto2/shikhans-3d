import { SALT } from '../seed.ts';
import { coverAt, heightAt, kindAt, roadDistance } from '../valley.ts';
import { HILL_KEY, hill } from '../hill.ts';
import { bank } from '../river/course.ts';

export const {sin,cos,atan2,hypot,min,max,abs,PI}=Math;
export const clamp=(x:number)=>min(1,max(0,x));
export function random(seed:number){
  let state=seed^SALT;
  return ()=> (state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296;
}
export function actor(kind:string,x:number,z:number,yaw:number,phase:number,size=1) {
  return {kind,x,z,yaw,phase,size,hx:x,hz:z,travel:0,flight:0,wait:0,stare:0,hide:0,drink:false,coat:0,alert:false,
    herd:{on:false,going:false,pace:0,rest:0,clock:0,gap:0}};
}
export type Animal=ReturnType<typeof actor>;

export function dry(x:number,z:number,wood=6) {
  return kindAt(x,z)!==4 && coverAt(x,z,3)<.35 && coverAt(x,z,0)<wood &&
    roadDistance(x,z)>1 && (bank(x,z)?.d??30)>2;
}
function mild(x:number,z:number,limit=.38){
  return hypot(heightAt(x+.5,z)-heightAt(x-.5,z),heightAt(x,z+.5)-heightAt(x,z-.5))<limit;
}

// Cache only the local squares. Their occupants depend on coordinates,
// never camera direction or the order in which the squares were visited.
export function neighbourhood() {
  const cells=new Map<number,Animal[]>();
  let lastX=Infinity,lastZ=Infinity,local:Animal[]=[];
  return (x:number,z:number)=>{
    const u=Math.floor(x/120),v=Math.floor(z/120);
    if(u===lastX && v===lastZ)return local;
    lastX=u;lastZ=v;
    const keys=new Set<number>();
    local=[];
    for(let i=u-1;i<=u+1;i++) for(let j=v-1;j<=v+1;j++){
      const id=i*65536+j;
      keys.add(id);
      if(!cells.has(id)) cells.set(id,populate(i,j,random(Math.imul(id,0x7feb352d))));
      local.push(...cells.get(id)!);
    }
    for(const key of cells.keys()) if(!keys.has(key)) cells.delete(key);
    return local;
  };
}

function populate(i:number,j:number,r:()=>number) {
  const list:Animal[]=[];
  for(let n=0;n<8;n++){
    const x=(i+r())*120,z=(j+r())*120;
    if(!dry(x,z,12)||!mild(x,z)) continue;
    const wood=coverAt(x,z,0);
    if(wood>1 && wood<10) {
      for(let m=0;m<3;m++){
        const a=x+m*3,b=z+m*2*(r()-.5);
        if(dry(a,b,12)&&mild(a,b))list.push(actor('deer',a,b,6*r(),21*r(),.87+.17*r()));
      }
      break;
    }
    if(wood>1 || kindAt(x,z)!==0)continue;
    list.push(actor(r()<.27?'fox':'hare',x,z,r()*6,r()*20,.93+.14*r()));
    break;
  }
  return list;
}

export function residents() {
  const r=random(48297), list:Animal[]=[];
  if(HILL_KEY==='toratau'){
    for(let i=0;i<5;i++){
      const x=[-1417,-1410,-1412,-1409,-1401][i]+2*r();
      const z=[612,602,610,611,595][i]+2*r();
      const a=actor('horse',x,z,[.21,2.6,4.86,5.31,3.7][i]+.55*r(),16*r(),i===3?.69:.93+.09*r());
      a.coat=i%3;
      if(dry(x,z)&&mild(x,z))list.push(a);
    }
    // Sandy western shallows. The lowered muzzle projects about 1.5 m.
    for(let i=0;i<2;i++){
      const z=-169-i*5;
      for(let x=-2566;x<-2550;x+=.25){
        const b=bank(x,z);
        if(b && b.d<1.4 && b.cut<.2){
          const a=actor('horse',x,z,-PI/2,7*r());
          a.coat=i+1;a.drink=true;list.push(a);break;
        }
      }
    }
    for(let i=0;i<5;i++)list.push(actor('duck',-2556+i*1.4,-172+i*r(),.54,5*r()));
    list.push(actor('heron',-2559,-164,5.4,0));
    // Level surveyed pond north of the hill. Keep the swimmers inside
    // the fully wet cells, away from the fractional reed margin.
    for(let i=0;i<5;i++){
      const x=387+2.1*i,z=-1353+4*r();
      if(kindAt(x,z)===4 && coverAt(x,z,3)>240)list.push(actor('duck',x,z,.6,6*r()));
    }
    list.push(actor('heron',406,-1352,1.6,2));
    list.push(actor('fox',-1426+r()*2,608,1.65,5*r()));
    // Short, dry turf on the shoulders of the paths. The tall meadow
    // stands 40–130 cm high and would completely hide a 29 cm lookout.
    for(const [x,z] of [[-401,161],[-45,8],[-7,23],[-369,390],[-554,137]]){
      const dx=roadDistance(x+1,z)-roadDistance(x-1,z);
      const dz=roadDistance(x,z+1)-roadDistance(x,z-1);
      const yaw=atan2(dx,dz)+1.36*(r()-.5);
      if(kindAt(x,z)===0 && coverAt(x,z,0)<1 && coverAt(x,z,3)<.35 && mild(x,z,.26))
        list.push(actor('squirrel',x,z,yaw,12*r()));
    }
  }
  const {spawn}=hill;
  for(let j=0;j<3;j++)list.push(actor('eagle',hill.top.x,hill.top.z,0,2*j+r()));
  list.push(actor('kite',spawn.x,spawn.z,0,r()*6));
  for(let i=0;i<30;i++){
    const x=spawn.x+200*r()-100,z=spawn.z+160*r()-80;
    if(dry(x,z)&&mild(x,z)){
      list.push(actor('wolf',x,z,6*r(),r()*12));break;
    }
  }
  return list;
}

