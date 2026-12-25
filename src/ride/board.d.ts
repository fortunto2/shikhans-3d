import type * as T from 'three/webgpu';
export function makeSup(options:{T:typeof T;phone:boolean}):{
  group:T.Group;
  wake:T.Group;
  update(dt:number,pose:Record<string,number>):void;
};
