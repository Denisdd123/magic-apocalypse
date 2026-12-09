// Очередь «Проверка» в бестиарии: что Денису проверить в игре после очередной пачки правок.
// Порядок = порядок листания кнопкой «Дальше». После отзыва — убрать проверенное, добавить новую пачку.
export const CHECK_QUEUE: [key: string, what: string][] = [
  ['combo:1', 'Гнев небес: разряд сначала белый, потом желтоватый и гаснет за 3 шага; качается вокруг точки удара (±15°), а не вокруг своей середины.'],
  ['combo:52', 'Астрапе: после звезды — тонкое растущее кольцо (≈0.75 с), расширяется и тает. Раньше кольца не было.'],
  ['combo:4', 'Поток Теры: по коду оригинала (ArcaneRayE_Animation) один луч живёт 6 циклов по 0.58 с, но в конце каждого цикла прыгает в случайную новую сторону и берёт новый кадр; внутри цикла кадр не меняется — гаснет только яркость. Поэтому выглядит как много коротких лучей по ~0.5 с. Если в оригинале молния внутри шевелится — скажи, проверю ещё раз.'],
  ['combo:38', 'Энергетическая насыщенность: луч светло-жёлтый (свои кадры), толще (~1.3 против 0.75), в начале вспышка толщины.'],
  ['combo:5', 'Военный климат: камень MeteorD (свои кадры), взрыв Explosion25 по 0.04 с.'],
  ['combo:11', 'Огненное дыхание: потоки больше не дёргаются — ровно 5 лучей через 72° (в оригинале разброса нет).'],
  ['combo:56', 'Эра Солнца: солнца стартуют с толчка 1.5 (было почти с места), тормозят как в оригинале, размер у каждого свой (×0.9–1.1). Расти по мере отдаления в коде оригинала не должны (только с Серой); «уменьшаются» — это проявление и угасание. Направления — по коду (±5° разброс). Лужи появляются после подсветки экрана.'],
  ['combo:24', 'Снежное цветение: картинки взрыва были обрезаны и пережаты — теперь полный холст без потерь (резче). Цвет, размер, тайминг уже были по коду.'],
  ['combo:37', 'Эффект Мейснера: размер по формуле оригинала (меньше: ×0.88 при обычной области вместо ×1.1), цвет белый (был зелёный), смешивание обычное (было «светящееся»).'],
  ['art:201', 'Копьё Лонгина: красная молния + красная вспышка + расходящееся кольцо-волна; урон теперь есть (зоны удара как в оригинале: 2.5 и 5.8). С синергией Гадхэнд по коду оригинала — один удар ×7.5, крупнее, тёмно-красная подложка (раньше у нас было ×3).'],
  ['combo:42', 'Фейерверк: пуля была верной; взрыв — размер +0.25, кадры 2–6 ярче, 7–11 цветные (были белые), урон только на кадрах 1–6 с растущей зоной.'],
  ['combo:54', 'Бластер: обычная пуля — свои кадры (Incinerate3), сразу полного размера, без дымка; луч каждой 6-й пули едет вперёд, тайминг по коду. Мягкость луча — так и в оригинале (картинка растянута по высоте).'],
  ['combo:43', 'Магическое копьё: духи — тонкие бело-голубые «копья» (были пурпурные точки), в 1.28 раза крупнее и дальше от мага; после выстрела дух исчезает на 0.5 с.'],
  ['combo:32', 'Гиперион: порядок кадров солнца A→B→C, орбита чуть шире (2.6). Размер солнца по коду и был таким — если всё ещё мелко, скажи.'],
  ['combo:45', 'Генерация магнитного поля: спутники примерно в 3 раза крупнее (по коду 0.71 вместо 0.25), орбита шире (2.9); зона урона тоже выросла (так в оригинале).'],
  ['combo:62', 'Соул Блейд: клинок развёрнут остриём наружу (был наоборот), шире; след за клинком теперь виден; кадры сглажены — меньше «мыла».'],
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
