import type {Camp} from './camp.ts';
import type {Lang} from './story.ts';
import {friends,recommend,allowed,suggestion,type Suggestion,type Friend,type Brief} from './council.ts';

export function situation(c:Camp,speaker:Friend,lang:Lang,question:Brief['question']):Brief{
  const n=c.ghosts.filter(g=>!g.fade).length;
  const crew=c.crew[speaker];
  const fuel=c.buildings.filter(b=>b.kind==='hearth').map(b=>b.fuel);
  const other=friends.filter(k=>k!==speaker&&c.crew[k].energy>0);
  return {speaker,lang,question,phase:c.night?'night':c.next<68?'dusk':'day',
    fire:!fuel.length?'missing':!Math.max(...fuel)?'cold':Math.max(...fuel)<76?'low':'good',
    hunger:c.food<.34,berries:c.stock.berry>1||c.stock.meal>0,
    wood:!c.stock.branch?'empty':c.stock.branch<5?'low':'enough',
    spirits:n===0?'none':n===1?'one':'many',staff:!!c.stock.staff,
    duty:crew.order,tired:!crew.energy,watch:other.some(k=>c.crew[k].order==='watch'),
    tender:other.some(k=>c.crew[k].order==='fire')};
}

export function counsel(b:Brief):Suggestion{
  const f=(ru:string,en:string)=>b.lang==='ru'?ru:en;
  const job=recommend(b);
  if(b.question==='lesson'){
    const line=b.speaker==='ashak'?f('Встреть духа лицом. Без посоха первый взмах его задержит, вторым прогони.','Face the spirit. With empty hands, stun it with the first swing and drive it off with the next.'):
      b.speaker==='aysylu'?f('У огня свари две горсти ягод на одной вязанке. Похлёбка и согреет, и насытит.','Cook two handfuls of berries with one bundle of sticks by a fire. Stew warms you as well as feeding you.'):
      f('Изгородь задержит духа. За ней поставь шест с бубенцом. Он отзовётся раз за ночь.','A fence slows a spirit. Put a bell post behind it. It will ring once each night.');
    return {job,line};
  }
  if(b.question==='danger'){
    const line=b.spirits!=='none'?(b.spirits==='many'?f('Духов несколько. Не отступай далеко от очага.','Several spirits are near. Stay within reach of the hearth.'):f('Слышишь шелест? Если дух коснётся углей, почти целая вязанка пропадёт.','Hear that rustle? If a spirit touches the coals we lose almost a bundle of wood.')):
      b.fire==='missing'?f('Без очага рассвет не засчитают. Собери три вязанки хвороста и два кремня.','We need a hearth by dawn. Gather three bundles of kindling and two pieces of flint.'):
      b.fire==='cold'||b.fire==='low'?f('Угли остывают. Подложи хворост. Пока огонь не горит, духи идут за тобой.','The coals are cooling. Feed the fire. Without a flame, spirits come for you.'):
      b.hunger?f('С голоду и у огня замёрзнешь. Пора поесть.','Even a fire may not save you if you starve. Have a bite.'):
      f('Пока тихо. Береги силы до темноты, а к рассвету оставь огонь хоть в одном очаге.','Quiet for now. Rest before night and keep at least one fire lit at dawn.');
    return {job,line};
  }
  const line={
    rest:b.tired?f('Мне бы передохнуть до рассвета. Попроси кого-нибудь ещё.','I need until dawn to recover. Ask another hand.'):
      f('Пока всего хватает. Поберегу силы на ночь.','We have enough for now. I will save my strength.'),
    watch:b.speaker==='ashak'?f('Стану между духом и огнём. Я его задержу, ты ударь вслед.','I will stand between the spirit and the flame. Strike when I slow it.'):
      f('Подежурю у огня. Если придут с двух сторон, одного оставлю тебе.','I can stand watch. If two come at once you will have to take one.'),
    wood:b.fire==='missing'?f('Принесу веток для очага. А ты найди кремень.','I will fetch sticks for the hearth. Find some flint.'):
      f('Поищу сухих веток. Смотри, чтобы угли не остыли, пока меня нет.','I can find dry branches. Keep those embers warm while I am away.'),
    food:b.speaker==='aysylu'?f('Я приметила кусты. Наберу ягод, а у огня из них сварим похлёбку.','I spotted some bushes. I can pick berries for stew by the fire.'):
      f('Поищу ягод. Оставь немного хвороста на похлёбку.','I can gather berries. Leave some kindling for stew.'),
    fire:f('Доверь мне огонь и оставь хворост в сумке. Подложу, когда угли потемнеют.','Leave me the fire and some sticks in our bag. I will add them when the embers dim.')
  }[job];
  return {job,line};
}

export async function consult(b:Brief,signal:AbortSignal):Promise<Suggestion>{
  const res=await fetch('/hold/api/council',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(b),signal,credentials:'omit',redirect:'error'});
  if(!res.ok)throw Error(String(res.status));
  const choice=suggestion.parse(await res.json());
  if(!allowed(b).includes(choice.job))throw Error('Unavailable');
  return choice;
}
