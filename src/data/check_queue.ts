// Очередь «Проверка» в бестиарии: что Денису проверить в игре после очередной пачки правок.
// Порядок = порядок листания кнопкой «Дальше». После отзыва — убрать проверенное, добавить новую пачку.
// 2026-12-16: 30 «Призменная лихорадка» закрыта (Денис: всё хорошо). Пачка 1 ультимейтов (ULTIMATES.md «В»).
// 2026-12-17: проверка №2 закрыта — ульты 5, 10, 14, 16, зоны (пол, погода, выбор), торговец: Денис «всё отлично». Очередь пуста.
// 2026-12-17: пачка 2а ультимейтов (1, 17, 2, 6, 19, 23, 29). 2026-12-18 отчёт №3: 1, 29 приняты; 17, 19 = оригинал (закрыты); 2, 6 исправлены; 23 — эстафета (Тип Б). Отзыв 2: 6 принята. Отзыв 3: 2 принята, 23 — «черепица» рядов.
// 2026-12-18: пачка 2а закрыта целиком (1, 17, 2, 6, 19, 23, 29 — Денис «всё супер»). Очередь пуста.
// 2026-12-20: пачка 2б после отчёта (REPORT_ULT4.md): 45, 44, 33 закрыты; 32, 56, 57 доработаны; 40 — ответ.
// 2026-12-20: отчёт №5 (REPORT_ULT4.md, 2-й отзыв): 32, 56, 40, 3, 57 закрыты; 7 (плавное затемнение) и 55 (огонь ближе) доработаны.
// 2026-12-20, отзыв 3–4: 7, 55, 38, 37, 43 закрыты.
// 2026-12-21: часть «Д» (полоска маны, подсказки A/B, книга ульт) — Денис: «всё супер». Очередь пуста.
// 2026-12-21: зоны — смена зон 12–14 (Play_AreaChange), сложность зоны 14, лучшее время в лобби.
// 2026-12-21 отзыв: зоны 2, 12, 13, 14 приняты (смена карт «хорошо»); анимация подбора обелиска — «ужасная», переделать первой.
// 2026-12-21 отзыв по пачке эффектов: руны, Древо, зелье 65, обелиск/имя зоны, ульты 5, 16, 34 — приняты. На доделку: Терра стыки, 51 след, 14 подложка, 24 яркость (NEXT.md).
// 2026-12-22: доделки пачки — Терра стыки (webp без потерь), 51 след, 14 подложка+масштаб, плавный свет, 24 тусклее, текст рун. Ульта 16: 4–7 лучей уже 1:1.
// 2026-12-22 отзыв: зелье/плавный свет, ульты 51, 14, 24 — приняты. Терра — стык всё ещё виден (bugs/land14_seams3).
// 2026-12-22 вторая пачка: размер заклинаний, обмен обелиска, мета (Развитие/Пробуждение), снаряд 70, хвосты вида, мобы 35–40, эффект зоны в лобби.
// 2026-12-22 отзыв 2: мобы 35–40, взрыв 70, размер/Космос — приняты. Терра — рисунок на стыке не сходится; ult:5 — метеоры перевёрнуты; обелиск — эмодзи вместо наших значков.
// 2026-12-22 пачка 3: стыки Терры (×0.978), обелиск-значки, ульта 5, взрывы артефактов, Графиня/Энергия ядра/Лонгин, сопротивление стану/заморозке, Пробуждение, зоны 6/14 (плата, +10, стартовые артефакты), хитбоксы 38/3/23, кратер H.
// 2026-12-22 отзыв 3: Терра, зона 14 (обелиск, плата, смена карт), ульта 5, Железная дева/Графиня, сопротивление, 38 — приняты.
// Взрыв камикадзе при касании «не такой» → по коду: обычная смерть моба + красная заливка экрана Unit_HitEffectGround.
// 2026-12-22 отзыв 4: камикадзе (mob:12) принят; вспышка удара — Денис видит «квадрат», не весь экран (bugs/hit_ground_square1).
// 2026-12-22: Найтмэр закрыт по коду (Денис: проверит в игре сам, если попадётся). Очередь пуста.
// 2026-12-22 пачка мелочей механики (помощник, сверено по коду): слияние 4, Наставник, сопротивление, время зон 13–14, кадры таймеров.
// 2026-12-22 отзыв 5: слияние 4, сопротивление, время зон 13–14 — приняты. Очередь пуста.
// 2026-12-22 последняя пачка фундамента: хвосты вида 17–22 (помощник) + Арканист (Тип Б).
// 2026-12-22 отзыв 6: Колокол (по коду), ульта 55, Электрический удар, Арканист — приняты; ульта 55 второй взрыв SV01 = 2 по коду (решение Дениса).
// 2026-12-22 отзыв 7: силуэт 26/60 и строка руны — приняты. Очередь пуста, фундамент 3.0 закрыт.
// 2026-12-22 антидебаг, пачка 1 (docs/orig/BUGHUNT.md): 12 заметных пунктов из 36.
export const CHECK_QUEUE: [key: string, what: string][] = [
  ['mob:31', 'Рывок: моб бежит по прямой мимо тебя, а не липнет следом. Так же 8, 18, 19 и 39.'],
  ['mob:44', 'Босс стоит на месте и только стреляет.'],
  ['spell:7', 'Со свойством «несколько ударов» (416) молния бьёт от 1 до 3 раз, раньше всегда 2–3.'],
  ['spell:16', 'Пули одного залпа летят в разных врагов: когда ближний убит, следующая идёт к новому ближайшему.'],
  ['combo:45', 'Урон был завышен в 7 раз — теперь по коду. Не слишком ли слабо?'],
  ['combo:62', 'Урон был завышен в 5 раз — теперь по коду. Не слишком ли слабо?'],
  ['combo:53', 'Выстрелов стало меньше (−75 %), раньше по ошибке было больше.'],
  ['art:50', 'Десперадо: 8 секунд отката, потом 8 секунд действия, и так по кругу. Раньше работало постоянно.'],
  ['art:70', 'Клевер: крит на каждый 5-й удар по ОДНОМУ врагу. Видно на толстых мобах.'],
  ['art:80', 'Лунный кристалл: после заморозки враг навсегда чуть медленнее (−10 %).'],
  ['art:88', 'Мутировавший ген: −15 % здоровья теперь у боссов, а не у Трупера.'],
  ['area:2:0', 'Обычный забег: сферы подбираются ближе, чем раньше (как в оригинале). Удобно ли? Проклятая руна пропадает через 40 с.'],
];
/** «Как в оригинале»: кадры из файлов игры-оригинала, крутятся с таймингом из её кода (dt, с). Это не запись боя — только сами картинки. */
export type OrigAnim = { t: string; fr: string[]; dt: number; tint?: string };
const s = (dir: string, pre: string, n: number, from = 1) =>
  Array.from({ length: n }, (_, i) => `vfx/${dir}/orig/${pre}_${String(i + from).padStart(2, '0')}.webp`);
const l = (dir: string, names: string[]) => names.map((n) => `vfx/${dir}/orig/${n}.webp`);

export const CHECK_ORIG: Record<string, OrigAnim[]> = {
  // ультимейты пачки 2б
  'ult:7': [{ t: 'росчерк Incinerate20 (в игре красный (1, 0,25, 0,25), с 4-го кадра (1, 0,05, 0,05))', fr: s('flash', 'Incinerate20', 10), dt: 0.033 }],
  'ult:43': [{ t: 'дух UnitSpirit20 A→B→C', fr: ['UnitSpirit20MotionA', 'UnitSpirit20MotionB', 'UnitSpirit20MotionC'].map((n) => `vfx/spirit/orig/${n}.webp`), dt: 0.2 }, { t: 'копьё Incinerate20 (голубеет)', fr: s('bolt', 'Incinerate20', 10), dt: 0.05 }],
  'ult:37': [{ t: 'четверть волны ElectricZone6 A→B→C (в игре зелёно-бирюзовая)', fr: l('ezone', ['ElectricZone6A', 'ElectricZone6B', 'ElectricZone6C']), dt: 0.083 }],
  'ult:38': [{ t: 'луч Incinerate47_06..08 + кружок 47_00..02 (держится), хвост 47_09..12', fr: s('ray', 'Incinerate47', 7, 6), dt: 0.067 }],
  'ult:3': [{ t: 'сгусток Incinerate46', fr: l('ebolt', ['Incinerate46_01', 'Incinerate46_02', 'Incinerate46_03']), dt: 0.1 }],
  'ult:32': [
    { t: 'солнце UnitSpirit17 B→C→A (крутится −3,65° за кадр)', fr: l('satellite', ['UnitSpirit17MotionB', 'UnitSpirit17MotionC', 'UnitSpirit17MotionA']), dt: 0.05 },
    { t: 'ореол UnitSpirit17D (в игре красный, α 0,5)', fr: l('satellite', ['UnitSpirit17MotionD']), dt: 1 },
  ],
  'ult:56': [{ t: 'солнце MeteorLand7 A→B→C', fr: l('lava', ['MeteorLand7A', 'MeteorLand7B', 'MeteorLand7C']), dt: 0.06 }],
  'ult:57': [{ t: 'зона ElectricZone5 A→B→C (в игре бирюзовая)', fr: l('ezone', ['ElectricZone5A', 'ElectricZone5B', 'ElectricZone5C']), dt: 0.075 }],
  // ультимейты пачки 1 (кадры Resources/spritedata оригинала; у 35/10/24/34/51 своих спрайтов нет — кадры слияния)
  'ult:5': [
    { t: 'камень MeteorH', fr: l('meteor', ['MeteorH1', 'MeteorH2', 'MeteorH3']), dt: 0.04 },
    { t: 'взрыв Explosion122', fr: s('meteor', 'Explosion122', 12), dt: 0.04 },
    { t: 'кратер MeteorLand8', fr: l('meteor', ['MeteorLand8']), dt: 1 },
  ],
  'ult:35': [
    { t: 'камень MeteorE (падает вертикально)', fr: l('meteor', ['MeteorE1', 'MeteorE2', 'MeteorE3', 'MeteorE4', 'MeteorE5']), dt: 0.06 },
    { t: 'взрыв Explosion93', fr: s('meteor', 'Explosion93', 12), dt: 0.06 },
  ],
  'ult:10': [{ t: 'вихрь TornadoD (ульта: обычный (1, 0.2, 0.5), сильный (1, 0.05, 0.3))', fr: l('cyclone', ['TornadoD0', 'TornadoD1', 'TornadoD1', 'TornadoD2', 'TornadoD2', 'TornadoD3']), dt: 0.04, tint: 'sepia(1) saturate(5) hue-rotate(-30deg)' }],
  'ult:14': [
    { t: 'шар TornadoI1/I2/I3 (слот 4 пустой — пропадает на 1 тик из 7)', fr: l('cyclone', ['TornadoI1', 'TornadoI1', 'TornadoI2', 'TornadoI2', 'TornadoI3', 'TornadoI3']), dt: 0.033 },
    { t: 'взрыв в конце Explosion83', fr: s('cyclone', 'Explosion83', 12), dt: 0.055 },
  ],
  'ult:16': [{ t: 'луч Incinerate25_04..06 (ульта: цвет бирюзовый, с 7 лучей розовый; толще)', fr: s('ray', 'Incinerate25', 3, 4), dt: 0.05 }],
  'ult:24': [{ t: 'взрыв Explosion87', fr: s('frostnova', 'Explosion87', 8), dt: 0.03 }],
  'ult:34': [{ t: 'разряд Incinerate16', fr: s('eshock', 'Incinerate16', 11), dt: 0.04 }],
  'ult:51': [{ t: 'взрыв Explosion105', fr: s('blizzard', 'Explosion105', 7), dt: 0.04 }],
  // ультимейты пачки 2а (у 1/17 своих спрайтов нет — кадры слияния)
  'ult:2': [
    { t: 'обычный взмах Incinerate40 (оттенок #f7e8ff)', fr: s('spirit', 'Incinerate40', 9), dt: 0.035 },
    { t: 'сильный взмах Incinerate41 (6–12 %, ×5)', fr: s('spirit', 'Incinerate41', 9), dt: 0.035 },
  ],
  'ult:6': [
    { t: 'шар Bullet121', fr: s('fireball', 'Bullet121', 3), dt: 0.05 },
    { t: 'взрыв Explosion121', fr: s('fireball', 'Explosion121', 11), dt: 0.03 },
  ],
  'ult:19': [{ t: 'облако Incinerate26', fr: s('incinerate', 'Incinerate26', 10), dt: 0.05 }],
  'ult:23': [{ t: 'волна Incinerate38', fr: s('tsunami', 'Incinerate38', 3), dt: 0.08 }],
  'ult:29': [
    { t: 'шар Incinerate39', fr: s('ebolt', 'Incinerate39', 4), dt: 0.05 },
    { t: 'взрыв Explosion120 (кадры 1,2,4,6,7)', fr: l('ebolt', ['Explosion120_01', 'Explosion120_02', 'Explosion120_04', 'Explosion120_06', 'Explosion120_07']), dt: 0.03 },
  ],
  'combo:53': [{ t: 'дух UnitSpirit12 (D держится, потом A→B→C по 0.2 с)', fr: l('spirit', ['UnitSpirit12MotionA', 'UnitSpirit12MotionB', 'UnitSpirit12MotionC']), dt: 0.2 }],
  'spell:10': [{ t: '443: Explosion32', fr: s('meteor', 'Explosion32', 14), dt: 0.06 }, { t: '445: Explosion54', fr: s('meteor', 'Explosion54', 15), dt: 0.06 }],
  'combo:1': [
    { t: 'разряд ThunderE (белый → желтоватый)', fr: l('thunder', ['ThunderE0', 'ThunderE1', 'ThunderE2', 'ThunderE3', 'ThunderE4']), dt: 0.05 },
    { t: 'взрыв Explosion21', fr: s('thunder', 'Explosion21', 9), dt: 0.05 },
  ],
  'combo:52': [
    { t: 'звезда Explosion106', fr: s('thunder', 'Explosion106', 10), dt: 0.065 },
    { t: 'разряд ThunderH', fr: l('thunder', ['ThunderH0', 'ThunderH1', 'ThunderH2', 'ThunderH3', 'ThunderH4', 'ThunderH5', 'ThunderH6']), dt: 0.05 },
    { t: 'растущее кольцо (Explosion83_10/11)', fr: l('thunder', ['Explosion83_10', 'Explosion83_11']), dt: 0.3 },
  ],
  'combo:4': [{ t: 'луч Incinerate23', fr: s('ray', 'Incinerate23', 7), dt: 0.05 }],
  'combo:38': [{ t: 'луч Incinerate31 (жёлтый)', fr: s('ray', 'Incinerate31', 12), dt: 0.06 }],
  'combo:5': [
    { t: 'камень MeteorD', fr: l('meteor', ['MeteorD1', 'MeteorD2', 'MeteorD3']), dt: 0.04 },
    { t: 'взрыв Explosion25', fr: s('meteor', 'Explosion25', 11), dt: 0.04 },
  ],
  'combo:11': [{ t: 'облако Испепеления (в слиянии — оранжевое, 5 потоков через 72°)', fr: s('incinerate', 'Incinerate1', 10), dt: 0.05, tint: 'sepia(1) saturate(4) hue-rotate(-15deg)' }],
  'combo:56': [{ t: '«солнце» MeteorLand6', fr: l('lava', ['MeteorLand6A', 'MeteorLand6B', 'MeteorLand6C']), dt: 0.06 }],
  'combo:24': [{ t: 'взрыв Explosion87', fr: s('frostnova', 'Explosion87', 8), dt: 0.03 }],
  'combo:37': [{ t: 'зона ElectricZone3 (белая)', fr: l('ezone', ['ElectricZone3A', 'ElectricZone3B', 'ElectricZone3C']), dt: 0.09 }],
  'art:201': [{ t: 'разряд ThunderH (красный)', fr: ['ThunderH0','ThunderH1','ThunderH2','ThunderH3','ThunderH4','ThunderH5','ThunderH6'].map((n) => `vfx/longinus/${n}.webp`), dt: 0.07, tint: 'sepia(1) saturate(6) hue-rotate(-40deg)' }, { t: 'вспышка Explosion106 (красная)', fr: Array.from({ length: 10 }, (_, i) => `vfx/longinus/Explosion106_${String(i + 1).padStart(2, '0')}.webp`), dt: 0.04, tint: 'sepia(1) saturate(6) hue-rotate(-40deg)' }, { t: 'волна-кольцо Explosion83_10/11', fr: ['vfx/longinus/Explosion83_10.webp', 'vfx/longinus/Explosion83_11.webp'], dt: 0.3, tint: 'sepia(1) saturate(6) hue-rotate(-40deg)' }],
  'combo:42': [{ t: 'пуля-петарда Bullet8', fr: l('bolt', ['Bullet8_01']), dt: 0.03 }, { t: 'взрыв Explosion98', fr: s('bolt', 'Explosion98', 11), dt: 0.039 }],
  'combo:54': [{ t: 'обычная пуля Incinerate3', fr: s('bolt', 'Incinerate3', 4), dt: 0.03 }, { t: 'луч каждой 6-й пули Incinerate20', fr: s('bolt', 'Incinerate20', 10), dt: 0.05 }],
  'combo:43': [{ t: 'дух-копьё UnitSpirit13', fr: l('spirit', ['UnitSpirit13MotionA', 'UnitSpirit13MotionB', 'UnitSpirit13MotionC']), dt: 0.2 }, { t: 'выстрел Incinerate20', fr: s('bolt', 'Incinerate20', 10), dt: 0.042 }],
  'combo:32': [{ t: 'солнце UnitSpirit10', fr: l('satellite', ['UnitSpirit10MotionA', 'UnitSpirit10MotionB', 'UnitSpirit10MotionC']), dt: 0.08 }, { t: 'второе солнце UnitSpirit11', fr: l('satellite', ['UnitSpirit11MotionA', 'UnitSpirit11MotionB', 'UnitSpirit11MotionC']), dt: 0.08 }],
  'combo:45': [{ t: 'спутник UnitSpirit14', fr: l('satellite', ['UnitSpirit14MotionA', 'UnitSpirit14MotionB', 'UnitSpirit14MotionC']), dt: 0.1 }],
  'combo:62': [{ t: 'клинок UnitSpirit18 (оригинал, пиксельный 128 px)', fr: l('satellite', ['UnitSpirit18MotionA', 'UnitSpirit18MotionB', 'UnitSpirit18MotionC']), dt: 0.1 }, { t: 'след Afterimage_Spirit18', fr: l('satellite', ['Afterimage_Spirit18']), dt: 0.12 }],
};
