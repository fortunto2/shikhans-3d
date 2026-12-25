// Opt-in harness flight. A view after the first is a waypoint. Step at
// one metre per 1/60 s simulation frame, waiting for GPU completion each time.
import type { Demo, HarnessView } from './harness-api.ts';

// Count synchronous window work separately from the wait for GPU completion.
export const sampling = { land: 0, paint: 0 };

export function flightProbe(end: number) {
  const attach = () => {
    const d = (window as unknown as { __demo: Demo }).__demo;
    if (!d?.ready) { requestAnimationFrame(attach); return; }
    let from: HarnessView | undefined, target: HarnessView | undefined;
    const times: number[] = [];
    const windows: number[] = [], submit: number[] = [], streaming: number[] = [];
    let forestMs = 0, litterMs = 0;
    const trees = d.forest.streamInstances, floor = d.litter.update;
    if (trees) d.forest.streamInstances = eye => {
      const start = performance.now();
      trees(eye);
      forestMs += performance.now() - start;
    };
    d.litter.update = (cam, agl) => {
      const start = performance.now();
      floor(cam, agl);
      litterMs += performance.now() - start;
    };
    Object.assign(d, { valleyFrameMs: times, valleyWindowMs: windows, valleySubmitMs: submit });
    const place = d.setView.bind(d), render = d.renderFrame.bind(d);
    d.setView = v => {
      if (!from) { place(v); from = v; }
      else target = v;
    };
    d.renderFrame = async () => {
      if (!target || !from) return render();
      const a = from, b = target;
      target = undefined;
      const n = Math.round(Math.hypot(b.x - a.x, b.z - a.z));
      for (let i = 1; i <= n; i++) {
        sampling.land = sampling.paint = forestMs = litterMs = 0;
        const t = performance.now();
        place({ ...b, x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n });
        const submitted = render();
        submit.push(performance.now() - t);
        await submitted;
        times.push(performance.now() - t);
        windows.push(sampling.land + forestMs + litterMs);
        streaming.push(windows.at(-1)! - sampling.paint);
      }
      from = b;
      if (n && Math.abs(b.z + end) < 1) {
        const sorted = times.slice().sort((x, y) => x - y);
        const worst = times.indexOf(sorted.at(-1)!);
        console.warn('Valley flight', JSON.stringify({ end, frames: times.length,
          maxStream: Math.max(...streaming), streamOver2: streaming.filter(ms => ms > 2).length,
          maxWindow: Math.max(...windows), windowsOver2: windows.filter(ms => ms > 2).length,
          slowestSubmit: submit[worst], slowestWindow: windows[worst],
          byKm: Array.from({ length: Math.ceil(times.length / 1000) }, (_, k) =>
            times.slice(k * 1000, (k + 1) * 1000).filter(ms => ms > 33).length),
          median: sorted[Math.floor(times.length / 2)], p99: sorted[Math.floor(times.length * .99)],
          max: sorted.at(-1), slowestFrame: worst, over33: times.filter(ms => ms > 33).length }));
      }
      return render();
    };
  };
  requestAnimationFrame(attach);
}
