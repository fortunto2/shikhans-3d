import * as THREE from 'three/webgpu';

// Shared unit ellipsoids. Local space is millimetres with the nose along +Z.
export class Parts {
  private readonly palette = new Map<number,THREE.Color>();
  private readonly pose = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly colour = new THREE.Color();
  private readonly batch = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshLambertNodeMaterial(), 1024);
  private readonly film = new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,4),
    new THREE.MeshBasicNodeMaterial({ transparent:true, opacity:.26, depthWrite:false }),256);
  constructor(scene: THREE.Scene) {
    for (const m of [this.batch,this.film]) {
      // An early compile must see the same attributes as a populated batch.
      m.setColorAt(0,this.colour);
      m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      m.visible = false;
    }
    this.batch.name = 'insects';
    this.batch.frustumCulled = false;
    this.batch.receiveShadow = true;
    this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.batch.count = 0;
    this.film.count = 0;
    this.film.name = 'wing blur';
    this.film.frustumCulled = false;
    scene.add(this.batch,this.film);
  }
  begin() { this.batch.count = this.film.count = 0; }
  body(p: THREE.Vector3, yaw: number, scale = 1, pitch = 0) {
    this.pose.makeRotationY(yaw).multiply(this.local.makeRotationX(pitch))
      .multiplyScalar(.001*scale).setPosition(p);
    this.pose.elements[15] = 1;
  }
  oval(x: number, y: number, z: number, w: number, h: number, l: number, color: number, turn=0, tilt=0, thin=false) {
    const m = thin ? this.film : this.batch;
    if (m.count >= m.instanceMatrix.count) return;
    const a = this.local.makeRotationY(turn).elements;
    const c = Math.cos(tilt), s = Math.sin(tilt);
    a[0] *= w; a[2] *= w;
    a[4] = a[8]*s*h; a[5] = c*h; a[6] = a[10]*s*h;
    a[8] *= c*l; a[9] = -s*l; a[10] *= c*l;
    m.setMatrixAt(m.count, this.local.setPosition(x,y,z).premultiply(this.pose));
    let tint = this.palette.get(color);
    if (!tint) this.palette.set(color,tint = new THREE.Color(color));
    m.setColorAt(m.count++,tint);
  }
  end() {
    for (const m of [this.batch,this.film]) {
      m.visible = m.count > 0;
      if (m.visible) {
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor!.needsUpdate = true;
      }
    }
  }
}

