import type * as T from 'three/webgpu';
import type { Row } from './wire.ts';
export function walker(opts:{T:typeof T; phone:boolean; salt:number}):{
  group:T.Group; update(dt:number,row:Row,t:number):void;
};
