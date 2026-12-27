import * as T from 'three/webgpu';

// Small InstancedMesh matrices otherwise become a uniform block, uploaded
// at every draw. Keep rooted geometry resident between changes of support.
export function resident(mesh:T.InstancedMesh){
  const m=mesh.instanceMatrix;
  mesh.instanceMatrix=new T.StorageInstancedBufferAttribute(m.array,16);
  const turn=mesh.geometry.getAttribute('turn');
  if(turn instanceof T.BufferAttribute)turn.setUsage(T.StaticDrawUsage);
}

export function upload(a:T.BufferAttribute,count:number){
  a.clearUpdateRanges();
  if(count){
    a.addUpdateRange(0,count*a.itemSize);
    a.needsUpdate=true;
  }
}

// Overflow is rare. Preserve the nearest roots regardless of which
// side of the field the tile walk visited first.
export function slot(matrices:ArrayLike<number>,count:number,eye:T.Vector3,x:number,z:number){
  if(count*16<matrices.length)return count;
  let best=-1,far=(x-eye.x)**2+(z-eye.z)**2;
  for(let i=0;i<count;i++){
    const d=(matrices[i*16+12]-eye.x)**2+(matrices[i*16+14]-eye.z)**2;
    if(d>far){best=i;far=d;}
  }
  return best;
}
