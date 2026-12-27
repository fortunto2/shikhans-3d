import type { Atlas } from './worker.ts';
import * as T from 'three/webgpu';
import { attribute, cameraViewMatrix, cross, ivec2, mix, positionGeometry, mx_noise_float, vec3, positionViewDirection, textureLoad, varying, vec4, vertexIndex } from 'three/tsl';
import type { Vec3 } from '../types.ts';
import { dither } from '../nanite-lib/gpu/shading.ts';
import { curve } from '../planet.ts';
import { coverAt } from '../valley.ts';
import { day } from '../sky/hours.ts';

export interface Model {
  index: Uint16Array;
  color: Float32Array;
  poses: Float32Array[];
}

const rot = new T.Quaternion(), angles = new T.Euler(0,0,0,'YXZ');

// Sample just the two adjacent poses. A separate instance stream keeps a herd in
// one draw even when its members are on different beats of their stride.
export function batch(scene: T.Scene, model: Atlas, capacity = 32, coverage={body:1}) {

  const {index,color,position,normal:bindNormal,data,rows,width,name}=model;
  const g=new T.InstancedBufferGeometry();
  g.setIndex(new T.BufferAttribute(index,1));
  g.setAttribute('coat',new T.BufferAttribute(color,3));
  g.setAttribute('position',new T.BufferAttribute(position,3));
  g.setAttribute('normal',new T.BufferAttribute(bindNormal,3));
  const map = new T.DataTexture(data,width*2,data.length/(width*8),T.RGBAFormat,T.HalfFloatType);
  map.needsUpdate = true;
  function stream(key: string) {
    const a = new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    g.setAttribute(key,a);
    return a;
  }
  const traits = stream('animalTraits');
  const trait = attribute<'vec4'>('animalTraits','vec4');
  const root = stream('animalRoot'), rotation = stream('animalRotation'), frames = stream('animalFrames');
  const r = attribute<'vec4'>('animalRoot','vec4'), q = attribute<'vec4'>('animalRotation','vec4');
  const f = attribute<'vec4'>('animalFrames','vec4');
  const turn = (v:Vec3) => v.add(cross(q.xyz,cross(q.xyz,v).add(v.mul(q.w))).mul(2));
  const sample = (offset:number) => {
    const x = vertexIndex.mod(width).mul(2).add(offset).toInt();
    const y = vertexIndex.div(width).toInt();
    return mix(textureLoad(map,ivec2(x,y.add(f.x.toInt()))).xyz,textureLoad(map,ivec2(x,y.add(f.y.toInt()))).xyz,f.z);
  };
  const mat = new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:1});
  // Spare lane of the existing trait stream. The parts of a group (e.g.
  // the hare and its raft) inherit one share from the visit that emits them.
  mat.maskNode = dither().lessThan(varying(trait.z));
  mat.positionNode = curve(turn(sample(0).mul(vec3(1,trait.y.add(1),1)).mul(r.w)).add(r.xyz));
  const normal = varying(cameraViewMatrix.mul(vec4(turn(sample(1)),0)).xyz).normalize();
  const bind = varying(positionGeometry);
  // A combed grain follows the coat instead of swimming through world space.
  const grain = mx_noise_float(bind.mul(vec3(275,111,226)));
  const nap = grain.mul(.44).add(.99);
  mat.normalNode = normal;
  const rim = normal.dot(positionViewDirection).abs().oneMinus().pow(3);
  mat.colorNode = attribute<'vec3'>('coat','vec3').mul(varying(f.w)).mul(nap);
  if(name==='horse'){
    const warm=mat.colorNode;
    const dun=warm.mul(vec3(1.55,2.35,2.55));
    const grey=vec3(.97,.91,.83).mul(warm.r.mul(.56).add(warm.g.mul(.38)));
    const code=varying(trait.x);
    mat.colorNode=mix(mix(warm,dun,code.greaterThan(.5).select(1,0)),grey,code.greaterThan(1.5).select(1,0));
  }
  mat.emissiveNode = mat.colorNode.mul(rim).mul(day).mul(.13);
  if(name==='fossil'){
    // Catch a glint in the open eye even when the rock is in moon shadow.
    const eye=bind.z.lessThan(-.33).select(1,0);
    mat.emissiveNode=mat.colorNode.mul(eye).mul(varying(f.z)).mul(.035);
  }
  const mesh = new T.Mesh(g,mat);
  mesh.name = 'life '+name;
  mesh.frustumCulled = mesh.visible = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.layers.enable(1);
  scene.add(mesh);
  let count=0;
  return {
    put(x:number,y:number,z:number,yaw:number,pitch=0,roll=0,size=1,a=0,b=a,t=0,tint=1,coat=0,breath=0) {
      if (count>=capacity) return;
      rot.setFromEuler(angles.set(pitch,yaw,roll));
      root.setXYZW(count,x,y,z,size);
      rotation.setXYZW(count,rot.x,rot.y,rot.z,rot.w);
      frames.setXYZW(count,a*rows,b*rows,t,tint*(1-.3*Math.min(1,coverAt(x,z,0)/8)));
      traits.setXYZW(count,coat,breath,coverage.body,0);
      count++;
    },
    flush() {
      mesh.visible = count>0;
      if (count) {
        g.instanceCount=count;
        traits.needsUpdate=root.needsUpdate=rotation.needsUpdate=frames.needsUpdate=true;
        count=0;
      }
    }
  };
}
export type Batch = ReturnType<typeof batch>;


export function load(scene:T.Scene, models:Map<string,Batch>, coverage:{body:number}){
  const w=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});
  w.onmessage=({data}:MessageEvent<Atlas>)=>models.set(data.name,batch(scene,data,32,coverage));
  w.postMessage(new URL('./life/',document.baseURI).href);
}

