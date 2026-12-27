import { meeting } from '../sound/nearby.ts';
import type { Music } from '../music.ts';

// Short noise bursts and narrow cricket pulses, gated by the same switch as birdsong.
export function sounds(music:Music){
  if (music.valley) return meeting(music.valley);
  let ctx:AudioContext|undefined, out:GainNode, noise:AudioBuffer;
  let last=-Infinity, chirp=0, snap=0;
  const sync=()=>{
    if(ctx) out.gain.setTargetAtTime(music.on && !document.hidden ? 1 : 0,ctx.currentTime,.02);
  };
  const change=music.onChange;
  music.onChange=()=>{change?.();sync();};
  document.addEventListener('visibilitychange',sync);
  const enable=()=>{
    if(!music.on || !window.AudioContext) return;
    if(!ctx){
      ctx=new AudioContext();
      out=ctx.createGain();
      out.connect(ctx.destination);
      noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.1),ctx.sampleRate);
      const a=noise.getChannelData(0);
      for(let i=0;i<a.length;i++) a[i]=Math.random()*2-1;
      sync();
    }
    if(ctx.state==='suspended') void ctx.resume();
  };
  for(const e of ['pointerup','keydown','click']) window.addEventListener(e,enable,true);
  function pulse(hz:number,volume:number,length:number,delay=0){
    if(!ctx || !music.on || document.hidden) return;
    const start=ctx.currentTime+delay, end=start+length;
    const gain=ctx.createGain();
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(volume,start+.005);
    gain.gain.exponentialRampToValueAtTime(.00001,end);
    const src=hz?ctx.createOscillator():ctx.createBufferSource();
    if('frequency' in src) src.frequency.value=hz;
    else src.buffer=noise;
    src.connect(gain).connect(out);
    src.start(start); src.stop(end);
  }
  return {
    hello(){
      if(!ctx || ctx.currentTime-last<2) return;
      last=ctx.currentTime;
      pulse(690,.052,.68);
      pulse(1382,.009,.31);
    },
    update(distance:number){
      if(!ctx) return;
      if(distance>20 || !music.on || document.hidden) return;
      const v=1/(1+.1*distance*distance), t=ctx.currentTime;
      if(t>snap){
        pulse(0,v*(.018+.09*Math.random()),.02+.07*Math.random());
        snap=t+.035+Math.random()**2*.32;
      }
      if(t>chirp){
        for(let i=0;i<4;i++) pulse(4250+Math.random()*47,.009*v,.046,.058*i);
        chirp=t+.55+Math.random();
      }
    }
  };
}

