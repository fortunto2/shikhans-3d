import { EN } from '../text.ts';
import { flag } from './flag.ts';
import type { Peer } from './wire.ts';

// Indices assigned by Valley.join, in the order used by room/net.js.
export const names=(EN ?
  'Golden eagle|Saiga|Marmot|Roe deer|Eagle owl|Otter|Moose|Lynx|Beaver|Squirrel|Falcon|Swan|Crane|Heron|Fox|Badger|Marten|Ermine|Hare|Hedgehog|Wolf|Bear|Deer|Kite|Hawk|Peregrine|Swift|Swallow|Titmouse|Bullfinch|Goldfinch|Nightingale|Skylark|Kingfisher|Oriole|Hoopoe|Starling|Bee-eater|Quail|Capercaillie' :
  'Беркут|Сайгак|Сурок|Косуля|Филин|Выдра|Лось|Рысь|Бобр|Белка|Сокол|Лебедь|Журавль|Цапля|Лисица|Барсук|Куница|Горностай|Заяц|Ёж|Волк|Медведь|Олень|Коршун|Ястреб|Сапсан|Стриж|Ласточка|Синица|Снегирь|Щегол|Соловей|Жаворонок|Зимородок|Иволга|Удод|Скворец|Щурка|Перепел|Глухарь').split('|');

/** How one is called on every screen: his flag, then the name he chose or the animal he was given. */
export const called=(p:Peer)=>[flag(p.land??''),p.title || names[p.name]].filter(Boolean).join(' ');
