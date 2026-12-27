import { cabin } from './station.ts';
import { tracksAtGate } from './tracks.ts';
import { cables } from './lines.ts';
import './sink.ts'; // (the ground knows its sinkholes before anything is stood on it)
import { pits } from './pitdata.ts';
import { avenue, growNeedles } from './spruce.ts';
import { thicket, hollow } from './plants.ts';
import { limestone } from './crags.ts';
import { Group, type Scene, type PerspectiveCamera, type Mesh } from 'three/webgpu';
import { hill } from '../hill.ts';
import { reliefVersion, maskVersion, masksChanged } from '../valley.ts';
import { houses } from '../village/data.ts';
import { shapes, type Shape } from './batch.ts';
import { entrance, deck } from './entry.ts';
import { clearBuilt } from './collide.ts';
import { BUILT } from './mask.ts';
import { yearNow } from '../years/index.ts';

// Index both surveyed replacements only once. Preserve the village
// array and its order for every other consumer.
export function westGate<T>(makeVillage:()=>T) {
  const proxies=houses.filter(h=>(h.x===-832.5 && h.z===-285.5) || (h.x===cabin[0] && h.z===cabin[1]))
    .map(h=>({h,i:houses.indexOf(h)}));
  for(let j=proxies.length-1;j>=0;j--) houses.splice(proxies[j].i,1);
  try { return makeVillage(); } finally { for(const {h,i} of proxies) houses.splice(i,0,h); }
}

export function sites(scene:Scene,camera:PerspectiveCamera,base:(x:number,z:number)=>number) {
  const group=new Group();
  group.name='Built since 2012';
  // The hollows and the ribs of rock stand in every year.
  const nature=new Group();
  nature.name='Hollows and ribs';
  scene.add(group,nature);
  let models:Map<string,Shape>|undefined, loading=false, growing=false, seen=-1;
  let needles:Awaited<ReturnType<typeof growNeedles>>|undefined;
  const lot=new Map<string,Mesh>();
  let spent=false;
  function drop(key:string) {
    const m=lot.get(key);
    if(!m) return;
    m.removeFromParent(); m.geometry.dispose(); lot.delete(key);
  }
  function part(name:string,near:boolean,create:()=>Mesh|undefined,home=group) {
    let mesh=lot.get(name);
    if(!mesh && near) {
      // A long jump can expose many lots at once. Spread the builds
      // over successive frames instead of stopping for the whole site.
      if(spent) { lastX=Infinity; return; }
      mesh=create();
      spent=!!mesh;
      if(mesh) { lot.set(name,mesh); home.add(mesh); }
    }
    if(mesh) mesh.visible=near;
  }
  const stone=limestone(scene);
  let lastX=Infinity,lastZ=Infinity,lastMask=-1;
  let ribs:Group|undefined, rx=Infinity, rz=Infinity, rocky=false;
  const update=()=>{
    const x=camera.position.x+hill.at[0],z=camera.position.z+hill.at[1];
    group.visible=yearNow>=BUILT;
    if(seen!==reliefVersion) {
      for(const mesh of lot.values()) { mesh.removeFromParent(); mesh.geometry.dispose(); }
      lot.clear(); rx=Infinity;
      seen=reliefVersion;
      lastX=Infinity;
      stone.reset();
    }
    if(lastMask!==maskVersion) {
      if(masksChanged(camera.position.z,580,lastMask)) {
        stone.reset();
        rx=lastX=Infinity;
      }
      lastMask=maskVersion;
    }
    if(!rocky && scene.getObjectByName('stones')?.visible) { rocky=true; rx=lastX=Infinity; }
    if(Math.abs(x-lastX)+Math.abs(z-lastZ)<4 && Math.abs(x-rx)<=16 && Math.abs(z-rz)<=16) return;
    spent=false;
    lastX=x;
    lastZ=z;
    if(!loading && Math.hypot(x+660,z)<1900) {
      loading=true;
      void shapes().then(m=>{models=m; lastX=Infinity;}).catch(e=>{ console.warn('Western entrance',e); setTimeout(()=>{ loading=false; lastX=Infinity; },15000); });
    }
    if(!growing && Math.hypot(x+660,z)<1900) {
      growing=true;
      void growNeedles().then(m=>{needles=m; lastX=Infinity;}).catch(e=>{ console.warn('Spruce',e); setTimeout(()=>{ growing=false; lastX=Infinity; },15000); });
    }
    if(Math.abs(x-rx)>16 || Math.abs(z-rz)>16) {
      ribs?.traverse(o=>{ if('geometry' in o) (o as Mesh).geometry.dispose(); });
      ribs?.removeFromParent();
      ribs=stone.gather(camera.position);
      nature.add(ribs);
      rx=Math.round(x/32)*32; rz=Math.round(z/32)*32;
    }
    // Index zero is the existing Tugar-Salgan lake and its planted island.
    for(let i=1;i<pits.length;i++) {
      const [a,b,r]=pits[i];
      const d=(x-a)**2+(z-b)**2;
      const key='hollow'+i;
      if(d<(64+r)**2) part(key,true,()=>hollow(i),nature);
      else if(d>(94+r)**2) drop(key);
    }
    part('ski',Math.hypot(x+430,z+15700)<1500,()=>cables());
    if(models) {
      const kit=models;
      const range=Math.hypot(x+812,z+268);
      part('gate',range<465,()=>entrance(kit,false));
      part('silhouette',range>=465 && range<1450,()=>entrance(kit,false,true));
      part('tracks',Math.hypot(x+810,z+260)<380,tracksAtGate);
      const foliage=needles;
      if(foliage) part('spruce',Math.hypot(x+812,z+268)<465,()=>avenue(foliage));
      part('thicket',Math.hypot(x+378,z-345)<275,thicket);
      part('ruin',Math.hypot(x+378,z-345)<570,()=>entrance(kit,true));
    }
  };
  function floor(x:number,z:number) {
    const u=x+hill.at[0],v=z+hill.at[1], y=base(x,z);
    const land=stone.stand(x,z,y);
    return models && group.visible?Math.max(land,deck(u,v)):land;
  }
  return {update,floor,clear:(p:{x:number,z:number},r:number)=>group.visible && !!models && clearBuilt(p,r)};
}
