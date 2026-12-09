// Очередь «Проверка» в бестиарии: что Денису проверить в игре после очередной пачки правок.
// Порядок = порядок листания кнопкой «Дальше». После отзыва — убрать проверенное, добавить новую пачку.
export const CHECK_QUEUE: [key: string, what: string][] = [
  ['combo:1', 'Гнев небес: разряд сначала белый, потом желтоватый и гаснет за 3 шага; качается вокруг точки удара (±15°), а не вокруг своей середины.'],
  ['combo:52', 'Астрапе: после звезды — тонкое растущее кольцо (≈0.75 с), расширяется и тает. Раньше кольца не было.'],
  ['combo:4', 'Поток Теры: новые голубые кадры луча; каждые 0.58 с луч гаснет и вспыхивает в новую случайную сторону — это и есть «мигание» в оригинале.'],
  ['combo:38', 'Энергетическая насыщенность: луч светло-жёлтый (свои кадры), толще (~1.3 против 0.75), в начале вспышка толщины.'],
  ['combo:3', 'Световая стрельба: сгустки зелёные (кадры Incinerate21), размер по оригиналу.'],
  ['combo:5', 'Военный климат: камень MeteorD (свои кадры), взрыв Explosion25 по 0.04 с.'],
  ['combo:35', 'Великое столкновение: взрыв теперь есть — Explosion93, крупный (~290 px). Хитбокс тоже стал больше (так в оригинале).'],
  ['combo:41', 'Пламенный шторм: взрыв — фонтан-извержение вверх (Explosion97).'],
  ['combo:11', 'Огненное дыхание: потоки больше не дёргаются — ровно 5 лучей через 72° (в оригинале разброса нет).'],
  ['combo:21', 'Доменная печь: свои кадры лужи (MeteorLand5), смена по 0.15 с.'],
  ['combo:56', 'Эра Солнца: «солнце» — свой светящийся шар (MeteorLand6), кадры по 0.06 с, на 3 с оранжевая подсветка всего экрана. «Лужи уменьшаются» в коде нет — размер только растёт.'],
  ['combo:23', 'Потоп: порядок кадров волны как в оригинале (01-02-03, потом 02-02-03 по кругу) — меньше дёргается.'],
];

/** «Как в оригинале»: кадры из файлов игры-оригинала, крутятся с таймингом из её кода (dt, с). Это не запись боя — только сами картинки. */
export type OrigAnim = { t: string; fr: string[]; dt: number; tint?: string };
const s = (dir: string, pre: string, n: number, from = 1) =>
  Array.from({ length: n }, (_, i) => `vfx/${dir}/orig/${pre}_${String(i + from).padStart(2, '0')}.webp`);
const l = (dir: string, names: string[]) => names.map((n) => `vfx/${dir}/orig/${n}.webp`);

export const CHECK_ORIG: Record<string, OrigAnim[]> = {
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
  'combo:3': [{ t: 'сгусток Incinerate21 (зелёный)', fr: s('ebolt', 'Incinerate21', 3), dt: 0.06 }],
  'combo:5': [
    { t: 'камень MeteorD', fr: l('meteor', ['MeteorD1', 'MeteorD2', 'MeteorD3']), dt: 0.04 },
    { t: 'взрыв Explosion25', fr: s('meteor', 'Explosion25', 11), dt: 0.04 },
  ],
  'combo:35': [{ t: 'взрыв Explosion93', fr: s('meteor', 'Explosion93', 12), dt: 0.06 }],
  'combo:41': [{ t: 'извержение Explosion97', fr: s('meteor', 'Explosion97', 13), dt: 0.04 }],
  'combo:11': [{ t: 'облако Испепеления (в слиянии — оранжевое, 5 потоков через 72°)', fr: s('incinerate', 'Incinerate1', 10), dt: 0.05, tint: 'sepia(1) saturate(4) hue-rotate(-15deg)' }],
  'combo:21': [{ t: 'лужа MeteorLand5', fr: l('lava', ['MeteorLand5A', 'MeteorLand5B', 'MeteorLand5C']), dt: 0.15 }],
  'combo:56': [{ t: '«солнце» MeteorLand6', fr: l('lava', ['MeteorLand6A', 'MeteorLand6B', 'MeteorLand6C']), dt: 0.06 }],
  'combo:23': [{ t: 'волна Incinerate29 (01-02-03, потом 02-02-03)', fr: l('tsunami', ['Incinerate29_01', 'Incinerate29_02', 'Incinerate29_03', 'Incinerate29_02', 'Incinerate29_02', 'Incinerate29_03']), dt: 0.08 }],
};
