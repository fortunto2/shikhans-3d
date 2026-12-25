export function personParts(T,env,phone){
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

  function build(back,hat,shoes,grip,show=(_visible)=>{}){
    const torso=bone()
    torso.scale.y=1.08
    loft([[-.075,.144,.092],[.05,.16,.109],[.123,.146,.1]],shorts,22,.8)
    loft([[.066,.154,.111],[.09,.175,.123],[.113,.152,.105],[.14,.167,.114],[.17,.148,.103],[.315,.171,.115],[.44,.214,.111],[.496,.182,.093],[.54,.076,.071]],shirt,28,.9,
      (p,a,j)=>{p.y+=.012*sin(3*a+j)+.006*cos(6*a);p.z+=.004*sin(11*a+j)})
    back()
    oval(skin,0,.542,0,.067,.106,.069)
    const head=bone()
    loft([[-.117,.037,.043,0,-.049],[-.098,.064,.071,0,-.028],[-.05,.082,.093,0,-.011],[.012,.087,.101],[.075,.083,.096],[.113,.046,.065]],light,24,.82)
    oval(hair,0,.035,.039,.089,.074,.073,20)
    oval(hair,0,-.018,.063,.079,.059,.043,16)
    for(const s of sides){
      oval(skin,s*.087,-.023,0,.014,.031,.018)
      oval(hair,s*.082,.005,-.036,.01,.04,.022)
      oval(hair,s*.036,-.009,-.099,.014,.0035,.004)
      rod(hair,[s*.019,.006,-.102],[s*.055,.009,-.093],.004)
    }
    loft([[-.056,.014,.009,0,-.105],[-.046,.015,.017,0,-.11],[.004,.008,.008,0,-.095]],skin)
    oval(0x844535,0,-.075,-.099,.021,.003,.004)
    hat()
    const limbs=sides.map(s=>{
      show(true)
      const thigh=bone()
      loft([[-.045,.085,.095],[.055,.092,.103],[.22,.079,.087],[.29,.08,.081],[.298,.077,.079]],shorts,16,.82)
      loft([[.264,.082,.084],[.277,.082,.084]],0x415263)
      loft([[.268,.067,.073],[.36,.054,.061],[.436,.052,.059,0,.007],[.478,.031,.032]],light)
      const shin=bone()
      loft([[-.044,.029,.034],[0,.052,.057],[.065,.048,.05],[.143,.057,.063,0,-.014],[.2,.052,.053,0,-.014],[.335,.032,.035],[.401,.033,.043],[.439,.026,.033]],skin,18)
      const foot=shoes(s)
      show(false)
      const sleeve=bone()
      loft([[-.065,.025,.032],[-.038,.065,.068],[.015,.077,.078],[.084,.071,.072],[.181,.059,.063],[.228,.054,.055],[.25,.058,.062],[.275,.051,.053],[.307,.054,.056],[.347,.032,.034]],shirt,16,1,
        (p,a,j)=>{p.y+=.008*cos(a*3+j);p.x+=.003*sin(5*a+j)})
      const fore=bone()
      show(true)
      const hand=grip(s)
      show(false)
      return {s,thigh,shin,foot,sleeve,fore,hand,hip:V(),knee:V(),shoulder:V(),elbow:V()}
    })
    return {torso,head,limbs}
  }
  return {group,cloth,V,mix,ease,white,teal,pad,ink,orange,skin,light,hair,shirt,shorts,sides,bone,loft,oval,rod,batch,segment,joint,dir,up,build,get pos(){return pos},get col(){return col},get idx(){return idx}}
}
