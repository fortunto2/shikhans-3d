import * as T from 'three/webgpu';
export type P=[number,number,number];
export const tau=Math.PI*2;
export const {cos,sin}=Math;
export const radial=(a:number,r:number,y:number,x=0,z=0):P=>[x+r*cos(a),y,z+r*sin(a)];

// Parametric patches share seam vertices within a strip. Store pigment
// and the amount of free movement at a vertex on the same geometry.
export class Form {
  private points:number[]=[];
  private rgb:number[]=[];
  private bend:number[]=[];
  private rim:number[]=[];
  private indices:number[]=[];
  patch(n:number,m:number,at:(u:number,v:number)=>P,col:number,flex:number|((p:P)=>number)=0,tone?:(u:number,v:number)=>number,axis?:(v:number)=>P){
    const start=this.points.length/3;
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const u=i/n,v=j/m,p=at(u,v),k=start+(n+1)*j+i;
      this.points.push(...p);
      const centre=axis?axis(v):n===1?at(.5,v):m===1?at(u,.5):p;
      const x=p[0]-centre[0],y=p[1]-centre[1],z=p[2]-centre[2],r=Math.hypot(x,y,z);
      if(r>1e-6 && r<.16)this.rim.push(Math.round(32767*x/r),Math.round(32767*y/r),Math.round(32767*z/r),Math.round(32767*r));
      else this.rim.push(0,0,0,0);
      const l=tone?tone(u,v):1;
      for(const channel of [col>>16,col>>8&255,col&255])this.rgb.push(Math.min(255,Math.round(channel*l)));
      this.rgb.push(255); // WebGPU unorm8x4 needs a four-byte stride.
      this.bend.push(typeof flex==="function"?flex(p):Math.max(0,p[1])*flex);
      if(i && j)this.indices.push(k-n-2,k-1,k,k-n-2,k,k-n-1);
    }
  }
  oval(c:P,r:P,col:number,n:number,m:number,flex=0){
    this.patch(n,m,(u,v)=>{
      const a=u*tau,b=(v-.5)*Math.PI;
      return [c[0]+r[0]*cos(a)*cos(b),c[1]+r[1]*sin(b),c[2]+r[2]*sin(a)*cos(b)];
    },col,flex,(_,v)=>.54+.53*v);
  }
  // Swept, tapered stems, including horizontal ones. Carry the local
  // frame between rings so bends do not twist the cross-section.
  tube(fn:(t:number)=>P,r:(t:number)=>number,col:number,n:number,m:number,flex:number|((p:P)=>number)=0){
    let axis=new T.Vector3(0,0,1);
    const v=new T.Vector3();
    this.patch(n,m,(u,t)=>{
      if(!u){
        const dir=new T.Vector3(...fn(t+.001)).sub(new T.Vector3(...fn(t-.001))).normalize();
        if(Math.abs(dir.dot(axis))>.99)axis.set(1,0,0);
        v.crossVectors(dir,axis).normalize();axis.crossVectors(v,dir).normalize();
      }
      const a=tau*u;
      return new T.Vector3(...fn(t)).addScaledVector(axis,cos(a)*r(t)).addScaledVector(v,sin(a)*r(t)).toArray();
    },col,flex,(_,t)=>.72+.32*t,fn);
  }
  geometry(edges=false){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    g.setAttribute('color',new T.Uint8BufferAttribute(this.rgb,4,true));
    g.setAttribute('bend',new T.Float32BufferAttribute(this.bend,1));
    if(edges)g.setAttribute('rim',new T.Int16BufferAttribute(this.rim,4,true));
    g.setIndex(this.indices);g.computeVertexNormals();g.computeBoundingSphere();
    return g;
  }
}
