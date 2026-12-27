// Final stereo tap, after the worklet's mute ramp. The main thread owns WAV encoding.
function encode(samples: Float32Array, rate: number): string {
  const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
  const tag = (at: number, id: string) => {
    for (let i = 0; i < id.length; i++) v.setUint8(at + i, id.charCodeAt(i));
  };
  tag(0, 'RIFF');
  v.setUint32(4, buf.byteLength - 8, true);
  tag(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  tag(36, 'data');
  v.setUint32(40, buf.byteLength - 44, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + 2 * i, Math.round(32767 * samples[i]), true);
  const data = new Uint8Array(buf);
  let raw = '';
  for (let i = 0; i < data.length; i += 8192) raw += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(raw);
}

export class Recorder {
  private sequence = 0;
  private pending?: (samples?: Float32Array) => void;

  start(port: MessagePort, seconds: number, sr: number) {
    if (this.pending) throw Error('Capture already running');
    if (!(seconds > 0 && seconds <= 120)) throw Error('Capture duration must be in (0, 120]');
    const samples = new Float32Array(Math.max(1, Math.round(seconds * sr)) * 2);
    const id = ++this.sequence;
    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => this.cancel(), (seconds + 12) * 1000);
      this.pending = (data) => {
        clearTimeout(timer);
        this.pending = undefined;
        if (data) resolve(encode(data, sr));
        else {
          port.postMessage({ op: 'cancel' });
          reject(Error('Capture interrupted'));
        }
      };
      port.postMessage({ op: 'capture', samples, id, transfer: [samples.buffer] }, [samples.buffer]);
    });
  }
  finish(id: number, samples: Float32Array) {
    if (id === this.sequence) this.pending?.(samples);
  }
  cancel() { this.pending?.(); }
}
