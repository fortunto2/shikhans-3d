import {Form,cos,sin,tau} from './form.ts';

// Across the route and along the line of sight. The calf walks
// between the two central adults, a few paces nearer the observer.
export const family=[[-16,4.3],[-11.7,-1],[-6.7,6],[.5,-.3],[5.35,3.45],[9.6,6.3],[14.43,4.39],[-3.16,-4.85]];

// Leg weights store the phase offset in whole units and free length
// in the fractional part. Feet have full reach, shoulders none.
function legs(b:Form,small:boolean,col:number){
  for(const front of [-1,1])for(const side of [-1,1]){
    const hip=front*(small?.34:.98),z=side*(small?.104:.43),h=small?.68:1.92;
    const phase=(small?4:0)+(side>0?2:0)+(front>0?1:0);
    b.patch(small?6:12,small?10:16,(u,t)=>{
      const knee=Math.exp(-(((t-.38)*9)**2));
      const x=hip+.035*knee*front+(front<0?-.09*(1-t):0);
      const r=small?.019+.025*knee+.062*t*t+(t<.1?.014:0):
        .205+.161*t*t+.047*sin(t*1.6)+.033*knee+(t<.1?.061:0);
      return [x+r*cos(u*tau),t*h,z+r*sin(u*tau)*.91];
    },col,p=>phase+.999*(1-p[1]/h),(_,t)=>t<.12?.26:.5+.52*t);
  }
}
// Guard hairs grow from the same skin as the torso. Each tuft tapers
// and leans back, with the longest hair on the belly and outside thighs.
export function mammoth(calf:boolean,variant=calf?2:1){
  const b=new Form(),col=calf?0x473320:0x20160e;
  const tuft=(x:number,y:number,z:number,side:number,l:number,w:number,a:number,shade:number)=>{
    const sweep=(.17+.18*cos(a*11))*l;
    b.patch(1,3,(u,v)=>{
      const r=w*(u-.5)*(1-.96*v)*(.34+.72*sin(v*2.41));
      return [x+r-v*sweep+.015*sin(5*v+a),y-l*v,
        z+side*(r*.43*cos(a)+l*(.17*sin(2.9*v)+v*.072))];
    },shade,p=>9+.96*Math.max(0,(y-p[1])/l),(_,v)=>.65+.19*sin(a*13)+.27*v);
  };
  const hump=[1.98,2.52,2.73,2.88,2.97,3.04,3.14,3.27,3.42,3.47,3.35,3.07,2.53];
  const belly=[1.96,1.39,1.21,1.18,1.14,1.11,1.13,1.17,1.24,1.29,1.36,1.58,2.49];
  const width=[.02,.56,.73,.81,.9,.94,.95,.91,.84,.81,.77,.65,.02];
  function section(t:number,a:number):[number,number,number]{
    const k=t*12,i=Math.min(11,Math.floor(k)),f=k-i;
    const at=(arr:number[])=>arr[i]+f*(arr[i+1]-arr[i]);
    const y=at(belly)+(at(hump)-at(belly))*(.5+.5*cos(a));
    return [3.25*t-1.77,y,at(width)*sin(a)];
  }
  b.patch(32,24,(u,t)=>section(t,u*tau),col,0,(u,t)=>.66+.22*cos(u*tau)+.08*sin(t*33+u*21));
  const head=calf?.733:.704,scale=[.75,.97,1.11][variant];
  b.oval([1.6,2.485,0],[head,calf?.91:.88,.635],col,24,16);
  b.oval([1.85,2.068,0],[.533,.496,.549],col,16,10);
  for(const side of [-1,1]){
    // Follow the changing section of the back instead of pushing
    // vertical strips into the shoulder. Tips hang free below the flank.
    for(let j=0;j<15;j++)for(let i=0;i<65;i++){
      const a=i*2.399+11.3*j+side,t=(i+1.5+.46*sin(5*a))/67;
      const angle=.152*j+.063*cos(a);
      const sweep=.026+.032*sin(5*a);
      const length=(.47+.13*cos(a*13)+.014*j)*(calf?.78:scale);
      const loose=Math.max(0,(angle-1.32)*1.4);
      const colour=j<3?0x48351f:calf?0x64442b:i%5?0x251a12:0x302417;
      const top=section(t,angle)[1];
      b.patch(1,3,(u,v)=>{
        const hair=(u-.5)*(.007+.012*(1+sin(a*13)))*(1-.95*v);
        const at=Math.min(1,Math.max(0,t-sweep*v*v+hair+.004*sin(a+5*v)));
        const [x,y,z]=section(at,angle+length*v/(1+loose*4));
        const rise=.015+.047*sin(v*3.05)+.018*cos(8*a);
        return [x,y+rise*cos(angle)-length*loose*v,
          side*(z+rise*sin(angle)+.11*loose*v+.036*v*cos(a))];
      },colour,p=>9+Math.min(.98,Math.max(.001,(top-p[1])*1.22)),
        (_,v)=>.69+.21*cos(a*8)+.34*v*v);
    }
    for(let j=0;j<115;j++){
      const t=.025+.0082*j,[x,y,z]=section(t,1.87+.15*sin(j));
      tuft(x,y+.054,side*(z+.018),side,(calf?.56:.91)+.24*cos(2.4*j),
        .029+.025*(1+sin(9*j)),j*1.76,j%6?col:0x49341e);
    }
    // Ear, brow, dark lid and an amber rim to the eye.
    b.oval([1.28,2.48,side*.564],[.296*scale,.41,.103],0x1b130f,13,9);
    b.oval([1.965,2.553,side*.529],[.129,.053,.046],0x372719,10,5);
    b.oval([1.964,2.477,side*.538],[.062,.041,.032],0x090402,10,5);
    for(let j=0;j<172;j++){
      const a=j*2.4,t=.87*sin(7*j),s=1.23*cos(a);
      const r=Math.sqrt(1-t*t);
      if(s>.3 && Math.abs(t)<.18)continue;
      tuft(1.6+head*sin(s)*r,2.493+.88*t,side*(.635*cos(s)*r+.007),
        side,.23+.087*cos(j*8),.056,a,calf?0x493322:0x332419);
    }
    for(const hip of [-.98,.98])for(let i=0;i<59;i++){
      const a=i*2.4,t=.18*cos(4*i);
      tuft(hip+.41*sin(a),1.49+t,side*(.43+.397*cos(a)),side,
        .37+.19*sin(8*i),.064,a,col);
    }
    if(!calf){
      // A broad root, a low outward sweep, then a rising inward tip.
      b.tube(t=>[1.99+1.4*sin(t*1.82)+.174*t,2.062-.99*sin(3.04*t)+.381*t*t,
        side*(.337+.598*sin(t*3.56)+.125*t)],t=>.124*(1-t**1.45)+.008,0xcfaa77,12,24);
    }
  }
  b.tube(t=>[2.03+.53*sin(2.9*t)+.68*t**8,2.38-(calf?1.96:2.29)*t+.57*t**10,.12*t*t],
    t=>(.307-.24*t+.029*t**12)*(1+.053*sin(87*t)),col,14,45,p=>8+Math.max(0,2.36-p[1])*.34);
  b.tube(t=>[-1.667-.267*sin(t*2.58),2.09-1.17*t,.157*t],t=>.035+.054*t**7,col,6,10);
  legs(b,false,col);
  return b.geometry();
}
export function saiga(variant=1){
  const b=new Form(),s=[.78,1,1.29][variant],coat=0xbe8750;
  b.oval([0,.657,0],[.493,.235,.183],coat,12,7);
  b.oval([-.02,.576,0],[.4,.173,.159],0xe5d5b5,10,6);
  b.tube(t=>[.29+.189*t,.68+.292*t,0],t=>.16-.078*t,coat,8,4);
  b.oval([.515,.955,0],[.132,.127,.107],coat,9,6);
  b.oval([.632,.908,0],[.103*s,.095,.083],0xaa7040,8,5);
  for(const side of [-1,1]){
    b.oval([.547,.979,.092*side],[.021,.022,.019],0x12100c,5,3);
    b.oval([.696,.871,.042*side],[.026,.019,.018],0x21130c,5,3);
    b.oval([.423,1.03,.092*side],[.071,.04,.034],coat,6,4);
    b.tube(t=>[.487-.106*sin(t*2.94),1.031+.293*s*t,.051*side*(1+.61*t)],
      t=>.03*(1-.96*t),0xd7b380,6,7);
  }
  legs(b,true,coat);
  return b.geometry();
}
