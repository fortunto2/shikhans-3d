import { Motion, dismount, type Land, type Mode } from './rules.ts';

const start = {x:0, y:30, z:0, yaw:0};
const flat: Land = {
  floor:()=>0, road:()=>0, wet:()=>false,
  river:[-1000,1000].map(z=>({x:0,z,dx:0,dz:1,radius:16,level:3})),
  water:x=>Math.abs(x)<14 ? 3 : NaN,
};
const run = (mode: Mode, land: Land, frames: number, yaw=0) => {
  const s = new Motion(mode,{...start,yaw},land);
  s.yaw=yaw;
  for (let i=0;i<frames;i++) s.step(1/60,{drive:1,turn:0,lift:0,fast:false});
  return s;
};
const check = (ok:boolean, message:string) => {
  if (!ok) throw Error(message);
  console.log('PASS',message);
};
const steep=run('bike',{...flat,floor:(_,z)=>-3*z},360);
check(steep.z < -1 && steep.speed<run('bike',flat,360).speed,'always creeps uphill');
const shore=run('bike',{...flat,wet:(_,z)=>z < -4},300);
check(shore.z>=-3.07 && shore.z < -2.9,'front tyre stops before water');
const board=run('sup',flat,1800,-Math.PI/2);
check(board.x < 14 && board.z>20 && board.y===3,'paddle cannot cross a bank and current carries downstream');
const wing=run('glider',flat,120);
const foot=dismount(wing,flat,true);
check(foot.z===wing.z && foot.x===wing.x && foot.y===1.7 && foot.z < -20,'step off at the glider, not its camera');
check(run('glider',flat,1800,-Math.PI/2).landed,'lands on flat terrain');
check(!run('glider',flat,1800).landed,'never comes down on the river');
check(run('glider',{...flat,floor:x=>.5*x},120).y>wing.y,'windward lift');

