import { sculpt } from './shape.ts';
const {sin,cos}=Math;
export function mound(){
  return sculpt(1,s=>{
    s.loft(0x88633f,[[0,-.048,0,.41,.32],[0,.056,0,.21,.16],[0,.078,0,.103,.09],
      [0,.064,0,.068,.056],[0,.028,0,.046,.04]],19,(c,x,y,z,j)=>{
      if(j>=3)c.set(0x1c120b);
      c.multiplyScalar(.87+.19*sin(99*x+42*z));
    });
    for(let i=0;i<22;i++){
      const a=i*2.4,r=.133+.15*(i%5)/5;
      s.oval(i%2?0x805d40:0x674729,[r*cos(a),.065-(r-.12)*.39,r*sin(a)*.82],
        [.015+.008*sin(i),.014,.022+.01*cos(i)],5);
    }
  });
}

export function parachute(){
  return sculpt(1,s=>{
    s.loft(0x839039,[[0,0,0,.004,.004],[0,.22,0,.003,.003],[0,.25,0,.022,.022]],8);
    for(let i=0;i<58;i++){
      const a=i*2.4,r=.2*Math.sqrt(i/58),x=cos(a)*r,z=sin(a)*r,y=.39-.08*r/.18;
      s.loft(0xfff9eb,[[0,.25,0,.0015,.0015],[x,y,z,.0016,.0016],[1.2*x,y+.032,1.2*z,.017,.018],
        [1.24*x,y+.037,1.24*z,.001,.001]],5);
    }
  });
}


