// The only information that may cross the network for a piece of advice.
// No free text, save data, names chosen by a player or world coordinates.
import {z} from 'zod';
export const friends=['ashak','aysylu','timer'] as const;
export type Friend=typeof friends[number];
export const jobs=['rest','watch','fire','wood','food'] as const;
export type Job=typeof jobs[number];
export const orders=['auto',...jobs] as const;
export type Order=typeof orders[number];
export const state=z.strictObject({order:z.enum(orders),energy:z.number().int().min(0).max(5),
  completed:z.number().int().min(0).max(1e9),ready:z.number().min(0).max(1e9)});
export const group=z.strictObject({ashak:state,aysylu:state,timer:state});
export type Crew=z.infer<typeof group>;
export function newCrew():Crew{
  const waiting=():z.infer<typeof state>=>({order:'rest',energy:5,completed:0,ready:0});
  return {ashak:waiting(),aysylu:waiting(),timer:waiting()};
}
export const brief=z.strictObject({
  speaker:z.enum(friends),lang:z.enum(['ru','en']),
  question:z.enum(['plan','danger','lesson']),
  phase:z.enum(['day','dusk','night']),
  fire:z.enum(['missing','cold','low','good']),
  hunger:z.boolean(),berries:z.boolean(),wood:z.enum(['empty','low','enough']),
  spirits:z.enum(['none','one','many']), staff:z.boolean(),
  tired:z.boolean(),duty:z.enum(orders),
  watch:z.boolean(),tender:z.boolean()
});
export type Brief=z.infer<typeof brief>;
export const suggestion=z.strictObject({
  job:z.enum(jobs),line:z.string().trim().min(2).max(180).refine(s=>!/[<>\r\n\u0000-\u001f]|https?:|www\./iu.test(s))
});
export type Suggestion=z.infer<typeof suggestion>;

export function allowed(b:Brief):Job[]{
  if(b.tired)return ['rest'];
  return jobs.filter(job=>{
    if(job==='fire')return b.fire!=='missing'&&b.wood!=='empty';
    if(job==='watch')return b.spirits!=='none'||b.fire!=='missing'||b.phase!=='day';
    return true;
  });
}

// Private, local decision. The model may propose another permitted task.
// Accepting an order is always a separate input.
export function recommend(b:Brief):Job{
  if(b.tired)return 'rest';
  if(b.spirits!=='none'&&(!b.watch||b.spirits==='many'))return 'watch';
  if((b.fire==='cold'||b.fire==='low')&&!b.tender)return b.wood==='empty'?'wood':'fire';
  if(b.hunger&&!b.berries)return 'food';
  if(b.wood==='empty')return 'wood';
  if(b.phase!=='day'&&!b.watch)return 'watch';
  if(b.speaker==='aysylu'&&!b.berries)return 'food';
  if(b.speaker==='timer'&&b.fire!=='missing'&&!b.tender)return 'fire';
  if(b.wood==='low')return 'wood';
  if(!b.berries)return 'food';
  if(!b.watch&&b.fire!=='missing')return 'watch';
  return 'rest';
}
