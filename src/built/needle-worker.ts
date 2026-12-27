import '../nanite-lib/startup-audit.ts';
import { mulberry32 } from '../noise.ts';

// One 56 cm spruce spray. Paint the woody axis first, then the needles
// around each twig. Positions and blade lengths below are in metres.
self.onmessage=({data:seed}:MessageEvent<number>)=>{
  const size=512,scale=size/.56,rand=mulberry32(seed^934);
  const pixels=new Uint8ClampedArray(size*size*4);
  const line=(x:number,y:number,u:number,v:number,r:number,g:number,b:number,width:number)=>{
    const n=Math.ceil(scale*Math.hypot(u-x,v-y));
    for(let i=0;i<=n;i++) {
      const a=Math.floor(scale*(x+(u-x)*i/n)),c=Math.floor(scale*(y+(v-y)*i/n));
      if(a<width || a>=size-width || c<0 || c>=size) continue;
      for(let j=-width;j<=width;j++) {
        const p=4*(c*size+a+j);
        pixels[p]=r; pixels[p+1]=g; pixels[p+2]=b; pixels[p+3]=255;
      }
    }
  };
  function twig(x:number,y:number,a:number,len:number,order:number) {
    const dx=Math.sin(a),dy=Math.cos(a),tone=.74+.25*rand();
    line(x,y,x+dx*len,y+dy*len,97,75,46,2-order);
    const n=Math.ceil(len*820);
    for(let i=0;i<n;i++) {
      const t=i/n,side=i%2?1:-1;
      const angle=a+side*(.84+.65*rand()-.45*t);
      const l=.015+.01*rand(),u=x+t*dx*len,v=y+t*dy*len;
      const light=tone*(.64+.48*rand()+.28*t);
      line(u,v,u+l*Math.sin(angle),v+l*Math.cos(angle),
        (69+37*t)*light,(93+35*t)*light,(58+10*t)*light,rand()<.44?1:0);
    }
    if(order===2) return;
    const count=order===0?17:5;
    for(let i=0;i<count;i++) {
      const f=(i+.45+rand()*.4)/count,t=.11+.81*f;
      const reach=order===0?.19*(1-.68*f):len*.35*(1-.55*f);
      twig(x+t*dx*len,y+t*dy*len,a+(i%2?1:-1)*(.63+.46*rand()),
        reach*(.84+.25*rand()),order+1);
    }
  }
  twig(.28,0,0,.535,0);
  // Green bleed keeps mip-filtered tips from acquiring a black fringe.
  for(let i=0;i<pixels.length;i+=4) if(!pixels[i+3]) {
    pixels[i]=79; pixels[i+1]=108; pixels[i+2]=59;
  }
  self.postMessage({pixels:new Uint8Array(pixels.buffer),size},{transfer:[pixels.buffer]});
};
