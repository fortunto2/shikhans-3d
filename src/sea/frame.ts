import { contactGrid } from './grid.ts';
import { haste,jump } from '../jump.ts';
import { heightAt } from '../valley.ts';
import { crossing } from './herd.ts';
import { winter } from './winter.ts';
import { shoal } from './shoal.ts';
import { garden } from './garden.ts';
import * as T from 'three/webgpu';
import type { FlyControls } from '../controls.ts';
import { ancient, ice, reef, yearNow, tide } from '../years/index.ts';
import { touch } from '../crew.ts';
import { centre,closest } from '../survey.ts';
import { day } from '../sky/hours.ts';
import { streamAt } from '../terrain-stream.ts';
import { uploadYears } from '../ground-map.ts';
import { advanceLand } from '../land-window.ts';
import { mulberry32 } from '../noise.ts';
import { SALT } from '../seed.ts';
import { level,floorAt,shelf } from './bed.ts';
import { board,flooding,pilot } from './pilot.ts';
import { optics } from './light.ts';

type Prepare=(root:T.Object3D)=>Promise<void>;
function world(phone:boolean,prepare?:Prepare){
  const scene=new T.Scene(),o=optics(),ground=contactGrid(phone,floorAt);
  const ceiling=new T.Mesh(new T.SphereGeometry(65000,32,16),
    new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false}));
  ceiling.material.colorNode=o.sky();
  ceiling.name='Surface';ceiling.renderOrder=-10;
  const n=phone?175:450,rng=mulberry32(8317^SALT);
  const dots=new T.InstancedMesh(new T.TetrahedronGeometry(1),new T.MeshBasicNodeMaterial({
    color:0xa8dada,transparent:true,opacity:.43,depthWrite:false
  }),n);
  dots.frustumCulled=false;dots.name='Marine snow';
  const motes=Array.from({length:n},()=>[rng()*12,rng()*12,rng()*12,.004+.013*rng()]);
  const sup=new T.Mesh(new T.SphereGeometry(1,24,10),new T.MeshBasicNodeMaterial({color:0xc8ab79}));
  sup.name='Board';sup.scale.set(.46,.105,1.85);
  scene.add(ceiling,shelf(o,ground),dots,sup);
  let cold:ReturnType<typeof winter>|undefined;
  let swim:ReturnType<typeof shoal>|undefined;
  let grow:ReturnType<typeof garden>|undefined;
  // Give the compiler an isolated, visible tree. A late completion
  // must not reveal the wrong world if the slider has moved again.
  const started=new Set<string>();
  function layer<A>(name:string,make:(s:T.Scene)=>A,activate:(update:A)=>void){
    started.add(name);
    const root=new T.Scene(),update=make(root);
    const finish=()=>{
      for(const m of root.children)m.visible=false;
      scene.add(...root.children);
      activate(update);
    };
    if(!prepare){finish();return;}
    for(const m of root.children)m.visible=true;
    void prepare(root).catch(error=>console.warn('Sea shader preparation failed',name,error)).then(finish);
  }
  function prepareNext(){
    if(yearNow===ice && !started.has('winter')){
      layer('winter',s=>winter(s,o,phone,ground),update=>cold=update);
      return;
    }
    if(yearNow!==reef)return;
    if(!started.has('garden')){
      layer('garden',s=>garden(s,o,phone,ground),update=>grow=update);
      if(prepare)return;
    }
    if(!started.has('shoal'))layer('shoal',s=>shoal(s,o,phone),update=>swim=update);
  }
  const m=new T.Matrix4();
  const near=(v:number)=>v-12*Math.floor(v/12+.5);
  return {scene,update(c:FlyControls,time:number,arrived:boolean){
    const p=c.camera.position,h=level();
    o.state.value.set(h,time,tide,day.value);
    prepareNext();
    if(!cold || tide || yearNow===reef)ground.reset(p);
    cold?.(p,c.yaw,time,arrived);
    grow?.(p);ground.flush();
    swim?.(p,c.yaw,time,arrived);
    ceiling.position.copy(p);
    sup.visible=board.on && h>floorAt(p.x,p.z);
    if(sup.visible){
      sup.position.set(p.x,h+.05*Math.sin(time*1.31),p.z);
      sup.rotation.set(.03*Math.sin(time),c.yaw,.035*Math.cos(1.3*time),'YXZ');
    }
    dots.visible=p.y<h;
    if(dots.visible){
      for(let i=0;i<n;i++){
        const [x,y,z,r]=motes[i],a=near(x-p.x+.26*Math.cos(z+time*.46)),b=near(y-p.y-r*time*5),d=near(z-p.z+time*.07);
        const k=r*Math.max(0,Math.min(1,6-Math.hypot(a,b,d),h-p.y-b));
        dots.setMatrixAt(i,m.makeScale(k,k,k).setPosition(p.x+a,p.y+b,p.z+d));
      }
      dots.instanceMatrix.needsUpdate=true;
    }
  }};
}

// A brief closer view on arrival. The normal binocular control still
// owns the FOV. Limit the opening lens by the horizontal room available
// for 36 m of animals, including their first few paces in portrait.
function firstLook(c:FlyControls){
  const camera=c.camera;
  let aim:ReturnType<typeof crossing>,elapsed=0,pitch=0;
  return (dt:number,cold:boolean,arrived:boolean)=>{
    if(!cold || !c.walkEnabled || haste.on)aim=undefined;
    else if(arrived){
      aim=c.walking?crossing(camera.position):undefined;
      if(aim){
        c.yaw=aim.heading;
        pitch=c.pitch;
        elapsed=0;
      }
    }
    if(!aim)return 1;
    const steering=c.yaw!==aim.heading || c.pitch!==pitch || c.velocity.lengthSq()>.01 || c.zoomTarget!==1;
    if(steering)elapsed=Math.max(elapsed,3.3);
    elapsed+=dt*(steering?4:1);
    if(elapsed>=5.7){aim=undefined;return 1;}
    if(elapsed<3.3){
      // As the quarry fills, the observer can rise by over 100 metres.
      // Aim at a fixed spot on the plain, only until the first input.
      const x=aim.x-Math.sin(aim.heading)*aim.range,z=aim.z-Math.cos(aim.heading)*aim.range;
      c.pitch=pitch=Math.atan2(floorAt(x,z)+1.65-camera.position.y,aim.range);
    }
    const lateral=Math.tan(c.baseFov*Math.PI/360)*camera.aspect*aim.range/22;
    const zoom=Math.max(1,Math.min(3,lateral,aim.range/17));
    return zoom**(1-T.MathUtils.smoothstep(elapsed,3.3,5.7));
  };
}

// A single independent submission. No shadow capture, forest dispatch,
// phase-two passes, room, grass, fauna or temporal history from the valley.
export function pastFrame(c:FlyControls,draw:(s:T.Scene,camera:T.PerspectiveCamera)=>void,prepare?:Prepare,phone=touch,cover:typeof jump=jump){
  const focus=firstLook(c);
  let past:ReturnType<typeof world>|undefined,inside=false,wasSea=false,wasIce=false,covered=false;
  let wet=false,held=0,entered={x:0,z:0};
  let home:{x:number;up:number;z:number;yaw:number;pitch:number;walking:boolean}|undefined;
  // One comes back to where one stood when the water came. Who went elsewhere
  // through the menu since, stays there, on the ground if it is near.
  function ashore(){
    const h=home,p=c.camera.position,at={x:NaN,z:NaN};
    return ()=>{
      if(Math.hypot(p.x-at.x,p.z-at.z)>3)return {x:p.x,z:p.z}; // (gone on under the cover)
      c.leap();
      at.x=h?h.x:p.x;at.z=h?h.z:p.z;
      const y=heightAt(at.x,at.z),walking=h?h.walking:c.walking;
      p.set(at.x,walking?y+c.eye:Math.max(y+c.eye,h?y+h.up:p.y),at.z);
      if(h){c.yaw=h.yaw;c.pitch=h.pitch;}
      c.velocity.set(0,0,0);c.vy=c.lift=0;
      c.walking=walking;
      return at;
    };
  }
  return (dt:number,time:number)=>{
    const p=c.camera.position;
    if(!ancient()){
      if(!inside)return false;
      // The woods of another place, or of the place one left, stream in
      // behind the last picture of the old world.
      if(past && c.walkEnabled && !haste.on && held<40 && (held || wet || Math.hypot(p.x-entered.x,p.z-entered.z)>200)){
        if(!held++)void cover(c.dom as HTMLCanvasElement,ashore());
        draw(past.scene,c.camera);
        return true;
      }
      board.on=false;inside=wasSea=wasIce=covered=wet=false;held=0;home=undefined;
      c.leap();
      return false;
    }
    if(!inside){inside=true;c.leap();entered={x:p.x,z:p.z};}
    past??=world(phone,prepare);
    held=0;
    if(flooding()){
      if(!wet || (haste.on && !covered)){ // (or where a jump of the menu has just put one, before the swimmer is lifted off the bed)
        const s=c.rides?.state,q=s??p;
        home={x:q.x,up:q.y-heightAt(q.x,q.z),z:q.z,yaw:s?.yaw??c.yaw,pitch:c.pitch,walking:c.walking || s?.manner==='bike' || s?.manner==='horse'};
      }
      wet=true;
    }else if(wet){
      wet=false;
      if(c.walkEnabled && !haste.on)void cover(c.dom as HTMLCanvasElement,ashore());
      home=undefined;
    }
    if(!wasSea && yearNow===reef && c.rides?.state && c.rides.state.mode!=='sup')c.rides.leave(false);
    // As on the older page, start near a crown instead of looking into
    // 200 m of blue at the valley spawn. Authored camera views stay put.
    if(!wasSea && yearNow===reef && c.walkEnabled && floorAt(p.x,p.z)<155 && p.y<230 && c.rides?.state?.mode!=='sup'){
      const key=closest(p.z),q=centre(key),x=q.x+(key==='shakhtau'?-300:key==='kushtau'?-78:0),z=q.z+16;
      p.set(x,floorAt(x,z)+3,z);
      c.yaw=0;c.pitch=-.23;c.velocity.set(0,0,0);c.leap();
    }
    wasSea=yearNow===reef;
    // The page places a jump twice, once on each survey. Both moves
    // happen under its cover. Frame the crossing once when it lifts.
    const cold=yearNow===ice && tide===0;
    const arrived=(cold && !wasIce) || (!haste.on && covered);
    const lens=focus(dt,cold,arrived);
    wasIce=cold;covered=haste.on;
    pilot(c,dt);
    streamAt(p.z);advanceLand(p.z);uploadYears?.();
    past.update(c,time,arrived);
    const eye=c.camera,zoom=eye.zoom;
    if(lens<=c.zoom)draw(past.scene,eye);
    else{
      eye.zoom=zoom*lens/c.zoom;eye.updateProjectionMatrix();
      try{draw(past.scene,eye);}
      finally{eye.zoom=zoom;eye.updateProjectionMatrix();}
    }
    return true;
  };
}
