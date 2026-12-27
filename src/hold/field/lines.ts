// Coordinates in metres in the local tangent plane east of the gate.
// The red host (even indices) advances along +z. The blue host is ours.
// Positions, morale and hits are independent of the number of rendered poses.
export const signals=['wall','push','flank'] as const;
export type Signal=typeof signals[number];
export const counter:Record<Signal,Signal>={wall:'flank',push:'wall',flank:'push'};
export const clamp=(a:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,a));
const {min,max,abs,sqrt,floor,ceil,sin,cos}=Math;
const stride=80,cellSize=3;
export class Lines {
  n:number;
  x:Float32Array;z:Float32Array;vx:Float32Array;vz:Float32Array;
  home:Float32Array;side:Int8Array;foe:Int32Array;
  delay:Float32Array;stamina:Int8Array;hit:Uint8Array;
  morale:Float32Array;yielding:Uint8Array;support:Uint8Array;
  private links:Int32Array;
  private head=new Int32Array(stride*stride);
  private ax:Float32Array;private az:Float32Array;
  private tick=0;
  private remainder=0;
  private rng:number;
  private claim:Uint8Array;
  private lastPush=[0,0];
  private nextSignal=264;
  private answered=0;
  private lastChange=0;
  private watching=false;
  private feints=0;
  // Local reports from three sections of the line per side. A flag draws
  // unengaged neighbours into a gap. It cannot teleport or restore a soldier.
  private sections=new Float32Array(6);
  private cover=new Float32Array(2);
  private pressure=new Int8Array(2).fill(1);
  private feintEnd=0;
  get fooled(){return this.tick<this.feintEnd}
  get ourFront(){return this.cover[1]>.23?this.pressure[1]:-1}
  get changes(){return this.feints}
  private swap=0;
  seconds=0;
  deep:number;
  middle:number;
  alive:number[];
  strength:number[];
  hits=0;down=0;contacts=0;retreats=0;
  commands:[Signal,Signal]=['push','push'];
  outcome:'win'|'loss'|'tie'|null=null;
  get cooldown(){return max(0,(this.swap-this.tick)/30)}
  get changeIn(){return max(0,(this.nextSignal-this.tick)/30)}
  get limit(){return 60}
  constructor(n:number,seed=591){
    if(!Number.isInteger(n)||n<0||n>4096||n%2)throw Error('Invalid roster');
    this.n=n;this.rng=seed>>>0;
    const floats=()=>new Float32Array(n);
    this.x=floats();this.z=floats();this.vx=floats();this.vz=floats();this.home=floats();
    this.morale=floats();this.yielding=new Uint8Array(n);this.support=new Uint8Array(n);
    this.claim=new Uint8Array(n);
    this.delay=floats();this.ax=floats();this.az=floats();
    this.foe=new Int32Array(n).fill(-1);this.links=new Int32Array(n);this.side=new Int8Array(n);
    this.stamina=new Int8Array(n).fill(4);this.hit=new Uint8Array(n);
    this.alive=[n/2,n/2];this.strength=[2*n,2*n];
    const deep=this.deep=max(3,ceil(sqrt(n*.84)));
    this.middle=6+1.39*(deep-1)*.5;
    for(let i=0;i<n;i++){
      const team=i%2===0?1:-1,pair=i>>1,line=pair%deep,column=floor(pair/deep);
      this.x[i]=6+1.39*line+.15*sin(i*17);
      this.z[i]=-team*(1.17+1.24*column+.09*cos(i*13));
      this.home[i]=this.x[i];this.side[i]=team;
      this.delay[i]=.27+(i*19%37)/32;
      this.morale[i]=.84+this.random()*.16;
    }
  }
  private random(){return (this.rng=(Math.imul(this.rng,1664525)+1013904223)>>>0)/4294967296}
  order(to:Signal){
    if(this.cooldown>0||this.outcome||this.commands[1]===to)return false;
    this.commands[1]=to;this.swap=this.tick+102;
    if(to==='push')this.lastPush[1]=this.tick;
    return true;
  }
  private report(){
    const slots=this.sections;
    slots.fill(0);
    for(let i=0;i<this.n;i++){
      if(!this.stamina[i]||this.yielding[i])continue;
      const lane=clamp(floor((this.x[i]-5.305)/(this.deep*1.39)*3),0,2);
      const contact=max(.15,1-abs(this.z[i])*.14);
      slots[lane*2+i%2]+=(.38+.62*this.morale[i])*contact;
    }
    for(let side=0;side<2;side++){
      let weakest=1,need=0;
      for(let k=0;k<3;k++){
        const balance=slots[k*2+1-side]-slots[k*2+side];
        if(balance>need){weakest=k;need=balance}
      }
      this.pressure[side]=weakest;
      this.cover[side]=clamp(need/max(1,this.deep*.21),0,1);
    }
  }
  private signal(){
    // React to the observed formation, never to future inputs. After two
    // predictable answers a captain can deliberately shorten a manoeuvre.
    const c=this.commands;
    let next=counter[c[1]];
    if(this.random()<.28||next===c[0])next=this.strength[0]<this.strength[1]*.84?'wall':signals[floor(this.random()*3)];
    if(next===c[0])next=signals[(signals.indexOf(next)+1+floor(this.random()*2))%3];
    c[0]=next;if(next==='push')this.lastPush[0]=this.tick;
    this.lastChange=this.tick;
    this.nextSignal=this.tick+218+floor(this.random()*113);
    this.watching=this.answered>=2&&this.feints<3;
  }
  private cell(i:number){
    return clamp(40+floor(this.z[i]/cellSize),1,78)*stride+clamp(floor(this.x[i]/cellSize)+8,1,78);
  }
  private scan(){
    const {n,x,z,vx,vz,home,side,stamina,head,links,foe,ax,az,morale,yielding,support,claim}=this;
    head.fill(-1);this.contacts=0;claim.fill(0);
    for(let i=0;i<n;i++){
      if(stamina[i]<=0)continue;
      const b=this.cell(i);
      links[i]=head[b];head[b]=i;
    }
    for(let i=0;i<n;i++){
      if(stamina[i]<=0)continue;
      let nearest=-1,d2=9,price=10,fx=0,fz=0,px=0,pz=0,dxs=0,dzs=0,friends=0,enemies=0;
      const b=this.cell(i),team=side[i],stance=this.commands[i%2];
      for(let q=-stride;q<=stride;q+=stride)for(let c=b+q-1;c<=b+q+1;c++){
        for(let j=head[c];j!==-1;j=links[j]){
          if(i===j)continue;
          const dx=x[j]-x[i],dz=z[j]-z[i],dd=dx*dx+dz*dz;
          if(dd>=9)continue;
          if(team!==side[j]){
            enemies++;
            // Prefer the previous opponent, leave room for neighbours, and
            // intercept stragglers that have passed the rest of the rank.
            const cost=dd+.62*claim[j]-(foe[i]===j?.62:0)+(dz*team<-.7?-.28:0);
            if(cost<price){price=cost;d2=dd;nearest=j}
          }else if(!yielding[j]){
            friends++;px+=dx;pz+=dz;dxs+=vx[j];dzs+=vz[j];
          }
          const radius=team!==side[j]?1.09:stance==='wall'?.91:1.035;
          if(dd<radius*radius){
            const r=3.25*(radius/sqrt(dd+.0001)-1);
            fx-=dx*r;fz-=dz*r;
          }
        }
      }
      support[i]=min(255,friends);
      // An isolated, hurt fighter falls behind the shields, then recovers.
      morale[i]=clamp(morale[i]+(yielding[i]?.015:enemies===0?.008:
        (min(friends,5)-min(enemies,5))*.0023+(stance==='wall'?.003:0)),0,1);
      if(!yielding[i]&&morale[i]<.21){yielding[i]=1;this.retreats++}
      if(yielding[i]&&morale[i]>.63)yielding[i]=0;
      if(yielding[i]){
        fz-=team*1.06;fx+=clamp((home[i]-x[i])*.32,-.45,.45);nearest=-1;
      }else{
        // Cohesion and alignment are local. The outside files can wheel around
        // the ends, while the middle closes the gaps left by the first rank.
        if(friends){
          const cohesion=stance==='wall'?.28:.135;
          fx+=cohesion*px/friends+.18*(dxs/friends-vx[i]);
          fz+=cohesion*pz/friends+.18*(dzs/friends-vz[i]);
        }
        // Only reserves behind the contact line can reinforce a weak sector.
        if(nearest===-1&&z[i]*team<-.5&&this.cover[i%2]){
          const target=this.middle+(this.pressure[i%2]-1)*this.deep*.46;
          const dist=target-x[i];
          if(abs(dist)<this.deep*.74)fx+=clamp(dist*.34,-1,1)*this.cover[i%2];
        }
        const lateral=(home[i]-this.middle)/max(1,this.middle-6);
        const wing=stance==='flank'&&abs(lateral)>.64;
        const crossed=z[i]*team;
        const off=wing?Math.sign(lateral)*clamp(2.45-abs(crossed*.68),0,2.45):0;
        if(nearest!==-1){
          claim[nearest]++;
          if(d2<2.22)this.contacts++;
          const pitch=stance==='wall'?1.305:stance==='push'?1.10:1.23;
          const pressure=min(1.26,(sqrt(d2)-pitch)*1.88)/sqrt(d2+.0001);
          fx+=(x[nearest]-x[i])*pressure;fz+=(z[nearest]-z[i])*pressure;
          if(wing&&crossed<.38){fx+=off*.23;fz+=team*.4}
        }else{
          const approach=stance==='wall'?.62:stance==='push'?1.13:wing?1.44:.85;
          const close=clamp(1-crossed*.28,.04,1);
          fz+=team*approach*close;
          const lane=home[i]+off+(this.middle-home[i])*clamp(crossed*.041,0,.29);
          fx+=clamp((lane-x[i])*.63,-1.28,1.28);
          if(crossed>3.4)fz-=team*.47;
        }
      }
      foe[i]=nearest;
      ax[i]=clamp(fx,-1.58,1.58);az[i]=clamp(fz,-1.64,1.64);
    }
  }
  private step(){
    if(this.outcome)return;
    if(this.tick%24===0)this.report();
    if(this.tick-this.lastChange===96){
      const read=counter[this.commands[0]]===this.commands[1];
      this.answered=read?this.answered+1:max(0,this.answered-1);
      if(this.watching&&read){
        this.nextSignal=this.tick+13;this.feintEnd=this.nextSignal+68;this.feints++;this.answered=0;
      }
    }
    if(this.tick===this.nextSignal)this.signal();
    if(this.tick++%2===0)this.scan();
    this.seconds=this.tick/30;
    const {n,x,z,vx,vz,ax,az,stamina,foe,delay,hit,support,morale,commands}=this;
    hit.fill(0);
    for(let i=0;i<n;i++){
      if(stamina[i]<=0)continue;
      vx[i]+=(ax[i]-vx[i])*.37;vz[i]+=(az[i]-vz[i])*.37;
      x[i]=clamp(x[i]+vx[i]/30,2.5,2*this.middle-2.5);z[i]=clamp(z[i]+vz[i]/30,-81,81);
      const j=foe[i];
      delay[i]=max(0,delay[i]-1/30);
      if(j<0||stamina[j]<=0||delay[i]>0)continue;
      const dx=x[i]-x[j],dz=z[i]-z[j];
      if(dx*dx+dz*dz>2.22)continue;
      delay[i]=1.16+.51*this.random();
      const self=commands[i%2],other=commands[j%2];
      // Orders need the local formation to work: a wall needs neighbours,
      // a rush needs momentum and a flank needs room on the outside.
      const a=self==='wall'?min(1,support[i]/3):self==='push'?morale[i]:
        clamp(abs(this.home[i]-this.middle)/(this.deep*.47),.3,1);
      const b=other==='wall'?min(1,support[j]/3):other==='push'?morale[j]:
        clamp(abs(this.home[j]-this.middle)/(this.deep*.47),.3,1);
      const formation=counter[other]===self?.086*a:counter[self]===other?-.086*b:0;
      const cover=other==='wall'&&support[j]>1?.045:0;
      const surge=self==='push'&&this.tick-this.lastPush[i%2]<90?.07:0;
      const odds=.48+formation+surge-cover+(morale[i]-.65)*.16+clamp((support[i]-support[j])*.032,-.09,.09);
      if(this.random()<odds)hit[j]++;
    }
    for(let i=0;i<n;i++)if(hit[i]){
      this.hits+=hit[i];
      const loss=min(stamina[i],hit[i]);
      this.strength[i%2]-=loss;stamina[i]-=loss;morale[i]=max(0,morale[i]-.289*loss);
      if(!stamina[i]){this.down++;this.alive[i%2]--;foe[i]=-1}
    }
    if(n&&(this.seconds>=this.limit||min(...this.alive)<=this.n*.14)){
      const score=this.strength[1]-this.strength[0];
      this.outcome=score>0?'win':score<0?'loss':'tie';
    }
  }
  advance(dt:number){
    this.remainder+=dt;
    while(this.remainder+1e-10>=1/30){this.step();this.remainder-=1/30}
  }
  stats(){return {hits:this.hits,down:this.down,contacts:this.contacts,steps:this.tick,
    retreats:this.retreats,feints:this.feints,alive:[...this.alive],strength:[...this.strength],outcome:this.outcome}}
}
