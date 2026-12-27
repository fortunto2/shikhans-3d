import {at,places,type Point,type Routes} from './story.ts';
import type {Action} from './people/pose.ts';
import type {Effect} from './fight.ts';

export type Prop='kindling'|'cord'|'bell'|'tool'|'cloth'|'look'|'flint'|'bucket';
export interface Step {
  point:Point;
  prop:Prop;
  title:[string,string];
  cue:Effect;
  action:Action;
  duration:number;
}
export function onTrail(route:number[][],t:number){
  const [x,z]=route[Math.round((route.length-1)*t)];
  return {x:x/2-97.5,z:z/2-35};
}
// Intermediate actions take place inside the current beat. The authoritative
// branch decision and clock still belong to the Rust simulation.
export function errands(id:string,routes:Routes,parley?:string){
  const steps:Step[]=[];
  function add(point:Point,prop:Prop,ru:string,en:string,cue:Effect='pick',action:Action='kneel',duration=1.26){
    steps.push({point,prop,title:[ru,en],cue,action,duration});
  }
  switch(id){
    case 'up':
      add(onTrail(routes.east.xz2,.67),'look','Переведи дух. Посмотри на долину','Catch your breath and look back at the valley','wind','stand',1.9);
      add(places.relay,'kindling','Оставь сухие ветки у перегиба','Lay dry branches at the shoulder','wood');
      break;
    case 'brand':
      add(at('store',3,-4),'kindling','Собери сухой хворост','Gather dry kindling','wood');
      add(at('store',-4,5),'cord','Стяни вязанку верёвкой','Tie the bundle','make','carry');
      add(at('summit',12,2),'flint','Высеки искру в трут','Strike a spark into tinder','make');
      break;
    case 'family':
      add(at('gate',-14,-5),'bell','Покажи ремень и спрячь колокольчик в рукав','Show the strap and tuck the bell back into your sleeve','bell','hands');
      break;
    case 'down':
      if(parley==='heard')add(at('gate',-17,4),'look','Подожди Арслана','Wave Arslan on','wind','wave');
      else add(at('gate',-5,-13),'look','Проверь, свободен ли лаз','Check the side passage','wind','stand');
      break;
    case 'listen':
      add(at('gate',-8,7),'look','Встань под защитой навеса. Слушай','Listen under the awning','wind','stand',2);
      break;
    case 'splinter':
      add(at('gate',-2,-5),'tool','Найди отпавший край створки','Look for the broken edge of the gate','wood');
      break;
    case 'unwind':
      add(at('gate',32,1),'cloth','Остановись и распусти узел на рукаве','Stop and loosen the knot on your sleeve','wind','hands',2);
      break;
    case 'behind':
      add(at('gate',45,2),'look','Подожди Арслана на тропе','Wait for Arslan on the path','bell','wave');
      break;
    case 'firstSpark':
      add(at('store',11,-6),'bucket','Зачерпни из кадки','Dip the ladle in the tub','water');
      break;
    case 'wedge':
      add(at('store',5,-3),'tool','Подбери топор у клети','Fetch an axe by the store','wood');
      add(at('gate',-14,2),'kindling','Вытеши клин из полена','Shape a wedge from a log','make','chop',1.8);
      break;
    case 'loop':
      add(at('gate',14,-2),'bell','Сними колокольчик с ремня','Take the bell off the strap','bell','hands');
      break;
  }
  return steps;
}
