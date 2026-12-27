import {distance,toward,type Point} from './story.ts';
// A local detour around a hut, a camp structure, or a closed section of the wall.
// The player can still take direct control with the stick at any time.
export class Guide {
  path:Point[]=[];
  destination?:Point;
  blocked=0;
  reset(){this.path.length=0;this.destination=undefined;this.blocked=0}
  steer(p:Point,goal:Point,free:(a:Point)=>boolean,dt:number){
    if(!this.destination||distance(goal,this.destination)>1.35){
      this.reset();this.destination={x:goal.x,z:goal.z};
    }
    this.blocked=Math.max(0,this.blocked-dt);
    while(this.path.length&&distance(p,this.path[0])<.73)this.path.shift();
    let next=this.path[0]??goal;
    if(this.blocked===0&&!clear(p,next,free,this.path.length?1.4:5.25)){
      this.path=detour(p,goal,free);
      this.blocked=this.path.length?.68:1.35;
      next=this.path[0]??goal;
    }
    return toward(p,next);
  }
}
function clear(a:Point,b:Point,free:(p:Point)=>boolean,max=Infinity){
  const d=Math.max(distance(a,b),.001),n=Math.ceil(Math.min(max,d)/.3);
  for(let i=1;i<=n;i++){
    const t=i/n*Math.min(1,max/d);
    if(!free({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t}))return false;
  }
  return true;
}
type Node=Point&{cost:number;score:number;parent?:Node};
function detour(start:Point,goal:Point,free:(p:Point)=>boolean){
  const open:Node[]=[{x:0,z:0,cost:0,score:0}];
  const best=new Map<number,number>([[0,0]]);
  const world=(n:Point)=>({x:start.x+.92*n.x,z:start.z+.92*n.z});
  let here=open[0],near=distance(start,goal);
  for(let count=0;open.length&&count<760;count++){
    let k=0;
    for(let j=1;j<open.length;j++)if(open[j].score<open[k].score)k=j;
    const node=open.splice(k,1)[0],p=world(node);
    const d=distance(p,goal);
    if(d<near){near=d;here=node}
    if(d<1.41||node.cost>2&&clear(p,goal,free,11)){here=node;break}
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      if(!dx&&!dz)continue;
      const x=node.x+dx,z=node.z+dz,key=x*8192+z;
      const cost=node.cost+.92*(dx&&dz?Math.SQRT2:1);
      if(cost>23||cost>=(best.get(key)??Infinity)-.0001)continue;
      const q=world({x,z});
      if(!free(q)||!clear(p,q,free))continue;
      best.set(key,cost);open.push({x,z,cost,score:cost+distance(q,goal)*1.18,parent:node});
    }
  }
  const path:Point[]=[];
  while(here.parent){path.unshift(world(here));here=here.parent}
  const out:Point[]=[];
  let p=start;
  while(path.length){
    let i=path.length-1;
    while(i>0&&!clear(p,path[i],free))i--;
    p=path[i];out.push(p);path.splice(0,i+1);
  }
  return out;
}
