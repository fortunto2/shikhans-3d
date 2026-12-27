import * as T from 'three/webgpu';
import { centre, closest } from '../survey.ts';
import { heightAt,kindAt,coverAt } from '../valley.ts';
import type { FlyControls } from '../controls.ts';
import { haste } from '../jump.ts';
import { yearNow } from '../years/index.ts';

// Reveal in order of increasing radius. The three passes share measured
// vertices, so the wire always joins the samples the viewer just saw.
function survey(x:number,z:number) {
  const n=161,mid=(n-1)/2,total=n*n;
  const positions=new Float32Array(total*3), colours=new Float32Array(total*3);
  const order=Array.from({length:total},(_,i)=>i);
  const radius=(i:number)=>(i%n-mid)**2+(Math.floor(i/n)-mid)**2;
  order.sort((a,b)=>radius(a)-radius(b));
  const lines:number[]=[], faces:number[]=[];
  const shade=new T.Color();
  for(const i of order) {
    const j=i%n,k=Math.floor(i/n),u=x+(j-mid)*10,v=z+(k-mid)*10,y=heightAt(u,v);
    positions.set([u,y,v],i*3);
    const rock=kindAt(u,v);
    shade.set(rock===2?0xe3d7bc:rock===1?0xb9a789:coverAt(u,v,0)>4?0x49562b:0x93924c);
    shade.multiplyScalar(.93+.045*Math.sin(u*.19)*Math.sin(v*.14)+.05*Math.cos(u*.029+Math.sin(v*.041)*3)).toArray(colours,3*i);
    if(j===n-1 || k===n-1) continue;
    lines.push(i,i+1,i,i+n);
    faces.push(i,i+n,i+1,i+1,i+n,i+n+1);
  }
  const xyz=new T.BufferAttribute(positions,3);
  const layer=(indices:number[])=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',xyz);
    g.setIndex(indices);
    g.setDrawRange(0,0);
    return g;
  };
  const cloud=new T.Points(layer(order),new T.PointsMaterial({color:0xffedba,size:4,sizeAttenuation:false}));
  const wire=new T.LineSegments(layer(lines),new T.LineBasicMaterial({color:0x433b30}));
  const surface=layer(faces);
  surface.computeVertexNormals();
  const stone=new T.Mesh(surface,new T.MeshLambertMaterial({color:0xbfab91,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
  const paint=layer(faces);
  paint.setAttribute('normal',surface.getAttribute('normal'));
  paint.setAttribute('color',new T.BufferAttribute(colours,3));
  const turf=new T.Mesh(paint,new T.MeshLambertMaterial({vertexColors:true}));
  const group=new T.Group();
  group.add(cloud,wire,stone,turf);
  return {
    group,
    frame(t:number) {
      const reveal=(start:number,duration:number)=>T.MathUtils.smoothstep(t,start,start+duration);
      cloud.geometry.setDrawRange(0,Math.floor(total*reveal(0,2.6)));
      wire.geometry.setDrawRange(0,2*Math.floor(lines.length/2*reveal(1.6,2.7)));
      surface.setDrawRange(0,6*Math.floor(faces.length/6*reveal(3.4,3.2)));
      paint.setDrawRange(0,6*Math.floor(faces.length/6*reveal(6,2.8)));
      cloud.visible=t<4;
      wire.visible=t<6.5;
      group.visible=t<8.8;
    },
    dispose() {
      group.removeFromParent();
      for(const m of [cloud,wire,stone,turf]) { m.geometry.dispose(); m.material.dispose(); }
    },
  };
}

export function buildShow(c:FlyControls,scene:T.Scene) {
  const query=new URLSearchParams(location.search);
  let start=query.get('build')==='1', running:ReturnType<typeof begin>|undefined;
  function begin() {
    c.leap();
    const pos=c.camera.position.clone(), {yaw,pitch}=c;
    const {x,z}=centre(closest(pos.z));
    const top=heightAt(x,z);
    const model=survey(x,z),seat=c.rides?.state;
    const trees=scene.getObjectByName('nanite-impostors')?.parent;
    const hidden=new Set<T.Object3D>();
    scene.add(model.group);
    const then=performance.now(), set=new T.Vector3(NaN);
    return (cancel=false)=>{
      const t=(performance.now()-then)*.001;
      // (a trip through the menu moved him meanwhile: there he stays)
      const gone=c.camera.position.distanceToSquared(set)>900;
      if(cancel || gone || seat!==c.rides?.state || t>=12) {
        model.dispose();
        for(const o of hidden) o.visible=true;
        if(!gone && seat===c.rides?.state) {
          c.settle();
          c.camera.position.copy(pos);
          c.yaw=yaw; c.pitch=pitch; c.leap();
        }
        return false;
      }
      // Village cells can arrive during the orbit as direct scene
      // children. Keep the sky and lights, restore the wood last.
      if(t<8.8) {
        for(const o of scene.children) {
          if(o===model.group || !o.visible || 'isSkyMesh' in o) continue;
          if(o instanceof T.Group || o instanceof T.Mesh || o instanceof T.Line) {
            o.visible=false;
            hidden.add(o);
          }
        }
      } else {
        for(const o of hidden) {
          if(o===trees && t<9.65) continue;
          o.visible=true;
          hidden.delete(o);
        }
      }
      model.frame(t);
      const a=-1.72+t*.094,d=1100-29*t,h=530-t*28;
      c.camera.position.set(x+d*Math.sin(a),top+h,z+d*Math.cos(a));
      set.copy(c.camera.position);
      c.yaw=a; c.pitch=-Math.atan2(h+98,d);
      return true;
    };
  }
  window.addEventListener('hill-build',()=>{
    if(running) { running(true); running=undefined; }
    else start=!start;
  });
  function frame() {
    if(start && document.body.classList.contains('is-ready')) { start=false; if(!haste.on && yearNow>0) running=begin(); }
    if(!running) return false;
    if(!running()) running=undefined;
    return true;
  }
  return {frame, cancel() { running?.(true); running=undefined; start=false; }};
}
