import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three/webgpu'
import {mount} from '../mount.js'
globalThis.location={search:''}
const {personParts}=await import('../person.js')
const {akbuzat}=await import('./model.ts')
const {akbuzats}=await import('../../life/akbuzats.ts')

test('original horse buffers',()=>{
  for(const [phone,expected] of [
    [false,'a8f8cda3031bc3be6ff67343d410572bb58e01e1cbe53c8431204151d2ac98b9'],
    [true,'5b46f26ecd3963b2fb461044bc30ff247223bde6efe23a35a4008fb6c1de23fe']]){
    const p=personParts(T,null,phone)
    mount(T,p,phone,1)
    p.batch(false)
    const g=p.group.children[0].geometry,h=createHash('sha256')
    for(const a of [...Object.values(g.attributes),g.index])h.update(a.array)
    assert.equal(h.digest('hex'),expected)
  }
})

const rig=akbuzat(),{mesh,wingStart}=rig
const {position,skinIndex}=mesh.geometry.attributes
const half=(position.count-wingStart)/2
const v=new T.Vector3()
function sample(phase,open,air=1,speed=0,climb=1){
  rig.update(phase,{phase,open,air,speed,bank:0,climb})
  rig.group.updateMatrixWorld()
}
function point(i){
  return mesh.applyBoneTransform(i,v.fromBufferAttribute(position,i)).applyMatrix4(mesh.matrixWorld)
}

test('wings mirror and span',()=>{
  for(const open of [0,.5,1]){
    sample(0,open,1,0,0)
    let span=0
    for(let i=wingStart;i<wingStart+half;i++){
      const {x,y,z}=point(i)
      const b=point(i+half)
      assert.ok(Math.abs(x+b.x)+Math.abs(y-b.y)+Math.abs(z-b.z)<1e-5)
      span=Math.max(span,2*b.x)
    }
    if(open===1){
      console.log('span',span)
      assert.ok(Math.abs(span-6.5)<.35)
    }
  }
})

test('wing motion at 60 Hz',()=>{
  const prev=new Float64Array(position.count*3)
  let peak=0
  function track(frames,pose){
    for(let j=0;j<=frames;j++){
      pose(j/60)
      for(let i=wingStart;i<position.count;i++){
        const {x,y,z}=point(i),k=i*3
        if(j)peak=Math.max(peak,(x-prev[k])**2+(y-prev[k+1])**2+(z-prev[k+2])**2)
        v.toArray(prev,k)
      }
    }
  }
  for(const open of [.25,.6,1])track(390,t=>sample(t,open))
  for(const phase of [0,1.57,3.14,4.71])track(180,t=>sample(phase,t/3))
  for(const start of [0,1.57,3.14,4.71])track(240,t=>sample(start+.92*t,t/4))
  track(720,t=>{
    rig.update(t,{speed:10,air:t>0 && t<6 ? 1 : 0,bank:0,climb:0})
    rig.group.updateMatrixWorld()
  })
  track(120,t=>sample(4.74*t,1))
  console.log('peak step',Math.sqrt(peak))
  // 4.74 rad/s full drive, ~3 m lever, measured 28.7 cm per 60 Hz frame.
  // Allow 10% for phase alignment. The wrap check below probes a much smaller step.
  assert.ok(Math.sqrt(peak)<.31)
})

test('folded flight surfaces clear barrel and legs',()=>{
  sample(0,0,0,10)
  let min=Infinity
  for(const start of [wingStart,wingStart+half]){
    // Only the shoulder attachment is embedded in the coat.
    for(let i=start;i<start+half;i++)if(skinIndex.getX(i)!==skinIndex.getX(start))
      min=Math.min(min,Math.abs(point(i).x))
  }
  console.log('fold clearance from centre',min)
  assert.ok(min>.365)
})

test('all four hooves touch down during gallop',()=>{
  const feet=new Set()
  for(let j=0;j<60;j++){
    sample(2*Math.PI*j/60,0,0,10)
    for(let i=0;i<wingStart;i++)if(Math.abs(point(i).y)<.002)feet.add(skinIndex.getX(i))
  }
  assert.equal(feet.size,4)
})

test('shared herd geometry, independent poses and detail budget',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const herd=akbuzats(scene,camera,()=>0,3,0)
  const a={x:0,y:0,z:0,yaw:0,air:1,phase:0,open:1}
  herd.setHerd([a,{...a,phase:2},{...a,z:61}])
  scene.updateMatrixWorld()
  const draws=[]
  scene.traverseVisible(o=>{if(o.isMesh)draws.push(o)})
  assert.equal(draws.length,3)
  const [first,second,far]=draws
  assert.ok(first.geometry===second.geometry)
  assert.ok(!first.skeleton.bones.at(-1).matrixWorld.equals(second.skeleton.bones.at(-1).matrixWorld))
  const nearCount=first.geometry.index.count/3,farCount=far.geometry.index.count/3
  console.log('triangles',nearCount,farCount,'bones',first.skeleton.bones.length,far.skeleton.bones.length)
  assert.ok(nearCount<60000 && farCount<nearCount/2 && farCount<9000)
})

test('weighted coat crosses all four upper leg joints',()=>{
  const {skinWeight}=mesh.geometry.attributes
  const pairs=new Set()
  for(let i=0;i<wingStart;i++)if(skinWeight.getY(i)>.1 && skinIndex.getX(i)===0)
    pairs.add(skinIndex.getY(i))
  assert.ok(pairs.size>=5, 'neck and four legs share the barrel')
})

test('power stroke travels from high recovery to low drive in under a second',()=>{
  const horse=akbuzat()
  function tip(t){
    horse.update(t,{speed:10,air:1,open:1,bank:0,climb:1})
    horse.group.updateMatrixWorld()
    let high=-Infinity,low=Infinity
    for(let i=wingStart;i<wingStart+half;i++){
      horse.mesh.applyBoneTransform(i,v.fromBufferAttribute(position,i))
      high=Math.max(high,v.y)
      low=Math.min(low,v.y)
    }
    return [high,low]
  }
  const height=tip(0)[0]-tip(.53)[1]
  console.log('drive travel',height)
  assert.ok(height>2.3)
})

test('wing tips stay continuous across the phase wrap',()=>{
  const tips=[]
  sample(-1e-5,1)
  for(let i=wingStart;i<wingStart+half;i++)tips.push(point(i).clone())
  sample(1e-5,1)
  assert.ok(tips.every((a,i)=>a.distanceTo(point(wingStart+i))<.0002))
})

test('the first sample starts the clocks, however late it comes',()=>{
  const pose=t=>{
    const h=akbuzat()
    h.update(t,{speed:0,air:1,open:1,bank:0,climb:0})
    return h.mesh.skeleton.bones.slice(-30).map(b=>b.matrix.elements[13])
  }
  const a=pose(0),b=pose(10)
  assert.ok(a.every((y,i)=>Math.abs(y-b[i])<1e-6))
})
