import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import { dropAtCPU } from '../planet.ts';
import { put } from '../menu.ts';
import { face } from './flag.ts';


export function marks(camera:PerspectiveCamera){
  const layer=put(document.body,'div');
  layer.style.cssText='position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:2';
  const v=new Vector3(), labels=new Map<number,HTMLElement>(), seen=new Set<number>();
  const taken:{x:number;y:number}[]=[];
  const arrow=put(layer,'div');
  arrow.style.cssText='position:absolute;color:#ffdfa2;font:22px system-ui;text-shadow:0 1px 5px #23190b';
  arrow.hidden=true;
  let until=0,target=-1;
  let arrowVisible=false;
  return {
    ping(id:number){target=id;until=performance.now()+4000;},
    draw(id:number,name:string,said:string,x:number,y:number,z:number,d:number){
      const eye=camera.position;
      v.set(x,y-dropAtCPU(x,z,eye.x,eye.z),z).applyMatrix4(camera.matrixWorldInverse);
      if(target===id && performance.now()<until){
        const angle=Math.atan2(v.x,-v.z);
        const u=Math.sin(angle), w=-Math.cos(angle);
        const radius=Math.min((innerWidth/2-24)/Math.abs(u),(innerHeight/2-28)/Math.abs(w));
        arrowVisible=true;
        arrow.hidden=false;
        if(!arrow.textContent) arrow.textContent='▲';
        arrow.style.transform='translate(-50%,-50%) rotate('+angle+'rad)';
        arrow.style.left=innerWidth/2+radius*u+'px';
        arrow.style.top=innerHeight/2+radius*w+'px';
      }
      if(v.z>=-.1) return;
      v.applyMatrix4(camera.projectionMatrix);
      if(Math.abs(v.x)>1 || Math.abs(v.y)>1) return;
      const left=(1+v.x)*innerWidth/2, top=(1-v.y)*innerHeight/2;
      const far=d>200;
      if(!far && !said && (d>110 || taken.some(p=>Math.abs(p.x-left)<88 && Math.abs(p.y-top)<24))) return;
      if(!far) taken.push({x:left,y:top});
      let el=labels.get(id);
      if(!el){
        el=put(layer,'div');
        labels.set(id,el);
      }
      seen.add(id);
      const key=[Math.round(left),Math.round(top),far?'':name,said,Math.round(d)].join('/');
      if(el.dataset.mark===key) return;
      el.dataset.mark=key;
      const text=far?'':said?name+'\n'+said:name;
      if(el.textContent!==text) el.textContent=text;
      el.style.cssText='position:absolute;transform:translate(-50%,-100%);left:'+Math.round(left)+'px;top:'+Math.round(top)+'px;'+
        (far?'width:2px;height:96px;background:linear-gradient(transparent,#ffe6a7);box-shadow:0 0 7px #ffde8b':
        'white-space:'+(said?'pre-wrap;overflow-wrap:anywhere;width:max-content;max-width:240px;padding:6px 10px;border-radius:10px;background:var(--panel)':'nowrap')+
        ';text-align:center;color:#fff5dc;text-shadow:0 1px 3px #111,0 0 6px #111;font:600 13px '+face+';opacity:'+(said?1:Math.min(1,(110-d)/80)));
    },
    end(){
      for(const [id,label] of labels) if(!seen.has(id)){label.remove();labels.delete(id);}
      if(!arrowVisible && !arrow.hidden) arrow.hidden=true;
      arrowVisible=false;
      seen.clear(); taken.length=0;
      const folded=document.body.classList.contains('folded');
      if(layer.hidden!==folded) layer.hidden=folded;
    }
  };
}

