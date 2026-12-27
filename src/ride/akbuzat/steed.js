import {plume} from './plume.js'
import {horseStride} from '../mount.js'
const {abs,min,max,sin,cos,sqrt}=Math

// Surface nets. One shared vertex per cut cell, at the mean of its edge crossings.
function skin(p,far,field,paint){
  const h=far?.068:.034,n=2*Math.ceil(.5/h)+1,m=Math.ceil(2.2/h),l=Math.ceil(2.7/h)
  const grid=new Float32Array(n*m*l),id=new Int32Array(grid.length)
  const d=[1,n,n*m],corners=[0,1,n,n+1,n*m,n*m+1,n*m+n,n*m+n+1]
  for(let k=0,i=0;k<l;k++)for(let j=0;j<m;j++)for(let a=0;a<n;a++,i++)
    grid[i]=field((a-(n-1)/2)*h,j*h,k*h-1.6)
  for(let k=0;k<l-1;k++)for(let j=0;j<m-1;j++)for(let a=0;a<n-1;a++){
    const i=a+j*n+k*n*m
    let mask=0
    for(let b=0;b<8;b++)if(grid[i+corners[b]]<0)mask|=1<<b
    if(!mask||mask===255)continue
    const xyz=[0,0,0]
    let count=0
    for(let b=0;b<8;b++)for(let t=0;t<3;t++){
      const e=b|(1<<t)
      if(((mask>>b)^(mask>>e))&1){
        const u=grid[i+corners[b]],v=grid[i+corners[e]]
        for(let q=0;q<3;q++)xyz[q]+=q===t?u/(u-v):(b>>q)&1
        count++
      }
    }
    const r=id[i]=p.pos.length/3
    paint((a-(n-1)/2+xyz[0]/count)*h,(j+xyz[1]/count)*h,(k+xyz[2]/count)*h-1.6)
    for(let t=0;t<3;t++)if((mask^(mask>>(1<<t)))&1){
      const u=d[(t+1)%3],v=d[(t+2)%3],A=id[i-u],B=id[i-v],C=id[i-u-v]
      if(mask&1)p.idx.push(r,A,C,r,C,B)
      else p.idx.push(r,B,C,r,C,A)
    }
  }
}

export function steed(T,p,far){
  const {bone,V,loft,ease,sides}=p
  const body=bone(),neck=bone(),skull=bone()
  const legs=Array.from({length:4},(_,i)=>({front:i%2,r:i<2?-1:1,
    upper:bone(),lower:bone(),cannon:bone(),pastern:bone(),foot:bone(),A:V(),B:V(),C:V(),D:V()}))
  const {stride,strideSeconds}=horseStride(p)
  const joints=[body,neck,skull]
  const up=V(0,1,0),dir=V(),x=V(),z=V(),basis=new T.Matrix4()
  function stance(...args){
    stride(legs,...args)
    // Keep the transverse axis stable as the limb swings through vertical.
    for(const l of legs)for(const b of [l.upper,l.lower,l.cannon,l.pastern]){
      dir.copy(up).applyQuaternion(b.quaternion)
      z.crossVectors(x.set(1,0,0),dir).normalize()
      x.crossVectors(dir,z)
      b.quaternion.setFromRotationMatrix(basis.makeBasis(x,dir,z))
    }
  }
  stance(0,0,0,0,0,0,0,0,()=>0)
  neck.position.set(0,1.19,-.55)
  skull.position.set(0,1.81,-1.02)
  const blends=[],forms=[]
  function mass(x,y,z,w,h,d,angle=0,k=.065){
    forms.push({x,y,z,w,h,d,c:cos(angle),s:sin(angle),k,r:min(w,h,d)})
  }
  // Ribs, loin, pelvis, breast, withers, crest, poll and jaw.
  mass(0,1.086,-.297,.313,.364,.509,0)
  mass(0,1.151,.16,.273,.233,.52,.09,.125)
  mass(0,1.17,.52,.297,.302,.363,-.22,.103)
  mass(0,1.105,-.59,.267,.342,.293,.24,.11)
  mass(0,1.36,-.452,.184,.186,.385,.3,.11)
  mass(0,1.387,-.66,.212,.44,.227,-.54,.122)
  mass(0,1.663,-.792,.15,.317,.185,-.77,.088)
  mass(0,1.802,-.953,.121,.122,.17,0,.057)
  mass(0,1.728,-1.062,.142,.195,.157,.23,.045)
  mass(.057,1.68,-1.035,.097,.134,.128,.14,.032)
  mass(0,1.619,-1.194,.106,.273,.117,.612,.056)
  mass(0,1.454,-1.309,.106,.106,.117,.49,.028)
  mass(0,1.409,-1.297,.088,.084,.09,.44,.019)
  for(const l of legs){
    joints.push(l.upper,l.lower,l.cannon,l.pastern,l.foot)
    if(l.r<0)continue
    const {front,A,B,C,D}=l
    if(front){
      mass(.261,1.313,-.427,.155,.156,.281,.26,.088)
      mass(.196,1.112,-.567,.15,.343,.196,.36,.071)
      mass(.192,.92,-.525,.122,.226,.143,-.43)
    }else{
      mass(.185,1.097,.568,.167,.362,.263,.27,.084)
      mass(.187,.925,.443,.145,.258,.181,.43,.074)
    }
    function muscle(a,b,t,w,h,d){
      const v=V().lerpVectors(a,b,t)
      mass(v.x,v.y,v.z,w,h,d,Math.atan2(a.z-b.z,a.y-b.y),.024)
    }
    muscle(B,C,.34,front?.081:.093,.194,front?.093:.113)
    muscle(B,C,.71,.052,.14,.064)
    mass(C.x,C.y,C.z+(front?0:.019),.053,.074,front?.061:.08,0,.018)
    muscle(C,D,.49,far?.049:.035,.179,.046)
    if(!far)mass(.19,.323,front?-.475:.661,.022,.128,.017,front?-.12:.24,.008)
    mass(D.x,D.y,D.z,.049,.057,.054,0,.013)
    muscle(D,V(D.x,.067,D.z-.06),.54,.042,.085,.048)
  }
  function field(x,y,z){
    let f=1
    x=abs(x)
    for(const a of forms){
      const Y=y-a.y,Z=z-a.z
      if(abs(Y)+abs(Z)>2.4*(a.h+a.d)+.15)continue
      const g=(sqrt(((x-a.x)/a.w)**2+((Y*a.c+Z*a.s)/a.h)**2+((Z*a.c-Y*a.s)/a.d)**2)-1)*a.r
      f=min(f,g)-max(0,a.k-abs(f-g))**2/(4*a.k)
    }
    return f
  }
  const color=new T.Color(),cool=new T.Color(0xd2d9e4),grey=new T.Color(0xa5a2a1)
  const socket=new T.Color(0x887f7c)
  skin(p,far,field,(x,y,z)=>{
    p.pos.push(x,y,z)
    const muzzle=ease((-z-1.19)*6)
    const knee=Math.exp(-((y-.48)**2)/.009)
    const eye=Math.exp(-(((z+1.147)/.074)**2+((y-1.754)/.046)**2))
    color.set(0xfff9eb).lerp(cool,.52*ease((1.26-y)*2.1)+.09*sin(13*z+9*y))
      .lerp(grey,.72*muzzle+.42*knee).lerp(socket,.92*eye)
      .multiplyScalar(.974+.022*cos(31*z-7*y)*sin(22*y+13*x)).toArray(p.col,p.pos.length-3)
    const leg=(x<0?0:2)+(z<0?1:0),{B,C,D}=legs[leg],b=3+leg*5
    if(z<-.845 && (y>1.5 || z<-.983))blends.push([1,2,ease((-z-.845)*7)])
    else if(y>1.19 && z<-.32)blends.push([0,1,ease((y-1.19)*3.3+max(0,-z-.77)*3)*ease((-z-.32)*4)])
    else if(y>B.y+.105 || y>.68 && (abs(x)<.146||abs(z)<.34)){
      const legMask=max(ease((.82-y)*7),ease((abs(z)-.18)*6)*ease((abs(x)-.048)*11))
      blends.push([0,b,ease((1.22-y)*3.5)*legMask])
    }
    else if(y>B.y-.084)blends.push([b,b+1,ease((B.y+.105-y)/.189)])
    else if(y>C.y-.068)blends.push([b+1,b+2,ease((C.y+.078-y)/.146)])
    else if(y>D.y-.033)blends.push([b+2,b+3,ease((D.y+.048-y)/.081)])
    else blends.push([b+3,b+4,ease((.135-y)*18)])
  })
  const inverse=joints.map(b=>{b.updateMatrix();return b.matrix.clone().invert()})
  // Child bones keep hoof and face details in joint-local coordinates.
  for(const l of legs){
    const foot=bone()
    l.foot.add(foot)
    loft([[0,.065,.083,0,-.018],[.014,.068,.084,0,-.018],[.088,.051,.056,0,0]],0x474855,12,.8)
  }
  const face=bone()
  skull.add(face)
  for(const r of sides){
    for(const [x,y,z,w,h,d] of [[.129,-.056,-.127,.02,.018,.039],[.079,-.333,-.359,.018,.034,.021]]){
      loft(Array.from({length:9},(_,i)=>{
        const t=i/4-1,a=(1-t*t)**.84
        return [t*d,w*a,h*a]
      }),0x231f25,10,1,v=>v.set(r*(x+v.x+.42*v.y),y-r*v.z+(h>.03?-.59:.22)*v.y,z+v.y))
    }
    if(!far){
      for(const top of [-1,1]){
        loft(Array.from({length:11},(_,i)=>{
          const t=i/5-1,a=(1-t*t)**.8
          return [.043*t,.008*a,.006*a,.129+.018*t+.009*a,top*.019*a+.009*t]
        }),top===1?0x75655f:0xc2b5af,7,1,v=>v.set(r*v.x,-.056+v.z,-.127+v.y))
      }
      loft([[0,.001,.001],[.033,.005,.003],[.082,.004,.003],[.119,.001,.001]],
        0x706463,7,1,v=>v.set(r*(.038+.047*sin(21*v.y)+v.x),-.417+.19*v.y+v.z,-.396+v.y))
    }
    p.oval(0xfffdf7,.148*r,-.051,-.131,.003,.004,.004,6)
    const earStart=p.pos.length
    loft([[.078,.037,.05,.065*r,0],[.158,.042,.045,.08*r,-.01],
      [.218,.026,.036,.089*r,-.03],[.262,.003,.004,.092*r,-.046]],0xf5f3ec,12,1,(v,a)=>{
        if(sin(a)<-.5)v.z+=.022
      })
    for(let i=earStart;i<p.pos.length;i+=3){
      const y=p.pos[i+1]
      if(y>.1 && y<.23 && p.pos[i+2]<-.028)color.set(0xae9b91).toArray(p.col,i)
    }
  }
  blends.length=p.pos.length/3
  const hair=plume(T,p,far,neck,skull,blends,joints.length+5)
  return {hair,body,neck,skull,stance,strideSeconds,inverse,blends}
}
