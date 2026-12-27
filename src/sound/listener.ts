import { herds, onCrust } from './ages.ts';
import { landscape } from './land.ts';
import { windAt, windClock } from '../wind/field.ts';
import { season } from '../autumn.ts';
import type { FlyControls } from '../controls.ts';
import { wet } from '../ride/controller.ts';
import { coverAt, heightAt, kindAt, roadDistance } from '../valley.ts';
import { localHour } from '../sky/hours.ts';
import type { Fields } from './engine.ts';

const modes = { fly: 0, walk: 1, bike: 2, horse: 3, glider: 4, sup: 5, raft: 6, ufo: 7 };
const degrees = 180 / Math.PI;

// Optional live inputs from the year, sea and vehicle owners. Positions
// use the camera's local metres. Positive depth means ears below water.
export type Site = { x: number; z: number; y?: number };
export interface TimeSound {
  year?: number;
  tide?: number;
  depth?: number;
  whorl?: Site;
  snow?: boolean;
  mammoth?: Site;
  saiga?: Site;
  engine?: Site & { speed: number; grade: number; bridge: number };
  ropeway?: Site & { support: number; carrier: number };
}

function timeSampler(read?: () => TimeSound) {
  const sampleHerd = herds();
  let target = -1, from = 0, start = 0;
  let ax = Infinity, ay = 0, az = 0, heading = 0;
  return (s: Fields, time: number) => {
    const live = read?.();
    s.year = live?.year ?? s.year;
    const end = Number(s.year === -293000000);
    // story() alone suffices on the earlier engine. Reverse from the
    // displayed water level, using the same six-second clock as years/.
    const level = () => {
      const u = Math.min(1, Math.max(0, (time - start) / 6));
      return from + (target - from) * u * u * (3 - 2 * u);
    };
    if (target !== end) {
      from = target < 0 ? end : level();
      start = time;
      target = end;
    }
    s.tide = live?.tide ?? level();
    s.depth = live?.depth ?? (-10 + 315 * s.tide - s.altitude);
    sampleHerd(s, time, live);
    if (s.year === -20000 && s.mode === 1 && s.contact && s.ground === 0) {
      s.contact = Number(live?.snow ?? onCrust(s));
    }
    s.pass = 99999;
    if (s.tide <= 0 || s.depth <= 0 || s.depth >= 112) {
      ax = Infinity;
    } else {
      // Match shoal.ts. A pass stays in world space when the listener turns.
      if ((ax - s.x) ** 2 + (az - s.z) ** 2 + (ay - s.altitude) ** 2 > 32 * 32) {
        ax = s.x; ay = s.altitude; az = s.z; heading = s.yaw / degrees;
      }
      const phase = time % 88;
      if (live?.whorl || phase < 20) {
        const along = (phase - 10) * 2.28, dx = Math.cos(heading), dz = -Math.sin(heading);
        const x = (live?.whorl?.x ?? ax + dx * along - dz * 18) - s.x;
        const z = (live?.whorl?.z ?? az + dz * along + dx * 18) - s.z;
        s.pass = Math.hypot(x, z, (live?.whorl?.y ?? ay + 2.4 + Math.sin(phase * .5)) - s.altitude);
        s.pass_angle = degrees * Math.atan2(x, -z);
      }
    }
  };
}

export function listener(c: FlyControls, readTime?: () => TimeSound) {
  const sampleTime = timeSampler(readTime);
  const query = new URLSearchParams(location.search);
  const override = ['spring', 'summer', 'autumn', 'winter'].indexOf(query.get('season') ?? '');
  let down = false;
  const landed = () => {
    const s = c.rides?.state;
    return !!s && (s.mode === 'glider' && s.landed || s.mode === 'akbuzat' && !s.aloft);
  };
  function sample(s: Fields) {
    const { x, y, z } = c.camera.position;
    const ride = c.rides?.state;
    const height = Math.max(0, y - heightAt(x, z));
    // The chase camera may still be on the bank after the horse leaves it.
    down = landed();
    const mount = down || ride?.manner === 'bike' || ride?.manner === 'horse' ? ride : undefined;
    const onRoad = mount && roadDistance(mount.x, mount.z) <= 0;
    const ground = kindAt(mount?.x ?? x, mount?.z ?? z);
    s.x = x; s.z = z; s.height = height; s.altitude = y;
    s.yaw = degrees * c.yaw; s.pitch = degrees * c.pitch;
    s.mode = modes[ride?.manner ?? (c.walking ? 'walk' : 'fly')];
    s.speed = Math.abs(ride?.speed ?? c.velocity.length());
    s.turn = ride?.turn ?? 0;
    s.phase = ride?.phase ?? 0;
    s.power = ride?.power ?? 0;
    s.contact = Number(ride?.manner === 'glider' ? down : !c.walking || y <= (c.groundAt?.(x, z) ?? y) + c.eye + .08);
    s.ground = onRoad ? 3 : ground === 1 || ground === 2 ? ground : 0;
    s.wet = Number(wet(mount?.x ?? x, mount?.z ?? z));
    s.hour = localHour.value;
    // Explicit four-season auditions pin the habitat. Otherwise follow the menu.
    s.season = override < 0 ? (season.value > .15 ? 2 : 1) : override;
    s.canopy = Math.min(1, coverAt(x, z, 0) / 9) * Math.min(1, Math.max(0, (30 - height) / 16));
    s.grass = ground === 0 && !onRoad && !s.wet ? 1 - s.canopy : 0;
    // Sample the same moving tile as the grass. The head sees the upwind bearing.
    const wind = windAt(x, z, windClock.value);
    s.wind = wind.length();
    if (s.wind > .01) s.direction = degrees * Math.atan2(-wind.x, wind.y);
    s.gust = Math.max(0, Math.min(1.5, (s.wind - 2.1) / 4.5));
    landscape(s);
    sampleTime(s, windClock.value);
  }
  // Do not wait for the next 125 ms terrain poll at touchdown or dismount.
  sample.changed = () => landed() !== down;
  return sample;
}
