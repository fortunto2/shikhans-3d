import type {Effect,Cue} from './fight.ts';
import {distance,toward,type Point} from './story.ts';

const {min,max,sin,exp,PI}=Math;
export const hz=24000;
export const lengths:Record<Effect,number>={
  hoof:.32,step:.31,guard:.61,hit:.47,wind:.36,bell:1.32,pick:.28,make:.69,flame:.92,
  bow:.48,water:.85,wood:.69,alarm:1.15,herd:2.18,whistle:.73,palms:.68,answer:1.39
};
// Dry transients, friction and inharmonic resonances only. No backing track.
export function sample(fx:Effect){
  const pcm=new Float32Array(Math.round(hz*lengths[fx]));
  let seed=52943,lo=0,mid=0,prev=0;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2147483648-1);
  for(let i=0;i<pcm.length;i++){
    const t=i/hz,r=rand();
    lo+=(r-lo)*.046;mid+=(r-mid)*.33;
    const wave=(f:number,fall:number,time=t)=>sin(PI*2*f*time)*exp(-fall*time);
    const tap=(offset:number,f:number,d:number)=>{
      const u=t-offset;
      if(u<0)return 0;
      return min(1,u*880)*(.61*wave(f,d,u)+.19*wave(f*1.83,d*1.2,u)+.61*mid*exp(-u*d*1.94));
    };
    let v=0;
    switch(fx){
      case 'step': v=.36*tap(.01,91,31)+mid*.23*exp(-t*15)+.13*tap(.063,78,42);break;
      case 'herd': {
        // Staggered four-beat contacts. A low, filtered rumble persists beneath the closest hooves.
        const front=Math.min(1,t*1.6)*Math.min(1,(lengths.herd-t)*2);
        const stamp=(offset:number,period:number,f:number)=>{
          const age=(t+offset)%period;
          return wave(f,16,age)+.42*wave(f*1.97,23,age)+mid*exp(-age*31);
        };
        v=front*(lo*1.3+.38*stamp(.06,.227,74)+.26*stamp(.11,.184,103)+.28*stamp(.017,.158,137)+.23*stamp(.1,.213,64));
        break;
      }
      case 'whistle':v=(wave(1640+148*sin(t*5),.8)+.3*mid)*.39*sin(PI*t/lengths.whistle);break;
      case 'palms':v=tap(.003,98,16)+.8*tap(.27,105,17)+.45*tap(.34,178,27);break;
      case 'answer':v=.24*wave(733,3.6)+.12*wave(742,4)+.2*wave(1632,5.4)+.2*tap(.022,287,42);break;
      case 'hoof': v=tap(.002,138,30)+.54*tap(.056,183,26)+.43*lo*exp(-12*t);break;
      case 'guard':v=.76*tap(.001,179,16)+.51*tap(.022,316,27)+.23*wave(1240,8)+.13*wave(2112,11);break;
      case 'hit':v=tap(.004,104,19)+.59*tap(.025,173,29)+lo*1.04*exp(-14*t);break;
      case 'wind':v=(lo*1.6+.15*mid)*exp(-(((t-.164)*14)**2));break;
      case 'bell':v=.37*wave(894,3.8)+.14*wave(902,4)+.23*wave(2119,5.4)+.12*wave(3355,9)+.25*tap(.035,303,42);break;
      case 'pick':v=.42*tap(.01,337,53)+.51*tap(.086,483,48)+mid*.33*exp(-11*t);break;
      case 'make':v=.73*tap(.01,248,31)+.8*tap(.17,226,29)+tap(.41,273,27);break;
      case 'flame':v=(lo+mid*.37)*exp(-t*1.97)+.41*tap(.11,497,86)+.35*tap(.38,523,133)+.38*tap(.61,322,95);break;
      case 'bow':v=.68*tap(.005,281,25)+.22*wave(618-130*t,14)+mid*.51*exp(-(((t-.113)*16)**2));break;
      case 'water':v=mid*.3*exp(-t*2.6);
        for(let j=0;j<9;j++){const u=t-.031-j*.063-.024*sin(48*j);if(u>0)v+=.19*wave(410+160*sin(8*j)+u*1610,27,u)}
        break;
      case 'wood':v=tap(.004,126,13)+.76*tap(.187,96,17)+.32*tap(.216,232,23);break;
      case 'alarm':v=(.88*lo+.26*wave(137-16*t,1.3)+.23*wave(150-26*t,1.4))*sin(PI*t/lengths.alarm);break;
    }
    prev=.19*prev+.81*v;
    pcm[i]=Math.tanh(prev)*.41*min(1,t*760,(pcm.length-1-i)/980);
  }
  return pcm;
}

export function effects(enabled:()=>boolean,ear:()=>Point&{yaw:number}){
  let ctx:AudioContext|undefined;
  const bank=new Map<Effect,AudioBuffer>();
  const unlock=()=>{
    if(!enabled()||typeof AudioContext==='undefined')return;
    try{ctx??=new AudioContext();if(ctx.state==='suspended')void ctx.resume().catch(()=>{})}catch{/* silent play */}
  };
  for(const event of ['pointerdown','keydown'])window.addEventListener(event,unlock,true);
  const cue:Cue=(fx,p)=>{
    if(!ctx||ctx.state!=='running'||!enabled()||document.hidden)return;
    const a=ear(),d=p?distance(a,p):0;
    const source=ctx.createBufferSource(),pan=ctx.createStereoPanner(),gain=ctx.createGain();
    if(!bank.has(fx)){
      const pcm=sample(fx),b=ctx.createBuffer(1,pcm.length,hz);
      b.copyToChannel(pcm,0);bank.set(fx,b);
    }
    source.buffer=bank.get(fx)!;
    source.playbackRate.value=.96+Math.random()*.08;
    pan.pan.value=p&&d>.25?-.73*sin(toward(a,p)-a.yaw):0;
    gain.gain.value=.75/max(1,d*.17);
    source.connect(pan).connect(gain).connect(ctx.destination);source.start();
  };
  return {cue,unlock};
}
