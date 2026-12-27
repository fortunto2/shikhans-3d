import * as T from 'three/webgpu';
import {fineWeight,heightAt,reliefVersion} from '../valley.ts';
import {revision,tide} from '../years/index.ts';

const cells=(phone:boolean)=>phone?144:224;
// Number of steps per half-axis at spacings of .125, .25, .5, 1 m,
// doubling thereafter. A final outer cell closes the distant horizon.
const water=[[20,24,50,7],[0,16,38,8]];
const snow=[[0,6,8,10,18,43,4,4,7,5,2,2],[0,4,6,6,12,26,3,3,4,3]];

function spacing(count:number,bands:number[],transition:number){
  const steps=new Float32Array(count),start=steps.slice(),end=steps.slice();
  let distance=0;
  let index=0;
  for(let k=0;index<count;k++){
    const length=bands[k]??1,step=.125*2**k;
    distance+=step*length;
    for(let i=0;i<length;i++){
      start[index]=distance-Math.min(transition,length)*step;
      end[index]=distance-step;
      steps[index++]=step;
    }
  }
  return {steps,start,end};
}

// Each spacing is a multiple of the previous one. At each seam
// advance to the first *strictly* greater multiple. This leaves the
// interior anchored even when the eye crosses into the next cell.
type Bands=ReturnType<typeof spacing>;
// Before spacing doubles, collapse the odd row toward the surviving
// row, leaving at least 1/64 m between neighbours.
function collapse(x:number,c:number,k:number,bands:Bands,step:number){
  if(!(x/step & 1))return x;
  return x-(step-.015625)*T.MathUtils.smoothstep(x-c,bands.start[k],bands.end[k]);
}
function fillAxis(axis:Float32Array,centre:number,wet:Bands,dry:Bands){
  const mid=(axis.length-1)/2;
  axis[mid]=centre;
  for(const sign of [-1,1]){
    let a=sign*centre,b=a;
    for(let i=1;i<mid;i++){
      const k=i-1,w=wet.steps[k],d=dry.steps[k];
      a=(Math.floor(a/w)+1)*w;b=(Math.floor(b/d)+1)*d;
      const winter=d<=2 ? collapse(b,sign*centre,k,dry,d) : b;
      const reef=w<=1 ? collapse(a,sign*centre,k,wet,w) : a;
      axis[mid+sign*i]=sign*(tide*reef+(1-tide)*winter);
    }
    axis[mid+sign*mid]=centre+sign*6601;
  }
}

const f=Math.fround;
// Send the heights of occupied vertices to the bed. This avoids even
// small differences between the filtered survey on GPU and CPU relief.
// The unoccupied vertices still use the terrain textures in the shader.
function table(phone:boolean,floor:typeof heightAt){
  const n=cells(phone),side=n+1;
  const wet=spacing(n/2-1,water[+phone],8),dry=spacing(n/2-1,snow[+phone],12);
  const sites=new Float32Array(3*side*side);
  const shade=new T.BufferAttribute(new Float32Array(side*side),1);
  const xs=new Float32Array(side),zs=new Float32Array(side);
  // Retain one frame of occupied heights. Indices for unchanged world
  // rows/columns are a sorted join, independent of the direction of travel.
  const prior=new Float32Array(side*side);
  const xIndex=new Int16Array(side),zIndex=new Int16Array(side);
  function match(axis:Float32Array,map:Int16Array,offset:number,stride:number){
    let a=0;
    for(let i=0;i<=n;i++){
      while(a<n && sites[offset+stride*a]<axis[i])a++;
      map[i]=sites[offset+stride*a]===axis[i]?a:-1;
    }
  }
  let reuse=false;
  // Roots near the eye dominate lookups. Start at the column that
  // spans the beginning of this quarter metre and walk to the exact cell.
  const span=256;
  const columns=new Uint8Array(2*span),rows=columns.slice();
  function buckets(axis:Float32Array,origin:number,index:Uint8Array){
    let i=0;
    for(let j=0;j<index.length;j++){
      const x=origin+(j-span)*.25;
      while(i+1<n && axis[i+1]<=x)i++;
      index[j]=i;
    }
  }
  const lookup=(axis:Float32Array,x:number)=>{
    const bucket=Math.floor((x-axis[n/2])*4)+span;
    if(bucket>=0 && bucket<2*span){
      let i=(axis===xs?columns:rows)[bucket];
      while(i+1<n && axis[i+1]<=x)i++;
      return i;
    }
    let l=0,r=n;
    while(l+1<r){
      const m=(l+r)>>1;
      if(axis[m]>x)r=m;else l=m;
    }
    return l;
  };
  let generation=0,dirty=false;
  let ox=Infinity,oz=0,age=-1,stamp=-1,weight=-1,year=-1;
  const h=(i:number,j:number)=>{
    const k=3*(i+j*side)+1;
    if(sites[k]===-999){
      const cached=reuse && xIndex[i]>=0 && zIndex[j]>=0?prior[xIndex[i]+zIndex[j]*side]:-999;
      sites[k]=cached===-999?floor(xs[i],zs[j]):cached;
      dirty=true;
    }
    return sites[k];
  };
  function current(){
    return age===tide && stamp===reliefVersion && weight===fineWeight && year===revision;
  }
  function reset(eye:T.Vector3){
    const x=Math.floor(eye.x*8)/8,z=Math.floor(eye.z*8)/8;
    const same=current();
    if(same && x===ox && z===oz)return false;
    reuse=same && (tide===1 || tide===0);
    ox=x;oz=z;age=tide;stamp=reliefVersion;weight=fineWeight;year=revision;
    fillAxis(xs,x,wet,dry);fillAxis(zs,z,wet,dry);
    buckets(xs,x,columns);buckets(zs,z,rows);
    if(reuse){
      match(xs,xIndex,0,3);match(zs,zIndex,2,3*side);
      for(let i=0;i<prior.length;i++)prior[i]=sites[i*3+1];
    }
    // Pack exact heights into the otherwise unused Y component.
    let k=0;
    for(const b of zs)for(let i=0;i<=n;i++){
      sites[k++]=xs[i];sites[k++]=-999;sites[k++]=b;
    }
    shade.array.fill(0);generation++;dirty=true;
    return true;
  }
  function at(x:number,z:number,normal?:T.Vector3){
    x=f(x);z=f(z);
    const i=lookup(xs,x),j=lookup(zs,z);
    const dx=xs[i+1]-xs[i],dz=zs[j+1]-zs[j];
    const u=(x-xs[i])/dx,v=(z-zs[j])/dz;
    const b=h(i+1,j),c=h(i,j+1);
    if(u+v<1){
      const a=h(i,j);
      normal?.set((a-b)/dx,1,(a-c)/dz).normalize();
      return (1-u-v)*a+u*b+v*c;
    }
    const d=h(i+1,j+1);
    normal?.set((c-d)/dx,1,(b-d)/dz).normalize();
    return (u+v-1)*d+(1-v)*b+(1-u)*c;
  }
  // Soft projected occlusion. Overlapping lobes catch the interior
  // of a thicket, with a hard limit on how dark the sand can get.
  function shadow(x:number,z:number,r:number,strength:number){
    const left=lookup(xs,x-r),north=lookup(zs,z-r);
    for(let j=north;j<=n && zs[j]<z+r;j++){
      const d=(zs[j]-z)**2;
      for(let i=left;i<=n && xs[i]<x+r;i++){
        const a=1-(d+(xs[i]-x)**2)/(r*r);
        if(a>0){
          const k=i+j*side;
          shade.array[k]=Math.min(.68,shade.array[k]+strength*a*a);
        }
      }
    }
    dirty=true;
  }
  // Moving animals can reach previously unused triangles while the
  // camera is still. Cache their support before publishing the grid.
  function* prime({x,z,r}:{x:number;z:number;r:number}){
    const left=lookup(xs,x-r),right=lookup(xs,x+r)+1;
    const north=lookup(zs,z-r),south=lookup(zs,z+r)+1;
    for(let j=north;j<=south;j++){
      for(let i=left;i<=right;i++)h(i,j);
      if(j%4===3)yield;
    }
  }
  return {sites,xs,zs,shade,shadow,reset,at,current,prime,get version(){return generation;},
    flush(position:T.BufferAttribute){if(dirty){position.needsUpdate=true;shade.needsUpdate=true;}dirty=false;},
    publish(source:{xs:Float32Array;zs:Float32Array;sites:Float32Array;shade:T.BufferAttribute}){
      xs.set(source.xs);zs.set(source.zs);
      sites.set(source.sites);shade.array.set(source.shade.array);
      ox=xs[n/2];oz=zs[n/2];age=tide;stamp=reliefVersion;weight=fineWeight;year=revision;
      buckets(xs,ox,columns);buckets(zs,oz,rows);
      reuse=false;generation++;dirty=true;
    }
  };
}

export function contactGrid(phone:boolean,floor=heightAt){
  const n=cells(phone),live=table(phone,floor);
  const geometry=new T.PlaneGeometry(2,2,n,n);
  geometry.deleteAttribute('normal');geometry.deleteAttribute('uv');
  const position=new T.BufferAttribute(live.sites,3);
  geometry.setAttribute('position',position);
  geometry.setAttribute('shelter',live.shade);
  return {geometry,shade:live.shade,shadow:live.shadow,reset:live.reset,at:live.at,
    get version(){return live.version;},current:live.current,
    staging:()=>table(phone,floor),publish:live.publish,flush:()=>live.flush(position)};
}
export type ContactGrid=ReturnType<typeof contactGrid>;
