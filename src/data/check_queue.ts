// Очередь «Проверка» в бестиарии: что Денису проверить в игре после очередной пачки правок.
// Порядок = порядок листания кнопкой «Дальше». После отзыва — убрать проверенное, добавить новую пачку.
export const CHECK_QUEUE: [key: string, what: string][] = [
  ['combo:2', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:7', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:9', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:10', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:11', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:12', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:13', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:14', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:15', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:16', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:17', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:19', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:21', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:22', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:24', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:29', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:30', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:32', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:35', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:38', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:40', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:47', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:49', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:51', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:52', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:53', 'Сверхновая: звезда снова из родных кадров оригинала 128 px (апскейл ×6 убран — давал мыло и квадраты). Размер по коду (растёт до 2.8×1.28). Если на пике всё ещё некрасиво — так растягивается и в оригинале; тогда перерисуем звезду сами (как идею для 41).'],
  ['combo:54', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:55', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:59', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
  ['combo:61', 'Обзор всех слияний: глянуть вид эффекта — красиво ли, ничего ли не пропущено. Плохое — пометка ✎.'],
];

/** «Как в оригинале»: кадры из файлов игры-оригинала, крутятся с таймингом из её кода (dt, с). Это не запись боя — только сами картинки. */
export type OrigAnim = { t: string; fr: string[]; dt: number; tint?: string };
const s = (dir: string, pre: string, n: number, from = 1) =>
  Array.from({ length: n }, (_, i) => `vfx/${dir}/orig/${pre}_${String(i + from).padStart(2, '0')}.webp`);
const l = (dir: string, names: string[]) => names.map((n) => `vfx/${dir}/orig/${n}.webp`);

export const CHECK_ORIG: Record<string, OrigAnim[]> = {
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
