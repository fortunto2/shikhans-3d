import type * as T from 'three/webgpu';
export function makeHorseman(options:{T:typeof T; phone:boolean; salt:number}): {
  group:T.Group;
  arrow:T.Mesh;
  update(dt:number, pose:Record<string,number | ((x:number,z:number)=>number)>):void;
  muzzle():{origin:T.Vector3};
  strideSeconds(gait:number,speed:number):number;
};
