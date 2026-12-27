// Thin, slightly cupped ribbons. Each station follows a point on a moving spine.
export function plume(T,p,far,neck,skull,blends,offset){
  const {sin,cos,PI}=Math
  const count=far?5:10
  const color=new T.Color()
  function locks(parent,n,steps,kind){
    const bones=Array.from({length:steps+1},()=>{
      const b=p.bone()
      if(parent)parent.add(b)
      return b
    })
    for(let i=0;i<n;i++){
      const a=i*2.4,u=i/n,r=i%3===0?-1:1
      const length=.9+.21*sin(9*i)+.08*cos(a)
      color.set([0xfdf9ef,0xd3d6dc,0xf4eee4,0xfffef7,0xe7e8eb][i%5])
      for(let j=0;j<=steps;j++){
        const t=j/steps,f=t*length,w=(far?.048:.023)*(1-t**2.1)*(.85+.23*cos(a))+.0006
        const wave=sin(7*f+a)*.024*f
        let x,y,z
        if(kind==='tail'){
          x=cos(a)*(.075+.092*sin(PI*t)+.063*f)+wave
          y=sin(a)*(.067+.096*sin(PI*t))+.146*sin(13*i)*f+wave
          z=.205*sin(9*i)*f
        }else if(kind==='mane'){
          x=r*(.026+(.203+.085*u)*sin(2.06*f)+.042*u)+wave
          y=.738-.475*u-.506*f+.056*sin(PI*f)+wave
          z=-.402+.619*u+.28*f+.038*cos(a)
        }else{
          x=.059*cos(a)+.084*f+wave
          y=.122-.188*f+.04*sin(PI*f)
          z=-.088-.166*sin(f*1.4)+.015*sin(a)
        }
        const k=p.pos.length/3
        for(const s of [-1,0,1]){
          const q=a+.76*f
          p.pos.push(x+s*w*cos(q),y+w*(s*sin(q)*.65-.24*s*s),z+s*w*sin(q))
          p.col.push(color.r,color.g,color.b)
          blends.push([offset+j,0,0])
          if(j&&s<1){
            const b=k+s+1
            p.idx.push(b-3,b,b+1,b+1,b-2,b-3)
          }
        }
      }
    }
    offset+=bones.length
    return bones
  }
  const tail=locks(null,far?9:145,count,'tail')
  const mane=locks(neck,far?12:155,count,'mane')
  const fore=locks(skull,far?4:35,far?3:6,'fore')
  const v=p.V()
  return (time,run,air,bounce)=>{
    v.set(0,1.335+bounce,.687)
    tail.forEach((b,i)=>{
      const t=i/count,angle=.19+1.29*(1-Math.exp(-6*t))-.76*run-.35*air+.17*sin(3*time-6*t)
      b.position.copy(v)
      v.x+=.16*sin(2*time-5*t)/count
      v.y-=1.31*sin(angle)/count
      v.z+=1.31*cos(angle)/count
    })
    for(const list of [mane,fore])list.forEach((b,i)=>{
      const t=i/(list.length-1),wind=run+.35*air
      b.position.set(.023*t*sin(4*time-5*t),.17*t*wind+.024*t*sin(3*time-6*t),.41*t*wind)
        .multiplyScalar(list===fore?.16:1)
    })
  }
}
