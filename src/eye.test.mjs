import { controls, land, T, bank } from './moves-real.mjs';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
const { watchStems,walkStems,clearance }=await import('./forest/stems.ts');
const { VARIANTS }=await import('./trees.ts');
const meadow=[-1450,620,0], edge=[-4060.329286,2840.37437,1.192145235];
assert.ok(bank(...edge).cut>.89);
const rows=[], bad=[], cuts=[];
let worstA=0,worstV=0,worstAngle=0;
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
function route(fps,name,start,seconds,script) {
  const c=controls(...start),dt=1/fps;
  c.solid=p=>walkStems(p,.3,c.baseFov,c.camera.aspect);
  let prev,velocity,oldYaw,oldPitch,oldFov,n=0,worst=0,was,since=0,asked,old,own,fresh;
  const track=c.picture.track.bind(c.picture);
  c.picture.track=(p,...rest)=>{ asked=p.clone(); return track(p,...rest); };
  const keys=(...keys)=>{c.keys.clear(); for(const k of keys)c.keys.add(k);};
  for(let i=0;i<seconds*fps;i++){
    const t=i/fps;
    script(c,t,keys);
    c.update(dt);
    const seat=c.rides.state ?? c.walking, moved=i>0 && seat!==was;
    was=seat;
    c.follow(dt);
    // The bounds hold while the picture is on its way to a new seat. Else it is where it was asked for, to the bit.
    const loose=moved || c.camera.position.distanceTo(asked)>0, turn=moved || fresh;
    fresh=moved;
    if(moved)since=t;
    if(t-since>2)assert.ok(!loose,`${name}: the picture is still under way ${t-since} s after the change`);
    const p=c.camera.position, {y:yaw,x:pitch}=c.camera.rotation, fov=c.camera.fov;
    if(name==="trunk")assert.ok(Math.hypot(p.x-start[0]-.23,p.z-start[1]+6)>=.06+17*.013+clearance(.3,c.baseFov,1.5)-.001,"filtered eye crosses bark clearance");
    p.y=Math.max(p.y,land.floor(p.x,p.z)+.6);
    const v=prev ? p.clone().sub(prev).divideScalar(dt) : new T.Vector3();
    const angle=i?Math.max(Math.abs(wrap(yaw-oldYaw))*180/Math.PI,Math.abs(pitch-oldPitch)*180/Math.PI,Math.abs(fov-oldFov)):0;
    const dv=velocity ? Math.abs(v.length()-velocity.length()) : 0;
    const a=velocity ? v.distanceTo(velocity)*fps : 0;
    // What he asks for himself, a leap into the air or a pull at the stick, is his own: only what the move adds to it counts.
    const go=old ? asked.clone().sub(old).divideScalar(dt) : new T.Vector3();
    const extra=velocity && own ? v.clone().sub(velocity).sub(turn ? new T.Vector3() : go.clone().sub(own)).length()*fps : 0;
    [old,own]=[asked,go];
    const row=[name,fps,i,t,p.x,p.y,p.z,yaw,pitch,fov,v.length(),dv,a,angle,Number(c.cut)];
    rows.push(row);
    assert.ok(row.slice(1).every(Number.isFinite));
    if(name==='visit' && t===1){assert.ok(c.cut);cuts.push(row);}
    else if(i>1 && loose && !(name==='visit' && i===fps+1)){
      worstA=Math.max(worstA,extra);worstV=Math.max(worstV,dv);worstAngle=Math.max(worstAngle,angle);
      if(extra>40 || a>70 && !/takeoff|flight/.test(name) || dv>4 || angle>4 || c.cut){
        bad.push(row);n++; worst=Math.max(worst,extra);
      }
    }
    prev=p.clone();velocity=v;oldYaw=yaw;oldPitch=pitch;oldFov=fov;
    c.cut=false;
  }
  if(name==="sup"){c.settle();assert.ok(!land.wet(c.camera.position.x,c.camera.position.z),"walk starts under water");}
  if(n) console.log(fps,name,n,worst.toFixed(2));
}
for(const fps of [60,30]){
  route(fps,'run',meadow,5,(_,t,k)=>{ if(t===.5)k('KeyW'); if(t===1.5)k('KeyW','ShiftLeft'); if(t===3.5)k(); });
  route(fps,'jump',meadow,2,(_,t,k)=>{ if(t===.5)k('Space'); if(t===.6)k(); });
  route(fps,'takeoff',meadow,3,(_,t,k)=>{ if(t===.5 || t===.8)k('Space'); if(t===.6 || t===1.5)k(); });
  route(fps,'flight',meadow,5,(c,t)=>{ if(t===.5){c.walking=false;c.velocity.set(0,14,0);c.lift=1.6;} });
  route(fps,'glider',meadow,5,(c,t)=>{ if(t===.5)c.rides.select('glider'); });
  route(fps,'landing',[180.52,391.15,3.305],7,(c,t)=>{
    if(!t){ c.rides.select('glider',{x:180.52,z:391.15,yaw:3.305,y:0});
      Object.assign(c.rides.state,{y:land.floor(180.52,391.15)+2.25,speed:4.5});
      c.rides.chase(0); c.analog.x=1;
    }
    if(t===3)c.analog.x=0;
  });
  for(const mode of ['horse','bike','sup'])route(fps,mode,mode==='sup'?edge:meadow,9,(c,t,k)=>{
    if(t===.5)c.rides.select(mode);
    if(t===2.5)k('KeyW','ShiftLeft');
    if(t===4.5)k();
    if(t===6)c.rides.leave(true);
  });
  route(fps,'bank',[edge[0]+8*Math.sin(edge[2]),edge[1]+8*Math.cos(edge[2]),edge[2]],5,(_,t,k)=>{
    if(t===.5)k('KeyW');if(t===3.5)k();
  });
  route(fps,'gallop',meadow,9,(c,t,k)=>{
    if(!t)c.rides.select('horse',{x:meadow[0],z:meadow[1],yaw:0,y:0});
    if(t===.5 || t===6)k('KeyW','ShiftLeft');
    if(t===3.5)k('KeyW','ShiftLeft','KeyD');
  });
  const [x,z]=meadow;
  for(const low of [false,true]){
    const tree=VARIANTS.findIndex(v=>v.preset===(low?'Lime Small':'Oak Stand'));
    assert.ok(tree>=0);
    const a=x+(low?1.2:.23),b=z-6;
    watchStems({ chunks:{count:1,size:[1],start:[0],box:[a-5,0,b-5,a+5,100,b+5]},
      instA:[a,land.floor(a,b),b,1],instB:[1,0,tree,0] });
    route(fps,low?'limb':'trunk',meadow,4,(_,t,k)=>{if(t===.5)k('KeyW');});
    watchStems(null);
  }
  route(fps,'visit',meadow,2,(c,t)=>{
    if(t===1){c.leap();c.camera.position.set(20,land.floor(20,40)+1.7,40);c.yaw=1.5;}
  });
}
// Everyday things that a filter over the whole path had broken (a reader's findings of 26 Dec 2026, each failed on it).
{
  const dt=1/60, gap=c=>c.camera.position.clone().sub(c.anchor).length();
  const run=(c,seconds,each=()=>{})=>{ for(let i=0;i<seconds*60;i++){ each(i); c.update(dt); c.follow(dt); c.cut=false; } };
  // A saucer at full speed keeps its place before its own camera, and in a turn of the look by half a circle in a quarter of a second so does every rider.
  for(const mode of ['ufo','glider','bike','horse']){
    const c=controls(...meadow);
    run(c,.5); c.rides.select(mode); run(c,3);
    c.keys.add('KeyW'); c.keys.add('ShiftLeft'); if(mode==='ufo')c.keys.add('Space');
    let most=0; run(c,4,()=>{most=Math.max(most,gap(c));});
    c.keys.clear(); run(c,1,i=>{ if(i<15)c.yaw+=Math.PI/15; most=Math.max(most,gap(c)); });
    assert.equal(most,0,`${mode}: the picture lags ${most} m`);
  }
  // Free flight slows down as it was asked to.
  { const c=controls(...meadow); run(c,.5); c.walking=false; c.velocity.set(0,14,0); c.lift=1.6; run(c,3);
    c.keys.add('KeyW'); c.keys.add('ShiftLeft'); run(c,3); c.keys.clear();
    let most=0; run(c,3,()=>{most=Math.max(most,gap(c));}); assert.equal(most,0); }
  // A runner stops at a wall with his eye.
  { const c=controls(...meadow), wall=meadow[1]-12; c.solid=p=>{p.z=Math.max(p.z,wall);}; c.keys.add('KeyW'); c.keys.add('ShiftLeft');
    run(c,4,()=>assert.ok(c.camera.position.z>=wall,'his eye goes through the wall')); }
  // On foot from 300 m up is a cut, not a six-second fall with the ground already under his feet; from a low flight it is one soft move.
  for(const up of [300,20]){ const c=controls(...meadow); run(c,.5); c.walking=false; c.camera.position.y+=up; run(c,2);
    c.settle(); c.camera.position.y=land.floor(c.camera.position.x,c.camera.position.z)+c.eye; c.velocity.set(0,0,0); c.walking=true;
    c.update(dt); c.follow(dt); assert.equal(c.cut,up===300); run(c,2.5); assert.equal(gap(c),0); }
  // Off a saucer at full speed, and down from a fast flight: the picture does not fly on with the old speed (it went 105 and 178 m past).
  for(const hz of [30,60,120])for(const to of ['walk','bike','landing']){
    const c=controls(...meadow), dt=1/hz, step=()=>{ c.update(dt); c.follow(dt); c.cut=false; };
    for(let i=0;i<hz/2;i++)step();
    c.keys.add('KeyW'); c.keys.add('ShiftLeft');
    if(to==='landing'){ c.walking=false; c.lift=1.6; c.velocity.set(0,0,0); } else c.rides.select('ufo');
    for(let i=0;i<hz*3;i++)step();
    if(to==='landing'){ const p=c.camera.position; c.settle(); p.y=land.floor(p.x,p.z)+c.eye; c.velocity.setLength(300); c.walking=true; }
    else if(to==='bike')c.rides.select('bike'); else c.rides.leave(true);
    c.keys.clear(); let most=0, first=-1;
    for(let i=0;i<hz*2.5;i++){ step(); const g=gap(c); if(first<0)first=g; most=Math.max(most,g-first); }
    assert.ok(most<8,`${to} at ${hz} Hz: the picture goes ${most.toFixed(1)} m past`); assert.equal(gap(c),0,`${to} at ${hz} Hz: still on its way`);
  }
  // Another ride while the look still swings to the river: it goes on from what is on the screen.
  { const c=controls(edge[0],edge[1],edge[2]+3); run(c,.5); c.rides.select('sup'); run(c,.3);
    const was=c.camera.rotation.y; c.rides.select('bike'); c.update(dt); c.follow(dt);
    assert.ok(Math.abs(wrap(c.camera.rotation.y-was))<.07,`the view snaps by ${wrap(c.camera.rotation.y-was)} rad`); }
}
const header='route,hz,frame,seconds,x,y,z,yawRad,pitchRad,fovDeg,speed,deltaSpeed,acceleration,angleDeg,cut';
const csv=rs=>[header,...rs.map(r=>r.map(x=>typeof x==='number'?+x.toFixed(6):x).join(','))].join('\n')+'\n';
bad.sort((a,b)=>b[12]-a[12] || b[13]-a[13]);
if(process.env.TRACE){
  writeFileSync(process.env.TRACE+'.csv.gz',gzipSync(csv(rows)));
  writeFileSync(process.env.TRACE+'-steps.csv',csv(bad));
}
console.log(rows.length,bad.length,cuts.length,worstA,worstV,worstAngle);
assert.equal(bad.length,0);
