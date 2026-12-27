import { MathUtils } from 'three/webgpu';
import { sample } from './cost.ts';
import { contact } from './contact.ts';
import { colony, whistle } from './colony.ts';
import { special, secret } from './secrets.ts';
import { bank } from '../river/course.ts';
import { heightAt } from '../valley.ts';
import type { FrameContext } from '../webgpu-frame.ts';
import { load, type Batch } from './render.ts';
import { actor, type Animal, residents, neighbourhood, cos, sin, hypot, min } from './habitat.ts';
import { follow } from './follow.ts';
import { mammal, soar, type Moment } from './motion.ts';
import { localHour } from '../sky/hours.ts';
import { herd } from '../sound/herd.ts';

const params=new URLSearchParams(location.search);
const previews=params.get('life')?.split(',')??[];
// As in the ride harness, another turn gives the paired empty view.
const held=params.has('harness')&&params.has('lifeStill');
const paired=params.has('harness')&&params.has('lifepair');
const distances=params.get('lifeDistance')?.split(',').map(Number)??[];
const cast:Record<string,string>={joke1:'squirrel',joke2:'squirrel',joke3:'fox',joke4:'raft',joke5:'fossil',joke6:'bear'};

export function fauna(c:FrameContext) {
  let preview=previews[0]||null, take=0;
  const profile=params.has('harness')&&params.has('lifecost')?sample():null;
  const call=preview==='0'?()=>{}:whistle(c.music);
  const horses=c.music.valley && herd(c.music.valley);
  const coverage={body:1,shadow:1};
  let shadows:ReturnType<typeof contact>;
  const models = new Map<string,Batch>(), nearby=neighbourhood();
  let started=false, time=0, still=0, lastX=Infinity,lastZ=Infinity,lastY=Infinity;
  let fixed:Animal[]=[], test:Animal[]=[];
  return (delta:number) => {
    if (!c.demo.ready || preview==='0') return;
    if (!started) {
      // Worker startup and scene construction don't belong inside the
      // first live animation frame. Schedule only after the reveal.
      started=true;
      setTimeout(()=>{
        load(c.scene,models,coverage);
        shadows=contact(c.scene,coverage);
        fixed=[...residents(),...special()];
      },0);
    }
    if(!shadows)return;
    const start=profile?performance.now():0;
    const dt=min(delta,.08);
    time+=dt;
    const p=c.camera.position, yaw=c.controls.yaw, ride=c.controls.rides?.state;
    const {x,y,z}=ride??p, mode=ride?.manner??'walk';
    if(paired && yaw>=2*Math.PI){
      shadows.flush();
      for(const m of models.values())m.flush();
      return;
    }
    const moved=hypot(x-lastX,z-lastZ,y-lastY);
    if(moved>.035){
      still=0;lastX=x;lastZ=z;lastY=y;
    }else still+=dt;
    if(preview && (!test.length || moved>4)){
      preview=previews[take%previews.length];
      const distance=distances[take%distances.length]||12;
      take++;
      test=[actor(cast[preview]??preview,x-distance*sin(yaw),z-distance*cos(yaw),yaw+2,preview==='fox'?10:0)];
    }
    const scale=mode==='ufo'?2.2:mode==='glider'?1.65:mode==='bike'||mode==='horse'?.72:1;
    const ctx:Moment={floor:c.stones.standAt,contact:shadows.add,x,y,z,mode,time,dt,hour:localHour.value,still:held?still+12:still,preview,scale};
    const lead=preview?undefined:c.controls.rides?.loose?.leader;
    const eye={x,z,loud:mode==='walk'?1:2.5};
    let herdsman=0;
    function visit(list:Animal[]){
      for(let i=0;i<list.length;i++){
        const a=list[i], k=a.kind, m=models.get(k);
        const led=k==='horse'&&!preview&&!held&&follow(a,herdsman++,lead,eye,dt);
        const d=hypot(a.x-x,a.z-z);
        // (from his back one sees them run below)
        const limit=led?260:k==='raft'?150:k==='fossil'||k==='bear'?80:k==='eagle'||k==='kite'?1100:115;
        coverage.body=preview?1:1-MathUtils.smoothstep(d,.8*limit,limit);
        if(k==='raft'||k==='bear'||k==='fossil'){secret(a,models,ctx,d);continue;}
        if(!m)continue;
        // Retain the foal and at least one drinking adult on the lowest tier.
        if(!preview && (c.auto.tier??0)>=5 && k!=='squirrel'&&k!=='fox' && (k==='horse'?i%2===0:i%2===1))continue;
        if(k==='eagle'||k==='kite'){
          if(preview||(ctx.hour>5&&ctx.hour<22&&d<limit))soar(a,m,ctx);
        }else if(preview || d<limit) {
          if(!preview) {
            const altitude=Math.abs(y-heightAt(a.x,a.z));
            const high=led?240:110;
            if(altitude>=high) continue;
            coverage.body*=1-MathUtils.smoothstep(altitude,.8*high,high);
            if(k==='wolf')coverage.body*=MathUtils.smoothstep(d,60,72);
          }
          coverage.shadow=coverage.body*(1-MathUtils.smoothstep(d,18,24));
          if(k==='squirrel')colony(a,models,ctx,d,call);
          else if(k==='duck'||k==='heron'){
            const h=bank(a.x,a.z)?.level??heightAt(a.x,a.z);
            const glide=k==='duck'&&!preview;
            m.put(a.x+(glide?.63*sin(time*.45+a.phase):0),h+(glide?.012*sin(time*2+a.phase):0),
              a.z+(glide?1.3*cos(time*.45+a.phase):0),glide?time*.45+a.phase-Math.PI/2:a.yaw,
              0,0,1,0,1,.5+.5*sin(time*1.47+a.phase));
          }else {
            mammal(a,m,ctx,d);
            if(k==='horse' && d<34)horses?.visit(a,p,heightAt(a.x,a.z));
          }
        }
      }
    }
    if(preview)visit(test);
    else {visit(fixed);visit(nearby(x,z));}
    horses?.finish(p,dt);
    shadows.flush();
    for (const m of models.values()) m.flush();
    profile?.(start);
  };
}

