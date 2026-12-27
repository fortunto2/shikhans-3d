import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { Matrix4, Vector3 } from 'three/webgpu'
globalThis.location={search:''}
const {akbuzat}=await import('../src/ride/akbuzat/model.ts')
const horse=akbuzat(),{mesh}=horse,g=mesh.geometry
const W=2700,H=2400,pixels=Buffer.alloc(H*(W*3+1)),depth=new Float32Array(W*H).fill(-Infinity)
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const k=y*(W*3+1)+1+x*3,c=56+24*(y%600)/600
  pixels[k]=c;pixels[k+1]=c+18;pixels[k+2]=c+32
}
function render(n,air,phase,open,angle){
  horse.update(phase,{air,speed:10,phase,open,bank:0,climb:.86})
  horse.group.updateMatrixWorld()
  const v=new Vector3(),normal=new Vector3(),light=new Vector3(-.78,.39,-.42).normalize()
  const tri=g.index.array,{position,color,skinIndex,skinWeight,normal:norm}=g.attributes
  const close=n===2
  const scale=close?434:angle===0?(open>.6?133:190):open<.25?218:110
  const m=new Matrix4()
  const points=Array.from({length:position.count},(_,i)=>{
    m.elements.fill(0)
    for(let j=0;j<4;j++){
      const w=skinWeight.getComponent(i,j)
      if(!w)continue
      const e=mesh.skeleton.bones[skinIndex.getComponent(i,j)].matrixWorld.elements
      for(let k=0;k<16;k++)m.elements[k]+=w*e[k]
    }
    v.fromBufferAttribute(position,i).applyMatrix4(m)
    normal.fromBufferAttribute(norm,i).transformDirection(m)
    v.y-=close?1.52:n>=9?2.03:n>=6?.75:1.14
    if(close)v.z+=.68
    const axis=new Vector3(0,1,0),pitch=new Vector3(1,0,0)
    for(const a of [v,normal])a.applyAxisAngle(axis,Math.PI/2+angle).applyAxisAngle(pitch,n%3===1?-.24:.08)
    const l=.47+.5*Math.max(0,normal.dot(light))+.14*normal.y
    return [(n%3+.5)*900+v.x*scale,(Math.floor(n/3)+.5)*600-v.y*scale,v.z,
      ...[color.getX(i),color.getY(i),color.getZ(i)].map(c=>255*Math.sqrt(c*l))]
  })
  for(let i=0;i<tri.length;i+=3){
    const a=points[tri[i]],b=points[tri[i+1]],c=points[tri[i+2]]
    const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],d=dx*ey-ex*dy
    if(!d)continue
    for(let y=Math.ceil(Math.min(a[1],b[1],c[1]));y<=Math.max(a[1],b[1],c[1]);y++)
      for(let x=Math.ceil(Math.min(a[0],b[0],c[0]));x<=Math.max(a[0],b[0],c[0]);x++){
        const u=((x-a[0])*ey-(y-a[1])*ex)/d,w=((y-a[1])*dx-(x-a[0])*dy)/d,r=1-u-w
        if(u<0||w<0||r<0)continue
        const k=y*W+x,z=r*a[2]+u*b[2]+w*c[2]
        if(x<900*(n%3)||x>=900*(n%3+1)||y<Math.floor(n/3)*600||y>=(Math.floor(n/3)+1)*600)continue
        if(depth[k]>=z)continue
        depth[k]=z
        for(let j=3;j<6;j++)pixels[k*3+y+j-2]=Math.min(255,r*a[j]+u*b[j]+w*c[j])
      }
  }
}
for(let row=0;row<4;row++)for(let col=0;col<3;col++)
  render(row*3+col,[0,.39,1,.86][row], [2.4,4.9,1.17,4.66][row]+col*.29,
    [0,.56,1,1][row],[0,-1.22,.86][col]+(col && row===2?.36:0))
function word(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(type,data){
  const b=Buffer.concat([Buffer.from(type),data])
  return Buffer.concat([word(data.length),b,word(crc32(b))])
}
writeFileSync('NOTES-akbuzat.png',Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
  chunk('IHDR',Buffer.concat([word(W),word(H),Buffer.from([8,2,0,0,0])])),
  chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]))
