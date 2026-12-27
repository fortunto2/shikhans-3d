const {sin,cos,PI}=Math

// Phase in radians. The elbow leads the carpus, then the outer fan catches up.
export function wingPose(phase,open,effort){
  phase+=.18*open*effort*sin(phase)
  const down=cos(phase),load=open*effort,up=(1-down)*.5
  return {
    sweep:(open-1)*PI/2+load*.12*down,
    roll:(1-open)*PI/2,
    shoulder:open*.22-load*.77*sin(phase),
    elbow:-load*.29*sin(phase-.38),
    wrist:-load*.24*sin(phase-.82),
    flex:load*.39*up,
    fan:load*.19*up,
    bend:load*(.19*down+.145*sin(phase)),
    span:.54+.46*open,chord:.56+.44*open
  }
}

export function wings(T,p,far){
  const {bone,loft}=p
  const pearl=0xfaf9f6,shadow=0xcbd3df
  function side(sign){
    // Scapular mass bridges the offset needed for the closed flight feathers.
    const start=p.idx.length
    const socket=bone()
    socket.scale.x=sign
    // Small overlapping scapulars fan aft over the joint.
    for(let i=0;i<(far?4:16);i++){
      const u=i/(far?3:15),x=.147+.233*u
      loft([[0,.009,.007],[.14,.088,.038],[.31,.071,.026],[.45,.004,.003]],i%3?pearl:0xf3f2ed,8,1,v=>{
        const t=v.y
        v.set(x+v.x+.435*t,1.461-.078*u-.72*t*t-v.z+.012*sin(i),-.598+t+.046*sin(7*i))
      })
    }
    const root=new T.Group(),fold=new T.Group()
    root.scale.x=sign
    root.add(fold)
    function arm(parent,x,len,r){
      const b=bone()
      parent.add(b)
      b.position.x=x
      loft([[-.06,r*.65,.101],[.05,r,.165],[len*.64,r*.86,.154],[len+.079,r*.55,.081]],
        pearl,12,1,v=>v.set(v.y,-v.x,v.z+.082))
      return b
    }
    const humerus=arm(fold,0,.64,.094)
    const forearm=arm(humerus,.64,.72,.073)
    const hand=arm(forearm,.72,.57,.052)
    const fingers=[]
    // A cambered vane with a raised rachis. Local +x runs outboard, +z trails.
    function feather(parent,x,y,len,width,angle,i,primary=false){
      const b=bone()
      parent.add(b)
      b.position.set(x,y,primary?0:-.066)
      b.rotation.y=-angle
      const startVertex=p.pos.length/3
      const flex=[]
      if(primary)fingers.push({b,angle,flex})
      len*=1+.048*sin(i*37)
      const tint=i%3?pearl:0xf1f2f4
      const rows=far?[[0,.3],[.55,1],[1,.06]]:[[0,.13],[.19,.92],[.42,1],[.65,.89],[.81,.67],[.935,.34],[1,.012]]
      const curve=u=>len*.113*u*(1-1.35*u)
      loft(rows.map(([u,w])=>[u*len,width*w,.008*w,0,0,u===0?shadow:tint]),tint,8,1,v=>{
        const u=v.y/len
        v.set(v.y,v.z+curve(u)-.009*(v.x/width)**2,v.x+.097*u*u*len)
      })
      if(!far && primary){
        // Follow the same camber as the vane.
        loft(rows.map(([u])=>[u*len,.003*(1-.9*u),.003,0,0]),0xe0daca,4,1,v=>{
          const u=v.y/len
          v.set(v.y,v.z+curve(u)+.009,v.x+.097*u*u*len)
        })
      }
      if(primary&&!far){
        const tip=bone()
        b.add(tip)
        flex.push(tip,len*.54)
        for(let j=startVertex;j<p.pos.length/3;j++)
          p.tipWeights.push([j,p.ease((p.pos[j*3]/len-.46)/.48)])
      }
    }
    for(let i=0;i<10;i++){
      const u=i/9
      feather(hand,.56-.53*u,.003*i,1.145+.242*sin(PI*u)-.105*u,.136,.012+1.39*u,i,true)
    }
    function row(n,reach,width,height,extent){
      for(let i=0;i<n;i++){
        const u=i/(n-1),x=u*extent
        const base=x<.64?humerus:x<1.36?forearm:hand
        feather(base,x-(x<.64?0:x<1.36?.64:1.36),height+.024*sin(PI*u)+.008*cos(i*12),
          reach*(.74+.26*sin(2.45*u)),width,1.22-.41*u+.058*cos(i*4),i)
      }
    }
    row(12,1.06,.163,0,1.31)
    if(!far){
      row(17,.715,.141,.045,1.86)
      row(19,.434,.13,.088,1.89)
      row(7,.53,.144,.11,.56)
      row(16,.56,.139,-.089,1.84)
    }
    // Mark reflected triangles for winding correction after computing normals.
    if(sign<0)p.reflected=[start,p.idx.length]
    return (q,bounce)=>{
      socket.position.y=bounce
      root.position.set(sign*(.534-.294*(q.span-.54)/.46),1.37+bounce,-.49)
      fold.rotation.set(q.roll,q.sweep,0,'YXZ')
      fold.scale.set(q.span,1,q.chord)
      humerus.rotation.set(0,-.115*q.roll,q.shoulder)
      forearm.rotation.z=q.elbow
      hand.rotation.set(0,-q.flex,q.wrist,'ZYX')
      fingers.forEach(({b,angle,flex},i)=>{
        if(flex.length){
          const [tip,pivot]=flex
          tip.rotation.z=q.bend*.9
          tip.position.set(pivot*(1-cos(tip.rotation.z)),-pivot*sin(tip.rotation.z),0)
        }
        b.rotation.set(0,-angle-q.fan*(i/9-.5),q.bend*(1-i/12),'ZYX')
      })
      root.updateMatrixWorld()
    }
  }
  p.tipWeights=[]
  const left=side(-1),right=side(1)
  return (q,bounce)=>{left(q,bounce);right(q,bounce)}
}
