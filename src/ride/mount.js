// LH, LF, RH, RF touchdown phases and duty cycles. Unwrap across gait changes.
function gaitSteps(){
  return [[0,0,0,0,1],[0,.25,.5,.75,.65],[0,.5,.5,1,.43],
    [0,.23,.23,.46,.36],[0,.29,.145,.45,.292]]
}

export function mount(T,p,phone,salt,tack=true,palette={}){
  const {group,cloth,V,bone,loft,oval,rod,batch,segment,joint,build,sides,mix,ease}=p
  const {sin,cos,PI,max,min,abs,exp}=Math, tau=PI*2
  const bay=palette.coat??[0x90502e,0x714231,0x9c6540,0x522f23][salt%4],hair=palette.mane??0x291c1b,hoof=palette.hoof??0x3c3430,
    hide=0x48261e,oak=0x864729,gold=0xd6a55b,red=0x96382a,cream=0xffebbf,black=0x191921
  function line(c,r,q=r,n=6){
    const b=bone()
    rod(c,[0,0,0],[0,1,0],r,q,n)
    return b
  }
  const body=bone()
  // One transverse loft from breast to dock. Sections give z, half width, floor and topline.
  const barrel=[
    [-.89,.042,.956,1.101],[-.866,.147,.842,1.206],[-.804,.241,.767,1.315],
    [-.71,.303,.728,1.387],[-.59,.337,.709,1.43],[-.48,.341,.705,1.428],
    [-.35,.332,.688,1.401],[-.17,.356,.672,1.37],[.04,.365,.678,1.36],
    [.21,.345,.707,1.378],[.34,.327,.755,1.411],[.48,.348,.779,1.433],
    [.6,.349,.794,1.423],[.716,.31,.835,1.391],[.805,.242,.895,1.331],
    [.867,.149,.972,1.258],[.891,.045,1.05,1.173]]
  const coat=new T.Color(bay),belly=new T.Color(palette.belly??0xcf9060),stripe=new T.Color(hair)
  const sections=barrel.map(([z,w,low,high])=>[z,w,(high-low)/2,0,(high+low)/2])
  loft(sections,bay,phone?52:48,1,(v,a,j)=>{
    const z=v.y,h=sin(a),d=sections[j][2]
    v.y=sections[j][4]-d*h*(1+.38*(1-h*h)*ease((-z-.22)*3)*max(0,h))
    v.z=z
  })
  for(let i=0;i<p.pos.length;i+=3){
    const h=p.pos[i+1]
    const z=p.pos[i+2],x=p.pos[i]
    const dapples=.052*sin(29*z+12*x)*cos(33*h-18*z+salt%11)+.027*sin(57*x+44*z)
    coat.set(bay).lerp(belly,.65*ease((1.04-h)*3))
      .lerp(stripe,.88*ease((h-1.28)*10)*ease(1-abs(p.pos[i])/.049)).multiplyScalar(1+dapples).toArray(p.col,i)
  }
  if(tack)for(const r of sides){
    // Felt with a woven stepped border.
    const x=.372*r
    loft([[.913,.012,.39,x,0,red],[.932,.017,.4,x,0,gold],[.95,.018,.403,x,0,red],
      [1.12,.019,.4,x],[1.31,.045,.375,.282*r],[1.392,.149,.35,.145*r]],0x225558,18,.32)
    for(let i=-3;i<=3;i++){
      const z=i*.094
      rod(cream,[x+r*.02,.963,z-.044],[x+r*.02,1.01,z],.007)
      rod(cream,[x+r*.02,1.01,z],[x+r*.02,.963,z+.044],.007)
    }
    rod(hide,[r*.2,1.39,0],[r*.407,1.03,-.12],.024)
    rod(hide,[r*.407,1.03,-.12],[r*.372,.79,-.114],.019)
    oval(oak,r*.161,1.383,0,.103,.057,.32,14)
  }
  if(tack)oval(hide,0,1.408,0,.226,.062,.31,18)
  if(tack)for(const z of [-.243,.259])oval(oak,0,1.46,z,.221,.103,.048,16)
  const neck=bone()
  loft([[-.31,.177,.237],[0,.251,.32],[.21,.204,.292,0,-.087],[.381,.167,.237,0,-.18],
    [.538,.124,.177,0,-.28],[.61,.073,.103,0,-.321]],bay,24)
  // Draped locks share a root along the poll and fall to either flank.
  loft([[.085,.074,.052,0,.251],[.258,.074,.071,0,.132],
    [.445,.071,.078,0,-.045],[.584,.061,.092,0,-.172],[.643,.046,.07,0,-.259]],hair,14)
  for(const r of sides)for(let i=0;i<22;i++){
    const u=i/21,y=.641-.486*u+.035*sin(PI*u),z=-.293+.569*u,w=.149+.143*u
    const len=(palette.length??1)*(r<0?.348:.28)+.038*sin(i*7.5)+.05*u
    loft([[-len,.004,.006,r*(w+.064),.109+.029*sin(i)],
      [-len*.76,.014,.031,r*(w+.057),.073],[-len*.42,.023,.046,r*w,.038],
      [-.044,.035,.046,r*w*.68,.009],[.014,.035,.042,0,0]],
      i%4?hair:palette.highlight??0x392421,8,1,v=>{v.y+=y;v.z+=z})
  }
  const skull=bone()
  loft([[-.525,.06,.071,0,-.288,palette.muzzle??0x836256],[-.49,.099,.112,0,-.29,palette.muzzle??0xba886c],
    [-.4,.106,.127,0,-.259,palette.muzzle??0xb87550],[-.285,.095,.134,0,-.21],[-.167,.14,.197,0,-.116],
    [-.049,.151,.209,0,-.072],[.075,.131,.153,0,-.073],[.132,.062,.093,0,-.044]],bay,22)
  for(const r of sides){
    oval(bay,r*.079,-.122,-.028,.083,.149,.136,14)
    oval(0x170e0b,r*.14,-.043,-.172,.026,.025,.035)
    oval(cream,r*.162,-.038,-.18,.005,.006,.005,8)
    oval(0x211715,r*.081,-.431,-.357,.02,.027,.028)
    if(!tack)continue
    // Rivets and a small brass cheek disc pick up the changing sun.
    oval(gold,r*.164,-.187,-.116,.01,.037,.035,16)
    oval(hide,r*.173,-.187,-.116,.005,.024,.024,12)
    for(let i=0;i<5;i++)oval(gold,r*(.132+.006*i),.039-i*.044,-.055-i*.013,.009,.009,.009,8)
    rod(hide,[r*.115,.097,-.037],[r*.151,-.19,-.115],.016)
    rod(hide,[r*.151,-.19,-.115],[r*.103,-.441,-.224],.013)
    rod(hide,[r*.113,-.333,-.148],[r*.085,-.277,-.331],.014)
    oval(gold,r*.109,-.441,-.224,.014,.031,.031,10)
  }
  loft([[-.349,.013,.005,0,-.375],[-.288,.024,.006,0,-.345],
    [-.178,.019,.007,0,-.316],[-.122,.041,.011,0,-.304],[-.078,.017,.01,0,-.292]],palette.highlight??0xebd7bc,12)
  if(tack)rod(hide,[-.087,-.277,-.333],[.087,-.277,-.333],.015)
  rod(hair,[0,.123,-.116],[-.042,-.087,-.29],.067,.009)
  const ears=sides.map(r=>{
    const b=bone()
    loft([[0,.032,.041],[.073,.042,.05],[.145,.006,.009,0,-.015,hair]],bay,10)
    return b
  })
  const tail=[]
  for(let j=0;j<4;j++){
    tail.push(bone())
    for(let i=-3;i<=3;i++){
      const x=i*.026,z=.039*sin(i*4),w=j===3?.008:.058
      loft([[-.336-(palette.tuft??.019)*cos(i),w,w,x*1.14,z],[-.17,palette.lock??.061,palette.lock??.061,x,z+.015*sin(i+j)],
        [.026,.051,.053,x,z]],i===2?palette.highlight??0x412521:hair,9)
    }
  }
  const steps=gaitSteps()
  const legs=[]
  for(let i=0;i<4;i++){
    const front=i%2,r=i<2?-1:1
    const upper=bone()
    loft([[-.12,.106,.117],[.2,.135,.145],[.56,.13,.138],[.94,.092,.102],[1.09,.078,.082]],bay,16)
    const lower=bone()
    loft([[-.11,.074,.079],[.08,.092,.102],[.38,.084,.087,0,0,palette.leg??0x87452b],
      [.68,.058,.065,0,0,palette.leg??0x563126],[.89,.051,.056,0,0,palette.leg??0x35211e],[1.11,.052,.057,0,0,hair]],bay,14)
    const cannon=bone()
    loft([[-.1,.042,.047],[.056,.057,.064],[.37,.039,.044],[.84,.034,.042],[1,.049,.049],[1.1,.033,.035]],hair,10)
    const pastern=line(hair,.047,.042,10)
    const foot=bone()
    loft([[0,.073,.085,0,-.016],[.018,.074,.085,0,-.016],[.091,.054,.058,0,.006,hair]],hoof,14,.81)
    oval(hair,0,.093,0,.052,.056,.055,10)
    legs.push({front,r,upper,lower,cannon,pastern,foot,A:V(),B:V(),C:V(),D:V(),stance:false})
  }
  return {body,neck,skull,ears,tail,steps,legs}
}


// Same touchdown, recovery and knee targets for the rider and the flying mount.
export function horseStride(p,steps=gaitSteps()){
  const {min,max,sin,PI}=Math
  const {mix,ease,segment,V}=p,tmp=V()
  function strideSeconds(gait,speed){
    const k=min(3,Math.floor(gait)),duty=mix(steps[k][4],steps[k+1][4],gait-k)
    return min(1.12-.151*gait,(1.31+.14*gait-.54*ease(gait-2))/max(.01,speed)/duty)
  }
  function stride(legs,phase,gait,speed,run,move,bounce,rest,rear,contact,tucked=0){
    const k=min(3,Math.floor(gait)),f=gait-k,a=steps[k],b=steps[k+1],d=mix(a[4],b[4],f)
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
      foot.position.y+=contact(foot.position.x,foot.position.z)
      l.stance=u<d&&!relax&&!fold
      foot.rotation.x=-.69*lift-.72*fold
      if(tucked){
        foot.position.y=mix(foot.position.y,front?.48:.39,tucked)
        foot.position.z=mix(foot.position.z,front?-.38:.93,tucked)
        foot.rotation.x=mix(foot.rotation.x,-1.04,tucked)
      }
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
      if(tucked){
        C.z=mix(C.z,front?-.88:.82,tucked)
        C.y=mix(C.y,.62+bounce,tucked)
      }
      B.lerpVectors(A,C,.481)
      B.z+=front?.123+.093*lift:-.181-.092*lift
      segment(l.upper,A,B,1);segment(l.lower,B,C,1);segment(l.cannon,C,D,1)
      tmp.set(0,.084,0).applyQuaternion(foot.quaternion).add(foot.position)
      segment(l.pastern,D,tmp,1)
    }
  }
  return {stride,strideSeconds}
}
