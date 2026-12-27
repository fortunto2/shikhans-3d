import type {Play} from './play.ts';
import {at,places,toward} from './story.ts';
import {position} from './fort.ts';
import {atGate,chase,fallingGate,pursuit} from './shots.ts';
import {walk} from './fight.ts';

const men=['arslan','scout','buran','rival','ilyas','yuldash'];
const gate=(x:number,z=0)=>at('gate',x,z);
const tail=(t:number)=>2.8+14*Math.max(0,1-t/8.5);
const {PI,sin,min,max}=Math;

export function stage(g:Play){
  const {w,story:s}=g,b=s.beat,id=b.id;
  const last=tail((s.plan.ring??0)/10);

  let from=gate(-3.4),target=gate(-.96);
  switch(id){
    case 'sleeve':
      from=places.ride;target=places.foot;
      for(const k of ['ashak',...pursuit]){
        const rider=w.show(k,at('ride',k==='ashak'?0:30),-PI/2);
        rider.act('ride');rider.mount=1;
      }
      break;
    case 'bridle':case 'meadow':
      from=at('foot',id==='bridle'?8:1.2,-.75);target=places.foot;
      w.show('ashak',at('foot',1.42,1.16),target);
      w.show('herder',at('foot',-.46,.2),from).act(id==='meadow'?'wave':'staff');
      break;
    case 'posts':
      from=gate(-1.27,-.8);
      w.show('timer',gate(-1.05,1.08),from).act('carry');
      w.show('elder',gate(-3.04,1.94),from);
      w.show('ashak',gate(2.85,-2.17),from);
      break;
    case 'attack':case 'ledge':case 'rescue':case 'return':case 'gate':
      if(id==='attack')from=gate(-2.68,.44);
      if(id==='gate')from=gate(-.8);
      if(id==='ledge'){from=gate(3.12,-3.43);target=gate(.2)}
      if(id==='rescue'){from=gate(2.43,-3.13);target=gate(last,1.12)}
      if(id==='return'){from=gate(last,1.12);target=gate(2.22,-1.42)}
      if(b.player==='ashak')w.show('agidel',gate(-.84,.2),gate(.92)).act('brace');
      else w.show('ashak',id==='gate'?gate(1.58,1.18):gate(3.12,-3.43),from);
      for(const post of ['bar','fence','fire'] as const){
        const k=s.assigned(post);
        if(k!=='agidel')w.show(k,post==='fence'||s.night.gap&&k==='timer'?gate(-.93,-4.8):
          post==='fire'?gate(-3.35,4.5):gate(-1.18,1.3),places.gate).act(post==='bar'?'carry':'staff');
      }
      men.forEach((k,i)=>{
        const spot=i===0?gate(id==='gate'?.79:2.22,id==='gate'?0:-1.42):
          id==='gate'?gate(1.92+.7*(i%3),-2+i*.75):
          i<=2?gate(i===1?1.38:3.01,.66):i===3?gate(4,-1.53):gate(last+(5-i)*1.54,i===5?1.12:-.53);
        w.show(k,spot,places.gate).act(i===0&&id==='return'?'kneel':i===0&&id==='gate'?'hands':i===1||i===2?'carry':'stand');
      });
      break;
    case 'in':case 'turn':case 'out':
      from=gate(-3.7,-1.56);
      men.forEach((k,i)=>w.show(k,gate(1.17+(i%3)*1.29,i<3?-1.52:1.39),from));
      w.show('ashak',gate(2.95,.45),from);
      w.show('timer',gate(-2.19,1.45),from);
      w.show('elder',gate(-2,-4.5),places.foot).act('raise');
      break;
    case 'post':case 'buckle':case 'tie':case 'brother':
      from=id==='brother'?gate(-1.56,-1.23):gate(-6.4,-1);
      w.show('arslan',gate(-1.48,1.23),from).act('raise');
      if(b.player==='ashak')w.show('agidel',gate(-1.63,-1.18),gate(-1,1.23)).act('carry');
      else w.show('ashak',gate(-3.8,-1.95),gate(-1,1.23));
      if(id==='brother')target=w.cast.arslan;
      break;
    case 'needle':
      from=at('foot',-.35,-.34);target=at('foot',.35,-.35);
      w.show('ashak',target,from).act('hands');
      walk(w.show('arslan',at('foot',2.83,2.82),PI/2),at('foot',20,2.82),1.1);
      break;
    case 'pair':case 'stones':
      target=places.summit;from=at('summit',id==='pair'?-4:-1);
      w.show('agidel',at('summit',-.3,1.15),target).act('kneel');
      break;
  }
  if(b.number>=4&&id!=='needle'&&b.place!=='summit'){
    w.show('child',gate(-4.82,3.76),places.gate).act('sit');
    w.show('little',gate(-5.4,3.18),places.gate).act('sit');
  }
  g.target=target;g.yaw=toward(from,target);g.hero=w.show(b.player,from,g.yaw);
  if(id==='sleeve'){g.hero.act('ride');g.hero.mount=1}
  if(id==='needle'||id==='gate')g.hero.act('hands');
  if(id==='brother'||id==='posts')g.hero.act('carry');
}

export function shot(g:Play,dt:number){
  const {w,story:s,elapsed:t,hero}=g,{fort:f,h,cast:c}=w;
  const b=s.beat,id=b.id,n=s.night;
  const eye=(x:number,z:number,y:number)=>position(h,gate(x,z),y);
  const hourglass=id==='ledge'?g.spent:(s.plan.ring??0)/10;
  const yard=b.number>=4&&b.place!=='summit'&&id!=='needle';
  const fallen=(b.number===8&&yard&&n.end!=='bend');
  f.update(g.t,dt,b.number<4,g.lift,yard,id==='turn'||id==='out'&&s.plan.choice==='signal',false);
  f.sacks.visible=yard;
  f.sacks.children.forEach((obj,i)=>obj.visible=n.end!=='wood'||i===0);
  f.spill.visible=yard&&n.end==='wood';
  f.crack.visible=yard&&b.number>=5;
  f.crack.scale.y=.14+.061*hourglass;
  f.ram.visible=['attack','ledge','rescue','return'].includes(id);
  if(f.ram.visible)f.ram.position.copy(eye(2.26+(b.number===5||id==='ledge'?.28*sin(t*3.4):0),.14,id==='rescue'||id==='return'?.16:1.15));
  if(fallen)fallingGate(w,3);
  if(id==='sleeve'){
    if(g.phase>.6||t>1.02&&t<3.52){chase(w,g.phase||t);return}
    const cam=position(h,hero,2.65),look=position(h,hero,1.92);
    cam.x-=3.65*max(1,min(1.72,1/w.camera.aspect));cam.z+=1.65;look.z+=.85;
    w.aim(cam,look,52);return;
  }
  if(id==='meadow'){
    w.aim(position(h,at('foot',4.16,-4.1),2.13),position(h,at('foot',.42,.68),1.32),45);return;
  }
  if(id==='posts'){
    if(g.line===3||g.line===5)w.aim(eye(6,-4.7,2),position(h,c.ashak,1.53),42);
    else w.aim(eye(-6.8,-3.85,2.62),eye(-1.5,.72,1.33),50);
    return;
  }
  if(id==='attack'){
    if(g.reading){
      const by=g.lines[g.line].who;
      if(by==='arslan')w.aim(eye(.34,1.1,1.75),position(h,c.arslan,1.55),43);
      else w.aim(eye(-.55,-.87,1.7),position(h,hero,1.54),44);
      return;
    }
    const gap=n.gap;
    if(!gap)g.ui.text('callout',s.empty==='bar'?g.ui.tr('Брус на тебе','Hold the bar'):g.ui.tr('Факел у тебя','You have the torch'));
    for(const [i,k] of ['rival','ilyas'].entries()){
      c[k].x=gap?-1.55:1.15;c[k].z=places.gate.z-4.35-i*1.28;
      c[k].x+=places.gate.x;
      c[k].action='brace';
    }
    if(gap){g.ui.text('callout',g.ui.tr('Двое во дворе!','Two in the yard!'))}
    w.aim(eye(-6.55,-5.48,3.6),eye(-.8,-2.3,1.26),58);return;
  }
  if(id==='ledge'){
    const x=tail(g.spent);
    c.yuldash.x=places.gate.x+x;c.ilyas.x=c.yuldash.x+1.54;
    for(const k of ['yuldash','ilyas'])if(g.spent>0&&g.spent<8.5)walk(c[k],gate(1.55,c[k].z-places.gate.z),1.61);
    const centre=(x+1.5)*.44;
    const back=(x+5)*max(.78,1.12/w.camera.aspect);
    w.aim(eye(centre+back*.4,-back,4+back*.28),eye(centre,0,1.22),55);
    return;
  }
  if(id==='rescue'||id==='return'){
    if(id==='rescue'&&t<2.15){
      w.aim(eye(2.2,-15,6.55),eye(tail(hourglass)*.66+6,0,1.25),64);return;
    }
    if(id==='return'&&g.bar>.08)c.arslan.act('hands');
  }
  if(id==='gate'){
    if(g.reading&&g.line<3){atGate(w,c[g.lines[g.line].who]);return}
    const light=f.light;light.visible=true;
    const v=n.moving?min(1,max(0,t-3)/14):0;
    const p=at('foot',10-v*19,23-v*22);
    light.position.copy(position(h,p,2.35));
    light.scale.setScalar(1.75+.33*sin(t*11));
    if(c.herder.hidden)w.show('herder',p,places.gate).act('raise');
    c.herder.x=p.x;c.herder.z=p.z;
    light.position.y=h(p.x,p.z)+1.96;
    w.aim(position(h,at('foot',-31,2),11),position(h,at('foot',0,12),1.27),46);
    g.ui.text('callout',n.moving?g.ui.tr('Огонёк идёт к тропе','Moving to the path'):g.ui.tr('Огонёк далеко','Still far away'));
    return;
  }
  if(id==='turn'||id==='in'||id==='out'){
    if(id==='turn'){
      const view=w.band.view(g.t);
      if(t>.09)w.aim(view.eye,view.look,50);
      return;
    }
    if(id==='in'){
      for(const [i,k] of [...men,'ashak'].entries())walk(c[k],gate(-5.5,(i-3)*.79),4.9);
      f.leaf.rotation.y=-1.54;
    }
    fallingGate(w,id==='in'?max(0,t-.65):t);
    if(t>2.25)w.aim(eye(-8.2,-4.41,3.61),eye(-2.6,.75,1.15),57);
    return;
  }
  if(id==='brother'){
    w.aim(eye(-5.26,-2.83,2.29),eye(-1.38,0,1.35),52);return;
  }
  if(id==='needle'){
    const cam=position(h,at('foot',.02,-(2.94+max(0,2-t)*1.57)),1.71);
    w.aim(cam,position(h,at('foot',max(0,1.8-t),-.34),1.45),38);return;
  }
  w.follow(hero,g.yaw,g.pitch,g.ui.zoom,g.fresh?0:dt);
}
