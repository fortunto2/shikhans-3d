import * as T from 'three/webgpu';
import {Form,sin,cos,radial,type P} from './form.ts';

export function tuft(variant=1,far=false){
  const b=new Form();
  // Several generations of leaves share a root. Old blades bend below
  // the seed-bearing culms. Farther out, one fan stands for a group.
  for(let j=0;j<(far?22:29);j++){
    const a=j*2.4,f=sin(13*j+variant),colour=j%2?0xa77539:0x91652d;
    const tall=j%(far?6:8)===0,flat=!tall && j%4===1;
    const h=tall?.59+.128*f:flat?.27+.13*f:.439+.147*f;
    const lean=(flat?.195:.112)+.071*cos(3*j),r=(tall?.079:.173)+.07*f;
    const blade=(v:number):P=>radial(a,r*(.16+1.22*v*v)*(far?2.12:1),
      h*v*(1-(flat?.72:tall?.075:.27)*v*v)-.013,lean*v*v,.01*v);
    b.patch(1,far?1:2,(u,v)=>{
      const [x,y,z]=blade(v),w=(u-.5)*(far?.088:.012)*(1-(far?.93:.94)*v),turn=a+1.07*v;
      return [x+w*cos(turn),y,z+w*sin(turn)];
    },tall?0xad823e:colour,.19,(_,v)=>.16+(.68+.17*f)*v);
    if(tall)b.patch(1,far?1:2,(u,t)=>{
      const [x,y,z]=blade(1+(far?.163:.097)*t);
      const w=(u-.5)*(far?.023:.003+.004*sin(t*3.14));
      return [x+w*cos(a),y+t*.028,z+w*sin(a)];
    },far?0xcfaa6c:0xa98650,.19,(_,t)=>.71+.25*t);
  }
  return b.geometry(true);
}

// Dry leaves lie over one another at the foot of the tall grass.
// Some broken ends catch the light, others tuck into the layer below.
export function litter(variant=1){
  const b=new Form();
  for(let j=0;j<64;j++){
    const a=j*2.4,v=j*13.57+variant;
    const x=.174*sin(a)*cos(v),z=.167*cos(a)*cos(v);
    const long=.178+.061*sin(6*v),height=.089+.05*cos(v*5.3);
    const angle=a+.44*sin(v),width=.023+.006*cos(4*v);
    b.patch(1,1,(u,t)=>{
      const w=(u-.5)*width*(1-.78*t);
      return [x+long*cos(angle)*t+.087*t-w*sin(angle),
        -.016+t*height,z+long*sin(angle)*t+w*cos(angle)];
    },j%4===0?0x9a783d:j%3?0x755128:0x624423,.074,(_,t)=>.38+t*(.43+.25*sin(v)));
  }
  return b.geometry(true);
}

// Short, silvery sprays on branching stems. Hold the grey-green
// rosettes lower than the tawny seed heads of the grasses.
export function wormwood(variant=1){
  const b=new Form();
  for(let j=0;j<9;j++){
    const a=j*2.4,r=.17+.088*cos(3*j+variant),h=.32+.146*sin(j*4+variant);
    // Stay on the two straight sections of the stem between its joints.
    const stem=(t:number)=>radial(a,r*(t*.5+Math.max(0,t-.5)),h*t-.009,.059*t,.012*t);
    b.patch(1,2,(u,t)=>{
      const [x,y,z]=stem(t);
      return radial(a+1.57,(u-.5)*.021,y,x,z);
    },0x796432,.12,(_,t)=>.23+.56*t);
    for(let k=0;k<5;k++){
      const angle=a+k*2.4,[x,y,z]=stem(.29+.17*k);
      b.patch(1,2,(u,t)=>{
        const [X,Y,Z]=radial(angle,t*(.091-.009*k),y+.069*t,x,z);
        return radial(angle+1.52,(u-.5)*(.004+.019*sin(3.11*t)),Y,X,Z);
      },k===4?0xbdb783:0x777750,.12,(_,t)=>.33+.11*k+.33*t);
    }
  }
  return b.geometry(true);
}

// Bare boughs. Larches carry short drooping sprays in whorls, birches
// fork high into a pale asymmetric crown.
export function tree(birch:boolean,variant=birch?2:1){
  const b=new Form(),wood=birch?0xd4cbbb:0x513727;
  const span=.79+.21*variant;
  const trunk=(t:number):P=>[.24*sin(5*t)*t,7.6*t-.24,.27*t*t];
  b.tube(trunk,t=>.157*(1-.943*t),wood,7,12);
  const count=birch?9:22;
  for(let j=0;j<count;j++){
    const a=2.4*j,start=(birch?.34:.19)+j*(birch?.52:.79)/count;
    const [x,y,z]=trunk(start);
    const len=(birch?2.06:2.23)*(1-start**2)*span;
    const arm=(t:number):P=>radial(a+.12*sin(5*t),len*t,
      y+(birch?2.72*(1-start)*t+1.06*t*t:.67*t-.44*sin(t*3)),x,z);
    b.tube(arm,t=>(birch?.079:.048)*(1-.93*t),birch?0xb7afa0:wood,4,4);
    for(const side of [-1,1])for(let k=0;k<(birch?4:2);k++){
      const [X,Y,Z]=arm(.32+.17*k);
      b.tube(t=>radial(a+side*(.67+.23*sin(j*3+k))+t*.18,t*len*(.54+.13*sin(j+k)),Y+(birch?t*(.92+.59*sin(j*2+k))+.23*sin(3*t):-.42*t),X,Z),
        t=>.022*(1-t*.97),0x483531,3,2);
    }
  }
  return b.geometry(true);
}

// A broken plate and a smaller flake wedged into its lee. Offset the
// crown and vary the cut of the two faces. The dark foot is buried.
export function spall(){
  const positions:number[]=[],tone:number[]=[];
  function face(a:P,b:P,c:P,u:number,v:number,w:number){
    positions.push(...a,...b,...c);tone.push(u,v,w);
  }
  function plate(points:P[],centre:P,t:number){
    const base=points.map(([x,,z]):P=>[x,-.16,z]);
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length,a=points[i],b=points[j];
      face(base[i],a,base[j],.12,t,.12);
      face(base[j],a,b,.12,t,t);
      face(b,a,centre,t,t,1.12*t);
    }
  }
  plate([[-.28,.008,-.12],[-.05,.12,-.17],[.26,.065,-.105],[.19,.033,.11],
    [.11,.055,.13],[-.07,.081,.13],[-.16,.049,.085]],[-.083,.144,-.056],.88);
  plate([[-.42,.009,.21],[-.26,.082,.035],[0,.024,0],[-.04,.031,.29],
    [-.27,.088,.245]],[-.228,.098,.152],.73);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('tone',new T.Float32BufferAttribute(tone,1));
  g.computeVertexNormals();
  return g;
}
