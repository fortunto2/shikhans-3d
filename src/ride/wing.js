import {personParts} from './person.js'

// One batched sail with a curved leading edge, tensioned bays and a slight twist at the tips.
export function wing(T,phone,salt=0) {
  const p=personParts(T,null,phone)
  const {group,rod,oval,batch,pos,col,idx}=p
  const cream=0xfff2ce,red=[0xb6341a,0x1b5965,0x943222,0x284b74][salt%4],amber=0xf49927,charcoal=0x192531,aluminium=0x999d98
  function sail(r,u,v){
    const chord=3.42-2.45*u
    const z=-1.86+u*2.83+chord*v
    const billow=.055*Math.sin(Math.PI*10*u)**2
    const y=2.02-.42*u*u+(.081*chord+billow)*Math.sin(v*Math.PI)+v*(.26*u-.15)
    return [r*5.08*u,y,z]
  }
  const fabric=[]
  const color=new T.Color()
  const span=phone?20:50,depth=16
  for(const r of [-1,1]){
    for(let i=0;i<span;i++)for(let j=0;j<depth;j++){
      const u=i/span, v=j/depth
      const sweep=Math.floor(6*(1-u))
      const tint=j<2||u>=.9?red:j===2||u>=.8?amber:j===3||j===15?charcoal:
        j>=9+sweep&&u>.3?red:j===8+sweep&&u>.3?amber:cream
      const a=pos.length/3
      fabric.push(a)
      for(const [du,dv] of [[0,0],[1,0],[0,1],[1,1]]){
        pos.push(...sail(r,u+du/span,v+dv/depth))
        color.set(tint).multiplyScalar(.96+.04*Math.sin((i+du)*Math.PI*10/span)**2)
        col.push(color.r,color.g,color.b)
      }
      idx.push(a,a+1,a+2,a+1,a+3,a+2)
    }
    for(let i=0;i<10;i++){
      rod(red,sail(r,i/10,0),sail(r,(i+1)/10,0),.044)
      rod(charcoal,sail(r,i/10,1),sail(r,(i+1)/10,1),.009)
    }
    // Narrow pockets along the battens and sail ties on the trailing edge.
    for(let i=1;i<10;i++){
      const u=i/10
      for(let j=1;j<8;j++)rod(0x96856a,sail(r,u,j/8),sail(r,u,(j+1)/8),.005)
      const [x,y,z]=sail(r,u,1)
      rod(cream,[x,y,z],[x,y-.016,z+.042],.008)
    }
    const grip=[r*.66,.43,-.54]
    rod(aluminium,grip,[0,1.98,0],.022)
    rod(charcoal,grip,sail(r,.68,.1),.004)
    rod(charcoal,grip,[0,1.84,1.71],.004)
    rod(charcoal,grip,[0,2,-1.84],.004)
    rod(red,[r*.19,.84,-.39],[r*.36,.67,-.11],.071,.06)
    rod(charcoal,[r*.36,.67,-.11],[r*.48,.44,-.54],.062,.039)
    oval(charcoal,r*.48,.43,-.54,.05,.052,.069)
    rod(charcoal,[r*.14,.87,.14],[0,1.99,.11],.016)
  }
  const post=[0,2.89,.13]
  rod(aluminium,[0,1.92,.19],post,.021,.014)
  for(const r of [-1,1])rod(charcoal,post,sail(r,.72,.15),.004)
  rod(charcoal,post,[0,2,-1.86],.004)
  rod(charcoal,post,[0,1.87,1.71],.004)
  rod(aluminium,[0,1.96,-1.86],[0,1.87,1.71],.028)
  rod(charcoal,[-.67,.43,-.54],[.67,.43,-.54],.019)
  oval(charcoal,0,.82,.41,.22,.155,.88,24)
  oval(red,0,.82,-.25,.237,.164,.36,18)
  oval(amber,0,.945,.43,.137,.048,.71,18)
  for(const r of [-1,1]){
    rod(0x55504b,[r*.16,.93,-.21],[r*.154,.943,.56],.019)
    rod(0x423931,[r*.09,1,.12],[0,1.97,0],.011)
  }
  oval(cream,0,.93,-.653,.134,.147,.16,24)
  oval(charcoal,0,.91,-.752,.128,.088,.081)
  batch(false)
  const transmission=new Float32Array(pos.length/3)
  for(const a of fabric)transmission.fill(1,a,a+4)
  group.children[0].geometry.setAttribute('fabric',new T.BufferAttribute(transmission,1))
  return group
}

