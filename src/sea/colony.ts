import {Form,cos,sin,radial,tau,type P} from './form.ts';
export const names=['Lace fans','Tubiphytes','Sponges','Crinoids','Calcipatera','Brachiopods','Horn','Plates'];
export function colony(k:number,lod:number,variant=k===3?2:1){
  const b=new Form(),size=variant===0?.72:variant===2?1.35:1;
  const near=lod===0,far=lod===2;
  const n=near?12:far?5:8,h=near?6:far?2:4;
  // Low lobes merge into the tilted seat. Outer cups and hinge lines
  // share that seat even when the underlying sand crosses a cell edge.
  const foot=[.15,0,.31,.089,.051,.25*size,0,.168][k];
  if(!far && foot){
    const top=k===2?.047:k===5?.011:k===0?.063:.028;
    b.patch(n,2,(u,t)=>{
      const a=tau*u,lobe=1+.16*cos(5*a)+.1*sin(3*a);
      return radial(a,foot*lobe*(1-t),top*(t===0?-.45:t===1?1:.66*lobe),
        k===2?.04:0,k===2?-.052:0);
    },k===5?0xb39d76:0x997d56,0,(_,t)=>.68+.34*t);
  }
  // Retain both fan planes and all three sponge mouths at distance.
  // The coarser geometry trades rib count for projected area.
  const fan=(angle:number,x:number,z:number,r:number)=>{
    const ribs=near?15:far?(r>.6?3:2):9;
    const f=(u:number,v:number):P=>{
      const a=(u-.5)*1.94*size+.041*sin(v*9+u*13),t=r*(.08+.92*v)*(.92+.05*sin(17*u)+.036*cos(32*u));
      const w=t*sin(a),d=t*(.18*cos(a*4)+.25*sin(u*4));
      return [x+w*cos(angle)-d*sin(angle),t*cos(a)-.018*(1-v),z+w*sin(angle)+d*cos(angle)];
    };
    for(let j=0;j<=ribs;j++)b.patch(1,h+1,(u,v)=>f((j+(u-.5)*(far?.38:.34))/ribs,v),0xbc8663,.24);
    for(let j=1;j<=h+1;j++)b.patch(ribs,1,(u,v)=>f(u,(j-.1+.25*v+.18*sin(12*u+j))/(h+1)),0xdeae83,.24);
  };
  if(k===0){
    fan(.13,0,0,.76);
    fan(1.35,.07,-.083,.5);
  }
  if(k===1){
    for(let i=0;i<(far?1:3);i++){
      const x=far?.019:.19*sin(i*3.74),z=far?.072:.16*sin(i*7.2);
      b.patch(n,h,(u,v)=>{
        const a=u*tau,r=((far?.5:.44)-.077*i)*cos(v*1.56)*(1+.096*sin(a*4+v*3));
        return radial(a,r*size,(-.09+(far?.41:.36)*sin(v*1.57))*(1-.17*i),x,z);
      },i===1?0x7c5435:0x8f754d,0,(u,v)=>.52+.56*v+.093*cos(7*tau*u));
    }
    // Pale encrusting tubes follow the flanks of the mound.
    if(!far)for(let i=0;i<(near?9:4);i++)b.tube(t=>{
      const v=.32+.64*t,a=i*.71+.68*t+.18*sin(t*12+i);
      return radial(a,.448*size*cos(v)*(1+.096*sin(a*4+v*1.92)),.36*sin(v)-.08);
    },()=>.012,0xe7dec3,3,near?10:5);
  }
  if(k===2 || k===6){
    const horn=k===6;
    for(let j=0;j<(horn?1:3);j++){
      const a=2.61*j,height=(horn?.32:.65)*(1-.188*j)*size;
      const shape=(u:number,t:number,s:number):P=>{
        const r=(horn?.103*(.14+t):(far?.217:.157)*(.62+.55*sin(2.7*t)))*(1+.064*cos(u*tau*5+j))*(1-.16*j);
        return radial(u*tau,r*s,height*t*(1+.044*sin(3*u*tau+j))-.04,
          j*.149*cos(a)+t*t*(horn?.15:.092*cos(a)),j*.149*sin(a)+.07*t*sin(a));
      };
      if(far && !horn){
        b.patch(4,2,(u,t)=>shape(u,t,1),0xb76543,.04,(_,t)=>.56+.55*t);
        b.patch(4,1,(u,t)=>shape(u,1-.32*t,1-t),0xcb9c66,.04,(_,t)=>1-.95*t);
        continue;
      }
      b.patch(n,h,(u,t)=>shape(u,t,1),horn?0xc8aa82:0xb76543,.04,(_,t)=>.56+.55*t);
      b.patch(n,1,(u,t)=>shape(u,1,1-.34*t),0xe4b17a,.04);
      b.patch(n,2,(u,t)=>shape(u,1-.47*t,.66*(1-t)),0x653222,.04,(_,t)=>1-.87*t);
    }
  }
  if(k===3){
    const stalk=(t:number):P=>[.076*sin(3*t),.71*t,.09*t*t];
    b.tube(stalk,t=>.019-.009*t,0x9f6b42,far?3:5,h,.62);
    const [x,y,z]=stalk(1);
    b.oval([x,y,z],[.061,.06,.061],0xb27352,n,h,.62);
    const arms=near?10:far?6:8;
    for(let i=0;i<arms;i++){
      const a=i*tau/arms;
      const arm=(t:number,w:number):P=>radial(a+.31*t,.031+.27*t*size,y+.24*sin(2.2*t)+.05*t*cos(i*13),x-w*sin(a),z+w*cos(a));
      b.patch(1,h,(u,t)=>arm(t,(u-.5)*(near?.04-.03*t:far?.127-.071*t:.061-.027*t)),0xc98858,.78);
      if(!far)for(const d of [-1,1])for(let j=0;j<(near?9:3);j++){
        const f=j/(near?10:4);
        b.patch(1,1,(u,v)=>arm(f+u*.055+v*.14,v*d*(near?.054:.082)*(1-.53*f)),0xd9a376,.78);
      }
    }
  }
  if(k===4 || k===7){
    const leaf=k===4;
    const width=leaf?(far?.14:.091):(far?.66:.56);
    for(let i=0;i<(far?4:6);i++){
      const a=2.4*i;
      b.patch(far?1:near?h:3,h,(u,v)=>{
        const w=(u-.5)*width*size*((far?.19:.12)+.9*sin(v*2.45)),r=(leaf?.13:.38)*v;
        const y=leaf?.153*v+.012*sin(10*v+i):(far?.061:.043)*i*Math.min(1,3*v)+.1*v+.03*sin(6*u+2*i)-.021;
        return radial(a,r,y+.014*cos(u*12+i*v),-w*sin(a),w*cos(a));
      },leaf?0x74813e:0xa88d59,leaf?.79:.09,(u,v)=>.48+.62*v+.11*sin(u*31));
    }
  }
  if(k===5 && far){
    // At distance keep the whole bed, with a low seat and four
    // ribbed crowns instead of discarding most of the shells.
    b.patch(8,2,(u,t)=>radial(u*tau,.28*(1-t),.044*t-.01),0xad8667);
    for(let i=0;i<4;i++){
      const a=i*2.4,r=.109*size*Math.sqrt(i);
      b.patch(3,2,(u,v)=>radial(a+1.28*(u-.5),.134*v,.012+.051*sin(3.14*v),
        r*cos(a),r*sin(a)),i%2?0xc0a58b:0xd6c69f);
    }
  }else if(k===5){
    for(let i=0;i<8;i++){
      const a=i*2.4,r=.074*size*Math.sqrt(i);
      for(const side of [-1,1])b.patch(near?28:4,h,(u,v)=>{
        const t=1.28*(u-.5),w=.128*v*(1+.058*cos(9*u*tau));
        return radial(a+t,w,.011+side*.051*sin(3.14*v)*cos(t*1.85)+.017*cos(5*t)*v,r*cos(a),r*sin(a));
      },i%2?0xc0a58b:0xd6c69f,0,(u,v)=>.52+.41*v+.135*cos(10*u*tau));
    }
  }
  const g=b.geometry(true);
  // Pigment alpha stores transmission, independent of coverage.
  const colour=g.getAttribute('color');
  for(let i=0;i<colour.count;i++)colour.setW(i,k===0?.86:k===4?.58:k===3?.22:0);
  return g;
}
