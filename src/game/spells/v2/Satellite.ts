import Phaser from 'phaser';
import { DEPTH, unityWait } from '../../../config';
import { SPELL_BY_ID, type Mod } from '../../../data/spells_data';
import type { Enemy } from '../../Enemies';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { ensureOrigTextures, OT, OT_PX, PX, TICK, U } from './_orig';

/** колонки 02 Спутника (эффект 306 +20) действуют уже при изучении — как у Духа (долг партии 2) */
const LEARN_BONUS: Mod = { stat: 'dmg', op: 'pct', v: 20, text: 'Урон спутников +20%' };

/** Кадры оригинала (UnitSpirit{ApplyID}Motion A→B→C, Play_Satellite_Motion): public/vfx/satellite/orig. 4, 6 и 18 (клинок 62, 128 px) сглажены ×4 (smooth_small.py) → scale /4; остальные — без потерь (проверено по PNG спрайтов) */
const D = 'vfx/satellite/orig/';
const SAT_FR = (n: number) => ['A', 'B', 'C'].map((l) => `sat_${n}${l}`);
export const SATELLITE_LOAD: [string, string][] = [
  ...([4, 6, 18] as const).flatMap((n) => ['A', 'B', 'C'].map((l): [string, string] => [`sat_${n}${l}`, `${D}UnitSpirit${n}Motion${l}_s.webp`])),
  ...([5, 7, 10, 11, 14, 15, 17] as const).flatMap((n) => ['A', 'B', 'C'].map((l): [string, string] => [`sat_${n}${l}`, `${D}UnitSpirit${n}Motion${l}.webp`])),
  ['sat_ai18', `${D}Afterimage_Spirit18_s.webp`],
  // ульта 32: Unit_Satellite01_PlusA (UnitSpirit17MotionD) и _PlusB (ShadowEffect1) — дети спутника [0] в C_BattleField.unity
  ['sat_17D', `${D}UnitSpirit17MotionD.webp`],
  ['sat_shadow1', `${D}ShadowEffect1.webp`],
];
/** вид по ApplyID: кадры, шаг Satellite_AniDelay (с), во сколько раз текстура крупнее холста оригинала */
interface Look { fr: string[]; dt: number; k: number }
const LOOK: Record<number, Look> = {
  4: { fr: SAT_FR(4), dt: 0.1, k: 4 },
  5: { fr: SAT_FR(5), dt: 0.1, k: 1 },
  6: { fr: SAT_FR(6), dt: 0.1, k: 4 },
  7: { fr: SAT_FR(7), dt: 0.08, k: 1 },
  18: { fr: SAT_FR(18), dt: 0.1, k: 4 },
  /** слияние 45 «Магнитное поле»: ApplyID 14, обычный Play_Satellite_Motion */
  14: { fr: SAT_FR(14), dt: 0.1, k: 1 },
  /** слияние 32 «Гиперион»: Play_SatelliteA/B_Motion_Com01 (@0x118ec00 / 0x118f134) — списки Z_Database +0x570 → +0x578 → +0x580 = A → B → C по 0.08 с (как в базовом Play_Satellite_Motion); [0] — индекс 10, [1] — 11 */
  10: { fr: SAT_FR(10), dt: 0.08, k: 1 },
  11: { fr: SAT_FR(11), dt: 0.08, k: 1 },
  /** ульта 45 «Ядро»: ApplyID 15 (@0x11d9290), тот же Play_Satellite_Motion */
  15: { fr: SAT_FR(15), dt: 0.1, k: 1 },
  /** ульта 32 «Абаддон»: Play_SatelliteA_Motion_Ultimate32 (@0x118ee30) — B → C → A (индекс 17) по 0.05 с */
  17: { fr: SAT_FR(17), dt: 0.05, k: 1 },
};
/** ульта 32: самовращение спрайта −3.65° за шаг 0.05 с (Transform.rotation мировой, не от центра) */
const U32_ROT = -3.65, U32_STEP = 0.05;
/** ульта 32 (Start_Satellite_Ultimate32 @0x118dce4 + сцена): PlusA — 17D, scale 3.65, цвет (1, 0.15, 0, 0.5); PlusB — ShadowEffect1, scale 8, (1, 0, 0, 0.5);
 *  земля — UI_WhiteGround 720×1280 ×2 у мага, (0, 0, 0, 0.2); коллайдер спутника [0] — 12.5 × 12.5 */
const U32_A = 3.65, U32_B = 8, U32_BOX = 12.5;
/** ОТСТУПЛЕНИЕ (Тип Б, отчёт Дениса 2026-12-20): кадр 17 видимо 888 px против 464 px у солнц слияния (×1.91) — закрывал мага.
 *  Увеличение поделено: оранжевое ×1.5 от солнца слияния (кадр 17 × 0.784, с ореолом и хитбоксом), синее тоже ×1.5;
 *  оба отодвинуты от мага: радиус ≥ полуширина + 0.7 ед.; вращение плавное (без шагов 3.65°/0.05 с и тиков орбиты) */
const U32_K = 1.5 * 464 / 888, U32_BLUE = 1.5, U32_HALF = 888 / 200 * U32_K, U32_GAP = 0.7;
/** след Соул Блейд: Play AfterImg01 — каждые 0.045 с, если в пуле ≥ 6 свободных; FadeGhost01 — альфа → 0 за 0.12 с */
const AI_DT = 0.045, AI_FADE = 0.12, AI_FREE = 6;
/** пул List_AfterImg_Satellite_Empty: C_Battle_Manager создаёт 100 копий Obj_AfterImg_Satellite (@C_Battle_Manager.c:24935) */
const AI_POOL = 100;
/** Слияние 45: Transform_ObjSatelliteMid.localScale = 1.295 (@0x11d93c0, const 0x7362b0) — масштабирует и радиус, и спутники, и коллайдер; UnitBase_SatelliteSize = 15 вместо 92 (@0x11d929c) */
const MID45 = 1.295;

const DEG = Math.PI / 180;
/** SatelliteRotationVar: градусов за тик */
const VAR0 = 2.88;
/** UnitBase_SatelliteSpeed — пауза тика вращения, с */
const PAUSE0 = 0.03;
/** ApplySatelliteGroup: localPosition спутника (−2.25, 0) ед.; 390 — кольца 1.6 / 2.7; 62 — 1.8 / 3.6 */
const R_BASE = 2.25, R_WISP: [number, number] = [1.6, 2.7], R_BLADE: [number, number] = [1.8, 3.6];

interface Sat {
  img: Phaser.GameObjects.Image;
  /** List_EnemyUnitID_Damage — у базы не очищается никогда */
  hits: Set<number>;
  ring: 0 | 1;
  /** номер в кольце (поворот центра 360/n·k) */
  k: number;
  x: number; y: number; a: number;
  /** Гиперион: второе солнце (−20 % урона, заморозка при первом попадании) */
  frost: boolean;
}

/**
 * #4 Спутник — 1:1 по коду оригинала (docs/orig/spells/satellite.md):
 * общий центр крутится по часовой: угол −= SatelliteRotationVar (2.88°) раз в UnitApply_SatelliteSpeed (0.03 с) = 96°/с;
 * спутник на радиусе 2.25 ед., масштаб Size = 0.92, коллайдер 0.3×0.3 × Size.
 * OnCollisionEnter: каждый спутник бьёт каждого врага ОДИН раз (список не очищается; повтор 0.33 с — только 391 и слияние 32).
 * Свойства: 389 Антигравитация (Var ×0.5 + «пила» Add 0 → 4.32 по +0.015, вниз до 1.44 по −0.02),
 * 390 Блуждающие огоньки (два кольца по Num на 1.6 / 2.7 ед., второе — навстречу, коллайдер 0.19),
 * 391 Термоядерная реакция (одно солнце: урон ×Num, масштаб Num·Size·0.09 + 0.2, радиус 0.35·S + 2.55, коллайдер 3.5, Var ×0.5).
 * Слияния (основа): 32 Гиперион, 45 Генерация магнитного поля, 62 Соул Блейд — по числам библии.
 * Ульты: 45 «Ядро» (ApplyID 15, урон ×5.5, Var 3.15, центры 0.3 + Size), 32 «Абаддон» (спутник [0]: кадры 17, самовращение, коллайдер 12.5, удар по всем врагам раз в 0.43 с).
 */
class Satellite extends DataSpell {
  private sats: Sat[] = [];
  /** списки попаданий живут дольше объектов (в оригинале объекты не пересоздаются) */
  private hitStore = new Map<string, Set<number>>();
  private key0 = '';
  /** SatellitePosition_Z прямого и обратного центров, град. */
  private rotA = 0;
  private rotB = 0;
  private acc = 0;
  /** Антигравитация: SatelliteRotationVar_Add и направление */
  private agAdd = 0;
  private agUp = true;
  /** AttackDelay (391 / 32): цикл 0.03 с коллайдер ВКЛ + 0.3 с ВЫКЛ */
  private adT = 0;
  private rehitT = 0;
  private trailT = 0;
  /** пул следов Соул Блейд (List_AfterImg_Satellite_Empty) */
  private ghosts: { img: Phaser.GameObjects.Image; t: number }[] = [];
  private t = 0;
  /** Гиперион: заморожен ли враг вторым солнцем (только первое попадание) */
  private frozen = new Set<number>();
  /** ульта 32: самовращение спрайта, слои PlusA/PlusB, затемнение земли, своя AttackDelay_Ultimate32 */
  private u32Rot = 0;
  /** последний шаг орбиты (для плавной отрисовки ульты 32) */
  private lastV = 0;
  private u32Fx: { a: Phaser.GameObjects.Image; b: Phaser.GameObjects.Image; g: Phaser.GameObjects.Rectangle } | null = null;
  /** фаза AttackDelay_Ultimate32: 0 — коллайдер ВКЛ 0.03, 1 — ВЫКЛ 0.3, 2 — после удара по всем 0.1; i — счётчик циклов (не сбрасывается) */
  private u32Ph = 0;
  private u32T = 0;
  private u32I = 0;
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  private modSrc: Mod[] | null = null;
  private modOut: Mod[] = [];
  mods(): Mod[] {
    const src = super.mods();
    if (src === this.modSrc) return this.modOut;
    this.modSrc = src;
    // «Множитель урона/размера +1 за спутник» (391) и «число ×2» (390) — в коде это отдельные формулы ниже
    const m = src.filter((x) => !((x.stat === 'dmg' || x.stat === 'size') && x.op === 'add') && !(x.stat === 'count' && x.op === 'mul'));
    if (this.level >= 1) m.unshift(LEARN_BONUS);
    return (this.modOut = m);
  }

  onChange() { super.onChange(); this.key0 = ''; }

  // ———————— числа (StartInformation_B) ————————
  /** UnitApply_SatelliteNum: +1 за уровень */
  private get num(): number {
    let n = this.data.base.count ?? 1;
    for (const l of this.data.levels) if (l.level <= this.level) for (const m of l.mods) if (m.stat === 'count' && m.op === 'add') n += m.v;
    // StartInformation_B (@0x11c8260 / @0x11c8730): ⌊(база + Σ+N) × (100 + Σ%U)% × clamp((100 − Σ%D)%)⌋ — % от ВСЕГО числа, вниз
    return Math.max(1, Math.floor((n + W.stats.sc(this.def.id)) * Math.max(0, 1 + this.pctOf('count') / 100) + 1e-6));
  }
  private upDown(s: 'size' | 'speed'): [number, number] {
    let u = 0, d = 0;
    for (const m of this.mods()) if (m.stat === s && m.op === 'pct') { if (m.v >= 0) u += m.v; else d -= m.v; }
    return [u, d];
  }
  /** UnitApply_SatelliteSize = round(B·(100 + U + MSizeU)%·clamp((100 − D)%))·0.01, B = UnitBase_SatelliteSize: 92, со слиянием 45 — 15 */
  private get size(): number {
    return this.sizeFactor(0, this.hasCombo(45) ? 15 : 92) * (this.hasCombo(45) ? 15 : 92) * 0.01;
  }
  /** [пауза тика, k] : пауза = 0.03 / (100 + U)% × (100 + D)%; ниже 0.03 — ускорение уходит в градусы (не больше +0.02) */
  private get tick(): [number, number] {
    const [u, d] = this.upDown('speed');
    let p = PAUSE0 / ((100 + u) * 0.01) * Math.max(0.01, (100 + d) * 0.01);
    let k = 1;
    if (p < PAUSE0) { k = 1 + Math.min(PAUSE0 - p, 0.02) / PAUSE0; p = PAUSE0; }
    // WaitForSeconds(UnitApply_SatelliteSpeed) при 60 fps кончается на целом кадре: 0.03 с → 2 кадра = 0.0333 с (угол меняется 30 раз/с, а не 33.3 — иначе ×1.1 и дрожь)
    return [unityWait(p), k];
  }
  /** шанс крита спутника, % (UnitApply_Satellite_CriRan) */
  private get criRan() { return Math.round(W.stats.crit * 100); }

  private get fusion391() { return this.hasProp(391); }
  private get wisp() { return this.hasProp(390); }

  /** Пересобрать спутники под текущее число/форму */
  private rebuild() {
    const n = this.num;
    const fused = this.fusion391;
    const two = this.wisp || this.hasCombo(62);
    const cnt = fused ? (this.hasCombo(32) ? 2 : 1) : two ? n * 2 : n;
    const tex = this.look.fr[0];
    const key = `${cnt}|${tex}|${fused}|${two}`;
    if (key === this.key0) return;
    this.key0 = key;
    while (this.sats.length < cnt) {
      this.sats.push({ img: W.scene.add.image(0, 0, tex).setDepth(DEPTH.projectile), hits: new Set(), ring: 0, k: 0, x: 0, y: 0, a: 0, frost: false });
    }
    while (this.sats.length > cnt) this.sats.pop()!.img.destroy();
    this.sats.forEach((s, i) => {
      s.ring = two && !fused && i >= n ? 1 : 0;
      s.k = fused ? i : s.ring ? i - n : i;
      s.frost = fused && i === 1;
      const id = `${fused ? 'F' : 'S'}${s.ring}:${s.k}`;
      let h = this.hitStore.get(id);
      if (!h) this.hitStore.set(id, (h = new Set()));
      s.hits = h;
      s.img.setTexture(this.frame(0, s)).setBlendMode(this.stub ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      // второе солнце Гипериона — свой спрайт UnitSpirit11 (синий); тонировка только у заглушки
      if (s.frost && this.stub) s.img.setTint(0x9fd8ff); else s.img.clearTint();
    });
  }

  /** заглушка — только если кадры оригинала не загружены (галерея без загрузки) */
  private get stub(): string | null {
    const id = this.applyId;
    if (W.scene.textures.exists(LOOK[id].fr[0])) return null;
    if (id === 10) return OT.satHyp;
    if (id === 14) return OT.satMag;
    return null;
  }

  /** UnitApply_SatelliteExplosionArea > 0 (ApplyID 5, UnitSpirit5): эффект 315 = 100 даёт только артефакт 113 «Энергия ядра»
   *  (Dictionary_Ability, AbilityStatApply case 0x13b); сам взрыв — Artifacts (explosion5) */
  private get exploding(): boolean { return W.artifacts.hasNum(113); }

  /** ApplyID_Satellite (StartInformation_B): 391 → 7 (со слиянием 32 — 10/11), 45 → 14, 62 → 18, 390 → 6, ExplosionArea → 5, иначе 4 */
  private get applyId(): number {
    if (this.fusion391) return this.hasCombo(32) ? 10 : 7;
    if (this.hasCombo(45)) return this.ult(45) ? 15 : 14;
    if (this.hasCombo(62)) return 18;
    if (this.wisp) return 6;
    return this.exploding ? 5 : 4;
  }
  private get look(): Look { return LOOK[this.applyId]; }
  /** кадр A→B→C по кругу, шаг Satellite_AniDelay; нет текстуры (галерея без загрузки) — заглушка */
  private frame(t: number, s?: Sat): string {
    if (this.stub) return this.stub;
    const L = s?.frost && this.applyId === 10 ? LOOK[11] : this.look, key = L.fr[Math.floor(t / unityWait(L.dt)) % 3];
    if (W.scene.textures.exists(key)) return key;
    return this.wisp ? OT.satWisp : OT.sat;
  }

  destroy() {
    this.sats.forEach((s) => s.img.destroy()); this.sats = []; this.key0 = '';
    this.u32Off();
    this.ghosts.forEach((g) => g.img.destroy()); this.ghosts = [];
  }

  /** один тик корутины вращения */
  private step(k: number) {
    if (this.hasCombo(45)) {
      // Com02_A и Com02_B — две копии на одном угле: за тик угол уменьшается дважды; Var = k·2.88·1.25, с ультой 45 — k·3.15·1.25 (@0x11d9268)
      this.rotA -= 2 * k * (this.ult(45) ? 3.15 : VAR0) * 1.25;
      return;
    }
    let v = k * VAR0;
    if (this.hasCombo(62)) v = k * VAR0 * (1 + this.criRan * 0.002);
    if (this.fusion391) v *= 0.5;
    if (this.hasProp(389)) {
      v *= 0.5;
      if (this.agUp) { this.agAdd += 0.015; if (this.agAdd >= 4.32) this.agUp = false; }
      else { this.agAdd -= 0.02; if (this.agAdd <= 1.44) this.agUp = true; }
      v += this.agAdd;
    }
    this.lastV = v;
    this.rotA -= v;
    this.rotB += v;
    if (this.rotA <= -3600000) this.rotA = 0;
    if (this.rotB >= 3600000) this.rotB = 0;
  }

  update(dt: number) {
    ensureOrigTextures();
    this.rebuild();
    this.t += dt;
    const [pause, k] = this.tick;
    this.acc += dt;
    for (let i = 0; i < 20 && this.acc >= pause; i++) { this.acc -= pause; this.step(k); }
    if (this.acc > pause) this.acc = 0;

    const P = W.player, n = this.num, size = this.size, fused = this.fusion391;
    // ———— форма и урон ————
    let r0 = R_BASE * U, r1 = R_BASE * U;
    let scX = size, scY = size;          // масштаб спутника
    let hl = 0.15 * size * U, hw = hl;   // половины коллайдера (0.3 × масштаб)
    let dmg = this.dmg;
    let delay = false;                   // AttackDelay 0.33 с
    const u32 = fused && this.hasCombo(32) && this.ult(32);
    if (!u32) this.u32Off();
    if (fused) {
      const S = n * size * 0.09 + 0.2;
      scX = scY = S;
      r0 = (0.35 * S + 2.55) * U;
      hl = hw = 1.75 * S * U;
      dmg = Math.round(n * dmg);
      delay = true;
      if (this.hasCombo(32)) {
        // Гиперион: 2 солнца, масштаб S·0.8 + 0.25, коллайдер 3.2; урон = Num·1.5·4.5·(100 + U + Size·20000/92)%·Attack
        const S2 = S * 0.8 + 0.25;
        r0 = (0.35 * S + 2.6) * U;      // @0x11d8914: позиция = −(0.35·S + 2.55) − 0.05, S — масштаб до пересчёта
        scX = scY = S2;
        hl = hw = 1.6 * S2 * U;
        dmg = n * 1.5 * this.dmgOf(this.data.base.dmgPct ?? 450, size * 20000 / 92);
      }
    } else if (this.hasCombo(45)) {
      // @0x11d93b0–0x11d9420: Mid.localScale = 1.295; localScale спутников A = 0.25 + Size (Size пересчитан с базой 15); ульта 45 — 0.3 + Size (@0x11d9274)
      const u45 = this.ult(45);
      scX = scY = ((u45 ? 0.3 : 0.25) + size) * MID45;
      r0 = r1 = R_BASE * MID45 * U;
      hl = hw = 0.8 * scX * U;
      dmg *= 7 * (u45 ? 5.5 : 1);         // ульта 45: Z+0x178 ×5.5 поверх ×7 слияния (@0x11d9294)
    } else if (this.hasCombo(62)) {
      [r0, r1] = [R_BLADE[0] * U, R_BLADE[1] * U];
      // @0x11d8230: localScale = (Size + 0.8, Size + 0.5) — тот же размер, что у следа; коллайдер 0.35 × 0.18 × localScale
      scX = size + 0.8; scY = size + 0.5;
      hl = 0.175 * scX * U; hw = 0.09 * scY * U;
      dmg *= 6 * (1 + 0.04 * this.criRan);
    } else if (this.wisp) {
      [r0, r1] = [R_WISP[0] * U, R_WISP[1] * U];
      hl = hw = 0.095 * size * U;
    }

    // AttackDelay: в начале цикла список очищается, коллайдер включён 0.03 с, затем 0.3 с выключен
    let active = true;
    if (delay) {
      this.adT += dt;
      if (this.adT >= TICK + 0.3) { this.adT -= TICK + 0.3; for (const s of this.sats) if (!(u32 && s.k === 0)) s.hits.clear(); }
      active = this.adT < TICK;
    } else {
      // ОТСТУПЛЕНИЕ (решение Дениса 2026-12-16): в оригинале список поражённых без AttackDelay не чистится никогда
      // (satellite.md:121–132) — элитки/боссы после 1 удара каждым спутником неуязвимы. У нас — очистка раз в 0.33 с, как у 391
      this.rehitT += dt;
      if (this.rehitT >= TICK + 0.3) { this.rehitT -= TICK + 0.3; for (const s of this.sats) s.hits.clear(); }
    }

    const frameKey = this.frame(this.t);   // у Гипериона второе солнце берёт свой кадр в цикле
    const real = !this.stub && W.scene.textures.exists(this.look.fr[0]);
    // кадры оригинала: масштаб = localScale × PX / k; заглушки — по меркам OT_PX
    const [pxW, pxT] = OT_PX[frameKey] ?? [1, 1];
    const texScale = real ? PX / this.look.k : PX * pxW / pxT;
    this.fadeGhosts(dt);
    let per0 = 0;
    for (const s of this.sats) if (s.ring === 0) per0++;
    const per1 = this.sats.length - per0;
    this.trailT -= dt;
    const trail = this.hasCombo(62) && this.trailT <= 0;
    if (trail) this.trailT += AI_DT;

    const u32On = u32 ? this.u32Cycle(dt, dmg) : false;
    const S2 = scX;
    let rotA = this.rotA;
    if (u32) {
      rotA -= this.lastV * Math.min(1, this.acc / pause);   // плавно между тиками орбиты
      r0 = Math.max(r0, (U32_HALF * S2 + U32_GAP) * U);
    }
    for (const s of this.sats) {
      // угол центра (Unity, град.): 360/n·k + общий поворот; спутник в (−R, 0) локально; экран — y вниз
      let deg: number, R: number;
      if (fused) { deg = rotA + (s.frost ? 180 : 0); R = r0; }
      else if (s.ring === 0) { deg = this.rotA + (360 / per0) * s.k; R = r0; }
      else { deg = this.rotB + (360 / per1) * s.k; R = r1; }
      const th = deg * DEG;
      const ux = -Math.cos(th), uy = Math.sin(th); // направление от мага к спутнику на экране
      s.x = P.x + ux * R; s.y = P.y + uy * R;
      s.a = Math.atan2(uy, ux);
      // поворот спрайта = поворот центра (Unity, против часовой) = −θ на экране; s.a = π − θ (направление наружу) → +π
      if (u32 && !s.frost) {
        // ульта 32: спутник [0] — кадры 17, мировой поворот RotationZ (не от центра), коллайдер 12.5 × scale, свой цикл удара
        const rot = -this.u32Rot * DEG;   // Unity: z против часовой → на экране по часовой
        const key = LOOK[17].fr[Math.floor(this.t / unityWait(U32_STEP) + 1) % 3];   // старт с B
        s.img.setTexture(W.scene.textures.exists(key) ? key : frameKey).setPosition(s.x, s.y).setRotation(rot).setScale(PX * S2 * U32_K);
        this.u32Draw(s.x, s.y, rot, S2 * U32_K);
        if (u32On) this.collide(s, U32_BOX / 2 * S2 * U32_K * U, U32_BOX / 2 * S2 * U32_K * U, dmg, rot);
        continue;
      }
      if (u32) {
        // синее солнце ульты 32: ×1.5 (вид и хитбокс)
        s.img.setTexture(this.frame(this.t, s)).setPosition(s.x, s.y).setRotation(s.a + Math.PI).setScale(texScale * scX * U32_BLUE, texScale * scY * U32_BLUE);
        if (active) this.collide(s, hl * U32_BLUE, hw * U32_BLUE, dmg * 0.8);
        continue;
      }
      s.img.setTexture(s.frost ? this.frame(this.t, s) : frameKey).setPosition(s.x, s.y).setRotation(s.a + Math.PI).setScale(texScale * scX, texScale * scY);
      if (trail) this.addGhost(s, size);
      if (active) this.collide(s, hl, hw, s.frost ? dmg * 0.8 : dmg);
    }
  }

  /** Play_Satellite_AttackDelay_Ultimate32 (@0x118f4bc): очистка списка + коллайдер ВКЛ 0.03 → ВЫКЛ 0.3 → i++;
   *  при i > 2 — Unit_Damage КАЖДОМУ врагу из Manager.List_BattleUnitEnemy (все живые на поле, с боссами) тем же уроном и пауза 0.1.
   *  Итог: первые 2 цикла по 0.33 с, дальше раз в 0.43 с — удар по всем + хитбокс 12.5. Возвращает «коллайдер включён». */
  private u32Cycle(dt: number, dmg: number): boolean {
    const s0 = this.sats.find((s) => !s.frost);
    // самовращение: −3.65° раз в 0.05 с
    const st = unityWait(U32_STEP);
    this.u32Rot += U32_ROT * dt / st;   // плавно, та же скорость 73°/с
    if (this.u32Rot <= -3600000) this.u32Rot = 0;
    this.u32T += dt;
    for (let g = 0; g < 8; g++) {
      const dur = this.u32Ph === 0 ? TICK : this.u32Ph === 1 ? 0.3 : unityWait(0.1);
      if (this.u32T < dur) break;
      this.u32T -= dur;
      if (this.u32Ph === 0) this.u32Ph = 1;
      else if (this.u32Ph === 1) {
        this.u32I++;
        if (this.u32I > 2) {
          for (const e of W.enemies.list.slice()) if (e.alive) W.enemies.damage(e, dmg, 0, 0, this.def.id);
          this.u32Ph = 2;
        } else { this.u32Ph = 0; s0?.hits.clear(); }
      } else { this.u32Ph = 0; s0?.hits.clear(); }
    }
    return this.u32Ph === 0;
  }

  /** слои ульты 32: PlusA (z+1) и PlusB (z+2) — дети спутника, крутятся с ним; затемнение земли — ребёнок мага.
   *  ДОПУЩЕНИЕ: в оригинале порядок слоёв по z (спутник z 10, враги — не проверено); PlusA/PlusB кладём под врагов, чтобы красный α 0.5 их не закрашивал */
  private u32Draw(x: number, y: number, rot: number, S2: number) {
    if (!this.u32Fx) {
      const sc = W.scene;
      const a = sc.add.image(0, 0, sc.textures.exists('sat_17D') ? 'sat_17D' : '__WHITE').setTint(0xff2600).setAlpha(0.5).setDepth(DEPTH.zone + 0.2);
      const b = sc.add.image(0, 0, sc.textures.exists('sat_shadow1') ? 'sat_shadow1' : '__WHITE').setTint(0xff0000).setAlpha(0.5).setDepth(DEPTH.zone + 0.1);
      const g = sc.add.rectangle(0, 0, 14.4 * U, 25.6 * U, 0x000000, 1).setAlpha(0.2).setDepth(DEPTH.zone);
      this.u32Fx = { a, b, g };
      this.u32Ph = 0; this.u32T = 0; this.u32I = 0;
    }
    const f = this.u32Fx;
    f.a.setPosition(x, y).setRotation(rot).setScale(PX * U32_A * S2);
    f.b.setPosition(x, y).setRotation(rot).setScale(PX * U32_B * S2);
    f.g.setPosition(W.player.x, W.player.y);
  }

  private u32Off() {
    if (!this.u32Fx) return;
    this.u32Fx.a.destroy(); this.u32Fx.b.destroy(); this.u32Fx.g.destroy();
    this.u32Fx = null;
  }

  /** AfterImg01: след берётся из пула, только если свободных ≥ 6; позиция и поворот спутника, размер (Size + 0.8, Size + 0.5) */
  private addGhost(s: Sat, size: number) {
    if (!W.scene.textures.exists('sat_ai18')) return;
    // свободных в пуле (из 100) должно быть ≥ 6; картинки создаём по мере надобности
    let act = 0;
    for (const x of this.ghosts) if (x.t < AI_FADE) act++;
    if (AI_POOL - act < AI_FREE) return;
    let g = this.ghosts.find((x) => x.t >= AI_FADE);
    if (!g) { g = { img: W.scene.add.image(0, 0, 'sat_ai18').setDepth(DEPTH.projectile - 1).setVisible(false), t: AI_FADE }; this.ghosts.push(g); }
    g.t = 0;
    g.img.setVisible(true).setAlpha(1).setPosition(s.x, s.y).setRotation(s.a + Math.PI).setScale((size + 0.8) * PX / 4, (size + 0.5) * PX / 4);
  }

  /** FadeGhost01: альфа до 0 линейно за 0.12 с, затем объект возвращается в пул */
  private fadeGhosts(dt: number) {
    for (const g of this.ghosts) {
      if (g.t >= AI_FADE) continue;
      g.t += dt;
      if (g.t >= AI_FADE) g.img.setVisible(false); else g.img.setAlpha(1 - g.t / AI_FADE);
    }
  }

  /** коллайдер-прямоугольник спутника (поворачивается с центром) против круга врага; каждый враг — раз за список */
  private collide(s: Sat, hl: number, hw: number, dmg: number, ang = s.a) {
    const c = Math.cos(ang), sn = Math.sin(ang);
    W.enemies.grid.query(s.x, s.y, Math.hypot(hl, hw), (e: Enemy) => {
      if (s.hits.has(e.id) || !e.alive) return;
      const dx = e.x - s.x, dy = e.y - s.y;
      const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
      const qx = Math.max(-hl, Math.min(hl, lx)), qy = Math.max(-hw, Math.min(hw, ly));
      if ((lx - qx) ** 2 + (ly - qy) ** 2 > e.r * e.r) return;
      s.hits.add(e.id);
      W.enemies.damage(e, dmg, 0, 0, this.def.id);
      if (s.frost && !this.frozen.has(e.id)) { this.frozen.add(e.id); W.enemies.freeze(e, 1); }
    });
  }
}

export const SATELLITE = defFromData(SPELL_BY_ID[4], (def) => new Satellite(def, SPELL_BY_ID[4]));
