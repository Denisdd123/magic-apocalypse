import Phaser from 'phaser';
import { DEPTH, unityWait } from '../../../config';
import { SPELL_BY_ID, type Mod } from '../../../data/spells_data';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { aimAngle, Co, OrigBullets, origTargets, PX, TICK, U, type OBullet } from './_orig';

/**
 * Раскладки духов вокруг мага (StartInformation_B, switch по UnitApply_SpiritNum, @0x11d08b0…0x11d7cbc;
 * сняты трассировкой ветвей, ед., y вверх). Индекс = порядок стрельбы (List_Transform_ObjSpirit[1..N]).
 */
const LAYOUT: Record<number, [number, number][]> = {
  1: [[0, 0.55]],
  2: [[-0.38, 0.075], [0.38, 0.075]],
  3: [[-0.38, 0.075], [0.38, 0.075], [0, 0.55]],
  4: [[-0.38, 0.075], [0.38, 0.075], [-0.3, 0.34], [0.3, 0.34]],
  5: [[-0.38, 0.075], [0.38, 0.075], [-0.24, 0.343], [0.24, 0.343], [0, 0.55]],
  6: [[-0.38, 0.075], [0.38, 0.075], [-0.24, 0.343], [0.24, 0.343], [-0.125, 0.55], [0.125, 0.55]],
  7: [[-0.3, -0.19], [0.3, -0.19], [-0.38, 0.075], [0.38, 0.075], [-0.24, 0.343], [0.24, 0.343], [0, 0.55]],
  8: [[-0.3, -0.3], [0.3, -0.3], [-0.4, 0], [0.4, 0], [-0.33, 0.31], [0.33, 0.31], [-0.14, 0.56], [0.14, 0.56]],
  9: [[-0.22, -0.47], [0.22, -0.47], [-0.4, -0.2], [0.4, -0.2], [-0.48, 0.109], [0.48, 0.109], [-0.3, 0.403], [0.3, 0.403], [0, 0.6]],
  10: [[-0.24, -0.47], [0.24, -0.47], [-0.42, -0.2], [0.42, -0.2], [-0.5, 0.109], [0.5, 0.109], [-0.4, 0.42], [0.4, 0.42], [-0.18, 0.65], [0.18, 0.65]],
  11: [[-0.26, -0.48], [0.26, -0.48], [-0.45, -0.215], [0.45, -0.215], [-0.55, 0.09], [0.55, 0.09], [-0.46, 0.4], [0.46, 0.4], [-0.275, 0.633], [0.275, 0.633], [0, 0.75]],
  12: [[-0.275, -0.453], [0.275, -0.453], [-0.46, -0.22], [0.46, -0.22], [-0.55, 0.09], [0.55, 0.09], [-0.46, 0.4], [0.46, 0.4], [-0.275, 0.633], [0.275, 0.633], [0, 0.75], [0, -0.57]],
  13: [[-0.275, -0.453], [0.275, -0.453], [-0.46, -0.22], [0.46, -0.22], [-0.58, 0.05], [0.58, 0.05], [-0.5, 0.36], [0.5, 0.36], [-0.35, 0.62], [0.35, 0.62], [0, -0.57], [-0.138, 0.8], [0.138, 0.8]],
  14: [[-0.138, -0.7], [0.138, -0.7], [-0.35, -0.52], [0.35, -0.52], [-0.5, -0.26], [0.5, -0.26], [-0.59, 0.05], [0.59, 0.05], [-0.5, 0.36], [0.5, 0.36], [-0.35, 0.62], [0.35, 0.62], [-0.138, 0.8], [0.138, 0.8]],
};
/** 2026-12-20: 9–14 перетрассированы по веткам StartInformation_B (сам switch @0x11d08b0, константы y 0.05 = стек [sp+0x54] ← 0x635f14, 0.8 = s12 ← 0x635bbc).
 *  Объектов духов в префабе 14 (Unit_Spirit01..14) — больше 14 не бывает, лишнее число не рисуется. */
const MAX_SPIRITS = 14;
function layout(n: number): [number, number][] { return LAYOUT[Math.max(1, Math.min(MAX_SPIRITS, n))]; }

/** колонки 02 Духа (эффект 271 +20) применяются уже при изучении — у Духа нет проверки «первое изучение» */
const LEARN_BONUS: Mod = { stat: 'dmg', op: 'pct', v: 20, text: 'Урон духов +20%' };

/** Копьё 99 (SpiritBullet99_Animation @0x12878f4): центр и длина коллайдера по кадрам (ед. × 1.35), y = 1.4 */
const SPEAR_C = [-2.9, -2.28, -1.17, 0, 0.3, 0.8, 1.55];
const SPEAR_L = [1, 2.2, 4.5, 6.1, 5.5, 4.5, 3.0];
const SPEAR_TINT = [0xffffff, 0xffffff, 0xe6f2ff, 0xcce6ff, 0xb3d9ff, 0x80ccff, 0x80ccff, 0x80ccff, 0x80ccff, 0x80ccff];
/** пауза кадров копья: BulletSpeed 0.042, кадр 3 — 0.03 */
const SPEAR_W = [0.042, 0.042, 0.03, 0.042, 0.042, 0.042, 0.042, 0.042, 0.042, 0.042];
const SPEAR_END = SPEAR_W.map((_, i) => SPEAR_W.slice(0, i + 1).reduce((a, b) => a + b, 0));
/** Мечи 22 (SpiritBulletE_Animation @0x11892cc): 5 шагов по 0.03 с; центр / длина коллайдера (× 0.12), шаг 5 — OFF */
const SWORD_C = [-0.76, 0, 0, 0.3];
const SWORD_L = [0.5, 2.05, 2.15, 1.5];
/** Сверхновая 107 (SpiritBullet107_Moving @0x1186ab0): коллайдер (x, y) по тикам 0..6, дальше не меняется; центр x 0.4 */
const NOVA_COL: [number, number][] = [[0.4, 0.01], [0.4, 0.01], [0.5, 0.02], [0.5, 0.02], [1, 0.03], [1, 0.03], [1, 0.04]];

/** кадры оригинала (холсты Unity). Духи 64 px сглажены ×4 (smooth_small.py, суффикс _s) → в игре масштаб /4 */
const D = 'vfx/spirit/orig/';
const seq = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `${pre}_${String(i + 1).padStart(2, '0')}`);
const UNIT_SET = { base: 1, missile: 2, familiar: 3, blade: 8, swords: 9, nova: 12, spear: 13 } as const;
const unitFrames = (n: number) => ['A', 'B', 'C', 'D'].map((l) => `sp_u${n}${l}`);
const UNITS = { 1: unitFrames(1), 2: unitFrames(2), 3: unitFrames(3), 8: unitFrames(8), 9: unitFrames(9), 12: unitFrames(12), 13: unitFrames(13) };
/** Магическое копьё 43 (StartInformation_B @0x11de080): спрайты духа — индекс 13 (UnitSpirit13Motion A–D, холсты 64/88 px, без сглаживания), Obj_UnitSpiritMid.localScale = 1.28 (0x6360f4) — и размер духов, и их отступ от мага */
const SPEAR_SCALE = 1.28;
/** ульта 43 (StartInformation_B @0x11de26c…0x11de460, VA): Obj_UnitSpiritMid.localScale = (1.8, 1.55) (0x635a74, 0x636038), Obj_UnitSpiritMid_Plus (дочерний Mid) = (1.5, 1.5) и включён;
 *  духи _Plus[i] включаются вместе с духом i и копируют его localPosition — второе кольцо в 1.5 раза дальше. Спрайты — индекс 20 (UnitSpirit20Motion). */
const U43X = 1.8, U43Y = 1.55, U43P = 1.5;
const U43 = ['sp_u20A', 'sp_u20B', 'sp_u20C'];
/** Тип Б (Денис 2026-12-20): по коду дух ×0.95·(1.8, 1.55) — 2 × 2.7 ед., второе кольцо ×1.5 — «сверхбольшие», тонкая молния 3 px растянута в 2–4 раза и рябит.
 *  Картинку духа берём ×0.58 (≈ 1 ед. в высоту, как маг; кольцо — 1.5 ед.), раскладку колец оставляем по коду. */
const U43_IMG = 0.58;
/** копьё 128 (SpiritBullet128_Animation): пауза кадров — BulletSpeed 0.04, кадры 1 и 3 — 0.03 (через unityWait); цвет кадров 2–5 */
const S128_W = [0.03, 0.04, 0.03, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04].map((w) => unityWait(w));
const S128_END = S128_W.map((_, i) => S128_W.slice(0, i + 1).reduce((a, b) => a + b, 0));
const rgbF = (r: number, g: number, b: number) => (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
const S128_TINT = [rgbF(1, 1, 1), rgbF(0.95, 1, 1), rgbF(0.85, 0.95, 1), rgbF(0.75, 0.9, 1), ...Array(6).fill(rgbF(0.65, 0.85, 1))];
/** Сверхновая 53 (StartInformation_B @0x11dee2c, const 0x6360f4 = 1.28): Obj_UnitSpiritMid.localScale = (1.28, 1.28, 1); спрайты духа — индекс 12 (@0x11dee58: массив +0x570, элемент [12], cmp #0xc), UnitSpirit12Motion A–D, холст 128 px */
const NOVA_SCALE = 1.28;
/**
 * кадры духа 12: родные 128 px (звезда — ступенчатая маска, свечение — решётка 128 px) + «гладкий» ×4 (512 px, research/tools/smooth_nova_spirit2.py:
 * сглаженная кромка звезды, свечение — аналитический радиальный профиль); у оригинала при росте до 2.8·1.28 растяжение 4–6×, у нас ступеньки были бы квадратами.
 * Пока на экране ≤ NOVA_HI_FROM пикселей холста на пиксель исходника (звезда маленькая) — родной кадр (LINEAR), дальше — ×4 (минификация ≤ 2×, без мерцания лучей).
 */
const NOVA_HI = 4, NOVA_HI_FROM = 2;
const SHOT = 'sp_inc5', SHOT_FAM = 'sp_inc10';
const BLADE = seq('sp_inc18', 8);
/** Парящие мечи 2 (BulletAttack case 0x16 @0x11350a4: SpriteList_Incinerate01..08[22]) — Incinerate22_01..08, розовые; та же геометрия, что у Incinerate18 */
const SWORDS = seq('sp_inc22', 8);
/** кадры копья Incinerate20_01..10 — те же файлы, что у луча Бластера */
const SPEAR = seq('sp_inc20', 10);
/** Сверхновая 53: SpriteList_Explosion01…09[107] = Explosion107_01..09 (512 px, PPU 100) */
const NOVA = seq('sp_nova', 9);
const SM19 = seq('sp_smoke19', 4), SM31 = seq('sp_smoke31', 4), SM43 = seq('sp_smoke43', 4);
/** Сверхновая 107: Sprite_Bullet01 = SpriteList_Incinerate00[35] (BulletAttack @0x1135xxx: list +0x2c0, элемент +0x138 = [35]) — Incinerate35_00, 156×62 px, pivot (0.237, 0.5) */
const NOVA_SHOT = 'sp_inc35';
const NOVA_SHOT_PIVOT: [number, number] = [0.23708935, 1 - 0.50051045];
/** дымок снаряда 107: Apply_BulletSmokeID = 5 → BulletSmoke5_01..03 (полоски; pivot каждого кадра свой), цвет (1, 1, 1) */
const SM5 = seq('sp_smoke5', 3);
const SM5_PIVOT: [number, number][] = [[0.16023408, 1 - 0.50124055], [-0.1762373, 1 - 0.49954122], [-0.7421597, 1 - 0.4680934]];
/** Мечи 22: 5 шагов взмаха → кадры клинка 1, 2, 3, 4 и 8 (коллайдер шагов 1–4 совпадает с кадрами 1–4 клинка, шаг 5 — OFF = кадр 8) */
const SWORD_FR = [0, 1, 2, 3, 7];
/**
 * Ульта 2 «Аура Блейд» (ID 122, SpiritBulletF_Animation, decomp C_Battle_AllyBullet.c:15767): списки SpriteList_Incinerate01..09,
 * обычный взмах — [40] (крит Духа ≥ 100 — [42]), сильный — [41] ([43]); 9 кадров по 0.035 с, коллайдер × 0.25 по высоте:
 * кадр 1 — 0.5 (центр −0.76), 2 — 2.05, 3 — 2.15, 4 — 1.5 (0.3), 5 — 1.0 (0.55), 6–9 — OFF.
 */
const U122 = ([40, 41, 42, 43] as const).map((k) => seq(`sp_inc${k}`, 9));
const U122_L = [0.5, 2.05, 2.15, 1.5, 1.0], U122_C = [-0.76, 0, 0, 0.3, 0.55];
/** пауза кадра D «выстрел» (SpiritMotionFirstDelay 0xC70): база 0.2 (не найдено — как было), Ракета 0.18, Клинок 0.5, Фамильяр 0.1 */
const FIRST_DELAY = { base: 0.2, missile: 0.18, blade: 0.5, familiar: 0.1 };

/** список загрузки для GameScene.preload: [ключ, путь] */
export const SPIRIT_LOAD: [string, string][] = [
  ...([1, 2, 3, 8] as const).flatMap((n) => ['A', 'B', 'C', 'D'].map((l): [string, string] => [`sp_u${n}${l}`, `${D}UnitSpirit${n}Motion${l}_s.webp`])),
  ...['A', 'B', 'C', 'D'].map((l): [string, string] => [`sp_u13${l}`, `${D}UnitSpirit13Motion${l}.webp`]),
  // ульта 43: UnitSpirit20Motion A–C (256 px); MotionD в игре нет (Resources.Load → null)
  ...['A', 'B', 'C'].map((l): [string, string] => [`sp_u20${l}`, `${D}UnitSpirit20Motion${l}.webp`]),
  // дух Сверхновой (звезда + свечение): родные 128 px + гладкий ×4 (суффикс h)
  ...['A', 'B', 'C', 'D'].flatMap((l): [string, string][] => [[`sp_u12${l}`, `${D}UnitSpirit12Motion${l}.webp`], [`sp_u12${l}h`, `${D}UnitSpirit12Motion${l}_s4.webp`]]),
  ['sp_inc5', `${D}Incinerate5_00.webp`],
  ['sp_inc10', `${D}Incinerate10_00.webp`],
  ...NOVA.map((k, i): [string, string] => [k, `${D}Explosion107_0${i + 1}.webp`]),
  [NOVA_SHOT, `${D}Incinerate35_00.webp`],
  ...SM5.map((k, i): [string, string] => [k, `${D}BulletSmoke5_0${i + 1}.webp`]),
  ...seq('Incinerate18', 8).map((k, i): [string, string] => [BLADE[i], `${D}${k}.webp`]),
  ...seq('Incinerate22', 8).map((k, i): [string, string] => [SWORDS[i], `${D}${k}.webp`]),
  ...([40, 41, 42, 43] as const).flatMap((n, j) => seq(`Incinerate${n}`, 9).map((k, i): [string, string] => [U122[j][i], `${D}${k}.webp`])),
  ...['A', 'B', 'C', 'D'].map((l): [string, string] => [`sp_u9${l}`, `${D}UnitSpirit9Motion${l}_s.webp`]),
  ...seq('Incinerate20', 10).map((k, i): [string, string] => [SPEAR[i], `vfx/bolt/orig/${k}.webp`]),
  ...([19, 31, 43] as const).flatMap((n) => seq(`BulletSmoke${n}`, 4).map((k, i): [string, string] => [`sp_smoke${n}_0${i + 1}`, `${D}${k}.webp`])),
];

interface Unit { img: Phaser.GameObjects.Image; ox: number; oy: number; shotT: number }

/**
 * #3 Дух (Spirit) — 1:1 по коду оригинала (docs/orig/spells/spirit.md):
 * духи стоят «венком» у мага (раскладка из кода), стреляют ПО ОЧЕРЕДИ одним циклом Play_Spirit_Attack:
 * цель заново на каждый выстрел (d = (|dx|+|dy|)·приоритет ≤ 23 ед.; нет цели — ждать 0.1 с),
 * после каждого духа пауза DSpeed = 0.135·15/(N+14), после круга — max(0.9·КД − DSpeed, 0.05).
 * Снаряд (кейс 19): 0.36 с, 14 ед/с, пробой 999, первый шаг 0.36 ед. назад.
 * Свойства: 380 Заколдованная ракета (ровный поток, кейс 31), 381 Магический клинок (взмах на цели, кейс 56),
 * 382 Фамильяр (один дух, 15·N выстрелов во все стороны, кейс 43).
 * Слияния (партия 6, StartInformation_B @0x11d96e4 / @0x11de0bc / @0x11ded40):
 * 2 Парящие мечи — снаряд 22 (взмахи с прыжками), урон ×⌊(1−КД)·6.65+3⌋, взмахов ⌊(1−КД)·6.65+1⌋, дальность 17;
 * 43 Магическое копьё — снаряд 99 (луч Incinerate20 на 4.6 ед. впереди, 10 кадров по 0.042 с), обычный ритм духов, дальность 20;
 * 53 Сверхновая — Play_SuperNova_Attack: ⌊15·N·0.25⌋ лучей 107 ровным кругом, затем пауза КД (×2 — мод слияния).
 */
class Spirit extends DataSpell {
  private bullets = new OrigBullets();
  private units: Unit[] = [];
  /** ульта 43: духи второго кольца (List_ObjSpirit_Plus) */
  private plus: Phaser.GameObjects.Image[] = [];
  private co: Co | null = null;
  private famCo: Co | null = null;
  private famNova = false;
  /**
   * Сверхновая 53: единственный дух (List_Transform_ObjSpirit[1]) и есть вспышка. Play_SuperNova_Effect (@01182b5c) на старте залпа
   * SetParent(Field_Battle) БЕЗ worldPositionStays-флага (одноаргументный вызов = true) — дух остаётся в мире там, где стоял, пока маг уходит;
   * scale (1.85, 1.75), кадры Explosion107; на шаге 20 (t = 0.63 с; Fast — на шаге 9, 0.30 с) возврат в Obj_UnitSpiritMid, localPosition (0, 0.6),
   * scale 1, затем Play_SuperNova_Motion. Лучи 107 вылетают из мирового положения духа (Bullet_Create(..., Transform_ObjPGUnit = дух [1])).
   */
  private dim: Phaser.GameObjects.Rectangle | null = null;
  private nv = { t: 1e9, fast: false, x: 0, y: 0, det: false, back: false };

  mods(): Mod[] {
    const m = super.mods();
    if (this.level >= 1 && !m.includes(LEARN_BONUS)) m.unshift(LEARN_BONUS);
    return m;
  }

  // ———————— числа (StartInformation_B @0x11c82f4, ограничения @0x11cbaa8) ————————
  /** UnitApply_SpiritNum: +1 за уровень (Фамильяр «+15 за духа» — это выстрелы, не духи) */
  private get num(): number {
    let n = this.data.base.count ?? 1;
    for (const l of this.data.levels) if (l.level <= this.level) for (const m of l.mods) if (m.stat === 'count' && m.op === 'add') n += m.v;
    // StartInformation_B (@0x11c8260 / @0x11c8730): ⌊(база + Σ+N) × (100 + Σ%U)% × clamp((100 − Σ%D)%)⌋ — % от ВСЕГО числа, вниз
    return Math.max(1, Math.floor((n + W.stats.sc(this.def.id)) * Math.max(0, 1 + this.pctOf('count') / 100) + 1e-6));
  }
  private get unitSet(): 1 | 2 | 3 | 8 | 9 | 12 | 13 { return this.familiar && this.hasCombo(53) ? UNIT_SET.nova : this.familiar ? UNIT_SET.familiar : this.blade && this.hasCombo(2) ? UNIT_SET.swords : this.blade ? UNIT_SET.blade : this.spearMode ? UNIT_SET.spear : this.missile ? UNIT_SET.missile : 1 as 1 | 2 | 3 | 8 | 9 | 12 | 13; }
  /** слияние 43 (Копьё) действует вместе с Заколдованной ракетой 380 */
  /** слияние 53 действует вместе с Фамильяром 382 */
  private get novaMode() { return this.familiar && this.hasCombo(53); }
  private get spearMode() { return this.missile && this.hasCombo(43); }
  private get familiar() { return this.hasProp(382); }
  private get missile() { return this.hasProp(380); }
  private get blade() { return this.hasProp(381); }
  /** дальность выбора цели: 23, Клинок 17, Копьё 20 */
  private get range() { return this.hasCombo(43) ? 20 : this.blade ? 17 : 23; }
  /** размер снаряда: (100 + U + MSizeU)% */
  private get bSize() { return Math.max(0.01, Math.round(100 + this.pctOf('size') + W.stats.size * 100) / 100); }
  /** скорость (×0.1): 18 */
  private get mSpeed() { return Math.max(0.0001, 18 * Math.max(0, 1 + this.pctOf('speed') / 100)); }
  /** [DSpeed, пауза после круга] */
  private get rhythm(): [number, number] {
    const N = this.num;
    let D = Math.max(0.01, 0.135 * 15 / (N + 14));
    // ×5 Фамильяра в данных (мод cd mul 5) — в коде он после ограничений, поэтому снимаем его тут и умножаем ниже
    const P0 = (this.cdOrig(0.9) / (this.familiar ? 5 : 1)) * this.cdGlobal;
    let P = Math.max(P0 - D, 0.05);
    // Копьё (43): «стандартные КД и интервал стрельбы духов возвращаются»
    if (this.missile && !this.hasCombo(43)) { D = Math.max(0.02, (P + D) / (N * 0.388 + 3.88)); P = 0; }
    if (this.familiar) { D *= 0.168; P *= 5; }
    return [D, P];
  }
  private get shotDmg() { return this.dmg; }
  /** UnitApply_SpiritPSpeed для формул слияния 2: КД духов до вычета DSpeed (множитель от бега k = 1) */
  private get pSpeed() { return (this.cdOrig(0.9) / (this.familiar ? 5 : 1)) * this.cdGlobal; }
  /** Парящие мечи: ⌊(1 − k·PSpeed)·6.65 + 3⌋ (6.65 = const 0x635c0c; k = 1 без MoveSpeedMCooltimeRatio) */
  private get swordMul() { return Math.floor((1 - this.pSpeed) * 6.65 + 3); }
  /** SpiritAttackPlus = ⌊(1 − k·PSpeed)·6.65 + 1⌋ — число взмахов (Round(SpecialVar01)) */
  private get swordSwings() { return Math.max(1, Math.floor((1 - this.pSpeed) * 6.65 + 1)); }

  // ———————— жизненный цикл ————————
  onChange() {
    super.onChange();
    if (this.proxy) return;                      // Фокусник: только снаряды, духов на поле нет
    if (this.off) { this.destroy(); return; }   // слияние 22: Obj_UnitSpiritMid.SetActive(false)
    const N = this.num, L = layout(N);
    const need = this.familiar ? 1 : Math.min(MAX_SPIRITS, N);
    while (this.units.length < need) {
      this.units.push({
        img: W.scene.add.image(0, 0, UNITS[1][0]).setDepth(DEPTH.projectile),
        ox: 0, oy: 0, shotT: 9,
      });
    }
    while (this.units.length > need) { const u = this.units.pop()!; u.img.destroy(); }
    // Unit_Spirit: scale 0.95 (спрайт 64 px, видимая часть ~22×28); Фамильяр — набор 3 (крупнее кадр D)
    this.units.forEach((u, i) => {
      // Фамильяр (IsFamiliar_P, StartInformation_B @0x11d0554): Spirit01 = (0, 0.55) над магом при любом числе духов — отзыв Дениса 2026-12-20 («слева, а не сверху»)
      const [x, y] = this.familiar ? [0, 0.55] : L[i];
      const k = this.spearMode ? SPEAR_SCALE : this.novaMode ? NOVA_SCALE : 1;   // Obj_UnitSpiritMid.localScale (1.28 у Копья и Сверхновой): положения тоже растягиваются
      u.ox = x * U * k; u.oy = -y * U * k;
      if (this.u43) { u.ox = x * U * U43X; u.oy = -y * U * U43Y; }
      // духи 64 px сглажены ×4 (масштаб /4); у Копья (набор 13) текстура родная — без сглаживания
      u.img.setScale(this.spearMode ? PX * 0.95 * SPEAR_SCALE : this.novaMode ? PX * 0.95 * NOVA_SCALE : (PX * 0.95) / 4);   // цвет спрайтов (1, 1, 1)
      if (this.u43) u.img.setScale(PX * U43_IMG);
    });
    // ульта 43: второе кольцо духов (дочерний Mid_Plus ×1.5)
    while (this.plus.length < (this.u43 ? this.units.length : 0)) this.plus.push(W.scene.add.image(0, 0, U43[0]).setDepth(DEPTH.projectile));
    while (this.plus.length > (this.u43 ? this.units.length : 0)) this.plus.pop()!.destroy();
    for (const p of this.plus) p.setScale(PX * U43_IMG * U43P);
    if (this.u43) for (const k of U43) W.scene.textures.get(k)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    if (!this.co) this.co = new Co(this.attackLoop());
    if (this.novaMode) {
      // zoom ≠ 1 → Phaser pixelArt → NEAREST у всех текстур; кадры Сверхновой растут >1× на экране — включаем билинейный фильтр только им
      for (const k of [...NOVA, NOVA_SHOT, ...SM5, ...unitFrames(12), ...unitFrames(12).map((x) => x + 'h')]) W.scene.textures.get(k)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    if (this.familiar && (!this.famCo || this.famNova !== this.hasCombo(53))) {
      this.famNova = this.hasCombo(53);
      this.famCo = new Co(this.famNova ? this.novaLoop() : this.familiarLoop());
    }
  }

  destroy() {
    this.bullets.destroy();
    this.dim?.destroy(); this.dim = null;
    for (const u of this.units) u.img.destroy();
    for (const p of this.plus) p.destroy();
    this.units = []; this.plus = []; this.co = null; this.famCo = null;
  }

  update(dt: number) {
    if (this.proxy) { this.bullets.update(dt); return; }
    if (!this.co) this.onChange();
    if (this.familiar) this.famCo?.update(dt); else this.co!.update(dt);
    const P = W.player;
    if (this.novaMode) { this.novaVisual(dt); this.bullets.update(dt); return; }
    this.nv.t = 1e9; this.nv.det = false; this.nv.back = false;
    for (const u of this.units) {
      // духи — дочерние объекты мага: стоят на месте относительно него, лёгкое покачивание кадров A–C (0.2 с)
      const x = P.x + u.ox, y = P.y + u.oy;
      u.img.setPosition(x, y).setVisible(true);
      u.shotT += dt;
      // кадр D (выстрел) держится SpiritMotionFirstDelay, затем Play_SpiritNN_Motion: A → B → C по 0.2 с (дальше по кругу)
      const fr = UNITS[this.unitSet];
      const dly = this.familiar ? FIRST_DELAY.familiar : this.hasCombo(43) ? 0.5 /* SpiritMotionFirstDelay ветки 10043 */ : this.blade ? FIRST_DELAY.blade : this.missile ? FIRST_DELAY.missile : FIRST_DELAY.base;
      const key = u.shotT < dly ? fr[3] : fr[Math.floor((u.shotT - dly) / 0.2) % 3];
      if (u.img.texture.key !== key) u.img.setTexture(key);
    }
    if (this.u43) {
      // фильтр — когда текстура точно загружена (lazyTex может выгружать; разовый флаг в onChange не срабатывал — урок 16)
      for (const k of U43) { const t = W.scene.textures.exists(k) ? W.scene.textures.get(k) : null; if (t && t.source[0].scaleMode !== Phaser.Textures.FilterMode.LINEAR) t.setFilter(Phaser.Textures.FilterMode.LINEAR); }
      // ульта 43: Play_SpiritNN_Motion A → B → C по 0.2 с после SpiritMotionFirstDelay; кадр D пуст (в оригинале дух на это время исчезал бы) — держим A (Тип Б)
      this.units.forEach((u, i) => {
        const p = this.plus[i];
        const key = u.shotT < 0.5 ? U43[0] : U43[Math.floor((u.shotT - 0.5) / 0.2) % 3];
        if (u.img.texture.key !== key) u.img.setTexture(key);
        if (p) { p.setPosition(P.x + u.ox * U43P, P.y + u.oy * U43P).setVisible(true); if (p.texture.key !== key) p.setTexture(key); }
      });
    }
    this.bullets.update(dt);
  }

  private pos(i: number) { const u = this.units[i], P = W.player; return { x: P.x + u.ox, y: P.y + u.oy }; }

  // ———————— корутины ————————
  /** Play_Spirit_Attack: духи по очереди, цель заново на каждый выстрел */
  private *attackLoop(): Generator<number, void, unknown> {
    if (this.u43) { yield* this.ult43Loop(); return; }
    for (;;) {
      if (this.familiar) { yield 0.1; continue; }
      const N = Math.min(this.num, this.units.length);
      for (let s = 0; s < N; s++) {
        let T = origTargets(W.player.x, W.player.y, this.range);
        while (!T) {
          yield 0.1; // нет цели — ждать и пробовать того же духа
          T = origTargets(W.player.x, W.player.y, this.range);
        }
        if (s >= this.units.length) break;
        this.fire(s, T[0].x, T[0].y);
        yield this.rhythm[0];
      }
      yield this.rhythm[1] * this.fifth();
    }
  }

  private get u43() { return this.spearMode && this.ult(43); }

  /**
   * Play_Ultimate43 (@0x1189ec0, levelup.md:898): цель — ближайшая (манхэттен × приоритет) в ShootingRange 20, иначе wait 0.1;
   * угол = маг → цель; для i = 1…14: копьё 128 от духа i и от духа _Plus i (неактивные духи стоят в центре — у мага), после каждой 2-й пары wait DSpeed;
   * затем wait SpiritPSpeed ×0.5 (StartInformation_B) с синергией. Урон ×4. FirePowerUpRatio у нас 0 — без нарастания.
   */
  private *ult43Loop(): Generator<number, void, unknown> {
    for (;;) {
      const P = W.player;
      let T = origTargets(P.x, P.y, this.range);
      while (!T) { yield 0.1; T = origTargets(W.player.x, W.player.y, this.range); }
      const ang = Math.atan2(T[0].y - W.player.y, T[0].x - W.player.x);
      for (let i = 0; i < 14; i++) {
        const Q = W.player, u = this.units[i];
        const o = u ? { x: Q.x + u.ox, y: Q.y + u.oy } : { x: Q.x, y: Q.y };
        const op = u ? { x: Q.x + u.ox * U43P, y: Q.y + u.oy * U43P } : { x: Q.x, y: Q.y };
        if (u) u.shotT = 0;
        this.spear128(o.x, o.y, ang); this.spear128(op.x, op.y, ang);
        if (i % 2 === 1) yield this.rhythm[0];
      }
      yield this.rhythm[1] * 0.5 * this.fifth();
    }
  }

  /**
   * Копьё 128 (BulletAttack case 0x80, C_Battle_AllyBullet): угол = SpecialVar01 + Random(−33, 33)° (целое), центр на 4.6 ед. впереди духа,
   * масштаб (1.35, Size·0.4 + 0.25), кадры Incinerate20_01..10; SpiritBullet128_Animation — та же схема, что у 99 (сдвиг 0.132 / 0.15432, коллайдер кадров 1–7), свои паузы и цвета.
   */
  private spear128(x: number, y: number, base: number) {
    const ang = base + (Math.floor(Math.random() * 66) - 33) * (Math.PI / 180);
    const sx = 1.35, sy = this.bSize * 0.4 + 0.25, cs = Math.cos(ang), sn = Math.sin(ang);
    const x0 = x + cs * 4.6 * U, y0 = y + sn * 4.6 * U;
    this.bullets.fire({
      x: x0, y: y0, ang, tex: SPEAR[0], normal: true, scaleX: sx, scaleY: sy, tint: 0xffffff,
      life: S128_END[9], dmg: this.shotDmg * 4, pierce: 999, hw: 0.7 * sy * U, src: this.def.id,
      step: (b: OBullet) => {
        let f = S128_END.findIndex((e) => b.t < e);
        if (f < 0) f = 9;
        let shift = 0;
        for (let k = 1; k <= Math.min(f, 7); k++) shift += k === 2 ? 0.15432 : 0.132;
        b.x = x0 + cs * shift * U; b.y = y0 + sn * shift * U;
        if (f < 7) { b.hl = (SPEAR_L[f] / 2) * sx * U; b.cx = SPEAR_C[f] * sx * U; } else b.hl = 0;
        b.img.setTexture(SPEAR[f]).setTint(S128_TINT[f]);
      },
    });
  }

  /** Play_Familiar_Attack: SpiritNum × 15 выстрелов в случайные стороны (AccuracyAim 900), затем пауза ×5 */
  private *familiarLoop(): Generator<number, void, unknown> {
    for (;;) {
      if (!this.familiar) { yield 0.1; continue; }
      const shots = this.num * 15;
      for (let k = 0; k < shots; k++) {
        const o = this.pos(0);
        this.units[0].shotT = 0;
        this.familiarShot(o.x, o.y, Math.random() * Math.PI * 2);
        yield this.rhythm[0];
      }
      yield this.rhythm[1] * this.fifth();
    }
  }

  /** SpiritPSpeed ветки 53 (StartInformation_B @0x11ded64…0x11ded98): 2·P + 0.2 (const @0x636248), P = UnitApply_SpiritPSpeed (0xC5C) до ветки — пауза Фамильяра */
  private get novaPS() {
    // P — UnitApply_SpiritPSpeed уже с ×5 Фамильяра, но БЕЗ «×2» слияния: оно и есть «2·P» этой ветки (в данных мод cd ×2 дублирует — снимаем, иначе 17 с вместо 8)
    const N = this.num, D = Math.max(0.01, 0.135 * 15 / (N + 14));
    const P = Math.max((this.cdOrig(0.9) / 10) * this.cdGlobal - D, 0.05) * 5;
    return 2 * P + 0.2;
  }
  /** SpiritMotionFirstDelay ветки 53 (@0x11ded94): 1.8 (0x635a74) / (SpiritPSpeed / 0.32 (0x635bf0)) — приращение масштаба духа в Play_SuperNova_Motion */
  private get novaD() { return (1.8 * 0.32) / this.novaPS; }

  /** Play_SuperNova_Attack: Rotation = Random(0,180), шаг 360/FireNum; эффект, wait 0.06, круг лучей 107 из положения духа, wait 0.15, wait PSpeed */
  private *novaLoop(): Generator<number, void, unknown> {
    for (;;) {
      if (!this.familiar || !this.hasCombo(53)) { yield 0.1; continue; }
      const n = Math.max(1, Math.floor(this.num * 15 * 0.25));
      let rot = Math.random() * 180;
      const step = 360 / n, nv = this.nv, P = W.player;
      // Play_SuperNova_Effect: дух отцепляется от мага там, где стоит (если уже отцеплен — остаётся на месте), перезапуск t = 0
      if (!nv.det) {
        if (nv.back) { nv.x = P.x; nv.y = P.y - 0.6 * NOVA_SCALE * U; } else { const u = this.units[0]; nv.x = P.x + u.ox; nv.y = P.y + u.oy; }
      }
      nv.det = true; nv.t = 0; nv.fast = this.novaPS <= 0.65;
      yield 0.06;
      for (let k = 0; k < n; k++) {
        rot += step;
        this.novaRay(nv.x, nv.y, (-rot * Math.PI) / 180); // Unity: угол против часовой, экран y вниз
      }
      yield 0.15;
      yield Math.max(0.05, this.novaPS) * this.fifth();
    }
  }

  /**
   * Вид духа 53: Play_SuperNova_Effect (кадры Explosion107_01..09: 1 — 0..0.03 с, 2 — 0.03, далее каждые 0.06 с (i = 2, 4 … 14), с 0.51 с Sprite_Trans, возврат на 0.63 с;
   * Fast: кадры каждые 0.03 с, Trans с 0.27, возврат 0.30), затем Play_SuperNova_Motion: 0.3 с пусто, A (scale 0.3 + d), B, C (+ d), D, каждый 0.08 с; d = SpiritMotionFirstDelay.
   */
  private novaVisual(dt: number) {
    const u = this.units[0], nv = this.nv;
    if (!u) return;
    nv.t += dt;
    const ret = nv.fast ? 0.30 : 0.63;
    if (nv.det && nv.t >= ret) { nv.det = false; nv.back = true; }
    const P = W.player;
    // Sprite_EffectGround_Spirit (UI_WhiteGround 720×1280, scale 2, на весь экран) — чёрное затемнение: альфа 0.4 − 0.02·i (Fast: 0.2 − 0.02·i), i каждые 0.03 с, 21 (Fast 11) шагов
    if (!this.dim) this.dim = W.scene.add.rectangle(0, 0, 4000, 4000, 0x000000).setScrollFactor(0).setDepth(DEPTH.projectile - 1).setVisible(false);
    const di = Math.floor(nv.t / TICK + 1e-6), dn = nv.fast ? 11 : 21;
    const da = (nv.fast ? 0.2 : 0.4) - 0.02 * di;
    this.dim.setVisible(nv.t < 1e8 && di < dn && da > 0).setAlpha(Math.max(0, da));
    if (nv.t < ret) {
      const t = nv.t;
      const trans = nv.fast ? 0.27 : 0.51;
      const f = nv.fast ? Math.floor(t / 0.03 + 1e-6) : t < 0.03 ? 0 : Math.min(8, 1 + Math.floor((t - 0.03) / 0.06 + 1e-6));
      u.img.setPosition(nv.x, nv.y).setVisible(t < trans).setTexture(NOVA[Math.min(8, f)]).setScale(PX * 1.85, PX * 1.75);
      return;
    }
    const tm = nv.t - ret, d = this.novaD;
    // Play_SuperNova_Motion: состояние 5 попадает в default (switch) → цикл вечный: A (+d), B, C (+d), D, A (+d), … по 0.08 с; ApplySpiritScale = clamp(0.3 + d·шаги, 0, 2.8)
    const fr = UNITS[UNIT_SET.nova];
    const j = Math.max(0, Math.floor((tm - 0.3) / 0.08 + 1e-6));
    const s = Math.max(0, Math.min(2.8, 0.3 + d * (Math.floor(j / 2) + 1)));
    // px холста на пиксель исходника = PX·s·1.28·zoom; больше NOVA_HI_FROM — гладкий ×4 (см. NOVA_HI)
    const hi = PX * s * NOVA_SCALE * W.scene.cameras.main.zoom > NOVA_HI_FROM;
    u.img.setPosition(P.x, P.y - 0.6 * NOVA_SCALE * U).setVisible(tm >= 0.3).setTexture(fr[j % 4] + (hi ? 'h' : '')).setScale((PX * s * NOVA_SCALE) / (hi ? NOVA_HI : 1));
  }

  /** Снаряд 107: скорость BulletSpeed·Random(0.01, 0.025) за тик, масштаб Size·0.3 + 0.6, 34 тика, с 30-го — без коллайдера и гаснет */
  private novaRay(x: number, y: number, ang: number) {
    const sc = this.bSize * 0.3 + 0.6;
    const v = (this.mSpeed * (0.01 + Math.random() * 0.015) / TICK) * U;
    const b = this.bullets.fire({
      x, y, ang, tex: NOVA_SHOT, scaleX: sc, normal: true, sp: v, life: 34 * TICK, dmg: this.shotDmg, pierce: 999,
      hl: 0.2 * sc * U, hw: 0.005 * sc * U, cx: 0.4 * sc * U, box: true, smokeDt: TICK, src: this.def.id,
      smokeFrames: SM5, smokeScale: PX, smokePivot: SM5_PIVOT,
      step: (b) => {
        const i = Math.floor(b.t / TICK);
        if (i >= 30) { b.hl = 0; b.img.setAlpha(Math.max(0, 3.3 - 0.1 * i)); return; }
        const [cx, cy] = NOVA_COL[Math.min(i, 6)];
        b.hl = (cx / 2) * sc * U; b.hw = (cy / 2) * sc * U;
      },
    });
    b.img.setOrigin(NOVA_SHOT_PIVOT[0], NOVA_SHOT_PIVOT[1]);   // pivot спрайта (0.237, 0.5): голова у позиции снаряда
  }

  // ———————— снаряды ————————
  /** Bullet_Create(маг, BulletID_Spirit, цель) из Unit_DistanceAttack (Фокусник): снаряд духа летит от мага */
  bulletCreate(tx: number, ty: number) { this.fireFrom({ x: W.player.x, y: W.player.y }, tx, ty); }

  private fire(i: number, tx: number, ty: number) {
    this.units[i].shotT = 0;
    this.fireFrom(this.pos(i), tx, ty);
  }

  private fireFrom(o: { x: number; y: number }, tx: number, ty: number) {
    if (this.blade && this.hasCombo(2)) { if (this.ult(2)) this.aura122(tx, ty); else this.swordsAt(tx, ty); return; }
    if (this.blade) { this.bladeAt(o, tx, ty); return; }
    const ang = aimAngle(o.x, o.y, tx, ty, 10);
    const S = this.bSize, cs = Math.cos(ang), sn = Math.sin(ang);
    if (this.missile && this.hasCombo(43)) { this.spear(o.x, o.y, ang); return; } // кейс 99 идёт общей веткой с Aim 10
    if (this.missile) {
      // кейс 31: ×1.35, старт +0.66 ед., 17 тиков, alpha 4 − 0.235·i, шаг BulletSpeed·0.02 (12 ед/с)
      this.bullets.fire({
        x: o.x + cs * 0.66 * U, y: o.y + sn * 0.66 * U, ang, tex: SHOT, normal: true, smokeFrames: SM31, smokeScale: PX, scaleX: S * 1.35, sp: (this.mSpeed * 0.02 / TICK) * U,
        life: 17 * TICK, dmg: this.shotDmg, pierce: 999, hl: 0.25 * S * 1.35 * U, hw: 0.06 * S * 1.35 * U, smokeDt: TICK, src: this.def.id,
        alpha: (b) => 4 - 0.235 * Math.floor(b.t / TICK + 1),
      });
      return;
    }
    // кейс 19: старт +0.33 ед., первый шаг −0.36 ед.; шаг 18·0.0234 ед. за тик (14 ед/с); 12 тиков, гаснет в последние 2
    this.bullets.fire({
      x: o.x - cs * 0.03 * U, y: o.y - sn * 0.03 * U, ang, tex: SHOT, normal: true, smokeFrames: SM19, smokeScale: PX, scaleX: S, sp: (this.mSpeed * 0.0234 / TICK) * U,
      life: 12 * TICK, dmg: this.shotDmg, pierce: 999, hl: 0.25 * S * U, hw: 0.06 * S * U, smokeDt: TICK, src: this.def.id,
      alpha: (b) => 3 - 0.2 * Math.floor(b.t / TICK + 1),
    });
  }

  /** кейс 43: Incinerate10, старт +0.45 − 0.36 ед., 12 ед/с, 10 кадров по 0.09 с; цвет (1, 1 − 0.08i, 1 − 0.22i, 3 − 0.3i) */
  private familiarShot(x: number, y: number, ang: number) {
    const S = this.bSize, f = 0.09 * U, cs = Math.cos(ang), sn = Math.sin(ang);
    const sz = 1;
    this.bullets.fire({
      x: x + cs * f, y: y + sn * f, ang, tex: SHOT_FAM, normal: true, smokeFrames: SM43, smokeScale: PX, scaleX: S * sz, sp: (this.mSpeed * 0.02 / TICK) * U,
      life: 10 * 0.09, dmg: this.shotDmg, pierce: 999, hl: 0.25 * S * sz * U, hw: 0.06 * S * sz * U, smokeDt: 0.09, src: this.def.id,
      step: (b) => {
        const i = Math.min(10, Math.floor(b.t / 0.09) + 1);
        const g = Math.max(0, 1 - 0.08 * i), bl = Math.max(0, 1 - 0.22 * i);
        b.img.setTint(Phaser.Display.Color.GetColor(255, (g * 255) | 0, (bl * 255) | 0)).setAlpha(Math.min(1, 3 - 0.3 * i));
      },
    });
  }

  /**
   * Кейс 56 «Магический клинок»: взмах на месте В ТОЧКЕ ЦЕЛИ (Bullet_Create кейс 56 ставит позицию в (EGx, EGy)),
   * повёрнут от духа к цели; масштаб 1.5·Size + 0.15; 8 кадров, коллайдер × 0.12 ед. (центр/длина по кадрам);
   * пауза кадров 2–6 = BulletSpeed = 0.035 с.
   */
  private bladeAt(o: { x: number; y: number }, tx: number, ty: number) {
    const ang = Math.atan2(ty - o.y, tx - o.x), sc = 1.5 * this.bSize + 0.15;
    const mult = 1;
    const fr = [0.03, 0.035, 0.035, 0.035, 0.035, 0.035, 0.03, 0.03];
    const cen = [-0.76, 0, 0, 0.3, 0.55, 0.72, 0.93], len = [0.5, 2.05, 2.05, 1.5, 1.0, 0.7, 0.3];
    const ends = fr.map((_, i) => fr.slice(0, i + 1).reduce((a, b) => a + b, 0));
    const fire = (x: number, y: number, a: number) => this.bullets.fire({
      x, y, ang: a, tex: BLADE[0], normal: true, scaleX: sc, life: ends[7], dmg: this.shotDmg * mult, pierce: 999,
      hw: 0.06 * sc * U, src: this.def.id,
      step: (b: OBullet) => {
        const f = ends.findIndex((e) => b.t < e);
        if (f < 0 || f >= 7) { b.hl = 0; } else { b.hl = (len[f] / 2) * sc * U; b.cx = cen[f] * sc * U; }
        b.img.setTexture(BLADE[f < 0 ? 7 : f]).setScale(PX * sc * (f <= 0 ? 0.3 : 1), PX * sc).setAlpha(f >= 6 ? 0.5 : 1);
      },
    });
    fire(tx, ty, ang);
  }

  /**
   * Снаряд 22 «Парящие мечи»: в точке цели (как клинок 56), масштаб (Size+0.5, Size+0.2); взмах = 5 шагов по 0.03 с
   * (коллайдер × 0.12 по кадрам, 5-й — OFF), затем прыжок (cos a·Random(1,1.5), sin a·Random(1,1.5)) ед. и случайный поворот;
   * всего ⌊(1−КД)·6.65+1⌋ взмахов; список поражённых чистится один раз — каждый враг получает урон от снаряда 1 раз.
   * Урон: мод слияния ×3 → итог ×⌊(1−КД)·6.65+3⌋ (код умножает на это число; при КД ≥ 0.85 с это и есть ×3 текста).
   */
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }
  /** UnitApply_Spirit_CriRan (C_Battle_AllyUnit static +0x208): шанс крита Духа в % — у нас общий шанс крита */
  private get criRan(): number { return Math.round(W.stats.crit * 100); }

  /**
   * Снаряд 122 — ульта 2 «Аура Блейд» (StartInformation_B @0x11d98b8: SpiritDamage ×(1 + 0.5·(1 + n·0.01)), n = крит Духа;
   * SpiritPowerRan = clamp(6·(1 + n·0.01), 6, 12) %). Перед КАЖДЫМ взмахом (и первым): бросок Random(0,100) < PowerRan →
   * сильный (урон ×5 от первого, масштаб (2·S + 2, 0.5·S + 0.5), белый, кадры [41]) или обычный (урон ×1, (0.95·S + 0.65, 0.5·S + 0.25),
   * цвет (0.968, 0.912, 1), кадры [40]); прыжок cos·R(1,1.5), sin·R(1,1.5) ед., поворот Random(0,360)°. Взмахов — как у мечей 22;
   * список поражённых не чистится → каждый враг получает урон от снаряда 1 раз (урон того взмаха, которым задет).
   */
  private aura122(tx: number, ty: number) {
    const S = this.bSize, n = this.swordSwings, fr = unityWait(0.035), sw = 9 * fr, cri = this.criRan;
    const base = this.shotDmg * (this.swordMul / 3) * (1 + 0.5 * (1 + cri * 0.01));
    const powerRan = Math.min(Math.max(6 * (1 + cri * 0.01), 6), 12);
    const set = cri < 100 ? 0 : 2;
    this.bullets.fire({
      x: tx, y: ty, ang: 0, tex: U122[set][0], normal: true, scaleX: 1, scaleY: 1, life: n * sw, dmg: base, pierce: 999,
      hw: 0.125 * U, src: this.def.id, data: { k: -1, sx: 1, sy: 1, fr: U122[set].slice() },
      step: (b: OBullet) => {
        const k = Math.floor(b.t / sw);
        if (k > b.data.k) {
          b.data.k = k;
          const strong = Math.random() * 100 < powerRan;
          b.dmg = strong ? base * 5 : base;
          b.data.sx = strong ? 2 * S + 2 : 0.95 * S + 0.65;
          b.data.sy = strong ? 0.5 * S + 0.5 : 0.5 * S + 0.25;
          // сильный меняет все 9 кадров (Sprite_Bullet01..09), обычный — только 01..06: хвост 07..09 остаётся от прошлого взмаха (SpiritBulletF_Animation)
          const src = U122[set + (strong ? 1 : 0)];
          for (let i = 0; i < (strong ? 9 : 6); i++) b.data.fr[i] = src[i];
          b.img.setTint(strong ? 0xffffff : 0xf7e8ff);
          const a = Math.random() * Math.PI * 2;
          b.x += Math.cos(a) * (1 + Math.random() * 0.5) * U;
          b.y += Math.sin(a) * (1 + Math.random() * 0.5) * U;
          b.ang = Math.floor(Math.random() * 360) * (Math.PI / 180);   // Random(0,360) целое, Transform.rotation
          b.img.setRotation(b.ang);   // поворот картинки, не только коллайдера
        }
        const f = Math.min(8, Math.floor((b.t - k * sw) / fr)), sx = b.data.sx, sy = b.data.sy;
        if (f < 5) { b.hl = (U122_L[f] / 2) * sx * U; b.cx = U122_C[f] * sx * U; b.hw = 0.125 * sy * U; } else b.hl = 0;
        b.img.setTexture(b.data.fr[f]).setScale(PX * sx, PX * sy);
      },
    });
  }

  private swordsAt(tx: number, ty: number) {
    const S = this.bSize, sx = S + 0.5, sy = S + 0.2, n = this.swordSwings, sw = 5 * TICK;
    const dmg = this.shotDmg * (this.swordMul / 3);
    this.bullets.fire({
      x: tx, y: ty, ang: Math.random() * Math.PI * 2, tex: SWORDS[0], normal: true, scaleX: sx, scaleY: sy, life: n * sw, dmg, pierce: 999,
      hw: 0.06 * sy * U, src: this.def.id, data: { k: 0 },
      step: (b: OBullet) => {
        const k = Math.floor(b.t / sw);
        if (k > b.data.k) {
          b.data.k = k;
          const a = Math.random() * Math.PI * 2;
          b.x += Math.cos(a) * (1 + Math.random() * 0.5) * U;
          b.y += Math.sin(a) * (1 + Math.random() * 0.5) * U;
          b.ang = Math.random() * Math.PI * 2;
          b.img.setRotation(b.ang);
        }
        const f = Math.floor((b.t - k * sw) / TICK);
        if (f < 4) { b.hl = (SWORD_L[f] / 2) * sx * U; b.cx = SWORD_C[f] * sx * U; } else b.hl = 0;
        b.img.setTexture(SWORDS[SWORD_FR[Math.min(f, 4)]]).setScale(PX * sx * (f === 0 ? 0.3 : 1), PX * sy).setAlpha(f >= 4 ? 0.5 : 1);
      },
    });
  }

  /**
   * Снаряд 99 «Магическое копьё»: центр на 4.6 ед. впереди духа, масштаб (1.35, Size·0.5 + 0.3); 10 кадров (пауза 0.042, кадр 3 — 0.03),
   * каждый кадр > 1 сдвигает копьё вперёд на 0.132 ед. (кадр 3 — 0.15432); коллайдер кадров 1–7 по таблице, 8–10 — OFF.
   */
  private spear(x: number, y: number, ang: number) {
    const sx = 1.35, sy = this.bSize * 0.5 + 0.3, cs = Math.cos(ang), sn = Math.sin(ang);
    const x0 = x + cs * 4.6 * U, y0 = y + sn * 4.6 * U;
    this.bullets.fire({
      x: x0, y: y0, ang, tex: SPEAR[0], normal: true, scaleX: sx, scaleY: sy, tint: 0xffffff,
      life: SPEAR_END[9], dmg: this.shotDmg, pierce: 999, hw: 0.7 * sy * U, src: this.def.id,
      step: (b: OBullet) => {
        let f = SPEAR_END.findIndex((e) => b.t < e);
        if (f < 0) f = 9;
        let shift = 0;
        for (let k = 1; k <= Math.min(f, 7); k++) shift += k === 2 ? 0.15432 : 0.132;   // сдвиг делают только кадры 2–8 (состояния 1–7)
        b.x = x0 + cs * shift * U; b.y = y0 + sn * shift * U;
        if (f < 7) { b.hl = (SPEAR_L[f] / 2) * sx * U; b.cx = SPEAR_C[f] * sx * U; } else b.hl = 0;
        b.img.setTexture(SPEAR[f]).setTint(SPEAR_TINT[f]);   // прозрачность в SpiritBullet99_Animation не меняется (кадры 8–10 уже бледные)
      },
    });
  }
}

export const SPIRIT = defFromData(SPELL_BY_ID[3], (def) => new Spirit(def, SPELL_BY_ID[3]));
