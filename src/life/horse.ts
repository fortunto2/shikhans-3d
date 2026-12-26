import { Color } from 'three';
import { sculpt } from './shape.ts';

const {sin,cos,PI,max,abs}=Math;

// Short coupling, deep girth and thick winter mane. Poses 0,1 graze,
// 2 stands alert and 3..10 trot with diagonally paired feet.
export function horse() {
  return sculpt(11,(s,i)=>{
    const phase=(i-3)*PI/4, run=i>=3, low=i<2, flick=i===1?1:run?sin(phase):0;
    const lift=run?.055*abs(sin(phase)):0, coat=0x965532, hair=0x291d1b, sock=0x402927;
    const dark=new Color(hair), cream=new Color(0xe3b885);
    s.loft(coat,[
      [0,1.04,-.86,.06,.08],[0,1.04,-.79,.23,.25],[0,1.05,-.61,.335,.35],
      [0,1.05,-.45,.35,.39],[0,1.01,-.22,.36,.36],[0,1,.06,.38,.34],
      [0,1.03,.27,.35,.32],[0,1.07,.5,.37,.35],[0,1.09,.65,.32,.34],
      [0,1.08,.79,.23,.26],[0,1.08,.87,.08,.12]
    ],24,(c,x,y,z)=>c.lerp(cream,max(0,1-y)*1.3).lerp(dark,y>1.27&&abs(x)<.044?.92:0)
      .multiplyScalar(1+.07*sin(x*47+z*22)*cos(y*37)));
    for(let j=1;j<s.p.length;j+=3)s.p[j]+=lift;
    const start=s.p.length;
    s.loft(coat,[[0,1.02,-.43,.229,.25],[0,1.13,-.53,.275,.32],[0,1.3,-.7,.255,.33],[0,1.5,-.9,.19,.251],
      [0,1.68,-1.07,.147,.18],[0,1.77,-1.2,.125,.12]],18);
    for(let j=0;j<19;j++){
      const t=j/18, y=1.44+.43*t+.047*sin(PI*t), z=-.46-.69*t;
      s.loft(j%3?hair:0x392725,[[0,y,z,.047,.065],[-.097,y-.03,z+.035,.058,.064],
        [-.22+.088*t,y-.19-.06*sin(17*t),z+.07,.012,.012]],6);
    }
    s.loft(coat,[[0,1.84,-1.16,.079,.094],[0,1.806,-1.191,.121,.149],[0,1.74,-1.23,.16,.207],[0,1.616,-1.31,.14,.152],
      [0,1.49,-1.415,.104,.095],[0,1.38,-1.49,.12,.097],[0,1.325,-1.52,.073,.073]],16,
      (c,x,y,z,j)=>c.lerp(dark,j>=4?.8:0));
    for(const side of [-1,1]){
      s.oval(0x241915,[side*.145,1.695,-1.335],[.024,.03,.034]);
      s.oval(0xd4b08b,[side*.166,1.704,-1.343],[.005,.006,.007]);
      s.oval(0x150f10,[side*.09,1.413,-1.55],[.028,.024,.023]);
      s.loft(sock,[[side*.092,1.8,-1.16,.055,.06],[side*.11,1.9,-1.14,.044,.053],
        [side*.134,1.99,-1.17+side*flick*.078,.006,.012]],8);
    }
    const a=low?-1.50+.054*i:run?-.2+.064*cos(2*phase):0;
    for(let j=start;j<s.p.length;j+=3){
      const y=s.p[j+1]-1.15,z=s.p[j+2]+.55;
      s.p[j+1]=1.15+lift+y*cos(a)-(low?.104:0)-z*sin(a);
      s.p[j+2]=-.55+y*sin(a)+z*cos(a);
    }
    for(const side of [-1,1])for(const rear of [false,true]){
      const x=side*.192, hip=rear?.55:-.57, t=phase+(side>0===rear?PI:0);
      // The stance half travels exactly half the 1.8 m stride.
      const reach=run?.9*Math.asin(sin(t))/PI:side*(rear?.085:low?.135:.045);
      const up=run?.225*max(0,cos(t)):0, foot=hip-reach;
      const knee=hip+(rear?.122:-.035)-reach*.58-up*(rear?.3:1);
      s.loft(coat,[[x,1.28+lift,hip,.076,.12],[x,1.08+lift,hip,.165,.246],
        [x,.81+lift,hip-.03,.127,.16],[x,.64+up*.4,hip-(rear?.052:.009)-reach*.28,.075,.108],
        [x,.45+up*.72,knee,.063,.072],[x,.345+up,knee,.041,.047],
        [x,.167+up,foot+.037,.045,.049],[x,.09+up,foot,.052,.054],
        [x,.069+up,foot-.01,.068,.075],[x,.004+up,foot-.026,.074,.091]],12,
        (c,x,y,z,j)=>{if(j>=8)c.set(0x332b26);else c.lerp(dark,max(0,(j-3)/4));});
    }
    for(let k=-3;k<=3;k++){
      const x=k*.016;
      s.loft(k%2?hair:0x39241d,[[x,1.32+lift,.774,.034,.055],[x,1.18,.925,.05,.077],
        [x*1.3+flick*.093,.73,1.015,.05,.076],[x*1.45+flick*.34,.23+.081*cos(k*2.3),1.08+.042*sin(k),.014,.024]],7);
    }
  });
}

