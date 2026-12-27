// The campfires of the valley: place and the direction one looks across the fire.
import { hill,HILLS,type HillKey } from '../hill.ts';

function site(key:HillKey,u:number,v:number,degrees:number){
  return {x:u+HILLS[key].at[0]-hill.at[0],z:v+HILLS[key].at[1]-hill.at[1],yaw:degrees*Math.PI/180};
}
export const sites=[
  site('toratau',-85,-18,113),site('shakhtau',-15,380,1),site('toratau',-2455,-145,92),
  site('yuraktau',-1064,-116,-107),site('toratau',1450,1140,55),site('shakhtau',455,-134,106),
];
