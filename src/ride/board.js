import {personParts} from './person.js'
export function makeSup({T, env, phone=false}) {
  const {sin,cos,PI,abs,max,min,sqrt}=Math,tau=2*PI
  const wake=new T.Group(),parts=personParts(T,env,phone)
  const {group,cloth,V,mix,ease,white,teal,pad,ink,orange,skin,light,hair,shirt,shorts,sides,bone,loft,oval,rod,batch,segment,joint,dir,up,build,pos,col}=parts
  deck(T,parts)
  const water=tracesFor(T,phone,wake,ease)
  function vest(){
  // Rear flotation panel, piping, split fronts and webbing.
  loft([[.167,.15,.028,0,.103],[.2,.167,.041,0,.104],[.365,.175,.043,0,.105],[.46,.143,.034,0,.103],[.492,.122,.021,0,.084]],0xc86232,24,.54)
  for(const s of sides){
    loft([[.164,.063,.053,s*.102,-.089],[.32,.071,.063,s*.109,-.088],[.429,.048,.055,s*.125,-.087],[.513,.039,.047,s*.119,-.052],[.534,.036,.06,s*.117,.019],[.508+.03,.028,.044,s*.117,.052]],orange,16,.65)
    rod(orange,[s*.117,.52,.039],[s*.114,.458,.109],.038)
    rod(0x984625,[s*.071,.216,.146],[s*.086,.439,.141],.004)
    for(const y of [.224,.305]){
      oval(ink,s*.163,y,0,.031,.016,.124,12,.48)
      oval(ink,s*.105,y,-.146,.073,.016,.013,10,.45)
      oval(0x455458,s*.069,y,-.158,.023,.022,.006,10,.44)
    }
  }
  for(const y of [.224,.305])oval(ink,0,y,.141,.166,.016,.011,14,.427)
  oval(0xf3ad64,0,.407,.146,.056,.009,.004)
  }
  function hat(){
  loft([[.026,.159,.169],[.034,.163,.173],[.046,.108,.118],[.105,.102,.11],[.126,.088,.097],[.128,.059,.067]],0xd4b27a,36,1,
    (p,a,j)=>{if(j<2)p.y+=.012*cos(2*a)+.009*sin(a)})
  loft([[.045,.11,.12],[.071,.108,.117]],0x68513a,32)
  }
  function barefoot(s){
    if(s===1)loft([[.331,.038,.041],[.381,.039,.044]],ink)
    const foot=bone()
    loft([[-.071,.042,.115,0,-.047],[-.056,.049,.126,0,-.05],[-.034,.048,.12,0,-.05],[.007,.035,.065,0,-.012],[.035,.029,.035]],light,16,.78)
    for(let i=0;i<5;i++)oval(light,s*(i*.018-.035),-.055,-.179+.005*i,.011,.014,.025-i*.002,8)
    return foot
  }
  function grip(s){
    loft([[-.049,.029,.031],[0,.054,.054],[.065,.056,.055],[.153,.046,.049],[.19,.049,.048],[.211,.04,.039],[.23,.043,.042],[.244,.034,.034],[.264,.034,.035]],shirt)
    loft([[.24,.031,.03],[.297,.032,.031],[.34,.028,.027]],light)
    const hand=bone()
    oval(skin,s*.02,0,.009,.034,.05,.038,14,.78)
    for(let i=0;i<4;i++)oval(light,0,.033-i*.021,-.017,.033,.011,.015,10,.8)
    oval(light,-s*.017,.019,.016,.016,.031,.014)
    return hand
  }
  const {torso,head,limbs}=build(vest,hat,barefoot,grip)
  const paddle=bone(),length=1.92
  loft([[0,.055,.006,0,-.07],[.021,.091,.007,0,-.066],[.11,.096,.011,0,-.05],[.31,.074,.014,0,-.014],[.435,.028,.015],[.48,.014,.014]],0x18484f,18,.64)
  loft([[.052,.096,.009,0,-.061],[.068,.098,.01,0,-.058]],orange,18,.64)
  rod(ink,[0,.399,0],[0,length,0],.016,.014,14)
  rod(orange,[0,.51,0],[0,.54,0],.0165)
  oval(ink,0,length,0,.065,.019,.023,14,.75)
  const leash=[]
  for(let i=0;i<40;i++){leash.push(bone());rod(ink,[0,0,0],[0,1,0],.003,.003,6)}
  const deform=batch(true)
  const axis=V(),mid=V(),tip=V(),last=V(),next=V()
  let side
  function update(dt,s){
    const {phase:f,power,sit,t,turn,lean,brake}=s
    if(!dt||side===undefined)side=s.side
    side+=max(-4*dt,min(4*dt,s.side-side))
    const a=abs(side),sign=side<0?-1:1,swap=ease(1-a),q=power*(1-sit),work=q*(1-swap)
    const pull=ease((f-.08)/.42),returning=ease((f-.58)/.42)
    const reach=1-pull+returning,depth=f<.08?.55*ease(1-f/.08):f<.5?-sin(PI*(f-.08)/.42):ease((f-.5)/.14)*(1-.45*returning)
    const bend=.06+.42*reach*work+.12*sit
    torso.position.set((.078*side*work+.04*lean)*(1-sit),mix(1.096-.005*work,.21,sit),.078+.052*reach*work+.015*sit)
    torso.rotation.set(-bend,side*work*(reach*.8-.32)+turn*.11,-.105*side*work-.06*lean,'ZXY')
    head.position.set(0,.673,-.02).applyQuaternion(torso.quaternion).add(torso.position)
    head.rotation.set(-bend*.24,.48*sin(.77*t)*(1-q)+turn*.32+.11*side*work,-.04*lean,'YXZ')
    // Rotate the blade forward through horizontal during a transfer.
    const pitch=.28*reach-.213*(1-reach)+.06*brake
    const angle=mix(PI/2,.087+.025*turn*sign,q)
    axis.set(-sign*sin(angle),cos(angle)*cos(pitch),cos(angle)*sin(pitch))
    axis.multiplyScalar(1-swap);axis.z+=swap;axis.normalize()
    paddle.quaternion.setFromUnitVectors(up,axis)
    const yTip=depth<0?.31*depth:.10*depth
    mid.set(sign*mix(0,.35,q)*(1-swap),0,mix(-.28,-.294-.182*reach,q))
    mid.y=mix(mix(1.08-.626*sit,yTip+1.575*axis.y,q),1.22-.66*sit,swap)
    mid.y=max(mid.y,1.575*axis.y+yTip*q+.72*sit*(1-sit)+.05*swap)
    mid.z=mix(mid.z,-.37,swap)
    mid.y=max(mid.y,1.08-.626*sit+.23*sin(PI*q))
    paddle.position.copy(mid).addScaledVector(axis,-1.575)
    tip.set(0,0,-.07).applyQuaternion(paddle.quaternion)
    paddle.position.y-=tip.y*q*(1-swap)
    tip.add(paddle.position)
    for(let i=0;i<2;i++){
      const {s:r,hip,knee,foot,thigh,shin,shoulder,elbow,sleeve,fore,hand}=limbs[i]
      hip.set(.101*r,0,0).add(torso.position)
      foot.position.set(r*(.128+.37*ease(sit/.54)),.191+.04*sin(PI*sit)-.378*ease((sit-.5)*2),.052-.15*sit)
      foot.rotation.x=-ease((sit-.5)*2)*.71
      joint(knee,hip,foot.position,r*(.09+sit*1.7),sit,-1,.4595)
      segment(thigh,hip,knee,.44);segment(shin,knee,foot.position,.42)
      shoulder.set(r*.195,.487,0).applyQuaternion(torso.quaternion).add(torso.position)
      let grip=1.575-r*side*mix(.245,.307,q)
      if(r!==sign)grip+=.038*q*a
      dir.subVectors(shoulder,paddle.position)
      const proj=dir.dot(axis), margin=sqrt(max(0,.662**2-dir.lengthSq()+proj*proj))
      grip=max(.5,min(length,max(proj-margin,min(proj+margin,grip))))
      hand.position.copy(paddle.position).addScaledVector(axis,grip)
      hand.quaternion.copy(paddle.quaternion)
      joint(elbow,shoulder,hand.position,r*.65,-1,.025+.705*r*side-.45*swap-.32*work,.331)
      segment(sleeve,shoulder,elbow,.31);segment(fore,elbow,hand.position,.334)
    }
    const ankle=limbs[1].foot.position
    last.copy(ankle);last.y+=.066
    for(let i=0;i<leash.length;i++){
      const u=(i+1)/leash.length
      next.set(mix(ankle.x,.02,u)+.146*sin(PI*u)+.027*sin(16*PI*u),.141+.021*cos(16*PI*u)+(.096-.378*sit)*(1-u)**10,mix(ankle.z,1.72,u))
      segment(leash[i],last,next,1);last.copy(next)
    }
    deform()
    water(dt,s,tip)
  }
  return {group,wake,update}
}

function deck(T,parts) {
  const {sin,cos,PI,abs,max,min,sqrt}=Math
  const {white,teal,pad,ink,orange,sides,loft,oval,rod,batch,pos,col}=parts
  let {idx}=parts
  // Rounded rails, independent deck and rocker at the bow.
  const stations=[[-1.9,.009,.14],[-1.84,.089,.117],[-1.65,.188,.069],[-1.35,.274,.032],[-1,.332,.01],[-.65,.364,0],[0,.38,0],[.7,.367,0],[1.35,.332,.005],[1.75,.296,.018],[1.85,.26,.023],[1.9,.187,.026]]
  const rail=[[-1,white],[-.91,white],[-.69,white],[-.56,teal],[0,teal],[.34,teal],
    [.38,white],[.46,white],[.47,orange],[.58,orange],[.59,white],[.82,white],[.96,white],[1,white]]
  for(let j=0;j<stations.length;j++){
    const [z,w,r]=stations[j],base=pos.length/3,n=2*rail.length
    for(let i=0;i<n;i++){
      const side=i<n/2?1:-1,[h,c]=rail[side>0?n/2-1-i:i-n/2]
      pos.push(side*(w-min(.075,w*.9)*(1-sqrt(1-h*h))),.035+r+.075*h,z)
      col.push(...new T.Color(c).toArray())
      const l=base+i,b=base+(i+1)%n
      if(j)idx.push(l-n,l,b,b,b-n,l-n)
      if(i>0&&i<n-1){
        if(!j)idx.push(base,l,b)
        if(j===stations.length-1)idx.push(base,b,l)
      }
    }
  }
  loft([[-.71,.19,.003],[-.62,.29,.005],[0,.316,.005],[1.31,.271,.005],[1.63,.218,.004]],pad,24,.24,p=>p.set(p.x,.115-p.z+.035*max(0,p.y-1.15),p.y))
  for(let i=-13;i<=13;i++){
    const x=i*.021,z=1.55-.34*(i/13)**4
    rod(0x387478,[x,.12,-.61],[x,.121,1.15],.002)
    rod(0x387478,[x,.121,1.15],[x,.121+(z-1.15)*.035,z],.002)
  }
  loft([[-.265,.006,.043,0,1.72],[-.22,.009,.074,0,1.68],[-.03,.014,.137,0,1.56]],ink)
  oval(ink,0,.142,0,.022,.015,.111,12,.5)
  for(const s of sides)oval(ink,0,.126,s*.1,.028,.02,.022)
  oval(ink,0,.146,1.72,.061,.012,.061)
  oval(white,0,.156,1.72,.042,.009,.042)
  oval(0xc58d47,-.037,.235,-1.18,.159,.112,.235,20,.6)
  rod(ink,[-.17,.318,-1.32],[.094,.318,-1.32],.014)
  rod(0x405971,[-.226,.211,-.87],[.226,.211,-.87],.088,.085,20)
  for(const s of sides){
    oval(0x647787,s*.219,.211,-.87,.018,.068,.069)
    oval(ink,s*.115,.211,-.87,.019,.092,.092,16,.52)
    for(let i=0;i<3;i++){
      const z=-1.4+i*.33,w=.211+i*.036
      oval(ink,s*w,.136,z,.027,.016,.028)
      if(i===2)break
      const y=i?.31:.353
      rod(ink,[s*w,.14,z],[s*.106,y,z+.086],.005)
      rod(ink,[s*.106,y,z+.086],[-s*.106,y,z+.25],.005)
      rod(ink,[-s*.106,y,z+.25],[-s*(w+.036),.14,z+.33],.005)
    }
  }
  batch(false)

}

function tracesFor(T,phone,wake,ease) {
  const {sin,cos,PI,abs,max,min}=Math,tau=2*PI,idx=[]
  // Three samples across every crest give a transparent feather on both sides.
  const steps=phone?22:40, strips=14, stride=(steps+1)*3
  const wg=new T.BufferGeometry(),wp=new T.BufferAttribute(new Float32Array(stride*strips*3),3)
  const wc=new T.BufferAttribute(new Float32Array(stride*strips*4),4)
  for(let j=0;j<strips;j++)for(let k=0;k<steps;k++){
    const b=j*stride+k*3
    for(let i=b;i<b+2;i++)idx.push(i,i+1,i+3,i+1,i+4,i+3)
  }
  wg.setIndex(idx);wg.setAttribute('position',wp);wg.setAttribute('color',wc)
  const waterMat=new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,
    side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  waterMat.forceSinglePass=true
  const traces=new T.Mesh(wg,waterMat)
  // The nearby refracting sheet draws at .5 with NoBlending. Foam must come after it.
  wake.renderOrder=traces.renderOrder=1
  traces.frustumCulled=false;wake.add(traces)
  const marks=Array.from({length:10},()=>({age:10,x:0,z:0,y:0}))
  let wet=false
  function water(dt,s,point){
    const speed=abs(s.speed),fade=ease(speed/1.55),inWater=point.y<0
    if(!dt){for(const m of marks)m.age=10;wet=inWater}
    if(inWater!==wet){
      wet=inWater
      const m=marks[wet?0:1]
      m.age=0;m.x=point.x;m.z=point.z
    }
    for(let j=0;j<strips;j++){
      const sideSign=j%2?1:-1,m=marks[j-4],drop=j>=6
      if(m){
        if(m.age<2){m.age+=dt;m.z+=s.speed*dt}
        if(drop&&!wet&&marks[1].age>=(j-6)*.043&&marks[1].age-dt<=(j-6)*.043){
          m.age=0;m.x=point.x+.058*sin(j*4);m.y=max(.02,point.y);m.z=point.z
        }
      }
      for(let k=0;k<=steps;k++){
        const u=k/steps,b=j*stride+k*3
        let x,y=.018,z,dx,dz=0,alpha
        if(j<4){
          const bow=j<2
          z=bow?-1.79+u*5.7:1.23+u*4.4
          x=sideSign*((bow?.132+1.69*u:.25+.22*u)+.022*sin(14*u-3*s.t+j))
          // A broken crest wisps away downstream instead of drawing four straight lines.
          const swell=sin(43*u-4*s.t+j)+.61*sin(87*u-8*s.t+3*j)
          x+=sideSign*.035*swell*u
          dx=(bow?.03+.055*u:.056+.072*u)*(1+.28*swell)
          alpha=fade*(bow?.24:.15)*sin(PI*u)**.76*(.49+.28*swell)*(1-.6*u)
        }else{
          const age=m.age,r=.045+.42*age,a=tau*u
          x=m.x+r*cos(a);z=m.z+r*sin(a);dx=.032*cos(a);dz=.032*sin(a)
          alpha=.28*(1-ease(age/1.32))*(.24+.76*fade)*(.65+.32*sin(4*a+s.t))
          if(drop){
            x=m.x+sideSign*.1*age;z=m.z;dx=.006*sin(PI*u);dz=.003*sin(PI*u)
            y=m.y+.24*age-4.905*age*age+.024*u
            alpha=y>0?.56*sin(PI*u):0
          }
        }
        for(let i=-1;i<=1;i++){
          wp.setXYZ(b+i+1,x+i*dx,y,z+i*dz)
          wc.setXYZW(b+i+1,.68,.83,.81,i?0:alpha)
        }
      }
    }
    wp.needsUpdate=wc.needsUpdate=true
  }
  return water
}
