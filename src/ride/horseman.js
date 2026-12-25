import {personParts} from './person.js'
import {mount} from './mount.js'
export function makeHorseman({T,env,phone=false,salt=0}){
  const p=personParts(T,env,phone)
  const {group,cloth,V,bone,loft,oval,rod,batch,segment,joint,build,sides,mix,ease}=p
  const {sin,cos,PI,max,min,abs,exp}=Math, tau=PI*2
  const bay=0x995331,dun=0xb16b40,shade=0x703921,hair=0x291c1b,hoof=0x3c3430,
    hide=0x48261e,oak=0x864729,gold=0xd6a55b,red=0x96382a,cream=0xffebbf,black=0x191921
  function line(c,r,q=r,n=6){
    const b=bone()
    rod(c,[0,0,0],[0,1,0],r,q,n)
    return b
  }
  const {body,neck,skull,ears,tail,steps,legs}=mount(T,p,phone,salt)
  function hat(){
    loft([[.047,.11,.127],[.113,.104,.119],[.19,.074,.087,0,.013],
      [.317,.019,.024,0,.041],[.348,.004,.004,0,.042,gold]],0x572d28,24)
    loft([[.01,.101,.117],[.029,.123,.143],[.091,.12,.138],[.112,.104,.124]],0x3a2521,28,1,
      (v,a,j)=>{v.y+=.007*sin(13*a+j)+.038*max(0,sin(a)*-1)-.032*sin(a)**2})
    for(const r of sides){
      oval(hair,r*.092,.006,.022,.032,.081,.084)
      rod(gold,[r*.091,.105,-.043],[0,.336,.04],.004)
    }
  }
  function boots(){
    loft([[0,.059,.061],[.079,.068,.071],[.136,.064,.066],[.351,.045,.049],[.434,.046,.05]],hide,14)
    const b=bone()
    oval(hide,0,-.022,-.05,.053,.065,.13,16,.7)
    oval(hair,0,-.073,-.056,.054,.017,.134,12,.53)
    rod(gold,[-.07,-.092,-.091],[.07,-.092,-.091],.009)
    for(const r of sides)rod(gold,[r*.07,-.092,-.091],[0,.083,-.091],.009)
    return b
  }
  function grip(r){
    rod(0x292635,[0,0,0],[0,.331,0],.058,.036,12)
    rod(hide,[0,.194,0],[0,.32,0],.055,.042)
    const b=bone()
    oval(p.skin,0,0,0,.044,.054,.042)
    oval(p.light,-r*.026,.021,-.019,.019,.022,.034)
    return b
  }
  const start=p.col.length
  const {torso,head,limbs}=build(()=>{
    loft([[.115,.18,.136],[.181,.163,.121]],hide,20,.8)
    oval(gold,0,.144,-.129,.04,.031,.01)
    oval(black,0,.45,.026,.25,.088,.135,20)
  },hat,boots,grip)
  const tint=new T.Color()
  for(let i=start;i<p.col.length;i+=3){
    const c=tint.fromArray(p.col,i).getHex()
    if(c===p.shirt||c===p.shorts||c===0x415263||((c===p.light||c===p.skin)&&p.pos[i+1]>.22))
      tint.set(c===p.shirt?0x2b2835:0x24212a).toArray(p.col,i)
  }
  const gear=bone()
  rod(hide,[-.305,.177,.17],[-.419,-.371,-.336],.081,.045,12)
  rod(oak,[.408,-.315,-.266],[.32,.177,.191],.066,.106,14)
  rod(gold,[.323,.15,.166],[.319,.18,.194],.11,.111,14)
  for(let i=0;i<12;i++){
    const x=.32+.039*(i%4-1.5),y=.37+.034*sin(i*2),z=.36+.055*((i/4|0)-1)
    rod(oak,[x,.123,z-.244],[x,y,z],.005)
    rod(i%3?cream:red,[x,y-.078,z-.078],[x,y,z],.017,.009,5)
  }
  const fox=sides.map(r=>{
    const root=bone()
    loft([[-.256,.044,.043],[-.144,.043,.042],[0,.019,.022]],0xb64918,14)
    const end=bone()
    loft([[-.264,.005,.005,0,0,cream],[-.192,.045,.043,0,0,cream],[-.175,.05,.049,0,0,0x883416],
      [-.093,.053,.056],[.017,.043,.043]],0xca591d,14)
    return {root,end,a:.51,b:.51,v:0,w:0,r}
  })
  const reins=sides.map(r=>({r,a:line(hide,.006),b:line(hide,.006),bit:V(),mid:V()}))
  const count=18
  const bow=sides.map(r=>{
    const parts=[]
    for(let j=0;j<count;j++){
      const radius=.018-.011*j/count
      parts.push(line(j<3?hide:j>=16?gold:oak,radius,radius-.0006,8))
      if(!j)for(let k=0;k<4;k++)rod(0xb6824a,[0,.08+k*.24,0],[0,.16+k*.24,0],.019,.019,8)
    }
    parts.push(line(cream,.002))
    return {r,parts,tip:V()}
  })
  function shaft(){
    rod(0xc69152,[0,0,0],[0,0,-.746],.005)
    rod(0x736f69,[0,0,-.74],[0,0,-.8],.014,.0005)
    for(const r of sides)rod(cream,[0,r*.012,-.018],[0,r*.004,-.121],.009,.004,5)
  }
  const nocked=bone()
  shaft()
  const deform=batch(true),geo=group.children[0].geometry
  shaft()
  const ag=new T.BufferGeometry()
  ag.setAttribute('position',new T.Float32BufferAttribute(p.pos,3))
  ag.setAttribute('color',new T.Float32BufferAttribute(p.col,3))
  ag.setIndex(p.idx);ag.computeVertexNormals()
  const arrow=new T.Mesh(ag,cloth)
  cloth.roughness=.75
  const pixels=new Uint8Array(128*128*4)
  let seed=71^salt
  for(let i=0;i<128*128;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    // Streaks in the nap follow the bind-pose UVs as the rig moves.
    const u=tau*(i%128)/128,v=tau*(i>>7)/128
    const k=Math.min(255,217+(seed>>>27)+10*sin(17*v+sin(4*u))+7*cos(5*v+2*u))
    pixels.set([k,k,k,255],4*i)
  }
  const tex=cloth.map=new T.DataTexture(pixels,128,128)
  tex.needsUpdate=true;tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter
  function uv(g){
    const a=g.attributes.position,u=new T.BufferAttribute(new Float32Array(2*a.count),2)
    for(let i=0;i<a.count;i++){
      const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
      u.setXY(i,3*z+2*x,3*y-x)
    }
    g.setAttribute('uv',u)
  }
  uv(geo);uv(ag)
  const cols=phone?20:36,rows=phone?32:56,cape=new T.BufferGeometry(),faces=[],colors=[]
  const cp=new T.BufferAttribute(new Float32Array((cols+1)*(rows+1)*3),3)
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const a=j*(cols+1)+i
    // Felt binding with a stepped woven hem, echoing the saddle blanket.
    const edge=i===0||i===cols||j===rows
    const stitch=j===rows-2-(i%2)
    tint.set(edge?0x734334:stitch?0xc18b48:0x24232a).toArray(colors,a*3)
    if(i*j)faces.push(a-cols-2,a-1,a,a,a-cols-1,a-cols-2)
  }
  cape.setAttribute('position',cp);cape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const cn=new T.BufferAttribute(new Float32Array(cp.array.length),3)
  cape.setAttribute('normal',cn)
  cape.setIndex(faces);uv(cape)
  // In bind pose the whole mantle starts at the origin. Give the grain stable cloth coordinates.
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++)
    cape.attributes.uv.setXY(j*(cols+1)+i,2*i/cols,4*j/rows)
  const mantle=new T.Mesh(cape,cloth)
  mantle.userData.deform=true;mantle.frustumCulled=false;mantle.castShadow=true;group.add(mantle)
  const rig=new T.Group()
  rig.add(group)
  return animate(T,p,{body,neck,skull,ears,tail,steps,legs,torso,head,limbs,gear,fox,reins,
    count,bow,nocked,deform,arrow,cols,rows,cp,cn,rig})
}

function animate(T,p,parts){
  const {body,neck,skull,ears,tail,steps,legs,torso,head,limbs,gear,fox,reins,
    count,bow,nocked,deform,arrow,cols,rows,cp,cn,rig}=parts
  const {group,V,segment,joint,sides,mix,ease}=p
  const {sin,cos,PI,max,min,abs,exp}=Math,tau=2*PI
  const tmp=V(),other=V(),axis=V(),nock=V(),aim=new T.Quaternion(),tip=V()
  const left=limbs[0].hand.position,right=limbs[1].hand.position
  const origin=V(),direction=V(),shot={origin,direction}
  function muzzle(out=shot){
    rig.updateWorldMatrix(true,false)
    origin.copy(nock).applyMatrix4(rig.matrixWorld)
    direction.copy(axis).transformDirection(rig.matrixWorld)
    if(out.isVector3){out.copy(origin);return direction}
    if(out!==shot){
      if(out.origin)out.origin.copy(origin);else out.origin=origin
      if(out.direction)out.direction.copy(direction);else out.direction=direction
    }
    return out
  }
  let idle=0
  function update(dt,s){
    const {phase=0,gait=0,speed=0,turn=0,slope=0,lean=0,draw=0,aimYaw=0,aimPitch=0,loose=99,rear=0,t=0}=s
    const k=min(3,Math.floor(gait)),f=gait-k,a=steps[k],b=steps[k+1],d=mix(a[4],b[4],f)
    const run=min(1,speed/12),move=min(1,gait),cycle=tau*phase
    idle=gait<.01?idle+dt:0
    const rest=ease((idle-5)/2),beat=mix(sin(cycle*2),-cos(cycle),ease(gait-2))
    const bounce=(.012+.061*run)*beat*move+.006*sin(t*2.1)
    const tilt=rear*.74
    group.rotation.x=slope+tilt
    group.position.set(0,.55*sin(tilt),.55*(1-cos(tilt)))
    body.position.y=bounce;body.scale.y=1+.003*sin(t*2.1)
    const nod=.09*beat*move+.027*sin(t*1.64)+.13*rear
    neck.position.set(0,1.191+bounce,-.557)
    neck.scale.y=1+.19*run
    neck.rotation.set(nod-.43*run,.17*turn,0)
    skull.position.set(0,.49*neck.scale.y,-.316).applyQuaternion(neck.quaternion).add(neck.position)
    const shake=max(0,cos(t*.48))**44*sin(t*18)*(1-move)
    skull.rotation.set(nod*1.4+.055*sin(t*1.43),turn*.26+.24*shake,shake*.15)
    for(let i=0;i<2;i++){
      const r=sides[i],ear=ears[i]
      ear.position.set(.079*r,.084,-.042).applyQuaternion(skull.quaternion).add(skull.position)
      ear.rotation.set(-.13+.22*sin(3*t+r),turn*.2,-r*.27)
    }
    tmp.set(0,1.309+bounce,.771)
    for(let i=0;i<4;i++){
      const h=tail[i]
      h.position.copy(tmp)
      h.rotation.set(-.11-.65*Number(i===0)-run*.81+.12*sin(cycle-i),0,.21*sin(2.8*t-i*.6)+.24*turn)
      tmp.set(0,-.287,0).applyQuaternion(h.quaternion).add(h.position)
    }
    // Stride period is shared with the controller through strideSeconds().
    const seconds=strideSeconds(gait,speed)
    for(let i=0;i<4;i++){
      const l=legs[i],{front,r,A,B,C,D,foot}=l
      const u=(phase-mix(a[i],b[i],f)+2)%1,v=max(0,(u-d)/max(.0001,1-d))
      const lift=sin(PI*v)**2*move,relax=i===2?rest:0,fold=front?rear:0
      const fast=ease(gait-2)
      const recovery=(1-d)*v*(1-v)*(1-2*v)
      const travel=speed*seconds*(u<=d?u-d*.5:
        d*(.5-ease(v))+recovery*(1-fast*ease(12*v*(1-v))))
      foot.position.set(r*(.185+(front?-.047:.055)*fast),.001+lift*(.144+.146*run)+front*fast*.269*sin(PI*v)**.69+.082*relax+.45*fold,
        (front?-.554:.55)+travel-.21*relax+.221*fold)
      foot.position.y+=s.contact(foot.position.x,foot.position.z)
      l.stance=u<d&&!relax&&!fold
      foot.rotation.x=-.69*lift-.72*fold
      A.set(r*.19,1.075+bounce,front?-.548:.518)
      D.set(foot.position.x,foot.position.y+.167,foot.position.z+.054)
      C.lerpVectors(D,A,.34)
      C.z+=(front?-.026:.124)+(front?-.265:.116)*lift-.26*fold
      C.y+=lift*.068
      if(front){
        const tuck=fast*sin(PI*v)**.85
        C.z=mix(C.z,-.923-.26*ease(v),tuck)
        C.y=mix(C.y,.523+bounce,tuck)
      }
      B.lerpVectors(A,C,.481)
      B.z+=front?.123+.093*lift:-.181-.092*lift
      segment(l.upper,A,B,1);segment(l.lower,B,C,1);segment(l.cannon,C,D,1)
      tmp.set(0,.084,0).applyQuaternion(foot.quaternion).add(foot.position)
      segment(l.pastern,D,tmp,1)
    }
    const release=loose>=0&&loose<.45?1-ease((loose-.12)/.33):0
    const ready=max(ease(draw*3),release),yaw=aimYaw*ready
    const rise=run*(.088+.05*beat)
    torso.position.set(-.046*turn,1.512+bounce+rise,-.04*run)
    torso.rotation.set(-.07-run*.39*(1-ready)-.23*rear,yaw-1.04*ready,lean*.22,'YXZ')
    head.position.set(0,.666,-.024).applyQuaternion(torso.quaternion).add(torso.position)
    head.rotation.set(.48*aimPitch*ready-.08*run,yaw+.2*turn*(1-ready),lean*.1,'YXZ')
    gear.position.copy(torso.position)
    for(let i=0;i<2;i++){
      const h=fox[i],r=h.r
      h.root.position.set(.071*r,.111,.096).applyQuaternion(head.quaternion).add(head.position)
      const target=.51+run*.81+.18*sin(cycle+r)*move+.06*sin(t*3+r)
      const step=min(dt,.05)
      h.v+=step*(91*(target-h.a)-14*h.v);h.a+=h.v*step
      h.w+=step*(66*(h.a-h.b)-10*h.w);h.b+=h.w*step
      h.root.rotation.set(-h.a,0,r*.215+.12*sin(t*4))
      h.end.position.set(0,-.235,0).applyQuaternion(h.root.quaternion).add(h.root.position)
      h.end.rotation.set(-h.b,0,r*.128+.19*sin(t*4-r))
    }
    drape({rows,cols,cp,cn,torso,tmp,other,tip,ease,t,bounce,rise,run,turn})

    tmp.set(0,1,0);aim.setFromAxisAngle(tmp,yaw)
    tmp.set(1,0,0);aim.multiply(pitch.setFromAxisAngle(tmp,aimPitch*ready))
    axis.set(0,0,-1).applyQuaternion(aim)
    tmp.set(.098,-.056,-.073).applyQuaternion(aim).add(head.position)
    left.set(-.49,1.504+bounce+rise,-.285).lerp(other.copy(tmp).addScaledVector(axis,.668),ready)
    const hum=loose>=0?.043*exp(-loose*27)*sin(loose*235):0
    nock.copy(left).addScaledVector(axis,-.157-.511*draw+hum)
    right.set(.31,1.454+bounce+rise,-.174).lerp(nock,ready)
    if(release)right.lerp(tmp.addScaledVector(axis,-.152*sin(min(1,loose*7)*1.57)),release)
    limbs[1].hand.quaternion.copy(aim)
    limbs[0].hand.quaternion.copy(aim)
    nocked.position.copy(nock);nocked.quaternion.copy(aim)
    if(draw<=0||release){
      nocked.position.set(0,1,0);nocked.scale.setScalar(.001)
    }else{
      nocked.scale.setScalar(1)
    }
    for(let i=0;i<2;i++){
      const l=limbs[i],r=l.s,h=reins[i],q=bow[i]
      l.hip.set(r*.128,0,0).add(torso.position)
      l.foot.position.set(.409*r,.836+bounce,-.119)
      l.foot.rotation.x=.185
      joint(l.knee,l.hip,l.foot.position,r*1.34,0,-.79,.453)
      segment(l.thigh,l.hip,l.knee,.44);segment(l.shin,l.knee,l.foot.position,.42)
      l.shoulder.set(.194*r,.492,0).applyQuaternion(torso.quaternion).add(torso.position)
      tmp.set(.62*r,-.83+ready*.89,.89).applyQuaternion(aim)
      joint(l.elbow,l.shoulder,l.hand.position,tmp.x,tmp.y,tmp.z,.339)
      segment(l.sleeve,l.shoulder,l.elbow,.31);segment(l.fore,l.elbow,l.hand.position,.333)
      h.bit.set(r*.11,-.441,-.224).applyQuaternion(skull.quaternion).add(skull.position)
      tmp.set(-.118,1.574+bounce,-.348).lerp(left,1-ready)
      h.mid.lerpVectors(h.bit,tmp,.5);h.mid.y-=.076;h.mid.x+=r*.143
      segment(h.a,h.bit,h.mid,1);segment(h.b,h.mid,tmp,1)
      other.copy(left)
      for(let j=0;j<count;j++){
        const u=(j+1)/count
        const y=u*(.625-.081*draw)
        const z=(.15+.213*draw)*ease((u-.125)/.85)-(.086+.024*draw)*ease((u-.78)/.22)
        q.tip.set(-y*.13*(1-ready),r*y*(.74+.26*ready),z-r*y*.66*(1-ready)).applyQuaternion(aim).add(left)
        segment(q.parts[j],other,q.tip,1);other.copy(q.tip)
      }
      segment(q.parts[count],q.tip,nock,1)
    }
    deform()
  }
  const pitch=new T.Quaternion()
  function strideSeconds(gait,speed){
    const k=min(3,Math.floor(gait)),duty=mix(steps[k][4],steps[k+1][4],gait-k)
    return min(1.12-.151*gait,(1.31+.14*gait-.54*ease(gait-2))/max(.01,speed)/duty)
  }
  return {group:rig,arrow,update,muzzle,strideSeconds}
}

function drape({rows,cols,cp,cn,torso,tmp,other,tip,ease,t,bounce,rise,run,turn}){
    const {sin,cos,max,min}=Math,mix=(a,b,f)=>a+(b-a)*f
    for(let j=0;j<=rows;j++){
      const u=j/rows,c=ease(u/.34),trail=max(0,(u-.34)/.66)
      for(let i=0;i<=cols;i++){
        const w=2*i/cols-1,edge=w*w
        const ripple=sin(16*w+u*4+sin(t*3))*(.017+.016*u)
        tmp.set(w*.225,.48-.39*c,.129+ripple+.13*c).applyQuaternion(torso.quaternion).add(torso.position)
        const hem=(.048*sin(9*w)+.027*cos(17*w))*trail**7
        const wave=run*trail*(.081*sin(7*t-trail*21+w*2)+.031*sin(t*12-trail*25+w*5))
        const drop=.64*ease((trail-.52)/.55)+.095*trail+.128*ease(trail*2.8)
        const y=1.615+bounce+rise+ripple+wave+hem-mix(drop,.22*trail**2,run)-edge*(.08+.129*trail)
        const z=mix(.319+.78*ease(trail*1.28)+.073*trail,.319+1.37*trail,run)
        cp.setXYZ(j*(cols+1)+i,mix(tmp.x,w*(.33+.126*trail)+turn*.172*trail,c),
          mix(tmp.y,y,c),mix(tmp.z,z-.109*edge*trail+hem*run,c))
      }
    }
    cp.needsUpdate=true
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const a=j*(cols+1)+i,l=a-(i>0?1:0),r=a+(i<cols?1:0)
      const b=a-(j>0?cols+1:0),e=a+(j<rows?cols+1:0)
      tmp.fromBufferAttribute(cp,r).sub(other.fromBufferAttribute(cp,l))
      tip.fromBufferAttribute(cp,e).sub(other.fromBufferAttribute(cp,b)).cross(tmp).normalize()
      cn.setXYZ(a,tip.x,tip.y,tip.z)
    }
    cn.needsUpdate=true
}
