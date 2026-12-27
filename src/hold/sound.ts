import type { Music } from '../music.ts';
import { wet } from '../ride/controller.ts';
import { kindAt } from '../valley.ts';
import { closest } from './camp.ts';
import { effects } from './effects.ts';
import type { Cue } from './fight.ts';
import type { Play } from './play.ts';
import type { Point } from './story.ts';

// The story owns the clock and the location of each cue. No automatic playback of alternative choices.
export function sound(music: Music, player: () => Play, eye: Point) {
  const engine = music.valley;
  if (!engine) return { ...effects(() => music.on, () => player().hero), frame() {} };
  const contact = engine.hold(() => eye, (x, z) => wet(x,z) ? 'wet' : kindAt(x,z) === 1 ? 'scree' : 'quiet');
  const cue: Cue = (fx, point = player().hero) => {
    if (!music.on) return;
    if (fx === 'herd' || fx === 'whistle' || fx === 'palms' || fx === 'answer' ||
        (fx === 'wood' && player().mode === 'story')) {
      const dx = point.x - eye.x, dz = point.z - eye.z;
      engine.event(fx, Math.atan2(dx, -dz) * 180 / Math.PI, Math.hypot(dx, dz));
    } else contact.cue(fx, point);
  };
  let last = '';
  function frame() {
    const game = player();
    const mood = game.mode === 'story' ? game.ended ? 'release' :
      ['attack', 'rescue'].includes(game.story.beat.id) ? 'tight' : 'warm' :
      game.mode === 'battle' ? 'tight' : 'free';
    const fields = engine!.fields;
    if (last !== mood) {
      engine!.story(mood, 250);
      last = mood;
    }
    const fire = game.camp && closest(eye, game.camp.fire);
    fields.camp = fire ? Math.hypot(fire.x - eye.x, fire.z - eye.z) : 999;
    fields.camp_angle = fire ? Math.atan2(fire.x - eye.x, eye.z - fire.z) * 180 / Math.PI : 0;
  }
  return { cue, unlock: contact.unlock, frame };
}
