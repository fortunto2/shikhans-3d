import * as THREE from 'three/webgpu';
import type { Parts } from './bugs-parts.ts';

export type Species = 'blue' | 'white' | 'fritillary' | 'swallowtail' | 'apollo';
const ink = 0x241b1a, cream = 0xfff2cd;
const pigment = { blue:0x448bde, white:cream, fritillary:0xea8127, swallowtail:0xffdd68, apollo:0xfff6e2 };

// A pair of lobes scalloped at the ends of the veins. Coordinates in mm.
function wing(kind: Species) {
  const xyz: number[] = [], rgb: number[] = [], col = new THREE.Color();
  function point(x: number, z: number, color: number) {
    xyz.push(x,.004*x*x+.012*z,z);
    col.setHex(color).toArray(rgb,rgb.length);
  }
  for (const fore of [false,true]) {
    const at = (i:number,r:number,color:number) => {
      const u = i/32, a = fore ? -.37+u*1.28 : -1.49+u*1.52;
      const tooth = i%4===0 ? .955 : 1;
      const reach = fore ? 21+9*u-5*Math.pow(u,12) : 17+4*Math.sin(u*Math.PI);
      const tail = !fore && kind==='swallowtail' && i===9 ? 9 : 0;
      const l = r*(reach*tooth+tail);
      point(1+l*Math.cos(a), (fore?3:-2)+l*Math.sin(a),color);
    };
    const rings = [0,.32,.48,.66,.78,.86,.95,1];
    for (let i=0;i<32;i++) for(let j=0;j<7;j++) {
      const r = rings[j], s = rings[j+1];
      let color = pigment[kind];
      if (j===0 || j===5 || (i%4===0 && kind!=='blue')) color=ink;
      if (kind==='white' && (i+j*3)%9<4) color=ink;
      if (kind==='swallowtail' && !fore && j===4) color=0x466ba1;
      if (kind==='fritillary' && i%5<2 && (j===2||j===4)) color=ink;
      if (kind==='apollo' && j===5) color=0x978b79;
      if (j===6) color=i%4===0?ink:cream;
      at(i,r,color); at(i+1,r,color); at(i,s,color);
      at(i+1,r,color); at(i+1,s,color); at(i,s,color);
    }
  }
  const spot = (x:number,z:number,r:number,color:number) => {
    for(let i=0;i<12;i++) {
      point(x,z,color);
      for(const j of [i,i+1]) point(x+Math.cos(j*.524)*r,z+Math.sin(j*.524)*r,color);
    }
  };
  if (kind==='apollo') {
    spot(13,11,2.4,ink); spot(17,6,1.9,ink);
    for(const [x,z] of [[8,-14],[14,-9]]) {
      spot(x,z,3,ink); spot(x,z,2.3,0xd23821); spot(x,z,.9,cream);
    }
  }
  if (kind==='swallowtail') spot(5,-16,1.9,0xe34021);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.computeVertexNormals();
  return geo;
}

export class Butterflies {
  private readonly meshes = new Map<Species,THREE.InstancedMesh>();
  private readonly material = new THREE.MeshLambertNodeMaterial({side:THREE.DoubleSide,vertexColors:true});
  private readonly frame = new THREE.Matrix4();
  private readonly hinge = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3();
  private scene: THREE.Scene;
  constructor(scene: THREE.Scene) { this.scene = scene; }
  begin() { for (const m of this.meshes.values()) m.count = 0; }
  show(draw: Parts, kind: Species, p: THREE.Vector3, yaw:number, time:number, flying:boolean) {
    let m = this.meshes.get(kind);
    if (!m) {
      m = new THREE.InstancedMesh(wing(kind), this.material,64);
      m.frustumCulled = false;
      m.name = kind;
      m.count = 0;
      m.receiveShadow = true;
      this.meshes.set(kind,m);
      this.scene.add(m);
    }
    if (m.count>=64) return;
    const size = kind==='blue'?.68:kind==='apollo'||kind==='swallowtail'?1.53:1.13;
    draw.body(p,yaw,size);
    draw.oval(0,0,-2,1.6,1.6,9,ink);
    draw.oval(0,0,4,2,2.1,3.8,0x514232);
    const glide = THREE.MathUtils.smoothstep(Math.sin(3*time),.34,.85);
    const angle = flying ? .24+(.12+.91*Math.sin(54*time+Math.sin(time*7)))*(1-glide)
      : .79+.69*Math.sin(2.4*time+.5*Math.sin(5*time));
    this.frame.makeRotationY(yaw).setPosition(p);
    for (const s of [-1,1]) {
      draw.oval(s*2,1,10,.24,.24,5,ink,s*.33,-.24);
      this.hinge.makeRotationZ(s*angle).scale(this.scale.set(s,s,1).multiplyScalar(.001*size));
      m.setMatrixAt(m.count++,this.hinge.premultiply(this.frame));
    }
  }
  end() {
    for (const m of this.meshes.values()) {
      m.visible = m.count>0;
      if(m.visible) m.instanceMatrix.needsUpdate=true;
    }
  }
}

