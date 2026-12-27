import type { Camera, WebGPURenderer } from 'three/webgpu';

// Like ridepair, yaw + 360 repeats a view with the subject hidden.
// Only enabled for the harness. The picture service records console warnings.
export function compare(renderer: WebGPURenderer, camera: Camera) {
  let key = '', frames = 0;
  const medians: string[] = [];
  let samples: number[] = [];
  return (visible: boolean) => {
    const view = camera.position.toArray().map((x) => x.toFixed(1)).join(',') + (visible ? ' on' : ' off');
    if (key !== view) {
      key = view;
      frames = 0;
      samples = [];
    }
    const values = samples;
    const take = ++frames > 16;
    void Promise.all([renderer.resolveTimestampsAsync('render'), renderer.resolveTimestampsAsync('compute')])
      .then(([r, c]) => {
        if (!take || !r) return;
        values.push(r + (c ?? 0));
        if (values.length === 21) {
          medians.push(view + ' ' + values.sort((a, b) => a - b)[10].toFixed(3));
          if (medians.length % 2 === 0) console.warn('People median GPU ms ' + medians.slice(-2).join(' / '));
        }
      });
  };
}

// Alternate visibility within one fixed camera. ABBA blocks cancel a
// linear trend in GPU load. Skip the first frame of each four-frame block.
// Leave the final frames visible for the harness screenshot.
export function cycle(renderer: WebGPURenderer, camera: Camera) {
  const readings: string[] = [];
  let previous = '', i = 0, samples: number[][] = [[], []];
  function visible() {
    const key = camera.position.toArray().map((v) => v.toFixed(3)).join(',');
    if (key !== previous) {
      previous = key;
      i = 0;
      samples = [[], []];
    }
    return i < 8 || i >= 40 || [0, 3].includes(Math.floor((i - 8) / 4) % 4);
  }
  function record(shown: boolean) {
    const frame = i++, values = samples;
    void Promise.all([renderer.resolveTimestampsAsync('render'), renderer.resolveTimestampsAsync('compute')]).then(([r, c]) => {
      if (!r || frame < 8 || frame >= 40 || frame % 4 === 0) return;
      values[Number(shown)].push(r + (c ?? 0));
      if (values.every((v) => v.length === 12)) {
        const [off, on] = values.map((v) => {
          v.sort((a, b) => a - b);
          return (v[5] + v[6]) / 2;
        });
        readings.push(
          [camera.position.x.toFixed(2), camera.position.z.toFixed(2), off.toFixed(3), on.toFixed(3), (on - off).toFixed(3)].join(
            ' ',
          ),
        );
        if (readings.length % 2 === 0) console.warn('People ABBA GPU ms ' + readings.slice(-2).join(' / '));
      }
    });
  }
  return { visible, record };
}
