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
