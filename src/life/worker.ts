import '../nanite-lib/startup-audit.ts';
import { grab } from '../grab.ts';
import { mound, parachute } from './burrow.ts';
import { board, fossil, beeTree, bear } from './props.ts';
import { duck, heron } from './water.ts';
import * as T from 'three';
import { gestures } from './poses.ts';
import { horse } from './horse.ts';
import type { Model } from './render.ts';

export interface Atlas {
  name:string; index:Uint16Array; color:Float32Array; position:Float32Array;
  normal:Float32Array; data:Uint16Array; rows:number; width:number;
}

function bake(name:string,model:Model) {
  const {index, color, poses} = model;
  const g = new T.BufferGeometry();
  g.setIndex(new T.BufferAttribute(index,1));
  g.setAttribute('coat',new T.BufferAttribute(color,3));
  const width = 1024, rows = Math.ceil(color.length/3/width);
  const data = new Uint16Array(width*rows*8*poses.length);
  poses.forEach((p,i) => {
    g.setAttribute('position',new T.BufferAttribute(p,3));
    g.computeVertexNormals();
    const normals = g.getAttribute('normal').array;
    for (let j=0,o=i*rows*width*8; j<p.length; j+=3,o+=8) {
      data[o]=T.DataUtils.toHalfFloat(p[j]); data[o+1]=T.DataUtils.toHalfFloat(p[j+1]); data[o+2]=T.DataUtils.toHalfFloat(p[j+2]);
      data[o+4]=T.DataUtils.toHalfFloat(normals[j]); data[o+5]=T.DataUtils.toHalfFloat(normals[j+1]); data[o+6]=T.DataUtils.toHalfFloat(normals[j+2]);
    }
  });
  g.setAttribute('position',new T.BufferAttribute(poses[0],3));

  const position=poses[0],normal=g.getAttribute('normal').array as Float32Array;
  const atlas:Atlas={name,index,color,position,normal,data,rows,width};
  self.postMessage(atlas,{transfer:[index.buffer,color.buffer,position.buffer,normal.buffer,data.buffer]});
}
self.onmessage=async ({data:base}:MessageEvent<string>)=>{
  const table=grab(base+'animals.json');
  bake('horse',horse());
  const spec: {unit:number;kinds:Record<string,{poses:string[];levels:{vertices:number;triangles:number}[]}>} =
    await (await table).json();
  await Promise.all(Object.entries(spec.kinds).map(async ([key,kind])=>{
    const res = await grab(base+key+'.bin');
    if (!res.ok) throw Error('Missing '+key);
    const buf = await res.arrayBuffer();
    const {vertices,triangles} = kind.levels[0], n=vertices*3;
    const index = new Uint16Array(buf,0,triangles*3);
    const color = Float32Array.from(new Uint8Array(buf,index.byteLength,n),v=>v<11?v/3294.6:((v/255+.055)/1.055)**2.4);
    const poses = kind.poses.map((_,i)=>Float32Array.from(new Int16Array(buf,index.byteLength+n+(n%2)+i*n*2,n),v=>v*spec.unit));
    gestures(key,poses);
    bake(key,{index,color,poses});
  }));

  for(const [name,make] of Object.entries({hole:mound,chute:parachute,board,fossil,tree:beeTree,bear,duck,heron}))bake(name,make());
  self.close();
};

