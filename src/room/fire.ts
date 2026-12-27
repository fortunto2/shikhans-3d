import * as T from 'three/webgpu';

// One batch of charred wood, one of luminous motes. A real point light would
// invalidate the pipelines of every lit tree and blade of grass on arrival.
// The materials are shared and unlit: a fire lit by the sun needs the largest
// shader there is, and an iPhone froze building it as its owner sat down.
function ember(){
  const bytes=new Uint8Array(32*32*4);
  for(let i=0;i<1024;i++){
    const u=(i%32-15.5)/16, v=((i>>5)-15.5)/16;
    bytes.fill(255,4*i,4*i+3);
    bytes[4*i+3]=255*Math.max(0,1-u*u-v*v)**2;
  }
  const map=new T.DataTexture(bytes,32,32);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return new T.MeshBasicMaterial({map,blending:T.AdditiveBlending,transparent:true,depthWrite:false});
}
let shared:{log:T.CylinderGeometry;mote:T.PlaneGeometry;char:T.MeshBasicMaterial;glow:T.MeshBasicMaterial}|undefined;
export function hearth(){
  shared??={log:new T.CylinderGeometry(.04,.057,.7,8),mote:new T.PlaneGeometry(1,1),
    char:new T.MeshBasicMaterial({color:0x2b1d17}),glow:ember()};
  const root=new T.Group();
  const wood=new T.InstancedMesh(shared.log,shared.char,8);
  const m=new T.Object3D();
  for(let i=0;i<8;i++){
    const a=i*2.4;
    m.position.set(.16*Math.sin(a),.117,.16*Math.cos(a));
    m.rotation.set(1.12,a,0,'YXZ');
    m.updateMatrix();
    wood.setMatrixAt(i,m.matrix);
  }
  const glow=new T.InstancedMesh(shared.mote,shared.glow,72);
  glow.frustumCulled=false;
  const colour=new T.Color();
  root.add(wood,glow);
  const slope=new T.Quaternion(), up=new T.Vector3(), z=new T.Vector3(0,0,1);
  /** Lays the light along ground that climbs by `dx` and `dz` a metre. */
  const lay=(dx:number,dz:number)=>void slope.setFromUnitVectors(z,up.set(-dx,1,-dz).normalize());
  lay(0,0);
  return {root,lay,update(t:number,camera:T.Camera){
    for(let i=0;i<72;i++){
      const a=i*2.4, f=(i*.618+t*(.62+.15*Math.sin(i)))%1;
      const spark=i>=46;
      const r=spark?.14+f*.22:.19*Math.sin(i*13)*(1-f);
      const h=spark?.26+1.2*f:.1+f*(.53+.15*Math.sin(t*6+i));
      const w=spark?.045*(1-f):.19*(1-f)+.055;
      m.position.set(r*Math.sin(a)+.21*h*h*Math.sin(4*t+a),h,r*Math.cos(a));
      m.scale.set(w,2.3*w,w);
      m.quaternion.copy(camera.quaternion);
      m.rotateZ(.27*Math.sin(a+t*8));
      colour.setRGB(2.4,.12+.81*(1-f)**3,.026);
      if(i===0){
        // the halo in the air: its faded rim ends above the ground, or the ground cuts it in a straight line
        m.position.set(0,.77,0);
        m.scale.setScalar(1.6);
        colour.setRGB(.36,.085,.016);
      } else if(i===1){
        // the light on the ground, laid along the slope
        const breath=1+.07*Math.sin(t*9)+.05*Math.sin(t*14.3);
        m.position.set(0,.06,0);
        m.quaternion.copy(slope);
        m.scale.setScalar(4.4*breath);
        colour.setRGB(.5,.14,.026);
      }
      m.updateMatrix();
      glow.setMatrixAt(i,m.matrix);
      glow.setColorAt(i,colour);
    }
    glow.instanceMatrix.needsUpdate=true;
    glow.instanceColor!.needsUpdate=true;
  }};
}

