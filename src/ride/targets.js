import {personParts} from './person.js'
// Each station has a hanging prize above a separate straw butt.
// The local face points +Z. Hit returns the closest intersection in world space.
export function makeTargets({T,env,hgt,spots}){
  const {group,cloth,V,bone,rod,batch,segment}=personParts(T,env,true)
  const wood=0x895132,straw=0xc59246,gold=0xffb520,red=0xc83519,ivory=0xffefc2
  const up=V(0,1,0),delta=V(),local=V(),axis=V(),tmp=V(),q=new T.Quaternion()
  const targets=spots.map((_,i)=>{
    const base=bone()
    rod(wood,[-.85,0,0],[-.85,5.56,0],.078,.046)
    rod(wood,[-1,5.45,0],[.16,5.45,0],.045)
    rod(wood,[-.85,4.93,0],[-.31,5.45,0],.032)
    for(const r of [-1,1]){
      rod(wood,[.47*r,0,.031],[0,1.815,0],.039)
      rod(wood,[.41*r,0,-.51],[0,1.475,0],.037)
    }
    rod(wood,[-.46,.779,.12],[.46,.779,.12],.04)
    rod(straw,[0,1.245,-.05],[0,1.245,.15],.48,.48,38)
    for(const r of [-1,1])for(let j=0;j<4;j++){
      const h=.05+.1*r+.006*j*r,radius=.436-.109*j
      rod([ivory,red,ivory,gold][j],[0,1.245,h],[0,1.245,h+.006*r],radius,radius,36)
    }
    const rope=bone()
    rod(wood,[0,0,0],[0,1,0],.005)
    const disc=bone()
    rod(gold,[0,0,-.014],[0,0,.014],.125,.125,42)
    for(const r of [-1,1]){
      rod(red,[0,0,.014*r],[0,0,.017*r],.089,.089,32)
      rod(ivory,[0,0,.017*r],[0,0,.019*r],.052,.052,22)
    }
    return {i,base,rope,disc,anchor:V(),
      center:V(),spin:0,v:0,w:0,a:0}
  })
  const stuck=Array.from({length:16},()=>{
    const b=bone()
    rod(wood,[0,0,-.095],[0,0,.627],.006)
    rod(ivory,[0,0,.52],[0,0,.626],.019,.009)
    return b
  })
  const deform=batch(true)
  let time=0,count=0
  function update(dt){
    time+=dt
    for(let j=0;j<targets.length;j++){
      const h=targets[j]
      h.spin+=h.v*dt;h.v*=Math.exp(-2.44*dt)
      const step=Math.min(.06,dt)
      h.w-=step*(15*h.a+1.62*h.w);h.a+=step*h.w
      const angle=h.a+.039*Math.sin(2*time+j)
      h.disc.position.set(.048*Math.sin(time+j),-.81*Math.cos(angle),.81*Math.sin(angle))
        .applyQuaternion(h.base.quaternion).add(h.anchor)
      h.disc.rotation.set(-angle,h.base.rotation.y+h.spin,0,'YXZ')
      segment(h.rope,h.anchor,h.disc.position,1)
    }
    deform()
  }
  function hit(from,to){
    delta.subVectors(to,from)
    let best=Infinity,which,ring,prize
    for(const h of targets)for(let k=0;k<2;k++){
      const b=k?h.disc:h.base
      q.copy(b.quaternion).invert()
      local.subVectors(from,k?b.position:h.center).applyQuaternion(q)
      axis.copy(delta).applyQuaternion(q)
      if(Math.abs(axis.z)<1e-9)continue
      const side=Math.sign(local.z)
      const t=((k?0:side*.104)-local.z)/axis.z
      if(t<0||t>1||t>=best)continue
      const radius=Math.hypot(local.x+t*axis.x,local.y+t*axis.y)
      if(radius>(k?.125:.48))continue
      best=t;which=h;prize=k;ring=k?5:Math.max(1,4-Math.floor(radius/.109))
    }
    if(!which)return null
    const point=from.clone().addScaledVector(delta,best)
    if(prize){
      which.v=19;which.w=2*Math.sign(tmp.set(0,0,1).applyQuaternion(which.base.quaternion).dot(delta)||1)
    }else{
      const arrow=stuck[count++%stuck.length]
      arrow.position.copy(point)
      arrow.quaternion.setFromUnitVectors(tmp.set(0,0,1),delta.normalize().negate())
    }
    deform()
    return {i:which.i,point,ring}
  }
  function reset(){
    count=time=0
    for(const b of stuck)b.position.set(0,-1000,0)
    for(const h of targets){
      const [x,z,yaw]=spots[h.i]
      if(x===undefined)h.base.position.set(0,-1000,0)
      else {h.base.position.set(x,hgt(x,z),z);h.base.rotation.y=yaw}
      h.anchor.set(0,5.45,0).applyQuaternion(h.base.quaternion).add(h.base.position)
      h.center.set(0,1.245,.05).applyQuaternion(h.base.quaternion).add(h.base.position)
      h.a=h.v=h.w=h.spin=0
    }
    update(0)
  }
  reset()
  function dispose(){group.children[0].geometry.dispose();cloth.dispose()}
  return {group,hit,update,reset,dispose}
}
