import type {Vec2} from '../types.ts';

// Signed distances in metres. Keep paths fixed in the valley, including
// when the player changes character or a cut moves the camera.
export function pastureAt(p:Vec2){
  const track=p.y.add(15).abs().sub(1.5).max(p.x.add(42).abs().sub(65));
  const yard=p.y.add(10).abs().sub(12).max(p.x.add(42).abs().sub(22));
  const stones=p.x.add(97.5).abs().max(p.y.add(35).abs()).sub(2.2);
  const trail=track.min(stones).min(yard);
  // Grazing on either side of the gate and by the herder below the hill.
  const gate=p.x.sub(22).abs().mul(.50).max(p.y.add(15).abs()).sub(7);
  const herd=p.x.sub(508).abs().mul(.58).max(p.y.add(35).abs()).sub(6);
  return {bare:stones.add(1.68),trail,short:trail.sub(1.5).min(gate).min(herd)};
}
