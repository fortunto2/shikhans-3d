// Landmarks in the supplied near meshes. Deform bind poses once on load,
// keeping the eyes, muzzle and ears attached during the extra gestures.
export function gestures(key:string, poses:Float32Array[]) {
  if(key==='squirrel') {
    for (const angle of [2,2.8,1.75]) {
      const p=poses[1].slice();
      for(const start of angle===1.75?[1538,2106]:[2106]){
        const a=angle*(start===1538?-1:1), pivot=Math.sign(a)*.034;
        for(let j=start*3;j<(start+314)*3;j+=3){
          const x=p[j]-pivot,y=p[j+1]-.175;
          p[j]=pivot+x*Math.cos(a)-y*Math.sin(a);
          p[j+1]=.175+x*Math.sin(a)+y*Math.cos(a);
        }
      }
      poses.push(p);
    }
  }
  if(key==='fox'){
    const p=poses[0].slice();
    for(let j=0;j<p.length;j+=3){
      const z=p[j+2], y=p[j+1], back=Math.min(1,Math.max(0,(z+.14)*3));
      p[j+1]=Math.max(.003,y-Math.min(y*.68,.164)*back);
      if(z>.25)p[j]+=Math.sin((z-.25)*5)*.16;
      if(y<.16 && z>0 && z<.25) p[j+2]-=.1*(1-y/.16);
      if(z<-.26 && y>.3)p[j+1]+=(-z-.26)*.45;
    }
    poses.push(p);
  }
  if(key==='deer'){
    // The shoulders stay planted. Only the neck and head reach down.
    const p=poses[0].slice();
    for(let i=474*3;i<1538*3;i+=3){
      const y=p[i+1]-.67,z=p[i+2]+.29;
      const angle=-1.32*Math.min(1,Math.max(0,(-z+.04)*5+(y-.06)*3));
      p[i+1]=.67+y*Math.cos(angle)-z*Math.sin(angle);
      p[i+2]=-.29+y*Math.sin(angle)+z*Math.cos(angle);
    }
    poses.push(p);
  }
  if(key==='hare'){
    const p=poses[0].slice();
    for(let j=0;j<p.length;j+=3){
      const h=Math.max(0,p[j+1]-.35);
      p[j+2]+=.71*h; p[j+1]-=.28*h; p[j]+=.27*h;
    }
    poses.push(p);
  }
}

