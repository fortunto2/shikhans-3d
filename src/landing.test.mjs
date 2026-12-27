// Short finals, deliberately including a roll already established and the stick held over.
import assert from 'node:assert/strict';
import { T, land, controls } from './moves-real.mjs';
const { floor:h } = land, dt=1/60, point=new T.Vector3();
const c=controls(0,0,0), rides=c.rides;
c.touchMode=!!process.env.MOVES_PHONE;
let seed=1729;
const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
function field(flat) {
  for (let i=0;i<20000;i++) {
    const x=(rand()-.5)*(flat?4000:850),z=(rand()-.5)*(flat?4000:850);
    const dx=(h(x+2,z)-h(x-2,z))/4,dz=(h(x,z+2)-h(x,z-2))/4;
    const grade=Math.hypot(dx,dz);
    if (flat ? grade>.025 : grade<.13 || grade>Math.tan(Math.PI/9)) continue;
    let open=true;
    for(let j=-10;j<=10;j+=5) for(let k=-10;k<=10;k+=5)
      if(land.wet(x+j,z+k)||land.tops(x+j,z+k)>2) open=false;
    if(open) return { x,z,yaw:Math.atan2(-dx,-dz), grade };
  }
  throw Error('no runway');
}
const stats={ cases:0, missed:0, hard:0, grass:0, buried:0, feet:0, cuts:0, step:0, maxTouch:0, minSail:99, minBody:99, maxGrade:0, maxDV:0 };
for(const [kind,angle] of [['flat',0],['up',0],['down',Math.PI],['across',Math.PI/2]]) {
  for(let j=0;j<80;j++){
    const f=field(kind==='flat'),yaw=f.yaw+angle;
    stats.maxGrade=Math.max(stats.maxGrade,Math.atan(f.grade)*180/Math.PI);
    const x=f.x+6*Math.sin(yaw),z=f.z+6*Math.cos(yaw);
    const turn=j%2 ? j%4===1 ? 1 : -1 : 0;
    rides.select('glider',{x,z,y:0,yaw});
    const s=rides.state, body=rides.current.vehicle.body;
    Object.assign(s,{ y:h(x,z)+2.25,speed:4.5,turn,roll:-turn*.4 });
    c.analog.x=turn;
    rides.chase(0);
    c.cut=false;
    let sail=99, solid=99, feet=false, touch=0, cut=false, dv=0, prev, after=0;
    const eye=c.camera.position.clone();
    for (let i=0;i<450 && after<100;i++){
      const y=s.y, down=s.landed;
      c.update(dt); c.follow(dt);
      const vel=c.camera.position.clone().sub(eye).divideScalar(dt);
      if(prev && i>2) dv=Math.max(dv,vel.distanceTo(prev));
      eye.copy(c.camera.position); prev=vel;
      cut ||= c.cut;
      if(!rides.state){ after++; continue; }
      if(!down && s.landed) touch=Math.abs(s.y-y)/dt;
      if(i%6 && down===s.landed && !s.stopped) continue;
      body.updateMatrixWorld(true);
      const soles=[99,99];
      body.traverse(m=>{
        if(!m.geometry) return;
        const {position:p,fabric,boot}=m.geometry.attributes;
        // All vertices at touch. On intervening poses include the full boots and sample the rest.
        for(let k=0;k<p.count;k++){
          const shoe=boot?.getX(k);
          if(!shoe && down===s.landed && k%31) continue;
          point.fromBufferAttribute(p,k).applyMatrix4(m.matrixWorld);
          const gap=point.y-h(point.x,point.z);
          if(fabric?.getX(k)) sail=Math.min(sail,gap);
          if(shoe) soles[shoe-1]=Math.min(soles[shoe-1],gap);
          solid=Math.min(solid,gap);
        }
      });
      if(s.landed && (Math.min(...soles)>.025 || Math.min(...soles)<-.003 || s.speed<.1 && Math.max(...soles)>.025)) feet=true;
    }
    stats.cases++; stats.missed+=!s.landed||!after; stats.hard+=touch>=1.5;
    stats.grass+=sail<1.5; stats.buried+=solid<-.003; stats.feet+=feet;
    stats.cuts+=cut; stats.step+=!(dv<=3);
    stats.maxTouch=Math.max(stats.maxTouch,touch); stats.minSail=Math.min(stats.minSail,sail);
    stats.minBody=Math.min(stats.minBody,solid); stats.maxDV=Math.max(stats.maxDV,dv);
    if(j===0) console.log(kind,x,z,yaw);
  }
}
console.log(stats);
for(const k of ['missed','hard','grass','buried','feet','cuts','step']) assert.equal(stats[k],0,k);
