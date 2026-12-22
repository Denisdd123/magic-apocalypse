import { BASE_ATK, PLAYER } from '../config';
import { W } from './World';

/** Характеристики мага в текущем забеге. Все проценты — доли (0.1 = 10%). */
export class Stats {
  atkPct = 0;        // +% к силе
  amp = 0;           // приумножение атаки (отдельный множитель)
  ampK = 1;          // Сердце дракона 203 (ApplyAttackPowerAddRatio): множитель всего накопленного приумножения
  furyMul = 1;       // Кровавая луна при руне ярости: отдельный ×1,25 (Unit_StatBuff, SynergyVar[24])
  sizeK = 1;         // Усилитель 76: множитель ВСЕГО размера заклинаний — по тексту, решение Дениса 2026-12-22 (в коде оригинала — только накопленного бонуса, @0x11c6f24)
  tempAmp = 0;       // временное приумножение от Руны силы (пересчитывается каждый кадр)
  shieldAmp = 0;     // Епископ: +ShieldAttackNum % приумножения за каждый активный щит (Unit_StatBuff)
  runeAmp = 0;       // приумножение от руны Ярости
  magicDmg = 0;      // +% урона всей магии
  cdr = 0;           // сокращение перезарядки (асимптотически)
  size = 0;          // MSizeU, доля
  sizeD = 0;         // MSizeD (уменьшение размера), доля: множитель (100 − D)%, а не вычитание
  duration = 0;
  /** UnitBase_CriRan 3 % + «Меткость» и пр. (доля); бросок Random(1,101) ≤ round(crit·100) — Enemies.damage */
  crit = 0.03;
  /** (UnitBase_CriMultiplier 200 + CriMultiplierRatio) · 0.01 */
  critMult = 2;
  hpPct = 0;
  /** HpMaxRatioD — множитель снижения макс. HP (перемножается), StartInformation_B @0x11c16cc */
  hpMulD = 1;
  regen = 0;         // доля макс. HP в секунду
  dmgTaken = 0;      // снижение получаемого урона
  evasion = 0;       // шанс уклониться от удара
  speed = 0;
  runeSpeed = 0;     // ускорение от руны Ярости
  pickup = 0;
  runePickup = 0;    // радиус от руны Жадности
  xpGain = 0;
  ghostMana = 0;     // 454 «Жатва душ»: только к мане за убийство во время маскировки (Бездна его не делит)
  lifeOrbHeal = 0;
  cdSpeedBonus = 0;  // временное ускорение перезарядки (Высвобождение)
  runeDur = 0;       // длительность рун
  /** AllyUnitVar_ChestDropCostRatio (эффект 127), %: порог убийств до сундука × (100 + X)% */
  chestCostRatio = 0;
  /** AllyUnitVar_EnemyCreateDelayRatio (эффект 133), %: задержка спавна × (100 + X)% */
  createDelayRatio = 0;
  revives = 0;       // воскрешения
  comboDmg = 0;      // +% урона слияний (Продвинутая магия)
  orbRate = 0;       // сферы маны чаще (Завод маны)
  /** AllyUnitVar_MerchantCostRatio (эффект 26), %: цены торговца × (100 + X)% */
  merchantCostRatio = 0;
  extraCardChance = 0; // шанс 4-й карточки, %
  /** Исследование «Поддержка» (278): стартовых кристаллов маны больше на долю (0.1…0.6) — AllyUnitVar_StartManaBallCreateNumRatio */
  startOrbs = 0;
  /** Исследование «Удача» (279): предметы на поле появляются чаще на долю — AllyUnitVar_FieldItemCreateRatio */
  fieldItemRate = 0;

  // по врагам
  enemyHpRed = 0;    // снижение макс. HP всех врагов
  /** Σ эффекта 143. ApplyEliteMonsterHpRatio = max(0, (100 + Σ) × 0.01) — сумма, не произведение (StartInformation_B @0x11c6234) */
  eliteHpU = 0;
  get eliteHpRatio() { return Math.max(0, (100 + this.eliteHpU) * 0.01); }
  /** ApplyEliteMonsterSizeRatio = (100 + Σ эффекта 79) × 0.01, не меньше 0.01 (StartInformation_B @0x11c53f8–0x11c5410) */
  get eliteSizeRatio() { return Math.max(0.01, (100 + (this.artFx[79] ?? 0)) * 0.01); }
  /** Σ эффекта 83 (AllyUnitVar_LargeEnemyHpRatio): юниты с особым эффектом 11 (боссы) — HpMax ×(1 + Σ·0.01), Start_Unit @0x1098fa0 */
  largeHpU = 0;
  enemySlow = 0;     // замедление всех врагов
  highHpBonus = 0;   // доп. урон по врагам с HP > 75%

  // по заклинаниям (id заклинания -> бонус)
  spellDmg: Record<string, number> = {};
  spellCount: Record<string, number> = {};
  spellCdr: Record<string, number> = {};   // доп. сокращение перезарядки (усиление заклинания)
  enhanced: Record<string, number> = {};   // сколько раз заклинание усилено

  // ---- артефакты оригинала ----
  artifactCdr = 0;   // сокращение перезарядки артефактов (Шестерёнки, Стимпанк), доля
  /** Доп. шанс крита конкретного заклинания (Сюрикен), доля. todo: учесть в DataSpell/Enemies.damage */
  spellCrit: Record<string, number> = {};
  /** Слияние 60 «Деус экс махина»: урон всех заклинаний ×(1 + deusDmg), перезарядка ×(1 − deusCd) */
  deusDmg = 0;
  deusCd = 0;
  /** эффект 106 слияний (28: +5, 60: +10) — AllyUnitVar_LevelMaxNum */
  levelMaxPlus = 0;
  /** Параметры механик артефактов, которым нужен хук в чужом коде (урон/убийство/снаряды/UI).
   *  Ключ — ID эффекта оригинала (строкой, напр. '116' = крит при первом ударе) или имя; значение — число из таблицы.
   *  Список ключей и смысл — в Artifacts.ts (TODO_FX). Пока никем не читаются. */
  artFx: Record<string, number> = {};

  /** UnitApply_Attack = round((100 + AttackNum) × (AttackRatioU + 100)% × …) — balance.md §5 */
  get atk() { return Math.round(BASE_ATK * Math.max(0.01, 1 + this.atkPct + this.growthPct)); }
  get maxHp() { return PLAYER.hp * (1 + this.hpPct + this.growthPct) * this.hpMulD; }
  /** AllyUnitVar_GrowthValueNum (эффект 125, исследование «Развитие»): +значение % за каждые 20 уровней мага (Unit_HpMaxUp, StartInformation_B @0x11c14ac: Level / 20) */
  get growthPct() { const g = this.artFx[125] ?? 0; return g > 0 ? g * Math.trunc((W.player?.level ?? 1) / 20) * 0.01 : 0; }
  /** MSizeU для урона «от размера» (Молния 471, Луч 16/58, Щит): как в коде оригинала — бонус × Усилитель. Для самого размера — sizeMul / DataSpell.sizeFactor */
  get sizeU() { return this.size * this.sizeK; }
  /** Cul_AttackPowerRatio − 1 (Unit_StatBuff, C_Battle_AllyUnit.c:44419) */
  get ampTotal() { return (this.amp + this.tempAmp + this.runeAmp + this.shieldAmp) * this.ampK; }
  get sizeMul() { return this.sizeK * (1 + this.size) * Math.max(0.01, 1 - this.sizeD); }
  get durMul() { return 1 + this.duration; }
  get cdMul() { return (1 - this.cdr) * (1 - this.cdSpeedBonus) * (1 - this.deusCd); }
  get moveSpeed() { return PLAYER.speed * (1 + this.speed + this.runeSpeed); }
  /** масштаб зоны подбора: UnitApply_ItemObtainArea (база 1) + 7 с руной притяжения (C_Battle_AllyUnit.c:36101) */
  get pickupK() { return 1 + this.pickup + this.runePickup; }

  /** Сокращение перезарядки с убывающей отдачей: каждое новое считается от оставшейся части */
  addCdr(x: number) { this.cdr = this.cdr + (1 - this.cdr) * x; }
  /** То же для снижения получаемого урона */
  addArmor(x: number) { this.dmgTaken = this.dmgTaken + (1 - this.dmgTaken) * x; }

  /** Множитель урона конкретного заклинания от артефактов */
  sd(id: string) { return 1 + (this.spellDmg[id] ?? 0); }
  /** Доп. количество для заклинания от артефактов */
  sc(id: string) { return this.spellCount[id] ?? 0; }
  addSpellDmg(id: string, v: number) { this.spellDmg[id] = (this.spellDmg[id] ?? 0) + v; }
  addSpellCount(id: string, v: number) { this.spellCount[id] = (this.spellCount[id] ?? 0) + v; }

  /**
   * Урон заклинания: pct — % атаки (база × (U + 100)%). В оригинале % урона всей магии прибавляется к % заклинания
   * (StartInformation_B @0x11c4700) — DataSpell считает это сам и передаёт magicIn = true.
   */
  spellDamage(pct: number, spellMul = 1, magicIn = false) {
    return this.atk * (pct / 100) * Math.max(0, 1 + this.ampTotal) * this.furyMul * (magicIn ? 1 : 1 + this.magicDmg) * spellMul * (1 + this.deusDmg);
  }
}
