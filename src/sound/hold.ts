// Matches hold/fight.ts without importing a second worktree. Directions are
// world bearings so rotating the camera during a ringing note still works.
type Point = {x:number; z:number};
type Effect = 'guard'|'hit'|'wind'|'bell'|'step'|'pick'|'make'|'flame'|'bow'|'water'|'wood'|'alarm'|'hoof';
export type Emit = (key:string, bearing:number, distance:number, level?:number) => void;

const action: Record<Effect,string> = {
  guard:'guard', hit:'hit', wind:'swing', bell:'bell', step:'foot',
  pick:'pick', make:'make', flame:'flame', bow:'bow', water:'water',
  wood:'chop', alarm:'alarm', hoof:'stride',
};

export function holdCue(emit:Emit, listener:()=>Point, surface:(x:number,z:number)=>'wet'|'scree'|'quiet'){
  return (fx:Effect, point?:Point) => {
    const from=listener(), target=point ?? from;
    const dx=target.x-from.x, dz=target.z-from.z;
    const d=Math.hypot(dx,dz), bearing=d>0.01?Math.atan2(dx,-dz)*180/Math.PI:0;
    if(fx==='step'){
      const contact=surface(target.x,target.z);
      if(contact!=='quiet') emit(contact==='wet'?'water':'foot',bearing,d,0.6);
      return;
    }
    emit(action[fx],bearing,d);
  };
}
