import {personParts} from './person.js'
export function makeRider({T,env,phone=false}){
  const parts=personParts(T,env,phone)
  const {group,cloth,V,bone,loft,oval,rod,build,batch,segment,joint,sides,
    shirt,light,skin,ink,white,idx}=parts
  const {sin,cos}=Math
  const canvas=0x73513c, flap=0xc5884f, web=0x514c38, leather=0x9f5837
  function pack(){
    loft([[.128,.109,.048,0,.162],[.15,.139,.072,0,.168,web],
      [.196,.143,.079,0,.17],[.345,.135,.069,0,.17],[.441,.124,.058,0,.163],
      [.466,.104,.04,0,.158]],canvas,24,.51,(p,a,j)=>p.z+=.004*sin(7*a+j))
    oval(flap,0,.39,.212,.138,.082,.043,20,.48)
    oval(canvas,0,.228,.25,.108,.062,.025,18,.42)
    oval(flap,0,.271,.27,.11,.021,.009,14,.45)
    for(const r of sides) {
      rod(leather,[r*.109,.19,.256],[r*.109,.26,.256],.005)
      rod(0xe4be85,[r*.067,.365,.261],[r*.101,.365,.248],.003)
      rod(web,[r*.102,.29,.249],[r*.125,.35,.199],.009)
    }
    rod(web,[-.036,.479,.157],[.036,.479,.157],.008)
    for(const r of sides){
      const x=r*.114,b=r*.078
      rod(web,[r*.034,.48,.157],[r*.056,.45,.156],.008)
      rod(web,[x,.432,.146],[x,.515,.051],.026)
      rod(canvas,[x,.515,.054],[x,.505,-.065],.028)
      rod(canvas,[x,.505,-.065],[r*.147,.342,-.083],.026)
      rod(web,[r*.147,.342,-.083],[r*.156,.21,.008],.016)
      rod(web,[r*.156,.21,.008],[x,.162,.16],.016)
      oval(leather,b,.346,.255,.015,.069,.006,12,.42)
      oval(ink,b,.319,.262,.019,.015,.006,10,.38)
      oval(0xdcb46b,b,.319,.268,.013,.008,.003,8,.4)
      rod(web,[r*.117,.165,.222],[r*.112,.313,.223],.004)
      rod(0xb2c0b7,[r*.068,.512,.057],[r*.191,.451,.076],.005)
    }
    oval(0xbac9c1,0,.513,.011,.095,.032,.081,18,.62)
  }
  function cap(){
    loft([[.007,.096,.115],[.026,.098,.118],[.072,.095,.114],[.108,.073,.085],
      [.128,.029,.036],[.13,.005,.006]],white,26)
    // Wraparound lenses sit below the brim, with the arms tucked behind the ears.
    for(const r of sides){
      oval(0x182d32,r*.046,-.016,-.103,.048,.025,.016,16,.75)
      rod(ink,[r*.084,-.007,-.1],[r*.096,.003,.015],.005)
      rod(0x527470,[r*.028,-.008,-.119],[r*.064,-.006,-.116],.002)
    }
    rod(ink,[-.088,-.003,-.106],[.088,-.003,-.106],.004)
    oval(white,0,.021,-.104,.094,.012,.075,20,.69)
    oval(canvas,0,.016,.113,.048,.011,.005)
    oval(canvas,0,.13,0,.011,.006,.011)
    for(const r of sides)rod(canvas,[r*.039,.021,.105],[r*.033,.091,.087],.002)
  }
  function trainer(){
    loft([[.266,.042,.046],[.277,.043,.047],[.292,.041,.045,0,0,canvas],
      [.301,.04,.043],[.368,.036,.039],[.433,.037,.04]],white,16)
    const foot=bone()
    loft([[-.078,.049,.131,0,-.055,ink],[-.071,.052,.135,0,-.055],
      [-.056,.052,.135,0,-.055],[-.052,.05,.134,0,-.055,web],
      [-.029,.05,.127,0,-.051],[.008,.044,.086,0,-.012],[.022,.04,.061,0,.008]],canvas,18,.62)
    oval(leather,0,-.012,.073,.025,.029,.007,10,.52)
    for(let i=0;i<3;i++)rod(white,[-.03,-.022+i*.009,-.119+i*.018],[.03,-.018+i*.009,-.113+i*.018],.004)
    return foot
  }
  let start
  const visible=[]
  function grip(r){
    loft([[-.044,.034,.036],[0,.051,.054],[.058,.049,.05],[.081,.055,.055],
      [.098,.05,.052],[.111,.054,.053],[.129,.048,.048]],shirt,16)
    if(!phone)loft([[.103,.054,.055],[.108,.055,.055]],0xb4c6bf)
    loft([[.112,.044,.044],[.16,.044,.045],[.273,.028,.029],[.331,.03,.032]],light,16)
    const hand=bone()
    oval(skin,0,.02,.012,.049,.023,.039,14,.72)
    for(let i=0;i<4;i++){
      const x=r*(i-.5*3)*.021
      oval(light,x,.005,-.023,.011,.028,.014,10)
      oval(skin,x,-.018,-.011,.011,.011,.02,8)
    }
    oval(light,-r*.039,-.006,.018,.015,.023,.022)
    return hand
  }
  const {torso,head,limbs}=build(pack,cap,trainer,grip,
    on=>{
      if(on)start=idx.length
      else for(let i=start;i<idx.length;i++)visible.push(idx[i])
    })
  const full=idx.length
  for(const index of visible)idx.push(index)
  const deform=batch(true),geometry=group.children[0].geometry
  geometry.setDrawRange(0,full)
  const contact=V()
  function update(dt,s){
    const {crank=0,steer=0,effort=0,stand=0,stop=0,brake=0,lean=0,look=0,t=0}=s
    const pedal=sin(crank),level=cos(crank),work=effort*(1-stop),rise=stand*(1-stop)
    const rock=level*(.016*work+.026*rise)
    const bend=.61+.12*work+.21*rise-.38*stop-.045*brake
    torso.position.set(rock-.065*stop,1.074+.074*rise-.147*stop+.006*work*level*level,
      -.244-.195*rise-.215*stop+.019*brake)
    torso.rotation.set(-bend,steer*.39,-rock*.72+.08*lean,'ZXY')
    head.position.set(0,.667,-.025).applyQuaternion(torso.quaternion).add(torso.position)
    head.rotation.set(-.19*bend,look+steer*.58+.47*stop*sin(t*1.27),.13*lean,'YXZ')
    for(let i=0;i<2;i++){
      const {s:r,hip,knee,foot,thigh,shin,shoulder,elbow,sleeve,fore,hand}=limbs[i]
      hip.set(.098*r,0,0).add(torso.position)
      const down=i===0?stop:0
      foot.rotation.x=(-.095+.128*r*pedal+.055*r*level-.09*rise)*(1-down)
      contact.set(0,-.078,-.075).applyQuaternion(foot.quaternion)
      foot.position.set(r*.137,.334+r*.17*pedal,-.438+r*.17*level).sub(contact)
      foot.position.lerp(ground,down)
      foot.position.x-=.09*sin(Math.PI*down)
      joint(knee,hip,foot.position,r*(.115+.39*down),0,-1,.4595)
      segment(thigh,hip,knee,.44);segment(shin,knee,foot.position,.42)
      shoulder.set(.194*r,.492,0).applyQuaternion(torso.quaternion).add(torso.position)
      const x=r*.31,z=-.95+.31*.14+.891
      hand.position.set(x*cos(steer)+z*sin(steer),1.014,-.891+z*cos(steer)-x*sin(steer))
      hand.rotation.y=steer-r*Math.atan(.14)
      joint(elbow,shoulder,hand.position,r*.47,-.58,.87,.333)
      segment(sleeve,shoulder,elbow,.31);segment(fore,elbow,hand.position,.334)
    }
    geometry.setDrawRange(s.eyes?full:0,s.eyes?visible.length:full)
    deform()
  }
  const ground=V(-.298,.078,-.385)
  function dispose(){geometry.dispose();cloth.dispose()}
  return {group,update,dispose}
}

// The old page loaded a binary frame. Build it around the rig's actual pedal and grip anchors.
export function bicycle(T,phone) {
  const {group,bone,rod,oval,batch} = personParts(T,null,phone)
  const ink=0x1b2024, alloy=0x88969a, paint=0xb93e1a, rubber=0x232322
  bone()
  const hub=[0,.368,0],front=[0,.368,-1.12],bb=[0,.334,-.438],seat=[0,.96,-.254],head=[0,.86,-.91]
  rod(paint,bb,seat,.022)
  rod(paint,bb,head,.035,.023)
  rod(paint,[0,.823,-.29],head,.026,.021)
  rod(ink,head,[0,1.014,-.95],.019)
  oval(ink,0,.966,-.245,.091,.038,.138)
  rod(ink,[0,.86,-.273],[0,.86,-.166],.019)
  oval(0xe62913,0,.86,-.147,.041,.025,.013)
  for (const r of [-1,1]) {
    const rear=[r*.069,hub[1],0]
    rod(paint,rear,[0,.82,-.29],.011)
    rod(paint,rear,bb,.014)
    rod(ink,[r*.063,front[1],front[2]],head,.02)
    rod(alloy,[0,1.014,-.95],[r*.34,1.014,-.902],.012)
    rod(rubber,[r*.239,1.014,-.916],[r*.36,1.014,-.899],.018)
    rod(ink,[.07,.368+.04*r,0],[.07,.334+.09*r,-.438],.004)
  }
  // Bottle cage and cable housings catch light against the darker frame.
  rod(alloy,[0,.472,-.46],[0,.669,-.637],.037)
  rod(ink,[0,.669,-.637],[0,.692,-.658],.035,.02)
  rod(paint,[0,.692,-.658],[0,.707,-.67],.018)
  for(const r of [-1,1]){
    rod(alloy,[r*.235,1,-.919],[r*.313,.981,-.956],.006)
    const last=[r*.235,1,-.919]
    for(let j=1;j<=12;j++){
      const f=j/12
      const next=[r*(.235-.21*f),1-.25*f-.08*Math.sin(f*Math.PI),-.919-.114*Math.sin(f*Math.PI)]
      rod(ink,last,next,.003)
      last.splice(0,3,...next)
    }
  }
  rod(ink,[.06,.334,-.438],[.077,.334,-.438],.09,.09,28)
  const wheels=[0,-1.12].map(z=>{
    const wheel=bone()
    wheel.position.set(0,.368,z)
    const point=(a,r)=>[0,r*Math.sin(a),r*Math.cos(a)]
    const n=phone?32:56
    rod(alloy,[-.065,0,0],[.065,0,0],.024)
    for(let i=0;i<n;i++) {
      const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n
      rod(rubber,point(a,.341),point(b,.341),.027)
      rod(alloy,point(a,.308),point(b,.308),.009)
      if(!(i%2))rod(alloy,[i%4?.035:-.035,0,0],point(a,.309),.0016)
    }
    rod(0xf3ae32,point(0,.155),point(0,.249),.012)
    return wheel
  })
  const crank=bone()
  crank.position.set(...bb)
  for(const r of [-1,1]){
    rod(alloy,[r*.084,0,0],[r*.084,0,r*.17],.013)
    rod(ink,[r*.083,0,r*.17],[r*.179,0,r*.17],.014)
  }
  const deform=batch(true)
  return {group,spin(angle,pedal){
    for(const wheel of wheels)wheel.rotation.x=-angle
    crank.rotation.x=-pedal
    deform()
  }}
}
