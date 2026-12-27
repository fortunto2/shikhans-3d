import {personParts} from '../person.js'
import {dress} from '../horseman.js'

// The rider of Akbuzat: no saddle, no reins, hands in the mane, legs in front of the wings where a stroke cannot reach them.
export function passenger(T,phone,salt=0){
  const p=personParts(T,null,phone,'horse',salt)
  const {group,V,build,joint,segment,batch,loft,oval}=p
  const {hat,boots}=dress(p)
  const {torso,head,limbs}=build(()=>{
    loft([[.115,.18,.136],[.181,.163,.121]],0x48261e,20,.8)
    oval(0xd6a55b,0,.144,-.129,.04,.031,.01)
  },hat,boots)
  const deform=batch(true),tmp=V()
  p.cloth.roughness=.75
  // `lean` 0..1 brings him down to the neck, `bank` is what the horse rolls and he takes half of it back.
  function update(t,{lean=0,bank=0,turn=0}){
    torso.position.set(0,1.5,-.1)
    torso.rotation.set(-.16-.5*lean+.012*Math.sin(t*2.1),-.08*turn,-.45*bank,'YXZ')
    head.position.set(0,.666,-.024).applyQuaternion(torso.quaternion).add(torso.position)
    head.rotation.set(-.05-.12*lean,.3*turn,-.6*bank,'YXZ')
    for(const l of limbs){
      const r=l.s
      l.hip.set(r*.128,0,0).add(torso.position)
      l.foot.position.set(r*.372,1.0,-.66)
      l.foot.rotation.x=.3
      joint(l.knee,l.hip,l.foot.position,r*1.1,.5,-.8,.453)
      segment(l.thigh,l.hip,l.knee,.44);segment(l.shin,l.knee,l.foot.position,.42)
      l.hand.position.set(r*.12,1.65-.05*lean,-.66-.05*lean)
      l.shoulder.set(.194*r,.492,0).applyQuaternion(torso.quaternion).add(torso.position)
      tmp.set(.7*r,-.8,.4)
      joint(l.elbow,l.shoulder,l.hand.position,tmp.x,tmp.y,tmp.z,.339)
      segment(l.sleeve,l.shoulder,l.elbow,.31);segment(l.fore,l.elbow,l.hand.position,.333)
    }
    deform()
  }
  update(0,{})
  return {group,update}
}
