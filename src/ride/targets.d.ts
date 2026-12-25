import type * as T from 'three/webgpu';
export function makeTargets(options:{T:typeof T; hgt:(x:number,z:number)=>number; spots:number[][]}): {
  group:T.Group;
  reset():void;
  update(dt:number):void;
  hit(a:T.Vector3,b:T.Vector3):{ring:number}|null;
};
