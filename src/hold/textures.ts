import * as T from 'three/webgpu';
type Finish='log'|'reed'|'clay'|'felt'|'stone';
const cache = new Map<Finish,T.DataTexture>();
const {sin,cos,PI,abs,floor,min,max}=Math, tau=2*PI;
const wrap=(t:number)=>t-floor(t+.5);
function grain(finish:Finish){
  const known=cache.get(finish);
  if(known)return known;
  const n=256, data=new Uint8Array(n*n*4);
  let seed=647;
  function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const field=Float32Array.from({length:n*n},()=>rnd()-.5);
  function noise(u:number,v:number,w:number,h:number){
    const x=u*w,y=v*h,i=floor(x),j=floor(y),fx=x-i,fy=y-j;
    const sample=(dx:number,dy:number)=>field[((j+dy)&(h-1))*n+((i+dx)&(w-1))];
    return (sample(0,0)*(1-fx)+sample(1,0)*fx)*(1-fy)+(sample(0,1)*(1-fx)+sample(1,1)*fx)*fy;
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n,v=y/n;
    const rough=noise(u,v,16,16);
    let l=.91, red=1, green=1,blue=1;
    if(finish==='log'||finish==='reed'){
      const reed=finish==='reed';
      // Knot and grain share a distorted cylindrical coordinate. All cuts meet at the seam.
      const k=Math.hypot(wrap(u-.33)*7,wrap(v-.64)*13);
      const g=u+.015*noise(u,v,8,4)+.004*noise(u,v,32,8)+(reed?0:.04*Math.exp(-k*k*2));
      const r=noise(g,v,128,4), strand=noise(g,v,64,4);
      l=.84+.42*strand+.27*r+.23*noise(g,v,8,4)+.16*rough;
      if(!reed){
        l-=.34*max(0,1-k*3);
        if(k<.85)l+=sin(k*37)*.083;
        l-=.25*max(0,(.21-v)*4);
        if(r<-.28&&strand<-.08)l-=.19;
      }else if(abs(wrap(g*51))<.082)l-=.25;
    }else if(finish==='stone'){
      l=.83+rough*.28+noise(u,v,4,4)*.38+noise(u,v,64,64)*.21;
    }else if(finish==='felt'){
      l=.93+rough*.16+.21*noise(u,v,4,8)+.047*sin(x*PI/2)*cos(y*PI/2);
      if(v>.7&&v<.78){
        const t=abs(wrap(u*2))*.11;
        if(abs(v-.715-t)<.01){green=.4;blue=.47;red=.71}
      }
    }else{
      // Impressed rim and slanting notches, after the surface pottery description.
      l=.94+rough*.15+.21*noise(u,v,4,4)+.04*sin(tau*v*26);
      if(abs(v-.82)<.05&&abs(wrap(36*u+8*v))<.125)l-=.39;
      const hole=Math.hypot(wrap(28*u)*2,(v-.698)*16);
      if(hole<.46)l-=.63-hole;
      if(abs(v-.753)<.012||abs(v-.902)<.012)l-=.22;
    }
    const i=(y*n+x)*4,c=min(255,max(0,255*(l+.115*(rnd()-.5))));
    data[i]=c*red;data[i+1]=c*green;data[i+2]=c*blue;data[i+3]=255;
  }
  const map=new T.DataTexture(data,n,n,T.RGBAFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;map.anisotropy=4;
  map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;cache.set(finish,map);return map;
}
export function surface(finish:Finish,color=0xffffff){
  return new T.MeshStandardMaterial({color,map:grain(finish),roughness:.97,side:T.DoubleSide});
}
