import { grab } from '../../grab.ts';
import * as T from 'three/webgpu';
import {
  attribute,
  cos,
  float,
  Fn,
  fwidth,
  mix,
  normalLocal,
  positionLocal,
  sin,
  smoothstep,
  storage,
  uint,
  texture,
  vec3,
  vec4,
} from 'three/tsl';
import {bonesPerPerson} from './pose.ts';
export const stride = bonesPerPerson;
export const limit = 192;
export async function wardrobe(hold = false, reserves = false) {
  const response = await grab(hold ? './hold/people.bin' : './people/valley.bin');
  if (!response.ok) throw Error('Failed to load the people mesh (' + response.status + ')');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > (hold ? 2800000 : 1500000)) throw Error('Oversize people mesh');
  const view = new DataView(bytes);
  const side=192;
  const end=bytes.byteLength-(hold?10+5*side*side:0);
  if(end<14*8)throw Error('Incomplete wardrobe');
  // A one-channel close-up detail map. The base hues, expression and beard
  // remain in the skinned mesh. Do not sample this map on the reserve army.
  const skin=hold&&!reserves ? new T.DataTexture(new Uint8Array(bytes,end+10).slice(),side,side*5,T.RedFormat):null;
  if(skin){
    skin.magFilter=T.LinearFilter;skin.minFilter=T.LinearMipmapLinearFilter;
    skin.generateMipmaps=true;skin.needsUpdate=true;
  }
  let cursor = 0;
  const palette = new T.StorageBufferAttribute(new Float32Array(limit * stride * 16), 16);
  const bones = storage(palette, 'mat4', limit * stride).toReadOnly();
  const mat = new T.MeshStandardNodeMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .88 });
  // Work in the cutting pattern's coordinates, so seams follow the skin.
  // Fade the stitch lines before they become subpixel and shimmer.
  mat.colorNode = Fn(() => {
    const v = attribute('pattern', 'vec3');
    const across = v.x.add(v.z.mul(.62)).mul(89);
    const grain = v.y.mul(86);
    const line = cos(across.add(grain)).max(cos(across.sub(grain)));
    const stitch = smoothstep(.76, .997, line);
    const resolve = float(1).sub(smoothstep(.55, 2.5, fwidth(grain).add(fwidth(across))));
    const wool = sin(v.x.mul(531).add(v.z.mul(397))).mul(sin(v.y.mul(488)));
    // The smaller twill has its own antialiasing threshold. At medium range
    // it falls away before the broad seams so walking does not cause crawl.
    const value = hold
      ? float(1.015).sub(stitch.mul(.108)).add(wool.mul(.14).mul(float(1).sub(smoothstep(.15,.73,fwidth(grain).add(fwidth(across))))))
      : float(1.05).sub(stitch.mul(.23)).add(wool.mul(.065));
    const coat = smoothstep(.41, .51, v.y).mul(float(1).sub(smoothstep(1.42, 1.475, v.y)));
    const tint = attribute('dye', 'vec3');
    const fabric=mix(vec3(1), tint.mul(mix(1, value, resolve)), coat);
    if(!skin)return fabric;
    const mask=attribute('cut','vec3');
    const fine=texture(skin,mask.xy).r.sub(128/255).mul(1.72);
    // Felt and the wool brim follow the head in bind coordinates.
    const head=smoothstep(1.65,1.69,v.y);
    const nap=sin(v.x.mul(887).add(v.z.mul(746)).add(sin(v.y.mul(312)).mul(2)))
      .mul(cos(v.y.mul(791).add(v.z.mul(423)).add(v.x.mul(544))));
    const fibre=nap.mul(.12).mul(head).mul(float(1).sub(smoothstep(.07,.49,fwidth(across))));
    return fabric.mul(fine.mul(mask.z).add(1).add(fibre));
  })();
  if(skin){
    // Keep one small sky glint in each eye when the brow casts a shadow.
    mat.emissiveNode=Fn(()=>{
      const j=attribute('joint','vec3');
      const white=attribute('color','vec3').g;
      return vec3(.6,.56,.48).mul(smoothstep(.82,.98,white)).mul(float(1).sub(smoothstep(0,.45,j.x.sub(21).abs())));
    })();
    mat.addEventListener('dispose',()=>skin.dispose());
  }
  mat.positionNode = Fn(() => {
    const joint = attribute('joint', 'vec3'), base = uint(attribute('actor', 'float')).mul(uint(stride));
    const a = bones.element(base.add(uint(joint.x))), b = bones.element(base.add(uint(joint.y)));
    const p = vec4(positionLocal, 1), n = vec4(normalLocal, 0);
    normalLocal.assign(mix(a.mul(n).xyz, b.mul(n).xyz, joint.z).normalize());
    return mix(a.mul(p).xyz, b.mul(p).xyz, joint.z);
  })();
  const groups = Array.from({ length: 14 }, (_,look) => {
    const g = new T.InstancedBufferGeometry();
    const count = view.getUint32(cursor, true), indices = view.getUint32(cursor + 4, true);
    cursor += 8;
    if (count > 65535 || indices % 3 || cursor + count * 12 + indices * 2 > end) throw Error('Invalid people mesh');
    const xyz = new Float32Array(3 * count), rgb = xyz.slice(), joints = xyz.slice();
    const col = new T.Color();
    for (let i = 0; i < count; i++, cursor += 12) {
      for (let j = 0; j < 3; j++) {
        xyz[3 * i + j] = view.getInt16(cursor + 2 * j, true) / 14000;
        joints[3 * i + j] = view.getUint8(cursor + 9 + j) / (j === 2 ? 255 : 1);
      }
      col.setRGB(view.getUint8(cursor + 6) / 255, view.getUint8(cursor + 7) / 255, view.getUint8(cursor + 8) / 255, T.SRGBColorSpace)
        .toArray(rgb, 3 * i);
    }
    if(skin){
      const cut=new Float32Array(3*count),n=look<5?view.getUint16(end+look*2,true):0;
      if(n>count)throw Error('Invalid head');
      for(let i=0;i<3*n;i+=3){
        const u=.5+xyz[i]/.18,v=(xyz[i+1]-1.519)/.18;
        cut[i]=u;cut[i+1]=(look+v)/5;
        cut[i+2]=T.MathUtils.smoothstep(xyz[i+2],.032,.07)*T.MathUtils.smoothstep(Math.min(u,v,1-u,1-v),0,.12);
      }
      g.setAttribute('cut',new T.BufferAttribute(cut,3));
    }
    g.setAttribute('position', new T.BufferAttribute(xyz, 3));
    g.setAttribute('pattern', g.getAttribute('position'));
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.setAttribute('joint', new T.BufferAttribute(joints, 3));
    // noteUploads releases the backing buffer of any large GPU upload.
    // Other cast members and LODs can make their first entrance much later.
    // Give each one its own index buffer before the shared file is discarded.
    g.setIndex(new T.BufferAttribute(new Uint16Array(bytes, cursor, indices).slice(), 1));
    cursor += indices * 2;
    g.computeVertexNormals();
    const actor = new T.InstancedBufferAttribute(new Float32Array(limit), 1);
    g.setAttribute('actor', actor);
    const dye = new T.InstancedBufferAttribute(new Float32Array(limit * 3), 3);
    g.setAttribute('dye', dye);
    g.instanceCount = 0;
    const mesh = new T.Mesh(g, mat);
    mesh.userData.poseData = palette.array;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    return { mesh, g, actor, dye };
  });
  if (cursor !== end) throw Error('Unexpected people mesh layout');
  return { groups, palette };
}
