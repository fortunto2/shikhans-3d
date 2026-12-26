// Every word on the page, Russian and English (?lang=en, or a browser that has no Russian).
import { HILL_KEY } from './hill.ts';

const q = new URLSearchParams(location.search).get('lang');
export const EN = q ? q === 'en' : !navigator.languages.some((l) => /^(ru|ba|tt|uk|be|kk)/.test(l));
const RU_TEXT = {
  people:'Люди', valley:'В долине: ', seen:'Вас видят как ', here:' рядом. ', join:'. Нажмите на имя, чтобы встать в пяти метрах лицом к лицу.',
  offline:'Вы вне сети', wave:'Помахать · G', waving:'Вы машете рукой', onFoot:'Помахать можно пешком', sit:'Сесть у костра · C', up:'Встать · C',
  fires:'Сесть у другого костра', alone:'Гулять без других', together:'Снова видеть других',
  camps:['Вершина Торатау','Озеро','Излучина Белой','Подножие Юрактау','Опушка','Край карьера'],
  title: { toratau: 'Лес у Торатау', shakhtau: 'Шахтау', kushtau: 'Куштау', yuraktau: 'Юрактау' },
  about: 'По обмерам и снимкам, до 1,6 миллиона деревьев и трава из отдельных травинок. Пробная страница на новом движке.',
  hills: { toratau: 'Торатау', shakhtau: 'Шахтау', kushtau: 'Куштау', yuraktau: 'Юрактау' },
  guidance: {
    bike: 'Вперёд: крутить педали, назад: тормоз. Влево и вправо: руль.',
    horse: 'Вперёд: шаг, пробел: рысь, Shift: галоп. Щелчок: выстрел из лука.',
    glider: 'Влево и вправо: крен, вперёд: быстрее, Ctrl: снижаться. Где сядете, там и пойдёте пешком.',
    sup: 'Вперёд: грести, влево и вправо: поворот. Отпустите всё, и понесёт течением.',
    ufo: 'Пробел и Ctrl: выше и ниже. Вперёд и назад: ход, Shift: быстрее.',
  },
  guidanceTouch: {
    bike: 'Слева: педали, руль и тормоз.',
    horse: 'Слева: шаг и поворот. Справа «вверх»: рысь, «Бег»: галоп. Касание: выстрел из лука.',
    glider: 'Слева: крен и скорость. Справа «вниз»: снижаться. Где сядете, там и пойдёте пешком.',
    sup: 'Слева: грести и поворачивать. Отпустите, и понесёт течением.',
    ufo: 'Слева: ход. Справа: выше, ниже и быстрее.',
  },
  modes: { bike: 'Велосипед', horse: 'Лошадь', glider: 'Дельтаплан', sup: 'Доска', ufo: 'НЛО' },
  back: '← Вся долина', places: 'Места', walk: 'Идти', fly: 'Лететь', sound: 'Звуки', theme: 'Музыка', stats: 'Цифры', full: 'Во весь экран',
  tip: 'Щёлкните по картинке, чтобы смотреть мышью. WASD или стрелки: идти, Shift: быстрее, пробел дважды: взлететь.', tipTouch: 'Слева идти: нажмите стрелку или тяните. Пальцем по картинке смотреть. Справа вверх, вниз, бег, бинокль.',
  touch: { move: 'Идти', up: 'Вверх', down: 'Вниз', run: 'Бег', zoom: 'Бинокль' },
  noGpu: 'В этом браузере нет WebGPU, а без него столько деревьев не нарисовать. Подойдут свежий Chrome или Edge, а на iPhone Safari с iOS 26. Обычная страница долины работает везде.',
  anew: 'Вырастить заново', note: 'Форма горы и лес по обмерам и снимкам. Уступы, трещины, ракушки, породы и ветви деревьев придуманы: их выращивает зерно, сейчас №', credits: 'Чем сделано', code: 'Код на GitHub',
  hour: 'Час', hourNote: 'Небо середины июля: рассвет около 5:20, закат около 21:20.', slow: 'Тормозит?', slowTip: 'Лес сам снижает чёткость, пока не пойдёт плавно: подождите секунд двадцать. Всё равно рывками? Нажмите «Вся долина»: там есть лёгкая картинка.',
  settings: 'Настройки', menu: 'Меню', hide: 'Спрятать меню', world: 'Мир из зерна', day: 'Пустить день', pause: 'Пауза', control: 'Управление', sources: 'Откуда данные',
  hours: { night: 'Ночь', dawn: 'Рассвет', noon: 'Полдень', gold: 'Золотой час', sunset: 'Закат', dusk: 'Сумерки' },
  picture: 'Картинка', auto: 'Авто', finer: 'Красивее', faster: 'Быстрее', sharpness: 'Чёткость', now: 'Сейчас: чёткость', fps: 'кадров в секунду',
  edges: 'Края', softer: 'Мягче', usual: 'Обычно', crisper: 'Резче', grass: 'Трава', less: 'Реже', denser: 'Гуще', shown: 'Показывать', more: 'Ещё',
  switches: { shadows: 'Тени', rays: 'Лучи солнца', clouds: 'Облака', wind: 'Ветер' },
  keys: 'Клавиши: 1–7 способ, M звук, H спрятать меню, N цифры, Esc закрыть окошко.',
  data: 'Рельеф Copernicus GLO-30. Торатау снят с собственного дрона (212 кадров, погрешность около 0,4 м), Куштау уточнён по снимку (около 1,3 м). Цвет земли: contains modified Copernicus Sentinel data 2023, мелкий рисунок условный. Высота деревьев Meta и WRI, деревья стоят там, где лес на снимках, породы и ветви условные. Вода ESA WorldCover 2021. Дороги и озёра © участники OpenStreetMap. Трава, цветы, уступы, трещины и камни выращены из зерна.',
  failed: 'Не получилось запустить. Обычная страница долины работает везде.', stopped: 'Остановилось', km: 'км', m: 'м',
  stages: ['Рельеф, небо и солнце', 'Выращиваем деревья', 'Сажаем лес по снимкам', 'Готовим видеокарту', 'Готово'],
  spots: { meadow: 'Луг с видом на гору', foot: 'У подножия', ribs: 'Скальные рёбра', top: 'Вершина', edge: 'Опушка', wood: 'В лесу', river: 'Река Белая', air: 'С высоты', shore: 'Берег Белой', slope: 'Белые склоны', lake: 'Озеро в карьере', pit: 'Над карьером', field: 'Луг' },
};
const EN_TEXT: typeof RU_TEXT = {
  people:'People', valley:'In the valley: ', seen:'They see you as ', here:' is here. ', join:'. Tap a name to meet face to face, five metres apart.',
  offline:'You are offline', wave:'Wave · G', waving:'You wave', onFoot:'Walk to wave', sit:'Sit by a fire · C', up:'Stand up · C',
  fires:'Choose a fire', alone:'Be here alone', together:'See others again',
  camps:['Toratau summit','Lake','Belaya bend','Foot of Yuraktau','Woodland edge','Quarry rim'],
  title: { toratau: 'The forest at Toratau', shakhtau: 'Shakhtau', kushtau: 'Kushtau', yuraktau: 'Yuraktau' },
  about: 'From surveys and pictures, up to 1.6 million trees and grass made of single blades. A test page on a new engine.',
  hills: { toratau: 'Toratau', shakhtau: 'Shakhtau', kushtau: 'Kushtau', yuraktau: 'Yuraktau' },
  guidance: {
    bike: 'Forward: pedal, back: brake. Left and right: steer.',
    horse: 'Forward: walk, Space: trot, Shift: gallop. Click: loose an arrow.',
    glider: 'Left and right: bank, forward: faster, Ctrl: descend. Where you land you walk on.',
    sup: 'Forward: paddle, left and right: turn. Let go and the current carries you.',
    ufo: 'Space and Ctrl: higher and lower. Forward and back: move, Shift: faster.',
  },
  guidanceTouch: {
    bike: 'Left: pedal, steer and brake.',
    horse: 'Left: walk and turn. Right, up: trot, Run: gallop. Tap: loose an arrow.',
    glider: 'Left: bank and speed. Right, down: descend. Where you land you walk on.',
    sup: 'Left: paddle and turn. Let go and the current carries you.',
    ufo: 'Left: move. Right: higher, lower and faster.',
  },
  modes: { bike: 'Bicycle', horse: 'Horse', glider: 'Hang glider', sup: 'Board', ufo: 'UFO' },
  back: '← The whole valley', places: 'Places', walk: 'Walk', fly: 'Fly', sound: 'Sounds', theme: 'Music', stats: 'Numbers', full: 'Full screen',
  tip: 'Click the picture to look with the mouse. WASD or arrows: walk, Shift: faster, Space twice: take off.', tipTouch: 'Left: press an arrow or drag to walk. Drag the picture to look. Right: up, down, run, binoculars.',
  touch: { move: 'Walk', up: 'Up', down: 'Down', run: 'Run', zoom: 'Binoculars' },
  noGpu: 'This browser has no WebGPU, and this many trees need it. A recent Chrome or Edge will do, and on iPhone Safari with iOS 26. The ordinary valley page works everywhere.',
  anew: 'Grow it anew', note: 'The hill and the woods follow surveys and pictures. Ledges, cracks, shells, the kinds of trees and their branches are invented: they grow from a seed, now no.', credits: 'Made with', code: 'Code on GitHub',
  hour: 'Hour', hourNote: 'A mid-July sky: sunrise about 5:20, sunset about 21:20.', slow: 'Is it slow?', slowTip: 'The forest lowers its sharpness by itself until it runs smoothly: give it twenty seconds. Still jerky? Press The whole valley: it has a lighter picture.',
  settings: 'Settings', menu: 'Menu', hide: 'Hide the menu', world: 'World from seed', day: 'Run the day', pause: 'Pause', control: 'Controls', sources: 'Where the data come from',
  hours: { night: 'Night', dawn: 'Dawn', noon: 'Noon', gold: 'Golden hour', sunset: 'Sunset', dusk: 'Dusk' },
  picture: 'Picture', auto: 'Auto', finer: 'Finer', faster: 'Faster', sharpness: 'Sharpness', now: 'Now: sharpness', fps: 'pictures a second',
  edges: 'Edges', softer: 'Softer', usual: 'Usual', crisper: 'Crisper', grass: 'Grass', less: 'Thinner', denser: 'Denser', shown: 'Show', more: 'More',
  switches: { shadows: 'Shadows', rays: 'Sun rays', clouds: 'Clouds', wind: 'Wind' },
  keys: 'Keys: 1–7 way to move, M sound, H hide the menu, N numbers, Esc close a panel.',
  data: 'Relief Copernicus GLO-30. Toratau is surveyed with our own drone (212 pictures, error about 0.4 m), Kushtau refined from a picture (about 1.3 m). Colour of the land: contains modified Copernicus Sentinel data 2023, its fine pattern is invented. Tree heights Meta and WRI; trees stand where the pictures show woods, their kinds and branches are invented. Water ESA WorldCover 2021. Roads and lakes © OpenStreetMap contributors. Grass, flowers, ledges, cracks and stones grow from the seed.',
  failed: 'It did not start. The ordinary valley page works everywhere.', stopped: 'Stopped', km: 'km', m: 'm',
  stages: ['Relief, sky and sun', 'Growing the trees', 'Planting the woods from the pictures', 'Preparing the graphics card', 'Ready'],
  spots: { meadow: 'Meadow facing the hill', foot: 'At the foot', ribs: 'Rock ribs', top: 'The top', edge: 'Edge of the wood', wood: 'In the wood', river: 'The Belaya river', air: 'From above', shore: 'Bank of the Belaya', slope: 'White slopes', lake: 'The quarry lake', pit: 'Over the quarry', field: 'Meadow' },
};
export const T = EN ? EN_TEXT : RU_TEXT;
/** What the loading screen says at `p` (0..1). */
export const stage = (p: number): string => T.stages[p >= 1 ? 4 : p > 0.75 ? 3 : p > 0.45 ? 2 : p > 0.08 ? 1 : 0];

document.documentElement.lang = EN ? 'en' : 'ru';
const title = T.title[HILL_KEY];
document.title = title;
for (const [sel, text] of [['[data-title]', title], ['[data-about]', T.about], ['[data-home]', T.back], ['[data-loading-status]', T.stages[0]]] as const)
  for (const el of document.querySelectorAll(sel)) el.textContent = text;
if (EN) for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-home]')) a.href = '/fly/?lang=en';
