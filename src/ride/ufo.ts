import * as T from 'three/webgpu';
import { saucer } from './saucer.js';
import type { Factory } from './controller.ts';

export const ufo: Factory = (s,phone) => {
  const {group:body,rotor} = saucer(T,phone);
  // A single additive footprint follows the terrain. Avoid a point light, which would
  // force every lit material in the forest to compile another pipeline on entry.
  body.scale.setScalar(.72);
  const n = phone ? 10 : 18;
  const patch = new T.PlaneGeometry(2,2,n,n).rotateX(-Math.PI/2);
  const pos = patch.getAttribute('position'), base = pos.array.slice();
  const rgba = new T.Float32BufferAttribute(new Float32Array(pos.count*4),4);
  patch.setAttribute('color',rgba);
  const glow = new T.MeshBasicMaterial({ vertexColors:true, blending:T.AdditiveBlending,
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2 });
  const spot = new T.Mesh(patch,glow);
  spot.frustumCulled = false;
  let lastX = Infinity, lastZ = Infinity, lastY = Infinity;
  return {body, back:10, focus:0, extras:[spot], pose(dt) {
    body.position.set(s.x,s.y,s.z);
    body.rotation.set(s.pitch,s.yaw,s.roll,'YXZ');
    rotor.rotation.y += dt*(.32+Math.abs(s.speed)*.05);
    if (Math.abs(lastX-s.x)+Math.abs(lastZ-s.z)+Math.abs(lastY-s.y)<.01) return;
    lastX=s.x; lastY=s.y; lastZ=s.z;
    const h = s.y-s.land.floor(s.x,s.z);
    spot.visible = h<24;
    if (!spot.visible) return;
    const radius = 3+.33*h;
    spot.position.set(s.x,s.y,s.z);
    glow.opacity = .6*(1-h/24)**2;
    for (let i=0;i<pos.count;++i) {
      const u=base[3*i], v=base[3*i+2], x=u*radius, z=v*radius;
      const d=u*u+v*v;
      pos.setXYZ(i,x,s.land.floor(x+s.x,z+s.z)-s.y+.046,z);
      rgba.setXYZW(i,.36,.83,1,Math.max(0,1-d)**3);
    }
    pos.needsUpdate=rgba.needsUpdate=true;
  }};
};

