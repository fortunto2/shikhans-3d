import * as T from 'three/webgpu';
import {places} from '../story.ts';
import type {World} from '../world.ts';

// The two rendering paths must see the same world through the same lens.
export function fieldView(w:World,deep:number,middle:number,range:number,origin=new T.Vector3(),look=new T.Vector3()){
    const goal=places.gate,{camera,h}=w;
    const center=goal.x+middle;
    const wide=range===2;
    const x=wide?center:goal.x+(range===0?10:Math.min(25,middle));
    // Keep both wings above the order bar on short landscape screens.
    const compact=camera.aspect>1&&typeof innerHeight==='number'&&innerHeight<560;
    const height=range===0?3.85:range===1?10.4:Math.max(17,deep*(compact?1.13:.98));
    const retreat=range===0?7.65:range===1?17:Math.max(19,deep*.73);
    const ratio=Math.max(1,Math.min(2.4,1/camera.aspect));
    const eyeX=Math.max(goal.x+1,x-retreat);
    const floor=h(x,goal.z);
    origin.set(eyeX,Math.max(h(eyeX,goal.z)+height*ratio,floor+height*ratio),goal.z);
    const shift=compact?(wide?.185*deep:range===1?2.25:.95):wide&&camera.aspect>1?.09*deep:0;
    look.set(x-shift,floor+.75,goal.z);
    w.aim(origin,look,wide?68:62);
}
