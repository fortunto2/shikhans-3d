import { Vector3, type InstancedBufferGeometry, type Mesh, Quaternion } from 'three/webgpu';
import type { Stones } from '../ground/stones.ts';
import { type Parts } from './bugs-parts.ts';
import { random, only, mode } from './bugs-flowers.ts';
import { small } from './bugs-meadow.ts';

// Pick a high actual vertex of a protruding block, including the near displacement.
export class RockLife {
  private spot = new Vector3();
  private eye = new Vector3(Infinity,0,0);
  private key = 0;
  private last = -1;
  private find(stones:Stones, eye:Vector3) {
    this.eye.copy(eye);
    const q = new Quaternion(), v = new Vector3(), p = new Vector3();
    let best = 2.4;
    this.key = 0;
    for(const object of stones.group.children) {
      if (!object.visible) continue;
      const g = (object as Mesh<InstancedBufferGeometry>).geometry;
      const {place,turn,position,offset} = g.attributes;
      if (!place || !turn) continue;
      for(let i=0; i<g.instanceCount; i++) {
        p.fromBufferAttribute(place,i);
        const d = p.distanceToSquared(eye), scale = place.getW(i);
        if (d>best || scale<.68) continue;
        const id = Math.floor(100*p.x) ^ Math.imul(34711,Math.floor(p.z*100));
        if (!mode && random(id)>.36) continue;
        q.fromArray(turn.array,i*4);
        let top = -Infinity;
        for(let j=0; j<position.count; j++) {
          v.fromBufferAttribute(position,j);
          if (offset) {
            v.x += offset.getX(j);
            v.y += offset.getY(j);
            v.z += offset.getZ(j);
          }
          v.multiplyScalar(scale).applyQuaternion(q).add(p);
          if (v.y>top) {
            top = v.y;
            this.spot.copy(v);
          }
        }
        this.key = id;
        best = d;
      }
    }
  }
  show(draw:Parts,stones:Stones,eye:Vector3,t:number) {
    if(!stones.group.visible || !(only('ant') || only('beetle'))) return;
    if(t-this.last>.38 && this.eye.distanceToSquared(eye)>.16) {
      this.last = t;
      this.find(stones,eye);
    }
    if(!this.key || eye.distanceToSquared(this.spot)>4) return;
    draw.body(this.spot,t*.37,1.2);
    small(draw,mode==='ant'||(!mode && random(this.key+7)<.5)?'ant':'beetle');
  }
}

