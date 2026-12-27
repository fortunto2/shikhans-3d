import worklet from './processor.js?url&no-inline';
import { versioned } from '../grab.ts';
import { isTouchDevice } from '../touch.ts';
import { SEED } from '../seed.ts';
import { controls, cues, defaults } from './layout.ts';
import { Recorder } from './capture.ts';
import { Program } from './program.ts';
import { holdCue } from './hold.ts';

type Sampler = ((s: Fields) => void) & { changed?: () => boolean };
type Control = typeof controls[number];
export type Fields = Record<Control, number>;
const moments = { free: 0, bare: 1, warm: 2, tight: 3, release: 4 };
const index = new Map<string, number>(cues.map((key, i) => [key, i]));
const gestures = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const;

export class Valley {
  private ctx?: AudioContext;
  private node?: AudioWorkletNode;
  private opening?: Promise<void>;
  private error?: string;
  private recorder = new Recorder();
  private program = new Program();
  private muted = true;
  private enabled: boolean;
  private harness: boolean;
  private sleep = 0;
  private timer = 0;
  private frames = 0;
  private elapsed = 0;
  private sends = 0;
  private openedMs = 0;
  private confirmed = false;
  private params = new Float32Array(defaults);
  private live: number;
  private piece = '';
  private sample?: Sampler;
  readonly fields = Object.fromEntries(controls.map((k, i) => [k, defaults[i]])) as Fields;

  constructor(query: URLSearchParams, enabled: boolean, harness: boolean) {
    this.enabled = enabled;
    this.harness = harness;
    this.live = ['recorded', 'live', 'folk', 'battle', 'techno'].indexOf(query.get('score') ?? '');
    // Routes cannot reveal headphones reliably. Keep an explicit override on phones.
    const fold = query.get('speakers');
    this.fields.speakers = Number(fold === '1' || (fold !== '0' && isTouchDevice(query)));
    const year = Number(query.get('year') ?? 2026);
    if (Number.isFinite(year)) this.fields.year = year;
    for (const gesture of gestures) window.addEventListener(gesture, this.unlock, true);
    document.addEventListener('visibilitychange', this.sync);
    window.addEventListener('pageshow', this.sync);
    window.addEventListener('village-dog', (event) => {
      const d = (event as CustomEvent<{ distance: number }>).detail?.distance;
      this.event('dog', this.fields.village_angle, d ?? this.fields.village);
    });
  }

  private async connect(ctx: AudioContext) {
    const start = performance.now();
    const [bytes] = await Promise.all([
      fetch(versioned('sound/valley.wasm')).then((response) => {
        if (!response.ok) throw Error('Valley HTTP ' + response.status);
        return response.arrayBuffer();
      }),
      ctx.audioWorklet.addModule(worklet),
    ]);
    const node = new AudioWorkletNode(ctx, 'valley', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      processorOptions: { bytes, seed: SEED, count: controls.length },
    });
    node.port.onmessage = ({ data }) => {
      if (data.op === 'capture') this.recorder.finish(data.id, data.samples);
      if (data.op === 'ready') {
        this.confirmed = true;
        this.openedMs = performance.now() - start;
        if (this.harness) console.info('[valley] ready', ctx.sampleRate, this.openedMs.toFixed(1), 'ms');
      }
    };
    node.onprocessorerror = () => {
      this.fail(Error('Worklet processing failed'));
      this.confirmed = false;
      node.disconnect();
      this.node = undefined;
      this.opening = undefined;
      this.recorder.cancel();
    };
    this.node = node;
    this.error = undefined;
    this.sync();
    node.connect(ctx.destination);
  }

  private fail = (error: unknown) => {
    this.error = String(error);
    console.warn('[valley] sound', error);
  };

  unlock = () => {
    if (!this.enabled || document.hidden) return;
    try {
      const ctx = this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
      this.program.bless(ctx);
      if (ctx.state === 'running' && this.node && !this.muted) return;
      ctx.onstatechange = this.changed;
      this.opening ??= this.connect(ctx).catch((error) => {
        this.opening = undefined;
        this.fail(error);
      });
      this.sync('gesture');
    } catch (error) { this.fail(error); }
  };

  // WebKit reports phone calls and the lock screen as 'interrupted', a state
  // absent from some lib.dom versions. Keep the graph and listen for the next touch.
  private changed = () => {
    const state = this.ctx?.state as string | undefined;
    if (state === 'interrupted' || state === 'running') this.sync();
  };

  private sync = (reason?: Event | 'gesture') => {
    const ctx = this.ctx;
    if (!ctx) return;
    clearTimeout(this.sleep);
    const interrupted = String(ctx.state) === 'interrupted';
    this.muted = !this.enabled || document.hidden || interrupted;
    this.node?.port.postMessage({ op: 'mute', muted: this.muted });
    this.program.hush(this.muted);
    if (this.muted) {
      this.recorder.cancel();
      clearInterval(this.timer);
      this.timer = 0;
      if (interrupted) {
        if (reason === 'gesture' && this.enabled && !document.hidden) void ctx.resume().catch(this.fail);
      } else {
        this.sleep = window.setTimeout(() => {
          // A quick unmute can race the asynchronous suspend operation.
          if (this.muted) void ctx.suspend().then(() => {
            if (!this.muted) return ctx.resume();
          }).catch(this.fail);
        }, 65);
      }
    } else {
      if (ctx.state !== 'running') void ctx.resume().catch(this.fail);
      this.send();
      this.timer ||= window.setInterval(this.send, 125);
    }
  };

  private send = () => {
    if (!this.ctx || !this.node || this.muted) return;
    const start = performance.now();
    this.sample?.(this.fields);
    for (let i = 0; i < controls.length; i++) {
      const v = this.fields[controls[i]];
      this.params[i] = Number.isFinite(v) ? v : defaults[i];
    }
    this.node.port.postMessage({ op: 'state', values: this.params });
    this.program.tick(this.ctx, this.node);
    this.sends++;
    this.elapsed += performance.now() - start;
  };

  bind(sample: Sampler) { this.sample = sample; }
  frame() {
    if (this.muted) return;
    this.frames++;
    if (this.sample?.changed?.()) this.send();
  }
  setOn(enabled: boolean) {
    this.enabled = enabled;
    if (enabled) this.unlock();
    else this.sync();
  }
  theme(piece: string) {
    this.piece = piece;
    this.fields.score = this.live > 0 && piece === 'theme' ? this.live : 0;
    this.program.choose(this.fields.score || this.fields.quest === 1 ? '' : piece, this.ctx);
    this.send();
  }
  story(mood: keyof typeof moments, year = this.fields.year) {
    this.fields.year = year;
    this.fields.quest = moments[mood];
    this.theme(this.piece);
  }
  event = (key: string, bearing = 0, distance = 1, level = 1) => {
    const id = index.get(key);
    if (id === undefined || !this.node || this.muted) return false;
    this.node.port.postMessage({ op: 'cue', id, bearing, distance, level });
    return true;
  };
  hold(listener: Parameters<typeof holdCue>[1], surface: Parameters<typeof holdCue>[2]) {
    return { cue: holdCue(this.event, listener, surface), unlock: this.unlock };
  }

  state = () => ({
    enabled: this.enabled, muted: this.muted, ready: this.confirmed,
    context: this.ctx?.state ?? 'locked', rate: this.ctx?.sampleRate, seed: SEED,
    error: this.error ?? this.program.error, openedMs: this.openedMs,
    sends: this.sends, frames: this.frames, mainMs: this.elapsed, msPerFrame: this.frames ? this.elapsed / this.frames : null,
    ...this.fields,
  });

  capture = async (seconds: number): Promise<string> => {
    if (this.harness && this.enabled) this.unlock();
    await this.opening;
    if (!this.ctx || !this.node || this.muted) throw Error(this.error ?? 'Enable sound with a gesture');
    if (this.ctx.state !== 'running') throw Error('Audio context needs a gesture');
    this.send();
    return this.recorder.start(this.node.port, seconds, this.ctx.sampleRate);
  };
}
