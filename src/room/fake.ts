import type { FlyControls } from '../controls.ts';
import type { Peer, Row } from './wire.ts';

export function rehearsal(c:FlyControls,peers:Map<number,Peer>,count:number,harness:boolean){
  let x=Infinity,z=Infinity,yaw=0,t=0;
  return (dt:number)=>{
    const p=c.camera.position;
    if(!Number.isFinite(x) || harness && Math.hypot(x-p.x,z-p.z)>20){
      x=p.x; z=p.z; yaw=c.yaw; t=0;
    }
    t+=dt;
    const a=Math.sin(yaw), b=Math.cos(yaw);
    function add(id:number,k:number,u:number,d:number,turn:number,speed:number,gesture=0){
      const row:Row=[k,x+u*b-d*a,z-u*a-d*b,k===1?1.7:0,yaw+turn,gesture,0,speed,(t*speed*3)%6.28,7];
      peers.set(id,{id,name:(id*11)%40,row,queue:[{at:0,row}],land:['RU','TR','KZ','DE'][id%4],title:id===2?'Айгуль':'',
        said:id===2 && t%12<8?{text:'Привет! Идём к костру?',until:Infinity}:undefined});
    }
    add(1,1,-1.8+.65*Math.sin(t),5,Math.PI,.65*Math.cos(t),t%8<3?1:0);
    add(2,2,3*Math.sin(.55*t)+2,8+3*Math.cos(.55*t),.55*t-Math.PI/2,1.65);
    add(3,1,0,6,Math.PI,0,1.2);
    for(let i=4;i<=count;i++) add(i,1,(i-7)*1.55,10+4*Math.sin(i*7)**2,Math.PI+.7*Math.cos(i),0);
  };
}

