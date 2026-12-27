import {resident,slot,upload} from './batches.ts';
import * as T from 'three/webgpu';
import {grain,limestone,tilt} from './pigment.ts';
import type {Vec3,Vec4} from '../types.ts';
import {heightNode} from '../ground-map.ts';
import {attribute,cameraPosition,smoothstep,normalWorld,positionLocal,positionWorld,positionGeometry,vec2,vec3} from 'three/tsl';
import {edged,widen} from './edge.ts';
import {sunPath} from '../sky/hours.ts';
import {season} from '../autumn.ts';
import {hill} from '../hill.ts';
import {random} from '../life/habitat.ts';
import {ringCapacity} from '../grass-keep.ts';
import {bank} from '../river/course.ts';
import {revision,tide} from '../years/index.ts';
import {heightAt,reliefVersion} from '../valley.ts';
import {floorAt} from './bed.ts';
import {herd} from './herd.ts';
import {contactGrid} from './grid.ts';
import {tree,tuft,wormwood,litter,spall} from './steppe.ts';
import type {Optics} from './light.ts';

const smooth=T.MathUtils.smoothstep;
function spindrift(scene:T.Scene,phone:boolean,o:Optics){
  const snow=new T.InstancedMesh(new T.SphereGeometry(1,5,3),
    new T.MeshBasicNodeMaterial({color:0xcddbe7,transparent:true,depthWrite:false}),phone?80:235);
  // Feather the grains at both ends. The first metre stays clear even
  // when the eye drops through the plume.
  snow.material.opacityNode=positionGeometry.x.abs().oneMinus().pow(2)
    .mul(positionGeometry.y.abs().oneMinus()).mul(.24);
  snow.name='Spindrift';snow.frustumCulled=false;scene.add(snow);
  // Four immutable random values per mote. Advection and wrapping
  // use the shared clock so motion needs no instance upload.
  const rng=random(76485);
  resident(snow);
  snow.geometry.setAttribute('seed',new T.InstancedBufferAttribute(Float32Array.from({length:4*snow.count},rng),4));
  const seed=attribute<'vec4'>('seed','vec4'),t=o.state.y;
  const wind=vec2(seed.w.mul(1.5).add(3),.51).mul(t);
  const delta=seed.xy.mul(46).sub(cameraPosition.xz).add(wind);
  const q=delta.sub(delta.div(46).add(.5).floor().mul(46)).add(cameraPosition.xz).toVar();
  const lift=t.mul(2).add(seed.y.mul(46)).sin().mul(.26).add(.39).mul(seed.z.mul(seed.z));
  const centre=vec3(q.x,heightNode(q).add(.17).add(lift),q.y);
  const d=centre.sub(cameraPosition).length();
  const r=seed.w.mul(.021).add(.009).mul(smoothstep(1,4,d)).mul(smoothstep(14,23,d).oneMinus());
  snow.material.positionNode=centre.add(positionGeometry.mul(vec3(6,.44,.61)).mul(r));
}

// Pull neighbouring plots toward a common centre by a different
// amount for each group. The plot stays in its two-cell block.
function plot(a:number,b:number,pitch:number,trees:boolean,short:boolean){
  const rng=random(Math.imul(a,754183)^Math.imul(b,821927));
  let x=a+rng(),z=b+rng();
  if(short){
    // Keep a continuous bottom layer even where the seed heads clump.
    x=.46*x+.54*(a+.5);z=.46*z+.54*(b+.5);
  }else if(!trees){
    const i=a&~1,j=b&~1;
    const root=random(Math.imul(i,185213)^Math.imul(j,145679)^23717);
    const pull=.085+.49*root();
    x+=(i+.35+1.3*root()-x)*pull;
    z+=(j+.35+1.3*root()-z)*pull;
  }
  return {rng,X:x*pitch,Z:z*pitch};
}

export function winter(scene:T.Scene,o:Optics,phone:boolean,ground=contactGrid(phone,floorAt)){
  const start=scene.children.length;
  const walk=herd(scene,o,ground.at);
  const material=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const bend=attribute<'float'>('bend','float');
  const gust=positionLocal.x.mul(.67).add(positionLocal.z.mul(.39)).sub(o.state.y.mul(3)).sin();
  material.positionNode=widen().add(vec3(gust.mul(.51).mul(bend),0,0));
  const base=attribute<'vec4'>('color','vec4').rgb;
  material.colorNode=o.lit(normalWorld,base.mul(o.cast()).mul(vec3(1,season.mul(-.12).add(1),season.mul(-.23).add(1))));
  const make=(name:string,g:T.BufferGeometry,n:number)=>{
    const m=new T.InstancedMesh(edged(g,n),material,n);
    m.frustumCulled=false;m.name=name;scene.add(m);return m;
  };
  const radius=phone?11:16,cell=phone?.49:.401;
  const capacity=ringCapacity({k:0,cell,radius,inner:0,nextCell:null,S:1,tiles:1,toGround:null});
  const straw=make('Straw',tuft(),capacity),larch=make('Larch',tree(false),phone?72:168);
  const birch=make('Birch',tree(true),phone?72:168);
  const herb=make('Wormwood',wormwood(),phone?420:1300);
  const low=make('Litter',litter(),phone?3470:4350);
  const wisps=make('Distant straw',tuft(1,true),phone?3850:9500);
  // Use the same snowline and limestone grain across the seam at the foot.
  const rock=new T.MeshBasicNodeMaterial({side:T.DoubleSide});
  const xz=positionWorld.xz.add(vec2(hill.at[0],hill.at[1]));
  const width=positionWorld.dFdx().length().max(positionWorld.dFdy().length()).toVar();
  const g=(grain(xz,width) as Vec4).toVar(),n=tilt(normalWorld,g,o.state.z) as Vec3;
  const colour=limestone(positionWorld,n,xz,g,width) as Vec3;
  rock.colorNode=o.lit(n,colour.mul(attribute<'float'>('tone','float')));
  const chips=new T.InstancedMesh(spall(),rock,phone?1600:4700);
  chips.name='Scree';chips.frustumCulled=false;scene.add(chips);
  // Fill private arrays incrementally. Only publish a complete set,
  // together with the exact terrain and shadows used to place it.
  function staging(m:T.InstancedMesh){
    resident(m);
    const matrix=new Float32Array(m.instanceMatrix.array.length);
    const axis=m.geometry.getAttribute('turn') as T.BufferAttribute|undefined;
    const turn=axis?new T.InstancedBufferAttribute(new Float32Array(axis.array.length),4):undefined;
    return {m,matrix,turn,count:0};
  }
  const plants=[straw,herb,wisps,larch,birch,chips,low].map(staging);
  const [grass,sage,distant,conifer,deciduous,stones,mat]=plants;
  const next=ground.staging();
  spindrift(scene,phone,o);
  const all=scene.children.slice(start);
  const q=new T.Quaternion(),twist=new T.Quaternion(),normal=new T.Vector3(),up=new T.Vector3(0,1,0);
  const matrix=new T.Matrix4(),scale=new T.Vector3();
  const shadow=new T.Vector3(),sun=new T.Vector3();
  let stamp=-1,poseVersion=-1;
  // Sample the survey for suitability once per plot. Only the drawn
  // anchor follows a change of triangle. Retain nearby rows of plots.
  function field(layer:'wood'|'far'|'near'|'litter'){
    const trees=layer==='wood',far=layer==='far',short=layer==='litter';
    const pitch=short?.309:trees?7.7:far?cell*2.07:cell;
    const reach=short?(phone?9.8:11):trees?(phone?125:207):far?(phone?37:51):radius;
    const n=Math.ceil(reach/pitch)+1,side=2*n+1;
    function choose(a:number,b:number){
      const {rng,X,Z}=plot(a,b,pitch,trees,short);
      const x=X-hill.at[0],z=Z-hill.at[1];
      const patch=trees?Math.cos(.72*x+.29*z)+Math.sin(.41*z):
        Math.cos(.47*X+.29*Z+1.41*Math.sin(.291*Z))+Math.sin(.61*Z+.81*Math.sin(.37*X))+.68*Math.cos(.171*X-.113*Z);
      if(trees && rng()>.39+patch*.26)return;
      const tree=trees && rng()<.48?deciduous:conifer;
      const choice=rng(),bunch=smooth(patch,-.94,1.53);
      const chance=short?.967+.033*bunch:.67+.33*bunch;
      const size=short?1+.23*choice:trees?.68+.67*choice:(.81+choice*.55)*(.86+.34*bunch);
      const u=trees?0:rng();
      if(!trees && u>=chance)return;
      const shore=bank(x,z)?.d;
      if(shore!==undefined && shore<1 || trees && (shore===undefined || shore>68))return;
      const y=heightAt(x,z);
      if(!trees && !far && !short && y>155){
        const share=smooth(y,181,223);
        if(rng()<share){
          return {m:stones,x,z,size:.22+1.32*rng()**2.8,threshold:u/chance,angle:rng()*6.28,sine:0,cosine:1,height:1};
        }
      }
      if(y>213)return;
      let threshold=0;
      if(!trees){
        const steep=Math.hypot(heightAt(x+.5,z)-y,heightAt(x,z+.5)-y)*2;
        const keep=chance*(1-smooth(steep,.48,.93))*(1-smooth(y,short?183:167,213));
        if(u>=keep)return;
        threshold=u/keep;
      }
      const m=short?mat:trees?tree:far?distant:rng()<.097+.126*bunch?sage:grass;
      const angle=trees || short?rng()*6.28:rng()*2.34-1.33;
      const height=trees?1:far?(phone?.92:.99)+.11*Math.sin(x+z):.96+.09*Math.sin(x+z);
      return {m,x,z,size,threshold,angle,sine:Math.sin(angle*.5),cosine:Math.cos(angle*.5),height};
    }
    const ids=new Float64Array(side*side).fill(NaN);
    const plots=Array<ReturnType<typeof choose>>(side*side);
    let version=-1,year=-1,ix=Infinity,iz=Infinity;
    const visible:NonNullable<ReturnType<typeof choose>>[]=[];
    return function*(eye:T.Vector3){
      if(version!==reliefVersion || year!==revision){
        ids.fill(NaN);version=reliefVersion;year=revision;ix=Infinity;
      }
      const ox=Math.floor((eye.x+hill.at[0])/pitch),oz=Math.floor((eye.z+hill.at[1])/pitch);
      if(ix!==ox || iz!==oz){
        ix=Infinity;visible.length=0;
        for(let j=-n;j<=n;j++){
          if(j%4===0)yield;
          for(let i=-n;i<=n;i++){
            if(i*i+j*j>(n+1)**2)continue;
            const a=ox+i,b=oz+j,key=a*65536+b;
            const k=((a%side+side)%side)+side*((b%side+side)%side);
            if(ids[k]!==key){ids[k]=key;plots[k]=choose(a,b);}
            const plot=plots[k];if(plot)visible.push(plot);
          }
        }
        ix=ox;iz=oz;
      }
      for(let index=0;index<visible.length;index++){
        if(index%256===0)yield;
        const plot=visible[index];
        const {m,x,z,size,threshold,angle}=plot;
        const d=Math.sqrt((x-eye.x)**2+(z-eye.z)**2);
        if(d>=reach || far && d<=radius*.54)continue;
        const fade=1-smooth(d,(phone && !trees?.69:.8)*reach,reach);
        if(fade<=threshold)continue;
        let s=size*Math.min(fade,(fade-threshold)/(trees?.6:.29));
        if(far)s*=(phone?1.51:1.24)*smooth(d,radius*.54,radius*.91);
        const y=next.at(x,z,m===stones || short?normal:undefined);
        if(!trees)s*=1-smooth(Math.abs(y-eye.y),.7*reach,reach);
        if(s<=0)continue;
        const i=slot(m.matrix,m.count,eye,x,z);
        if(i<0)continue;
        if(i===m.count)m.count++;
        if(trees)next.shadow(x,z,1.18*s,.41);
        else if(m===stones)next.shadow(x,z,.46*s,.63);
        else if(!far && !short && d<12){
          next.shadow(x,z,.34*s,.42);
          const length=s*.29;
          next.shadow(x+shadow.x*length,z+shadow.z*length,.43*s,shadow.y*.39);
          next.shadow(x+shadow.x*length*1.61,z+shadow.z*length*1.61,.36*s,shadow.y*.21);
        }
        if(short){
          q.setFromUnitVectors(up,normal).multiply(twist.setFromAxisAngle(up,angle));
          m.turn!.setXYZW(i,q.x*s,q.y*s,q.z*s,q.w*s);
          matrix.makeRotationFromQuaternion(q).scale(scale.setScalar(s)).setPosition(x,y,z).toArray(m.matrix,16*i);
        }else if(m===stones){
          q.setFromUnitVectors(up,normal).multiply(twist.setFromAxisAngle(up,angle));
          scale.set(s,s*(.9+.46*Math.cos(3*angle+z)),s*(.83+.31*Math.sin(2*angle+x)));
          matrix.makeRotationFromQuaternion(q).scale(scale).setPosition(x,y,z).toArray(m.matrix,16*i);
        }else{
          const {sine,cosine,height}=plot;
          const c=s*(1-2*sine*sine),r=s*2*sine*cosine;
          const h=far?height-.31*smooth(d,18,phone?28:36):height;
          m.turn!.setXYZW(i,0,s*sine,0,s*cosine);
          matrix.set(c,0,r,x,0,s*h,0,y,-r,0,c,z,0,0,0,1).toArray(m.matrix,16*i);
        }
      }
    };
  }
  const near=field('near'),far=field('far'),wood=field('wood'),cover=field('litter');
  const centre=new T.Vector3(),target=new T.Vector3();
  function* build(){
    next.reset(target);
    next.shade.array.fill(0);
    sun.copy(sunPath.value);
    shadow.copy(sun).multiplyScalar(-1/Math.max(.19,.45*sun.y));
    shadow.y=smooth(sun.y,0,.18);
    for(const batch of plants)batch.count=0;
    yield;
    yield* near(target);yield* far(target);yield* wood(target);yield* cover(target);
    for(const route of walk.routes)yield* next.prime(route);
    ground.publish(next);
    centre.copy(target);stamp=ground.version;
    for(const {m,matrix,turn,count} of plants){
      m.count=count;
      if(!count)continue;
      m.instanceMatrix.array.set(matrix.subarray(0,count*16));
      upload(m.instanceMatrix,count);
      if(turn){
        const axis=m.geometry.getAttribute('turn') as T.BufferAttribute;
        axis.array.set(turn.array.subarray(0,count*4));
        upload(axis,count);
      }
    }
  }
  let job:ReturnType<typeof build>|undefined;
  return (eye:T.Vector3,yaw:number,time:number,arrived=false)=>{
    const cold=tide===0;
    for(const m of all)m.visible=cold;
    if(!cold){stamp=-1;job=undefined;return;}
    const urgent=walk.locate(eye,yaw,time,arrived) || stamp!==ground.version || !ground.current() || centre.distanceToSquared(eye)>9;
    if(urgent || !job && (centre.distanceToSquared(eye)>.6**2 || sun.distanceToSquared(sunPath.value)>.0004)){
      target.copy(eye);job=build();
    }
    if(job){
      const end=performance.now()+.56;
      do{
        if(job.next().done){job=undefined;break;}
      }while(urgent || performance.now()<end);
    }
    walk(eye,yaw,time,false,poseVersion!==ground.version);
    poseVersion=ground.version;
    for(const {m} of plants)m.visible=m.count>0;
  };
}
