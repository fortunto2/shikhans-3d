import type * as T from 'three/webgpu';
export function makeRider(options: {T: typeof T; phone: boolean; salt?:number}): {
  group: T.Group; update(dt: number, state: Record<string,number>): void;
};
export function bicycle(three: typeof T,phone: boolean): { group: T.Group; spin(angle: number, pedal: number): void };
