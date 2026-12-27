import * as T from 'three/webgpu';
import { atan, mix, normalGeometry, positionGeometry, positionLocal, smoothstep, uv, vec2, vec3 } from 'three/tsl';
import { heightAt } from '../valley.ts';
import { yearFrame, yearNow } from '../years/index.ts';
import { hill } from '../hill.ts';
import { clearance } from '../road/network.ts';
import { curve } from '../planet.ts';
import { mulberry32 } from '../noise.ts';
import { noiseAt } from '../noise-map.ts';
import { SALT } from '../seed.ts';
import { lying, plot, markRoll, resetRolls } from './atlas.ts';

/** Where the rolls lie: x and z in turn, for what must go round them (`clearRolls`). */
let places = new Float32Array(0);
const BALER = 1984; // the first year on the slider with round balers in the fields
const straw = () => yearNow<0 || yearNow>=BALER;

// After the quarter turn, local x is vertical. Compress the bottom,
// flatten the shoulders and release the cut ends outside the bindings.
function bundle() {
  const geo = new T.CylinderGeometry(.74,.75,1.48,22,3);
  const p = geo.getAttribute('position');
  const deform = (x: number, y: number, z: number) => {
    const a = Math.atan2(z,x);
    const irregular = 1 + .021*Math.cos(5*a) + .015*Math.sin(8*a) + .012*Math.sin(9*a+3*y);
    const width = irregular * (Math.abs(y)>.7 ? .943 : 1);
    const h = x*width - .045*(1-y*y) + .012*Math.sin(7*z);
    return [h<-.52 ? -.52 + (h+.52)*.62 : h, y*(1+.018*Math.sin(7*a)), z*width*1.035];
  };
  for (let i=0;i<p.count;i++) {
    // Duplicate cap centres must coincide, irrespective of signed zero.
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const v = deform(x,Math.abs(y)>.7 ? y : Math.sign(y)*.63,z);
    p.setXYZ(i,v[0],x===0 && z===0 ? y : v[1],v[2]);
  }
  geo.computeVertexNormals();
  const smooth = geo.toNonIndexed();
  const values = (name: string) => Array.from(smooth.getAttribute(name).array);
  const positions = values('position'), normals = values('normal'), coords = values('uv');
  const rng = mulberry32(842 ^ SALT);
  // Short, uneven bunches snagged on each rim. Give both faces a few
  // tangential fibres, leaving the waste below ground out of the mesh.
  for (const side of [-1,1]) for (let k=0;k<46;k++) {
    const a = (k+rng())*.13659;
    if (Math.cos(a)<-.79) continue;
    const offset = .69+.098*rng(), reach = .075+.154*rng();
    for (let j=0;j<2;j++) {
      const th = a + j*.046;
      const c = Math.cos(th), s = Math.sin(th);
      const r = .642+rng()*.064;
      const tip = offset + .041*rng();
      const end = .73+.058*rng();
      const triangle = [[r,-.026,.693],[r+.034,.008,.714],[tip,reach*(.32+j*.54),end]];
      // Order the wedge towards the exposed end.
      if (side>0) triangle.reverse();
      for (const [radial,tangent,axial] of triangle) {
        const x=c*radial-s*tangent, z=s*radial+c*tangent;
        positions.push(...deform(x,side*axial,z));
        normals.push(c*.53,side*.846,s*.53);
        coords.push(.5+x*.64,.5+z*.64);
      }
    }
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  out.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  out.setAttribute('uv',new T.Float32BufferAttribute(coords,2));
  geo.dispose();
  smooth.dispose();
  return out;
}
// Rolls left in batches on parallel runs. Each field gets the same
// stations even if the camera arrives from a different hill.
export function rolls(group: T.Group) {
  resetRolls();
  const matrices: T.Matrix4[] = [], spots: number[] = [];
  const rng = mulberry32(1783 ^ SALT);
  for (let k = 0; k < 720; k++) {
    const x = rng()*7300-3300-hill.at[0], z = rng()*5200-2300-hill.at[1];
    const parcel = plot(x,z,true);
    if ((parcel & 255) !== 2 || parcel >>> 24 < 48) continue;
    const angle = (parcel >> 16 & 255)*Math.PI/256;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    for (let i = 0; i < 6; i++) {
      // (both draws before any test: a roll left out must not move the next ones, from whichever hill one starts)
      const distance = i*37 + rng()*8, turn = (rng()-.5)*.23;
      const u = x+dx*distance, v = z+dz*distance;
      const cell = plot(u,v,true);
      if ((cell & 65535) !== (parcel & 65535) || cell >>> 24 < 31 || clearance(u,v)<5) continue;
      const y = heightAt(u,v);
      const m = new T.Matrix4().makeRotationY(-angle+turn)
        .multiply(new T.Matrix4().makeRotationZ(Math.PI/2)).setPosition(u,y+.63,v);
      if (matrices.length < 255 && markRoll(u,v,matrices.length+1)) { matrices.push(m); spots.push(u,v); }
    }
  }
  places = Float32Array.from(spots);
  if (!matrices.length) return;
  const mat = new T.MeshStandardNodeMaterial({ roughness: .94 });
  mat.positionNode = curve(positionLocal);
  // A single turn of phase for each circuit, with a displaced core.
  // Fibres break up both the compression bands and the exposed wrap.
  const cut = uv().sub(vec2(.456,.532));
  const lump = noiseAt(uv().mul(11));
  const chaff = noiseAt(uv().mul(89));
  const radius = cut.length().add(lump.mul(.012)).add(chaff.mul(.004));
  const phase = radius.mul(110).sub(atan(cut.y,cut.x));
  const seam = smoothstep(.51,.93,phase.sin()).mul(smoothstep(.035,.08,radius));
  const fleck = noiseAt(uv().mul(vec2(54,161)));
  const face = chaff.mul(.59).add(lump.mul(.27)).add(fleck.mul(.42)).add(1.03).sub(seam.mul(.24));
  const twine = smoothstep(.004,.012,positionGeometry.y.abs().sub(.386).abs());
  const lines = noiseAt(uv().mul(vec2(194,26)));
  const wrap = lines.mul(.61).add(twine.mul(.43)).add(.53).add(lump.mul(.22)).add(chaff.mul(.23));
  const contact = smoothstep(-.65,-.18,positionGeometry.x).mul(.85).add(.15);
  const fibre = mix(wrap,face,normalGeometry.y.abs()).max(.18).mul(contact);
  mat.colorNode = vec3(.765,.493,.167).mul(fibre);
  const mesh = new T.InstancedMesh(bundle(),mat,matrices.length);
  matrices.forEach((m,i) => mesh.setMatrixAt(i,m));
  mesh.name = 'straw rolls';
  mesh.receiveShadow = mesh.castShadow = true;
  const show = () => { mesh.visible = straw(); lying.value = mesh.visible ? 1 : 0; };
  yearFrame.add(show);
  show();
  group.add(mesh);
}

/** Moves a point out of the straw roll it stands in; `y` is its foot. Over 1.4 m up one is above them. */
export function clearRolls(p: { x: number; z: number }, y: number, room = .35) {
  if (!places.length || !straw()) return;
  const reach = .92+room;
  for (let i=0;i<places.length;i+=2) {
    const dx = p.x-places[i], dz = p.z-places[i+1], d = dx*dx+dz*dz;
    if (d>=reach*reach) continue;
    if (y>heightAt(places[i],places[i+1])+1.4) return;
    const l = Math.sqrt(d) || 1e-3;
    p.x = places[i]+(l>1e-3 ? dx/l : 1)*reach;
    p.z = places[i+1]+dz/l*reach;
    return;
  }
}
