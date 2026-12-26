import { sculpt } from './shape.ts';
import { PI,sin,cos } from './habitat.ts';

export function board(){
  return sculpt(1,s=>{
    for(let i=-1;i<=1;i++){
      const x=.18*i;
      s.loft(i?0x935e39:0xbd8951,[[x,0,-.6+i*.03,.119,.042],[x,0,.62+i*.046,.119,.042]],4);
    }
    for(const z of [-.42,.41])s.oval(0x503628,[0,-.022,z],[.32,.036,.052]);
  });
}

export function fossil(){
  return sculpt(2,(s,i)=>{
    s.oval(0x958875,[0,.118,0],[.4,.34,.235],17);
    for(let j=0;j<s.p.length;j+=3){
      s.p[j]+=.022*sin(s.p[j+1]*23+j*.02);
      s.p[j+1]+=.018*cos(s.p[j]*31+s.p[j+2]*11);
    }
    // Sweep the ribbed shell along its own spiral, with the growing lip at the eye.
    const base=s.p.length/3, n=16;
    for(let j=0;j<=152;j++){
      const a=(j-152)*.097+.16,r=.204*Math.exp((a-.16)*.164),w=r*(.485+.024*sin(42*a));
      for(let k=0;k<n;k++){
        const b=2*PI*k/n,d=r+w*cos(b);
        s.p.push(-.042+d*cos(a),.23+d*sin(a),-.226-w*sin(b));
        const f=.82+.13*sin(42*a)+.05*cos(3*b);
        s.c.push(.51*f,.356*f,.21*f);
        const u=base+n*j+k,v=base+n*j+(k+1)%n;
        if(j)s.i.push(u-n,v-n,u,u,v-n,v);
      }
    }
    s.oval(0x3c2c21,[.158,.265,-.316],[.066,.004+.046*i,.026]);
    s.oval(0xe1aa47,[.158,.265,-.339],[.034,.002+.036*i,.012]);
    s.oval(0x16120f,[.158,.265,-.349],[.013,.002+.032*i,.009]);
    s.oval(0xfff3cf,[.17,.265+.015*i,-.358],[.008,.0001+.008*i,.004]);
  });
}

export function beeTree(){
  return sculpt(1,s=>{
    s.loft(0x977960,[[0,-1.32,0,.49,.48],[0,.055,0,.41,.39],[0,.5,0,.34,.32],[.06,2.7,0,.29,.29],
      [0,4.26,.1,.25,.25],[-.11,6,.16,.18,.18],[-.24,7.8,.32,.07,.08]],16,
      (c,x,y,z)=>c.multiplyScalar(.92+.12*sin(35*x+16*z)));
    for(let i=0;i<26;i++){
      const a=i*2*PI/26, x=cos(a), z=sin(a);
      if(z<-.8 && Math.abs(x)<.42)continue;
      s.loft(i%3?0x846851:0xaa8970,[[x*.65,-.68,z*.65,.075,.075],[x*.34,.45,z*.34,.045,.051],
        [x*.307+.02,1.46,z*.315,.029,.04],[x*.283+.06,2.82,z*.286,.038,.038],
        [x*.26,3.9,z*.26+.07,.013,.02]],6);
    }
    for(let i=0;i<8;i++){
      const a=i*2.4,x=cos(a),z=sin(a),y=3.4+i*.47;
      s.loft(0x503528,[[0,y,0,.118,.11],[x*.84,y+.77,z*.84,.064,.06],[x*1.72,y+1.62,z*1.72,.017,.022]],8);
    }
    s.oval(0x26190f,[.045,2.26,-.254],[.13,.37,.075]);
    for(let i=0;i<5;i++)s.oval(0xc5822b,[.056,2.04+.057*i,-.319],[.084,.039,.018]);
  });
}

export function bear(){
  return sculpt(3,(s,i)=>{
    const stump=i===2,turn=i===1,fur=0x906345;
    s.loft(fur,[[0,.015,-.65,.29,.25],[0,.3,-.68,.415,.352],[0,.66,-.71,.39,.36],
      [0,1.1,-.632,.36,.37],[0,1.39,-.566,.375,.326],[0,1.6,-.52,.237,.16]],18,
      (c,x,y,z)=>c.multiplyScalar(.89+.14*sin(x*26+z*21)+.1*y));
    for(const side of [-1,1]){
      s.oval(0x573825,[side*.22,.18,-.61],[.16,.204,.24]);
      s.loft(0x76503b,[[side*.23,1.38,-.62,.16,.18],[side*.408,1.31,-.37,.142,.166],
        [side*.35,1.47,-.04,.13,.14],[side*.176,1.51,.213,.098,.094]],12);
    }
    // Ragged guard hairs break the broad shoulder silhouette.
    for(let k=0;k<48;k++){
      const a=k*2.4,x=.35*cos(a),z=.31*sin(a),y=1.32+.17*sin(14*k);
      s.loft(k%3?0x835637:0x9f7451,[[x*.9,y+.1,z*.9-.6,.057,.06],
        [x,y,z-.6,.052,.045],[x*.98,y-.078-.025*sin(k),z*.98-.6,.004,.004]],5);
    }
    const start=s.p.length;
    s.oval(fur,[0,0,0],[.268,.244,.245],16);
    s.oval(0xc99967,[0,-.066,-.192],[.151,.113,.19]);
    s.oval(0x201b19,[0,-.034,-.361],[.092,.062,.056]);
    for(const side of [-1,1]){
      s.oval(0x6b4834,[side*.183,.17,0],[.09,.094,.068]);
      s.oval(0x120e0b,[side*.132,.046,-.203],[.027,.03,.025]);
      s.oval(0xc5b094,[side*.136,.056,-.225],[.006,.006,.005],6);
    }
    const a=turn?-PI*.23:PI*.82;
    for(let j=start;j<s.p.length;j+=3){
      const x=s.p[j],z=s.p[j+2];
      s.p[j]=x*cos(a)+z*sin(a)+(turn?.279:.09);
      s.p[j+1]+=1.704;
      s.p[j+2]=-.59-x*sin(a)+z*cos(a)-(turn?.12:0);
    }
    if(stump)for(let j=0;j<s.p.length;j+=3){
      s.p[j]*=.9;s.p[j+1]*=.53;s.p[j+2]=-.57+(s.p[j+2]+.57)*.83;
      if(j>=start){s.p[j]*=.36;s.p[j+1]*=.55;s.p[j+2]=-.59+(s.p[j+2]+.59)*.31;}
    }
  });
}

