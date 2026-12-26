import { personParts } from '../ride/person.js'

// Adapted from the other valley page's valleyWalker (room/net.js).
export function walker({T,phone,salt}){
  const {group,build,oval,rod,loft,bone,batch,joint,segment,pad,white,ink,light,shirt}=personParts(T,null,phone)
  const teal=[0x217779,0xc15b32,0x506188,0x82455c,0x68713b][salt%5]
  const {torso,head,limbs}=build(()=>{
    oval(pad,0,.31,.176,.162,.236,.091)
    oval(teal,0,.33,.218,.15,.199,.078)
    oval(ink,0,.245,.28,.112,.076,.03)
    for(const s of [-1,1]){
      rod(pad,[s*.12,.49,.17],[s*.12,.523,-.05],.026)
      rod(pad,[s*.12,.523,-.05],[s*.135,.18,-.08],.023)
    }
  },()=>{
    oval(teal,0,.082,0,.1,.063,.109)
    oval(teal,0,.064,-.097,.099,.009,.089)
  },()=>{
    const f=bone()
    oval(white,0,-.018,-.055,.055,.049,.13)
    oval(ink,0,-.052,-.055,.058,.022,.132)
    return f
  },()=>{
    loft([[0,.05,.05],[.11,.051,.051]],shirt)
    loft([[.1,.046,.046],[.32,.029,.029]],light)
    const h=bone()
    oval(light,0,-.032,0,.036,.061,.042)
    return h
  })
  // Dye just the shirt and sleeves, leaving the face and hands untouched.
  const base=new T.Color(shirt)
  const dye=new T.Color([0xc2b490,0x894331,0x597a82,0x57634b,0xe5d5ad,0xb1834d,0x626777][salt%7])
  const deform=batch(true)
  const colors=group.children[0].geometry.getAttribute('color')
  for(let i=0;i<colors.count;i++){
    if(Math.abs(colors.getX(i)-base.r)<.0001 && Math.abs(colors.getY(i)-base.g)<.0001)
      colors.setXYZ(i,dye.r,dye.g,dye.b)
  }
  group.scale.set(1+.035*(salt%5-2),.96+.024*(salt%4),1)
  function update(dt,v,t){
    const w=Math.min(1,Math.abs(v[7])/2), run=Math.min(1,Math.max(0,(v[7]-3.2)/3)), f=v[8]
    const sit=v[5]===1.2
    torso.position.set(.024*w*Math.cos(f),sit?.21:.967+w*(.026+.05*run)*Math.cos(2*f),0)
    torso.rotation.set(sit?-.14:-w*(.06+.19*run),.16*w*Math.sin(f),0)
    head.position.set(0,.667,-.025).applyQuaternion(torso.quaternion).add(torso.position)
    for(const {s,hip,knee,foot,thigh,shin,shoulder,elbow,sleeve,fore,hand} of limbs){
      const swing=s*w*Math.sin(f),lift=w*Math.max(0,s*Math.cos(f))
      hip.set(.098*s,0,0).add(torso.position)
      foot.position.set(.111*s,.075+lift*(.15+.31*run),-(.3+.15*run)*swing+.2*run*lift)
      foot.rotation.x=-lift*(.4+.9*run)
      if(sit) foot.position.set(.24*s,.075,-.63)
      joint(knee,hip,foot.position,.08*s,sit?1:0,-1,.46)
      segment(thigh,hip,knee,.44);segment(shin,knee,foot.position,.42)
      shoulder.set(.194*s,.492,0).applyQuaternion(torso.quaternion).add(torso.position)
      hand.position.copy(shoulder)
      hand.position.x+=s*.076
      hand.position.y+=-.63+w*(.1+.23*run)+.09*swing*swing
      hand.position.z+=-.1-.07*run+.34*swing
      if(sit) hand.position.set(.205*s,.49,-.44)
      if(s===1 && v[5]===1){
        // Bend at the elbow. Keep the palm upright even at the ends of the arc.
        elbow.copy(shoulder)
        elbow.x+=.30; elbow.y+=.075; elbow.z-=.045
        const a=.52*Math.sin(9*t)
        hand.position.set(.31*Math.sin(a),.31*Math.cos(a),-.055).add(elbow)
        hand.rotation.z=Math.PI-a
      }else{
        hand.rotation.z=0
        joint(elbow,shoulder,hand.position,s*.33,-.45,1,.333)
      }
      segment(sleeve,shoulder,elbow,.31);segment(fore,elbow,hand.position,.334)
    }
    deform()
  }
  return {group,update}
}
