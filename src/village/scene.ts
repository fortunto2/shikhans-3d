import { yearNow, today } from '../years/index.ts';
import { camp,remains,type AddSite } from '../years/camp.ts';
import { railway } from '../years/rail.ts';
import { freight } from '../years/rope.ts';
import { plots, plot, type Plot } from './plots.ts';
import { smoke, type Flue } from './smoke.ts';
import { divide, type Span } from './lines.ts';
import { streetMark, transport } from './transport.ts';
import { yard } from './yard.ts';
import { grassWindow } from './grass.ts';
import type { Scene, Mesh, PerspectiveCamera } from 'three/webgpu';
import { hill } from '../hill.ts';
import { plainGround } from '../terrain.ts';
import { houses, barrack, standing, type House } from './data.ts';
import { Batch, ground, followFoundations } from './batch.ts';
import { house } from './house.ts';
import { touch } from '../crew.ts';

interface Cell {
  sites?:((b:Batch,lod:number)=>void)[];
  x:number; z:number; y:number; homes:House[]; links:Span[]; lots:Plot[]; infrastructure:boolean; page:Page; flues:Flue[]; lod:number; mesh?:Mesh; other?:Mesh; band?:number;
}
interface Page { cells:Cell[]; mesh?:Mesh }


function discard(item:{mesh?:Mesh}) {
  if(!item.mesh) return;
  item.mesh.removeFromParent();
  item.mesh.geometry.dispose();
  item.mesh=undefined;
}

function buildings(b:Batch,tile:Cell,lod:number,lite:boolean,trim=false) {
  b.tile=-1;
  for(const draw of tile.sites??[])draw(b,lod);
  for(const m of tile.homes) {
    if(!standing(m))continue;
    if(barrack(m)){b.tile=-1;remains(b,m,lod);continue;}
    house(b,m,lod,lite);
    if(trim)yard(b,m,lod===0);
  }
}

function available(s:Span,date=yearNow) {
  if(date===today)return true;
  if(date<2012)return false;
  const x=s.a[0]+1027.1,z=s.a[1]+10586.9;
  return Math.abs(x+200)>920 || Math.abs(z)>860;
}

// The trains, number of working cables and abandoned spur change
// independently of the terrain. Keep unaffected pages and their flues.
const industry=(date:number)=>date<1962?0:date<1967?1:date<2012?2:3;
function different(tile:Cell,previous:number) {
  if(tile.sites && industry(previous)!==industry(yearNow))return true;
  if(tile.lots.length && (previous<2012)!==(yearNow<2012))return true;
  if(tile.homes.some(m=>standing(m,previous)!==standing(m) ||
    (barrack(m) && (previous===1949)!==(yearNow===1949))))return true;
  return tile.links.some(s=>available(s,previous)!==available(s));
}

function coarse(batch:Batch,tile:Cell,lod:number,lite:boolean,infrastructure:boolean) {
    buildings(batch,tile,lod,lite);
    if(!lite) for(const s of tile.links) if(s.kind<=11 && available(s)) streetMark(batch,s);
    if(infrastructure) for(const s of tile.links) if(s.kind>=12 && available(s)) transport(batch,s,2);
}

// Far roofs occupy only a few pixels each. Keep culling granularity for
// near geometry but submit distant neighbours in one 768 m draw.
function rebuild(scene:Scene,page:Page,lite:boolean) {
  discard(page);
  const batch=new Batch(false);
  for(const tile of page.cells) {
    if(tile.lod!==2 && tile.lod!==3) continue;
    coarse(batch,tile,tile.lod,lite,tile.infrastructure);
  }
  page.mesh=batch.mesh();
  if(page.mesh) scene.add(page.mesh);
}
export function villages(scene:Scene,camera:PerspectiveCamera) {
  // Isolate the drawing cost without moving the trees or the roads.
  if(new URLSearchParams(location.search).get('villages')==='0')
    return ()=>grassWindow(camera.position.x,camera.position.z);
  const phone=touch;
  // Smaller cells prevent four dense blocks loading all their trim at once
  // on a phone. Distant submission stays grouped in the same 768 m pages.
  const size=phone?64:128, group=768/size;
  const trim=phone?65:146, roofs=phone?159:340;
  const pairs=new Set<Cell>();
  const overlap=(dist:number,r:number)=>dist>=.84*r-6 && dist<=r+6;
  function blend(tile:Cell,dist:number) {
    const radius=tile.band!;
    const t=Math.max(0,Math.min(1,(radius-dist)/(.16*radius)));
    const share=t*t*(3-2*t);
    for(const m of [tile.mesh,tile.other]) if(m) {
      m.userData.cellX=tile.x; m.userData.cellZ=tile.z;
      m.userData.share=m===tile.mesh?share:-1-share;
      m.visible=m===tile.mesh?share>0:share<1;
    }
  }
  const cells=new Map<number,Cell>();
  const pages=new Map<number,Page>();
  function cell(x:number,z:number) {
    const i=Math.floor(x/size),j=Math.floor(z/size),key=i+1024*j;
    let tile=cells.get(key);
    if(!tile) {
      const id=Math.floor(i/group)+1024*Math.floor(j/group);
      let page=pages.get(id);
      if(!page) pages.set(id,page={cells:[]});
      tile={page,infrastructure:false,x:(i+.5)*size,z:(j+.5)*size,y:ground(x,z),homes:[],links:[],lots:[],flues:[],lod:4};
      cells.set(key,tile);
      page.cells.push(tile);
    }
    return tile;
  }
  for(const m of houses) cell(m.x,m.z).homes.push(m);
  divide((x,z,s)=>cell(x,z).links.push(s));
  plots(p=>cell(p.x,p.z).lots.push(p));
  const add:AddSite=(x,z,draw)=>{(cell(x,z).sites??=[]).push(draw);};
  camp(add);
  railway(add);
  const conveyor=freight(add,scene);
  const evening=smoke(scene,camera), flues:Flue[]=[];
  let nearby=false, date=yearNow;
  let lastX=Infinity,lastZ=Infinity,lastY=Infinity,lite=false;
  // Blocks and pages that still show the year before: the nearest first, some milliseconds of them a frame (all at once was a frame of 20 to 47 ms)
  const due=new Set<Cell>(),stale=new Set<Page>();
  const distance=(tile:Cell)=>{
    const {x,y,z}=camera.position;
    return Math.hypot(x+hill.at[0]-tile.x,z+hill.at[1]-tile.z,y-tile.y);
  };
  function settle(tile:Cell,changed:boolean,dirty:Set<Page>) {
    const dist=distance(tile);
    // The 6 m guard covers the full travel between list updates, in either direction.
    const band=lite?0:overlap(dist,trim)?trim:overlap(dist,roofs)?roofs:0;
    const lod=band ? (band===trim?0:1) : dist>8500 ? 4 : dist>(phone?1600:2500) ? 3 : lite || dist>roofs ? 2 : dist>trim ? 1 : 0;
    const infrastructure=!lite && lod===2 && dist<1500 && tile.links.some(s=>s.kind>=12);
    if(!changed && band===(tile.band??0) && lod===tile.lod && infrastructure===tile.infrastructure) return;
    const wasFar=tile.lod===2 || tile.lod===3;
    const far=lod===2 || lod===3;
    if(((tile.sites || tile.homes.length || tile.links.some(s=>s.kind<=11)) && (wasFar || far)) || infrastructure || tile.infrastructure) dirty.add(tile.page);
    // Reuse the expensive side when crossing only the inner guard.
    const keep=!changed && tile.lod===lod && lod<2;
    tile.lod=lod;
    tile.infrastructure=infrastructure;
    if(!keep) {
      due.delete(tile); // (its page, if it has one, is on the same list: a far block was built twice)
      discard(tile);
    } else if(tile.mesh) {
      tile.mesh.visible=true;
      tile.mesh.userData={};
    }
    if(tile.other) { discard({mesh:tile.other}); tile.other=undefined; }
    pairs.delete(tile);
    tile.band=band;
    if(lod>=2) return;
    function build(lod:number) {
      const b=new Batch(lod<2);
      if(lod===2) { coarse(b,tile,lod,lite,true); return b; }
      buildings(b,tile,lod,lite,lod===0 || !phone);
      for(const s of tile.links) if(available(s))transport(b,s,lod);
      if(yearNow>=2012)for(const p of tile.lots) plot(b,p,lod===0);
      return b;
    }
    if(!keep) {
      const b=build(lod);
      tile.flues=b.flues;
      tile.mesh=b.mesh();
      if(tile.mesh) scene.add(tile.mesh);
    }
    if(band) {
      tile.other=build(lod+1).mesh();
      if(tile.other) scene.add(tile.other);
      pairs.add(tile);
      blend(tile,dist);
    }
  }
  return () => {
    const {x,y,z}=camera.position;
    if(date!==yearNow) {
      const next=new Set([...due,...[...cells.values()].filter(t=>different(t,date))]);
      due.clear(); // (a set keeps old places: what was left of the year before would come first)
      for(const tile of [...next].sort((a,b)=>distance(a)-distance(b))) due.add(tile);
      date=yearNow;
    }
    conveyor(x+hill.at[0],z+hill.at[1],performance.now()/1000);
    followFoundations();
    grassWindow(x,z);
    evening(flues,nearby);
    // Between rebuilds only the handful of straddling cells need attention.
    for(const tile of pairs) blend(tile,distance(tile));
    const scan=Math.abs(x-lastX)+Math.abs(y-lastY)+Math.abs(z-lastZ)>=6 || lite!==plainGround.on;
    if(!scan && !due.size && !stale.size) return;
    if(scan) {
      const dirty=new Set<Page>(),all=lite!==plainGround.on;
      lastX=x; lastZ=z; lastY=y; lite=plainGround.on;
      for(const tile of cells.values()) settle(tile,all,dirty);
      for(const page of dirty) { rebuild(scene,page,lite); stale.delete(page); }
    }
    const until=performance.now()+3;
    for(const tile of due) {
      due.delete(tile);
      settle(tile,true,stale);
      if(performance.now()>until) break;
    }
    if(!due.size) for(const page of stale) {
      stale.delete(page);
      rebuild(scene,page,lite);
      if(performance.now()>until) break;
    }
    flues.length=0;
    nearby=false;
    for(const tile of cells.values()) if(tile.lod===0) {
      flues.push(...tile.flues);
      nearby||=tile.homes.some(m=>standing(m) && !barrack(m));
    }
  };
}
