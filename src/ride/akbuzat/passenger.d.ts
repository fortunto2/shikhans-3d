import type * as T from 'three/webgpu';
export function passenger(three:typeof T, phone:boolean, salt?:number): {
  group:T.Group;
  update(t:number, pose:{lean?:number; bank?:number; turn?:number}):void;
};
