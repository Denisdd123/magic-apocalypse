// Очередь «Проверка» в бестиарии: что Денису проверить в игре после очередной пачки правок.
// Порядок = порядок листания кнопкой «Дальше». После отзыва — убрать проверенное, добавить новую пачку.
// 2026-12-16: 30 «Призменная лихорадка» закрыта (Денис: всё хорошо). Пачка 1 ультимейтов (ULTIMATES.md «В»).
export const CHECK_QUEUE: [key: string, what: string][] = [
  ['ult:5', 'Граунд Зеро — УСКОРЕНО падение в 1,25 раза (твоё решение): было 1,75 с, стало 1,4 с. Высота, кадры метеора, тень, взрывы, урон и длина шлейфа — как были. Так лучше?'],
  ['ult:10', 'Тьма — ИСПРАВЛЕНЫ ПОПАДАНИЯ (вид не трогал): раньше сфера била вспышкой раз в 0,33 с (так в оригинале) и враг проскакивал её между вспышками. Теперь касание проверяется каждый кадр, каждого врага одна сфера бьёт не чаще раза в 0,33 с. Хитбокс = видимой сфере (квадрат 2,35 × размер против ~2,47 картинки). Внутри кольца у самого мага (ближе ~1 ед.) сфер нет — так по коду, элитки, прилипшие к магу, могут не получать урон. Проходят ли сферы ещё сквозь врагов?'],
  ['ult:14', 'Омега — БЕЗ МИГАНИЯ (твоё решение): шар больше не пропадает между кадрами, растёт плавно, вокруг красное свечение, которое разгорается к взрыву. Спрайт, цвет, время жизни 2,2–3,0 с, взрыв и урон — как были. Так лучше?'],
  ['ult:16', 'Квантовый лазер — края лучей сглажены (было ступеньками: картинки рисовались без сглаживания). Ширина, цвет, вращение — как приняли. Края гладкие и не размыты?'],
];
/** «Как в оригинале»: кадры из файлов игры-оригинала, крутятся с таймингом из её кода (dt, с). Это не запись боя — только сами картинки. */
export type OrigAnim = { t: string; fr: string[]; dt: number; tint?: string };
const s = (dir: string, pre: string, n: number, from = 1) =>
  Array.from({ length: n }, (_, i) => `vfx/${dir}/orig/${pre}_${String(i + from).padStart(2, '0')}.webp`);
const l = (dir: string, names: string[]) => names.map((n) => `vfx/${dir}/orig/${n}.webp`);

export const CHECK_ORIG: Record<string, OrigAnim[]> = {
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
