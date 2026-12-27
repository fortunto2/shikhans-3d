import {Form, type P, sin,cos,tau} from './form.ts';

// Bind pose faces along +X. Use a sloping spine and an asymmetric fork.
// The tail and fin roots move together in the vertex skin.
export function swimmer(whorl:boolean,variant=whorl?0:1){
  const b=new Form(),s=[.73,1,1.35][variant],shade=whorl?0x455e62:0x78998c;
  const depth=whorl?.105:.134;
  const body=(u:number,t:number):P=>{
    const a=u*tau,h=depth*s*(.21+.93*sin(Math.PI*t**1.48))*(1-.98*t**19);
    return [t*.8-.30,h*cos(a)+.02*t,.64*h*sin(a)];
  };
  b.patch(whorl?18:8,whorl?22:8,body,shade,0,(u,t)=>.99-.57*cos(u*tau)+.13*sin(34*t));
  const fin=(a:P,c:P,d:P,color=shade)=>{
    b.patch(1,1,(u,v)=>[0,1,2].map(i=>(1-v)*(a[i]+u*(c[i]-a[i]))+v*d[i]) as P,color);
  };
  fin([-.24,.011,0],[-.33,-.011,0],[-.53,.21,0]);
  fin([-.24,.011,0],[-.33,-.011,0],[-.48,-.132,0]);
  fin([-.12,.05*s,0],[.14,.078*s,0],[-.082,(whorl?.231:.185)*s,0]);
  fin([-.195,-.027,0],[-.088,-.055*s,0],[-.21,-.096*s,0]);
  for(const side of [-1,1]){
    fin([.22,-.04,.052*s*side],[.10,-.05,.043*s*side],[-.046,-.089,side*(whorl?.246:.136)]);
    b.oval([.394,.034,.058*s*side],[.018,.018,.011],0x100e08,whorl?8:4,whorl?5:2);
    if(whorl){
      for(let i=0;i<5;i++)b.tube(t=>[.284-i*.017-.01*sin(t*3),.068-.092*t,side*s*(.068+.008*sin(t*3))],
        ()=>.003,0x152422,3,4);
    }else b.patch(6,1,(t,v)=>body(.25*side+.024*v,.08+t*.73),0xd0bb88);
  }
  if(whorl){
    const coil=(t:number):P=>{
      const a=tau*2.25*t,r=.007+.047*t;
      return [.415+r*cos(a),-.064*s+r*sin(a),0];
    };
    b.tube(coil,()=>.008,0xceb488,6,60);
    for(let i=0;i<17;i++){
      const f=.53+i*.027,a=tau*2.25*f,[x,y]=coil(f);
      fin(coil(f-.009),coil(f+.009),[x+.024*cos(a+.48),y+.024*sin(a+.48),0],0xf1db9c);
    }
  }
  return b.geometry();
}

export function shell(nautiloid:boolean,variant=1){
  const b=new Form(),s=[.72,1,1.32][variant],r=nautiloid?.133:.102;
  const open=nautiloid?1.29:2.38;
  b.patch(14,nautiloid?54:96,(u,t)=>{
    const a=(t-1)*tau*open-1.06,w=u*tau;
    const grow=Math.exp((t-1)*(nautiloid?2.78:2.94)),rib=1+.054*cos(t*72*Math.PI);
    const dist=grow*(.163+r*cos(w)*rib);
    return [dist*cos(a),.065+dist*sin(a),grow*r*sin(w)*s*1.07];
  },nautiloid?0xe2bd8b:0xc9ac79,0,(_,t)=>.95-.49*Math.max(0,cos(t*tau*(nautiloid?13:23)))**2);
  b.oval([.135,-.071,0],[.114,.069,.071*s],0x915441,12,7);
  for(const side of [-1,1])b.oval([.185,-.061,side*.056*s],[.019,.022,.015],0x251b14,7,4);
  for(let j=0;j<9;j++){
    const a=j*tau/9;
    b.tube(t=>[.201+(.123+.044*cos(7*j))*t,-.075+.054*cos(a)-.079*t*t+.02*sin(t*6+j),sin(a)*(.035+.044*t)*s],
      t=>.014*(1-.93*t),0xac6953,4,6);
  }
  return b.geometry();
}
