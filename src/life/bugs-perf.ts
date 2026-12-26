// Optional aggregate for the picture helper, which otherwise only reports
// elapsed time through queue completion. Include asynchronous list decoding.
export const probe = new URLSearchParams(location.search).get('bugscpu')==='1';
let frames = 0, cost = 0, peak = 0;
export function addCost(start: number, frame=false) {
  const dt = performance.now()-start;
  cost += dt;
  peak = Math.max(peak,dt);
  if (frame && ++frames===80) {
    console.warn('Insects CPU ms over 80 frames: mean '+(cost/frames).toFixed(3)+', max section '+peak.toFixed(2));
    cost = peak = frames = 0;
  }
}

