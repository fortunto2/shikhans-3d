export function dimensions(width: number, height: number) {
  const scale = Math.min(1,1920/width,1080/height);
  const even = (n: number) => Math.max(2,2*Math.floor(n*scale/2));
  return { width: even(width), height: even(height) };
}

// Copy immediately after output.render(), before the browser discards the WebGPU surface.
export function record(source: HTMLCanvasElement, interrupt: () => void, limit: () => void) {
  if (!globalThis.MediaRecorder || !source.captureStream) throw Error('Canvas recording is unavailable.');
  const canvas = Object.assign(document.createElement('canvas'), dimensions(source.width, source.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Cannot create recording canvas.');
  const stream = canvas.captureStream(30);
  const release = () => stream.getTracks().forEach(track => track.stop());
  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  let failed = false, done = false;
  let resolve!: (name: string) => void, reject!: (error: Error) => void;
  const result = new Promise<string>((yes,no) => { resolve = yes; reject = no; });
  try {
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => { failed = true; interrupt(); };
    recorder.onstop = () => {
      release();
      if (!done) interrupt();
      if (failed || !chunks.length) return reject(Error('No usable recording.'));
      const blob = new Blob(chunks, { type: recorder.mimeType });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'valley.' + (blob.type.includes('mp4') ? 'mp4' : 'webm');
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      try { a.click(); }
      catch { return reject(Error('Could not offer the recording for download.')); }
      resolve(a.download);
    };
    recorder.start(1000);
  } catch {
    release();
    throw Error('Could not start the canvas recorder.');
  }
  const timer = setTimeout(limit,60000);
  return {
    draw: () => ctx.drawImage(source,0,0,canvas.width,canvas.height),
    stop() {
      done = true;
      clearTimeout(timer);
      if (recorder.state !== 'inactive') recorder.stop();
      return result;
    },
  };
}
