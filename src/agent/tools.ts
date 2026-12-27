import { z } from 'zod';
import { tool, register, onInput, type Call } from './bridge.ts';
import { clamp, position, sample, pose, flight, type Point } from './path.ts';
import { record } from './record.ts';
import type { FlyControls } from '../controls.ts';
import { HILLS, HILL_KEY, type HillKey } from '../hill.ts';
import { EN_TEXT } from '../text.ts';
import { sights, seen, type Sight } from '../years/sights.ts';
import { ancient, years, yearNow } from '../years/index.ts';
import { localHour } from '../sky/hours.ts';
import { HOURS } from '../clock.ts';
import { season } from '../autumn.ts';
import { heightAt } from '../valley.ts';
import { forestRadius, MAX_ALTITUDE } from '../placement.ts';
import { modes } from '../ride/controller.ts';

const rad = Math.PI/180;
function catalog() {
  const relative = (hill: HillKey,x: number,z: number) => ({
    x: x + HILLS[hill].at[0]-HILLS[HILL_KEY].at[0], z: z + HILLS[hill].at[1]-HILLS[HILL_KEY].at[1],
  });
  const hills = (Object.keys(HILLS) as HillKey[]).map(id => ({
    id, name: EN_TEXT.hills[id], ...relative(id,0,0),
  }));
  const views = (Object.keys(sights) as Sight[]).map(key => {
    const [hill,[x,z,height,yaw,pitch]] = sights[key];
    return { id: 'sight.'+key, name: EN_TEXT.sights[key][0], hill, ...relative(hill,x,z), height, yaw, pitch,
      years: years.filter(y => seen[y]?.includes(key)) };
  }).filter(v => v.years.length); // (the two old worlds have views of their own, and no camera for an agent)
  return { origin: HILL_KEY, hills, sights: views, hours: HOURS };
}

interface Page {
  ready(): boolean;
  hill(): HillKey;
  year(y: number): Promise<void>;
  hour(h: number): void;
  autumn(value: boolean): void;
}
export function createTools(c: FlyControls, page: Page, count: number, ctx: Parameters<typeof register>[0]) {
  const world = { limit: forestRadius(count)*2, ceiling: MAX_ALTITUDE, floor: heightAt };
  const places = catalog();
  const camera = c.camera, p = camera.position;
  function state() {
    return { ready: page.ready(), hill: page.hill(), origin: HILL_KEY, year: yearNow, hour: localHour.value,
      autumn: season.value, ride: c.rides?.state?.mode ?? null, flying: !!c.flight,
      camera: { x:p.x, y:p.y, z:p.z, height:p.y-heightAt(p.x,p.z), yaw:camera.rotation.y/rad,
        pitch:camera.rotation.x/rad, bank:camera.rotation.z/rad, fov:camera.fov } };
  }
  function target(value: NonNullable<z.infer<typeof pose>['look']>) {
    const at = typeof value === 'string' ? [...places.hills,...places.sights].find(v => v.id === value) : value;
    if (!at) throw Error('Unknown look target. Use an id from valley_places.');
    return position(world,at,false);
  }
  function prepare() {
    c.rides?.leave(false);
    c.leap();
    c.walking = c.jumped = false;
    c.vy = c.held = c.lift = 0;
    c.velocity.set(0,0,0);
  }
  function aim(at: Point, look?: Point, bank = 0) {
    p.set(at.x,at.y,at.z);
    if (look) {
      const dx = look.x-p.x, dz = look.z-p.z, r = Math.hypot(dx,dz);
      if (r) c.yaw = Math.atan2(-dx,-dz);
      if (r || look.y !== p.y) c.pitch = clamp(Math.atan2(look.y-p.y,r),-1.55,1.55);
    }
    camera.rotation.set(c.pitch,c.yaw,bank,'YXZ');
  }
  function take() {
    if (!page.ready()) throw Error('Wait for the valley to be ready.');
    // (the two old worlds draw their own frame, a flight there would never end)
    if (ancient()) throw Error('Set a year from 1949 on first.');
    c.flight?.stop();
  }
  function set(v: z.infer<typeof pose>) {
    const look = v.look ? target(v.look) : undefined;
    take();
    prepare();
    const at = position(world,{ x:v.x ?? p.x, z:v.z ?? p.z, height:v.height,
      y:v.height === undefined ? v.y ?? p.y : undefined },true);
    if (v.yaw !== undefined) c.yaw = v.yaw%360*rad;
    if (v.pitch !== undefined) c.pitch = clamp(v.pitch*rad,-1.55,1.55);
    if (v.fov !== undefined) c.setFov(v.fov);
    aim(at,look);
    return state();
  }
  function fly({keys}: z.infer<typeof flight>, film = false) {
    const frames = keys.map(k => ({ at:position(world,k,true), look:target(k.look), seconds:k.seconds }));
    const end = frames.at(-1)!.seconds;
    take();
    return new Promise((resolve,reject) => {
      const stop = () => finish('stopped');
      const clip = film ? record(c.dom as HTMLCanvasElement,stop,() => finish(end === 60 ? 'completed' : 'stopped')) : undefined;
      const off = onInput(window,stop);
      prepare();
      const start = performance.now();
      let elapsed = 0;
      function finish(status: string) {
        if (c.flight?.stop !== stop) return;
        c.flight = undefined;
        off();
        camera.rotation.set(c.pitch,c.yaw,0,'YXZ');
        c.leap();
        if (clip) clip.stop().then(file => resolve({status,file}),reject);
        else resolve({status});
      }
      c.flight = {
        stop,
        update() {
          elapsed = (performance.now()-start)/1000;
          const { at, look, bank } = sample(world,frames,elapsed);
          aim(at,look,bank);
        },
        drawn() {
          try { clip?.draw(); }
          catch { reject(Error('Canvas capture failed.')); stop(); return; }
          if (elapsed >= end) finish('completed');
        },
      };
      aim(frames[0].at,frames[0].look);
    });
  }
  const empty = z.strictObject({});
  const path = 'Use 2–120 keys at increasing seconds from 0 to 60. Each needs x, z, y or height, and look (place id or point). Visitor input interrupts.';
  const tools = [
    tool('valley_state','Read readiness, nearest hill, camera in metres and degrees, year, hour, autumn and ride.',empty,state),
    tool('valley_places','List hill centres, historical viewpoints, years and local hour presets in this page’s coordinates.',empty,()=>places),
    tool('camera_set','Set metres and degrees. Use height above terrain or absolute y. Use yaw/pitch or look (place id or point).',pose,set),
    tool('camera_fly','Fly a smooth banked path and wait. '+path,flight,v=>fly(v)),
    tool('film_record','Fly and download silent canvas video locally, up to 1080p. '+path,flight,v=>fly(v,true)),
    tool('world_set','Set reconstruction year, local hour or autumn. Landscape and leaves fade gradually.',z.strictObject({
      year:z.literal(years).optional(), hour:z.number().min(0).max(24).optional(), autumn:z.boolean().optional(),
    }).refine(v=>Object.keys(v).length>0,'Supply year, hour or autumn.'), async v=>{
      if (!page.ready()) throw Error('Wait for the valley to be ready.');
      if (v.year !== undefined) await page.year(v.year);
      if (v.hour !== undefined) page.hour(v.hour);
      if (v.autumn !== undefined) page.autumn(v.autumn);
      return state();
    }),
    tool('ride_start','Mount a vehicle using the page controls.',z.strictObject({mode:z.enum(modes)}),({mode})=>{
      take();
      c.rides?.select(mode);
      if (c.rides?.state?.mode !== mode) throw Error('Ride unavailable here.');
      return state();
    }),
    tool('ride_stop','Dismount and walk.',empty,()=>{
      take();
      c.rides?.leave(true);
      return state();
    }),
  ];
  register(ctx,tools,schema=>{
    const { $schema, ...input } = z.toJSONSchema(schema,{target:'draft-7',io:'input'});
    return input;
  });
  return Object.fromEntries(tools.map(t=>[t.name,t.call])) as Record<string,Call>;
}
