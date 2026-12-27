import './moves-real.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const v=await import('./valley.ts'), {setHill}=await import('./hill.ts');
const {years,setYear,advanceYear}=await import('./years/index.ts'),{local,stopSkin}=await import('./years/skin.ts');
const {plantTile,tileGrid}=await import('./planting.ts'),{VARIANTS}=await import('./trees.ts');
const grid=async n=>v.unpack(Uint8Array.from(readFileSync(new URL('../public/valley/shakhtau/'+n,import.meta.url))).buffer);
const cfg={radius:6380,salt:1,names:Object.fromEntries(VARIANTS.map((v,i)=>[v.preset,i])),heights:VARIANTS.map(v=>v.height),
 treeDensity:.014,bushDensity:.009,pine:[],leaf:[],bushEvergreen:[],bushLeafy:[]};
const {n,origin}=tileGrid(cfg.radius);
const tiles=[];
for(let i=0;i<n*n;i++){
 const x=origin+(i%n+.5)*512,z=origin+(Math.floor(i/n)+.5)*512;
 if(Math.abs(x)<1400 && Math.abs(z)<1250)tiles.push(i);
}
test('historical worker leaves unaltered plants in place, adds oak and maple and clears dig faces',async()=>{
 setHill('shakhtau');
 v.installFine('shakhtau',await grid('hill.bin'),new ArrayBuffer(0));
 v.COVER.d=new Uint8Array(await grid('cover.bin'));v.ROAD.d=new Uint8Array(await grid('road.bin'));
 await setYear(1949);advanceYear(3);await setYear(2024);advanceYear(3);
 const bytes=tiles.map(t=>plantTile(cfg,t));
 for(const k of [0,1,2,3,4,5,6,7]){
   const mask=stopSkin(k),date=years[k];
   const t=performance.now(),cfg2={...cfg,date,mask:k<7?mask:undefined};
   const batch=tiles.map(i=>plantTile(cfg2,i));
   const ms=performance.now()-t;
   let wood=0,birch=0,illegal=0,stable=0,unaffected=0;
   const rows=[];
   for(const [i,tile] of batch.entries()){
     const positions=new Set();
     for(const plants of [tile.trees,tile.bushes])for(let j=0;j<plants.length;j+=8){
       const x=plants[j],z=plants[j+2],name=VARIANTS[plants[j+6]].preset;
       positions.add(x+' '+z);
       if(k<7 && (local(mask,x,z,0)>.45 || local(mask,x,z,1)>.45 || local(mask,x,z,2)>.55))illegal++;
       if(z<-80 && z>-540 && x>-700 && x<340){
         if(/Oak|Maple/.test(name))wood++;
         if(/Birch/.test(name))birch++;
       }
       if(process.env.YEAR_DOTS)rows.push([x,z,plants[j+3]*cfg.heights[plants[j+6]]]);
     }
     const prev=bytes[i].trees;
     for(let j=0;j<prev.length;j+=8)if(Math.abs(prev[j+2])>1010){
       unaffected++;
       if(positions.has(prev[j]+' '+prev[j+2]))stable++;
     }
   }
   if(process.env.YEAR_DOTS)writeFileSync('_look/dots-'+date+'.json',JSON.stringify(rows));
   console.log({date,ms:Math.round(ms),wood,birch,illegal,stable,unaffected});
   assert.equal(illegal,0);
   assert.ok(stable>.975*unaffected && stable>0);
   if(!k)assert.ok(wood>500 && birch<wood*.1);
 }
});
