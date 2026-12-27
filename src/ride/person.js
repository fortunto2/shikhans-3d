import {fit} from './skin.ts'
import {SEED} from '../seed.ts'
export function personParts(T,env,phone,suit='hiker',salt=0){
  const {sin,cos,PI,abs,max,min,sqrt}=Math, tau=2*PI
  const V=(...a)=>new T.Vector3(...a), mix=(a,b,u)=>a+(b-a)*u
  function ease(x){x=max(0,min(1,x));return x*x*(3-2*x)}
  const group=new T.Group()
  const cloth=new T.MeshStandardMaterial({vertexColors:true,roughness:.74,envMap:env ?? null,side:T.DoubleSide})
  const white=0xfff2d7,teal=0x217779,pad=0x255960,ink=0x1b2c35,orange=0xe77b39,
    skin=0xb97650,light=0xcf9067,hair=0x49342b,shirt=0xd9e1d7,shorts=0x23394b
  const sides=[-1,1], res=n=>phone?max(4,Math.round(n*.62)):n
  let pos=[],col=[],idx=[],parts=[]
  function bone(){
    const b=new T.Object3D()
    parts.push({b,start:pos.length})
    return b
  }
  // Horizontal sections [height, width radius, depth radius, x, z, colour].
  function loft(rows,c,n=14,shape=1,transform=null){
    n=res(n)
    const p=V(),color=new T.Color(),pow=x=>Math.sign(x)*abs(x)**shape
    for(let j=0;j<rows.length;j++){
      const [y,w,d,x=0,z=0,tint=c]=rows[j]
      color.set(tint)
      const base=pos.length/3
      for(let i=0;i<n;i++){
        const a=tau*i/n
        p.set(x+w*pow(cos(a)),y,z+d*pow(sin(a)))
        if(transform)transform(p,a,j)
        pos.push(p.x,p.y,p.z);col.push(color.r,color.g,color.b)
        const l=base+i,r=base+(i+1)%n
        if(j)idx.push(l-n,l,r,r,r-n,l-n)
        if(i>0&&i<n-1){
          if(!j)idx.push(base,l,r)
          if(j===rows.length-1)idx.push(base,r,l)
        }
      }
    }
  }
  function oval(c,x,y,z,w,h,d,n=12,k=1){
    const rows=[],m=res(n)/2|0
    for(let i=0;i<=m;i++){
      const a=(i/m-.5)*3.04,r=cos(a)**k
      rows.push([y+h*Math.sign(a)*abs(sin(a))**k,w*r,d*r,x,z])
    }
    loft(rows,c,n,k)
  }
  const up=V(0,1,0)
  function rod(c,a,b,r,q=r,n=8){
    const o=V(...a),u=V(...b).sub(o),len=u.length(),rot=new T.Quaternion().setFromUnitVectors(up,u.normalize())
    loft([[0,r,r],[len,q,q]],c,n,1,p=>p.applyQuaternion(rot).add(o))
  }
  function batch(moving){
    const g=new T.BufferGeometry(),p=new T.Float32BufferAttribute(pos,3)
    g.setAttribute('position',p);g.setAttribute('color',new T.Float32BufferAttribute(col,3))
    g.setIndex(idx);g.computeVertexNormals()
    const mesh=new T.Mesh(g,cloth)
    mesh.castShadow=mesh.receiveShadow=true;group.add(mesh)
    const ranges=parts,n=g.attributes.normal,src=p.array.slice(),norm=n.array.slice()
    pos=[];col=[];idx=[];parts=[]
    if(!moving)return
    mesh.userData.deform=true;mesh.frustumCulled=false
    p.setUsage(T.DynamicDrawUsage);n.setUsage(T.DynamicDrawUsage)
    return function deform(){
      for(let j=0;j<ranges.length;j++){
        const {b,start}=ranges[j],end=ranges[j+1]?.start??src.length
        if(ranges[j].skin){ranges[j].skin(src,norm,p.array,n.array);continue}
        b.updateMatrix()
        const e=b.matrix.elements,h=1/(b.scale.y*b.scale.y)
        for(let i=start;i<end;i+=3){
          const x=src[i],y=src[i+1],z=src[i+2],a=norm[i],d=norm[i+1]*h,f=norm[i+2]
          for(let k=0;k<3;k++){
            p.array[i+k]=x*e[k]+y*e[k+4]+z*e[k+8]+e[k+12]
            n.array[i+k]=a*e[k]+d*e[k+4]+f*e[k+8]
          }
        }
      }
      p.needsUpdate=n.needsUpdate=true
    }
  }


  const dir=V(),pole=V()
  function segment(b,a,end,len){
    b.position.copy(a);dir.subVectors(end,a)
    b.scale.y=dir.length()/len
    b.quaternion.setFromUnitVectors(up,dir.normalize())
  }
  function joint(out,a,b,x,y,z,len){
    dir.subVectors(b,a)
    const d=dir.length()*.5
    dir.normalize();pole.set(x,y,z)
    pole.addScaledVector(dir,-dir.dot(pole)).normalize()
    out.lerpVectors(a,b,.5).addScaledVector(pole,sqrt(max(0,len*len-d*d)))
  }

  function build(back,hat,shoes,_grip,show=(_visible)=>{}){
    const torso=bone()
    back()
    const head=bone()
    hat()
    const limbs=sides.map(s=>{
      show(true)
      const thigh=bone(),shin=bone(),foot=shoes(s)
      show(false)
      const sleeve=bone(),fore=bone(),hand=bone()
      return {s,thigh,shin,foot,sleeve,fore,hand,hip:V(),knee:V(),shoulder:V(),elbow:V()}
    })
    const rig={torso,head,limbs}, start=pos.length
    const skin=fit(rig,suit,phone,salt,SEED,pos,col,idx,show)
    parts.push({start,skin})
    return rig
  }
  return {group,cloth,V,mix,ease,white,teal,pad,ink,orange,skin,light,hair,shirt,shorts,sides,bone,loft,oval,rod,batch,segment,joint,dir,up,build,get pos(){return pos},get col(){return col},get idx(){return idx}}
}
