import { flyingInsects } from '../sound/nearby.ts';
import { Vector3, type Camera } from 'three/webgpu';
import type { Music } from '../music.ts';
import { random } from './bugs-flowers.ts';

// Quiet, gesture gated and subordinate to the existing ambience switch.
export function insectSounds(music: Music) {
  if (music.valley) return flyingInsects(music.valley);
  let ctx: AudioContext | undefined, bus: GainNode, tone: OscillatorNode, volume: GainNode, stereo: StereoPannerNode;
  let enabled = false;
  function sync() {
    enabled = music.on && !document.hidden;
    if (ctx) bus.gain.setTargetAtTime(enabled ? 1 : 0,ctx.currentTime,.025);
  }
  function start() {
    if (!music.on || typeof AudioContext==='undefined') return;
    if (!ctx) {
      const a = ctx = new AudioContext();
      bus = a.createGain();
      bus.connect(a.destination);
      tone = a.createOscillator();
      tone.type = 'triangle';
      volume = a.createGain();
      volume.gain.value = 0;
      stereo = a.createStereoPanner();
      tone.connect(volume).connect(stereo).connect(bus);
      tone.start();
      sync();
    }
    if (ctx.state==='suspended') void ctx.resume();
  }
  const previous = music.onChange;
  music.onChange = () => { previous?.(); sync(); };
  document.addEventListener('visibilitychange',sync);
  for (const event of ['pointerdown','click','keydown','touchend']) window.addEventListener(event,start);
  let next = 0, last = 0, distance = 2, count = 0;
  const delta = new Vector3(), right = new Vector3();
  return (camera: Camera, bee: Vector3 | undefined, chirp: Vector3 | undefined, night: boolean) => {
    if (!ctx || !enabled) return;
    const now = ctx.currentTime;
    if (now-last < .045) return;
    right.setFromMatrixColumn(camera.matrixWorld,0);
    const pan = (p: Vector3) => Math.max(-1,Math.min(1,delta.subVectors(p,camera.position).normalize().dot(right)));
    const d = bee ? bee.distanceTo(camera.position) : 2;
    volume.gain.setTargetAtTime(.012*Math.max(0,1-d/1.5)**2,now,.048);
    if (bee) {
      const approach = (distance-d)/(now-last);
      tone.frequency.setTargetAtTime(Math.max(200,Math.min(250,(224+4*Math.sin(24*now))*343/(343-approach))),now,.03);
      stereo.pan.setTargetAtTime(pan(bee),now,.04);
    }
    last = now;
    distance = d;
    if (!chirp || now<next) return;
    const r = random(++count);
    next = now + (night ? 1.7 : 3.3) + 4*r;
    const call = ctx.createOscillator(), gain = ctx.createGain(), ear = ctx.createStereoPanner();
    call.connect(gain).connect(ear).connect(bus);
    ear.pan.value = pan(chirp);
    gain.gain.value = 0;
    const gap = night?.076:.026, n = night?4:11, hz = (night?3850:5400)+550*r;
    for (let i=0; i<n; i++) {
      const t = now+i*gap;
      call.frequency.setValueAtTime(hz,t);
      call.frequency.linearRampToValueAtTime(hz*(night?1.03:.86),t+gap*.65);
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.0018*Math.sin(Math.PI*(i+1)/(n+1)),t+.005);
      gain.gain.linearRampToValueAtTime(0,t+gap*.72);
    }
    call.start(now);
    call.stop(now+n*gap);
  };
}

