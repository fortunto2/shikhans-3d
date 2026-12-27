import type * as T from 'three/webgpu';
import { figure } from '../room/actor.ts';
import type { Vec4 } from '../types.ts';
import type { Ground } from './walk.ts';

// One real room actor, isolated from the other fake visitors and campfire.
// Different camera headings inspect a fixed subject. Whole turns toggle it.
export function single(scene: T.Scene, cover: Vec4, h: Ground, kind: number) {
  const subject = figure(kind, 11, cover, !new URLSearchParams(location.search).has('peoplefull'));
  const x = 1460, z = 1110;
  scene.add(subject.root);
  return (dt: number, visible: boolean) => {
    subject.root.visible = visible;
    if (visible) subject.pose(dt, [kind, x, z, kind === 1 ? 1.7 : 0, Math.PI, 0, 0, 0, 0, 7], h(x, z), 5);
  };
}
