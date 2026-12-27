import { tide, yearNow } from '../years/index.ts';
import { level } from '../sea/bed.ts';
import { listener } from '../sound/listener.ts';
import type { FlyControls } from '../controls.ts';
import type { Music } from '../music.ts';
import { windAt, windClock } from '../wind/field.ts';
import { coverAt, kindAt } from '../valley.ts';
import { wet } from './controller.ts';

// Only a gesture can start Web Audio. Share the page switch, including when the tab is hidden.
export function rideSounds(c: FlyControls, music: Music) {
  if (music.valley) {
    const engine = music.valley;
    engine.bind(listener(c, () => ({ year: yearNow, tide, depth: level() - c.camera.position.y })));
    if (c.rides) {
      c.rides.onShot = () => engine.event('shot', -c.yaw * 180 / Math.PI);
      c.rides.onCry = (what,x,z) => {
        const p = c.camera.position;
        engine.event(what,Math.atan2(x-p.x,p.z-z)*180/Math.PI,Math.max(1,Math.hypot(x-p.x,z-p.z)));
      };
    }
    return (_dt: number) => engine.frame();
  }
  let ctx: AudioContext | undefined, bus: GainNode, noise: AudioBuffer;
  let wind: GainNode, tone: BiquadFilterNode, beat = 0, last = '';
  const sync = () => {
    if (ctx) bus.gain.setTargetAtTime(music.on && !document.hidden ? .29 : 0,ctx.currentTime,.014);
  };
  const change = music.onChange;
  music.onChange = () => { change?.(); sync(); };
  document.addEventListener('visibilitychange',sync);
  function start() {
    if (!music.on || typeof AudioContext === 'undefined') return;
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return;
    }
    const a = ctx = new AudioContext();
    bus = a.createGain();
    bus.gain.value = 0;
    bus.connect(a.destination);
    noise = a.createBuffer(1,2*a.sampleRate,a.sampleRate);
    const data = noise.getChannelData(0);
    for (let i=0;i<data.length;i++) data[i] = Math.random()*2-1;
    const loop = a.createBufferSource();
    loop.buffer = noise;
    loop.loop = true;
    tone = a.createBiquadFilter();
    wind = a.createGain();
    wind.gain.value = 0;
    loop.connect(tone).connect(wind).connect(bus);
    loop.start();
    sync();
  }
  for (const e of ['pointerdown','keydown','click']) window.addEventListener(e,start);

  function hit(hz:number, duration:number, volume:number, delay=0, pitched=false) {
    if (!ctx) return;
    const a=ctx, t=a.currentTime+delay, level=a.createGain();
    level.gain.setValueAtTime(0,t);
    level.gain.linearRampToValueAtTime(volume,t+.006);
    level.gain.exponentialRampToValueAtTime(.0001,t+duration);
    level.connect(bus);
    if (pitched) {
      const osc=a.createOscillator();
      osc.frequency.setValueAtTime(hz,t);
      osc.frequency.exponentialRampToValueAtTime(hz*.48,t+duration);
      osc.connect(level);
      osc.start(t); osc.stop(t+duration);
    } else {
      const source=a.createBufferSource(), filter=a.createBiquadFilter();
      source.buffer=noise;
      filter.type='bandpass';
      filter.frequency.value=hz;
      source.connect(filter).connect(level);
      source.start(t,Math.random()); source.stop(t+duration);
    }
  }

  if (c.rides) c.rides.onShot = () => {
    if (!music.on || document.hidden) return;
    hit(265,.15,.09,0,true);
    hit(2700,.12,.14);
  };

  return (dt:number) => {
    if (!ctx || !music.on || document.hidden) return;
    const s=c.rides?.state, mode=s?.manner ?? (c.walking?'walk':'fly');
    const v=Math.abs(s?.speed ?? c.velocity.length()), t=ctx.currentTime;
    const air = mode==='glider' || mode==='fly';
    // The saucer has no motor sound. At speed only the slipstream is heard.
    const ear = c.camera.position;
    const gust = Math.min(1.5, windAt(ear.x, ear.z, windClock.value).length()/7);
    const wood = Math.min(1,coverAt(ear.x,ear.z,0)/9);
    // Grass and leaves are heard from near the ground only; up there it is the air itself, louder and higher with speed.
    const above = ear.y-(c.groundAt?.(ear.x,ear.z) ?? ear.y), near = Math.max(0,1-Math.max(0,above-12)/70);
    const rustle = gust*(.048+.062*wood)*near;
    const slip = Math.min(24,v);
    tone.frequency.setTargetAtTime(mode==='bike'?1450:air?260+slip*36+gust*(120+520*near):310+Math.min(350,v*6)+gust*(640+wood*1400),t,.12);
    // About -40 dBFS at a glider's 13 m/s and -32 at 21; half of that in free flight, which can last.
    const rush = air ? (mode==='glider'?.36:.18)*(slip/13)**1.6 : (mode==='bike' ? .042 : mode==='ufo' ? .045 : 0)*Math.min(1,v/12);
    wind.gain.setTargetAtTime(rush+rustle,t,.13);
    if (mode!==last) { beat=0; last=mode; }
    if (mode==='bike' && s && v>1 && s.power<.1) {
      // Freehub pawls tick only when the rider coasts.
      beat+=dt*Math.min(24,4*v);
      if (beat>=1) { beat%=1; hit(2600,.024,.055); }
    } else if (mode==='sup' && s) {
      const stroke=Math.floor(s.phase+.86);
      if (stroke>beat && s.power>.15) {
        hit(590,.46,.46); hit(1740,.26,.16,.09); hit(930,.17,.11,.24);
      }
      beat=stroke;
    } else if (mode==='horse' && v>.15) {
      beat+=dt*Math.min(6,1.5+v*.54);
      if (beat>=1) {
        beat-=1;
        hit(142,.13,.18,0,true); hit(750,.075,.22);
        if (v>6) hit(119,.11,.13,.075,true);
      }
    } else if (mode==='walk' && v>.3) {
      const {x,y,z}=c.camera.position;
      beat+=dt*Math.min(3.5,v*.52);
      if (beat>=1) {
        beat-=1;
        if (y>(c.groundAt?.(x,z) ?? y)+c.eye+.08) return;
        if (wet(x,z)) { hit(470,.32,.35); hit(1350,.18,.18,.06); }
        else if (kindAt(x,z)===1) {
          hit(1180,.16,.15); hit(2600,.086,.08,.03);
        }
      }
    }
  };
}

