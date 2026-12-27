import type { FlyControls } from '../../controls.ts';
import { marks } from '../../room/hud.ts';

/** The beam over Akbuzat for one who has called him, the same as over the valley's people, and at first the arrow at the screen's edge. */
export function sign(c: FlyControls) {
  let hud: ReturnType<typeof marks> | undefined, shown = 0;
  return () => {
    const loose = c.rides?.loose, s = loose?.sought;
    if (!s) return void hud?.end();
    hud ??= marks(c.camera);
    if (shown !== loose!.calls) { shown = loose!.calls; hud.ping(0); }
    const p = c.camera.position;
    hud.draw(0,'','',s.x,s.y+3,s.z,Math.hypot(s.x-p.x,s.y-p.y,s.z-p.z),true);
    hud.end();
  };
}
