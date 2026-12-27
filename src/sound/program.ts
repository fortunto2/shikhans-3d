import { versioned } from '../grab.ts';

const LEVEL = .42, IN = 2.5, OUT = 3, REST = 150; // (s: of the valley alone between two rounds)

/**
 * The recorded pieces: streamed through one media element into the valley's bus. Decoded whole, the theme's 97 seconds held 37 MB for the whole
 * visit, on an iPhone too. The element is started once inside the visitor's own touch: an iPhone lets only such a one play later by itself.
 */
export class Program {
  private piece = '';
  private el?: HTMLAudioElement;
  private gain?: GainNode;
  private bus?: AudioNode;
  private playing = false;
  private closing = false;
  private away = false;
  private blessed = false;
  private next = 0;
  error?: string;

  /** Call it in every gesture until one is accepted (a finger's first touch is none yet, its lifting is). */
  bless(ctx: AudioContext) {
    if (this.blessed) return;
    if (!this.el) {
      this.el = new Audio(this.url(this.piece || 'theme'));
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      ctx.createMediaElementSource(this.el).connect(this.gain);
      this.el.onended = () => {
        this.playing = false;
        this.next = ctx.currentTime + REST;
      };
    }
    this.el.play().then(() => {
      this.blessed = true;
      if (!this.playing) this.el!.pause();
    }, () => {});
  }

  choose(piece: string, ctx?: AudioContext) {
    if (this.piece === piece) return;
    this.piece = piece;
    this.error = undefined;
    this.next = 0;
    if (!this.playing || !ctx) return;
    this.playing = false;
    this.fade(ctx, .16);
    this.next = ctx.currentTime + 1.2;
  }

  /** The tab is put away or the sound switched off, or both are back. */
  hush(away: boolean) {
    this.away = away;
    if (away) this.el?.pause();
    else if (this.playing) void this.el?.play().catch(() => {});
  }

  tick(ctx: AudioContext, bus: AudioNode) {
    const { el, gain } = this, t = ctx.currentTime;
    if (!el || !gain || this.away) return;
    if (this.bus !== bus) {
      gain.disconnect();
      gain.connect(bus);
      this.bus = bus;
    }
    if (this.playing) {
      // (a piece stops dead on a held note: its last seconds go down by hand)
      if (!this.closing && el.duration - el.currentTime < OUT) {
        this.closing = true;
        this.fade(ctx, OUT / 4);
      }
      return;
    }
    if (t < this.next) return;
    if (!this.piece) return void (el.paused || el.pause());
    const url = this.url(this.piece);
    if (!el.src.endsWith(url.replace(/^\.?\//, ''))) el.src = url;
    else el.currentTime = 0;
    this.playing = true;
    this.closing = false;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(LEVEL, t + IN);
    el.play().then(() => { this.blessed = true; this.error = undefined; }, (error) => {
      if (this.away) return; // (put away in the same moment: `hush` starts it again)
      this.playing = false;
      this.next = t + 5;
      this.error = String(error);
    });
  }

  private url = (piece: string) => versioned(`audio/${piece}.m4a`);
  private fade(ctx: AudioContext, k: number) {
    const g = this.gain!.gain, t = ctx.currentTime;
    // Cancelling a pending ramp removes its endpoint and restores the old value.
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
    else {
      const at = g.value;
      g.cancelScheduledValues(t);
      g.setValueAtTime(at, t);
    }
    g.setTargetAtTime(0, t, k);
  }
}
