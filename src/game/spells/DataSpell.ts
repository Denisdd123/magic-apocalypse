import type { ComboData, Mod, SpellData, Stat } from '../../data/spells_data';
import { ENCHANT_MAX } from '../../data/spells_data';
import { W } from '../World';
import { classDmgMul, classMagicUp, runClass } from '../classState';
import { Spell, type AttrDef, type SpellDef } from './Spell';


/** Цвета вариантов свойства (в оригинале иконка заклинания в 3 цветах) */
export const PROP_TINTS = [0xff8a6a, 0x7ab8ff, 0xffd25a];

/**
 * Заклинание на данных оригинала (data/spells_data.ts).
 * Все модификаторы — уровни, выбранные свойства, энчант, слияние — собираются в mods(),
 * итог любого стата считает stat(): (база + Σadd + Σsec) × (1 + Σpct/100) × Πmul.
 * Наследник реализует только механику (update), беря числа из геттеров.
 */
export abstract class DataSpell extends Spell {
  /** очаровано (0/1): оригинал кладёт метку 8000+id и гасит кнопку до конца забега */
  enchants = 0;
  /** разовый каст по узору Play_Pandora (Ящик Пандоры): метеор / вихрь / цунами */
  once = false;
  /** каст Пандоры закончился (корутина дошла до конца) — с этого момента идёт её перезарядка */
  castDone = false;
  /** множитель урона (Play_Pandora: ApplyDamageRatio = Synergy44_Var, «Хаос» ×2) */
  dmgMul = 1;
  /** ApplyDamageRatio текущего цикла каста (5-е применение: × Synergy08_Var) */
  castDmg = 1;
  private fifthN = new Map<number, number>();
  /** «заместитель» для чужого снаряда (Фокусник, Unit_DistanceAttack): своего каста нет, только снаряды */
  proxy = false;
  /** Bullet_Create(маг, BulletID_<это заклинание>, цель) — один снаряд текущего вида (Фокусник: замена пули) */
  bulletCreate?(tx: number, ty: number): void;
  /** слияние, основой которого стало это заклинание */
  fusion: ComboData | null = null;
  private modCache: Mod[] | null = null;

  constructor(def: SpellDef, public data: SpellData) { super(def); }

  get key() { return this.data.key; }
  /** выбрано ли свойство с id оригинала */
  hasProp(id: number) { const o = W.book?.overmindProps; return this.attrs.has(String(id)) && (!o || o.has(id)); }
  /** изучено ли слияние с id оригинала (это заклинание — его основа) */
  hasCombo(id: number) { return this.fusion?.id === id; }

  onChange() { this.modCache = null; }

  mods(): Mod[] {
    if (this.modCache) return this.modCache;
    const out: Mod[] = [];
    // Дух (3) и Спутник (4): колонки уровней применяются уже при изучении (AbilityStatApply, нет проверки «первое изучение») — урон +20 %
    if (this.data.id === 3 || this.data.id === 4) out.push({ stat: 'dmg', op: 'pct', v: 20, text: '' });
    for (const l of this.data.levels) if (l.level <= this.level) out.push(...l.mods);
    for (const lvl of this.data.propLevels) for (const p of this.data.props[lvl] ?? []) if (this.attrs.has(String(p.id))) out.push(...p.mods); // статы свойств — AbilityStatApply, «Сверхразум» их не гасит
    if (this.data.enchant) for (let i = 0; i < this.enchants; i++) out.push(...enchantMods(this.data));
    if (this.fusion) out.push(...this.fusion.mods);
    out.push(...(runClass.mods[this.data.key] ?? [])); // класс забега (Dictionary_Class, мастерство 1–3)
    return (this.modCache = out);
  }

  /** Итог стата. base — базовое значение (по умолчанию из data.base). */
  stat(s: Stat, base = 0): number {
    let add = 0, pct = 0, mul = 1;
    for (const m of this.mods()) {
      if (m.stat !== s) continue;
      if (m.op === 'add' || m.op === 'sec') add += m.v;
      else if (m.op === 'pct') pct += m.v;
      else if (m.op === 'mul') mul *= m.v;
    }
    return (base + add) * Math.max(0, 1 + pct / 100) * mul;
  }

  /** Урон одного удара: % атаки оригинала × Attack (3.0: без DMG_SCALE, MASTER §3) */
  get dmg(): number { return this.dmgOf(this.data.base.dmgPct ?? 100); }
  /** Урон от произвольной базы в % ATK оригинала (для вторичных ударов: взрыв, осколки) */
  dmgOf(origPct: number, extraUp = 0): number {
    // оригинал: база × (Σ% урона заклинания + % всей магии + 100)% × clamp((100 − Σснижений)%) × Attack (balance.md §5)
    let add = 0, up = extraUp + classMagicUp(), down = 0, mul = this.dmgMul * this.castDmg * classDmgMul(this.data.key);
    for (const m of this.mods()) {
      if (m.stat !== 'dmg') continue;
      if (m.op === 'add' || m.op === 'sec') add += m.v;
      else if (m.op === 'pct') { if (m.v >= 0) up += m.v; else down -= m.v; }
      else if (m.op === 'mul') mul *= m.v;
    }
    const s = W.stats;
    up += ((s.spellDmg[this.def.id] ?? 0) + s.magicDmg) * 100;
    const pct = (origPct + add) * Math.max(0, 1 + up / 100) * Math.max(0.01, 1 - down / 100) * mul;
    return s.spellDamage(pct, this.fusion ? 1 + s.comboDmg : 1, true);
  }
  /**
   * КД по формуле оригинала (StartInformation_B): (база + Σсек) × Π(1 + pct/100) × Πmul —
   * проценты ПЕРЕМНОЖАЮТСЯ (эффекты 158/159: RatioU *= (100 − v)%, RatioD *= (100 + v)%). Без общих сокращений.
   */
  cdOrig(base: number): number {
    let add = 0, mul = 1;
    for (const m of this.mods()) {
      if (m.stat !== 'cd') continue;
      if (m.op === 'add' || m.op === 'sec') add += m.v;
      else if (m.op === 'pct') mul *= Math.max(0, 1 + m.v / 100);
      else if (m.op === 'mul') mul *= m.v;
    }
    return (base + add) * mul;
  }
  /** Общий множитель перезарядки мага (UnitApply_MagicCooltimeRatio) для этого заклинания */
  get cdGlobal(): number { return W.stats.cdMul * (1 - (W.stats.spellCdr[this.def.id] ?? 0)); }
  /** Размер в формуле оригинала (StartInformation_B): round(100·(100+U+MSizeU+extra)%·clamp((100−(D+MSizeD))%, 0.01))·0.01.
   *  U/D — положительные/отрицательные pct-моды размера заклинания (отрицательные — это D, множитель, а не вычитание). */
  sizeUD(): [number, number] {
    let u = 0, d = 0;
    for (const m of this.mods()) if (m.stat === 'size' && m.op === 'pct') { if (m.v >= 0) u += m.v; else d -= m.v; }
    return [u, d];
  }
  sizeFactor(extraU = 0, base = 100): number {
    const [u, d] = this.sizeUD();
    return Math.round(base * W.stats.sizeK * (100 + u + extraU + W.stats.size * 100) * 0.01 * Math.max(0.01, (100 - d - W.stats.sizeD * 100) * 0.01)) / base;
  }
  /** Σ процентов стата s (для формул оригинала «(100 + U)%») */
  pctOf(s: Stat): number { let p = 0; for (const m of this.mods()) if (m.stat === s && m.op === 'pct') p += m.v; return p; }
  get cdSec(): number { return this.stat('cd', this.data.base.cd ?? 1); }
  /** UnitApply_*Num (StartInformation_B): floor((база + +N) × (100 + U)% × clamp((100 − D)%)) — вниз (fcvtms) */
  get count(): number {
    let add = 0, up = 0, down = 0, mul = 1;
    for (const m of this.mods()) {
      if (m.stat !== 'count') continue;
      if (m.op === 'add' || m.op === 'sec') add += m.v;
      else if (m.op === 'pct') { if (m.v >= 0) up += m.v; else down -= m.v; }
      else if (m.op === 'mul') mul *= m.v;
    }
    up += (W.stats.artFx['countPct:' + this.def.id] ?? 0) * 100;   // 214/486/514 (Мьёльнир, Мех. рука, Снежная корона): NumRatioU в (100+U)%, floor
    const n = ((this.data.base.count ?? 1) + add + W.stats.sc(this.def.id)) * (1 + up / 100) * Math.max(0, 1 - down / 100);
    return Math.max(1, Math.floor(n + 1e-6) * mul);
  }
  /** множитель размера (свой × общий) */
  get sizeMul(): number { return this.stat('size', 1) * W.stats.sizeMul; }
  get durSec(): number { return this.stat('duration', this.data.base.duration ?? 1) * W.stats.durMul; }
  get speedMul(): number { return this.stat('speed', 1); }
  get tickSec(): number { return this.stat('interval', this.data.base.tick ?? 0.5); }

  /**
   * «Созидание» (арт. 57, эффект 123 → Z_Database.CooltimeEditCastNumCondition = 5) и «Пятый элемент» (син. 8).
   * StartInformation_B @0x11c6640: Cond = round(эф.123), Inc = 1 (без артефакта Cond = 9999999, Inc = 0);
   * @0x11c4300: Synergy08_Var = 1 + uniq·0.01 = 1.5 (как Synergy44_Var = 2).
   * Каждая Play_* перед паузой цикла: ApplyDamageRatio = 1; счётчик += Inc; при ≥ Cond → 0, пауза × k (0.5; у EnergyBullet_Com02 0.7),
   * ApplyDamageRatio ×= Synergy08_Var — действует на снаряды следующего цикла. Возвращает множитель паузы.
   */
  fifth(k = 0.5, slot = 0, dmg = true): number {
    const r = this.fifthTick(slot) ? k : 1;
    const ratio = r < 1 && dmg && W.artifacts.synNum(8) ? 1.5 : 1;
    this.fifthR.set(slot, ratio);
    if (slot === 0) this.castDmg = ratio;
    return r;
  }
  /** ApplyDamageRatio отдельной корутины (slot ≠ 0: фантомы Двойника — у каждой свой счётчик) */
  fifthDmg(slot: number) { return this.fifthR.get(slot) ?? 1; }
  private fifthR = new Map<number, number>();
  private fifthTick(slot: number): boolean {
    if (this.once) return false;
    const cond = Math.round(W.stats.artFx[123] ?? 0);
    if (cond <= 0) return false;
    const n = (this.fifthN.get(slot) ?? 0) + 1;
    this.fifthN.set(slot, n >= cond ? 0 : n);
    return n >= cond;
  }

  /** перезарядка по данным (глобальные сокращения применяет Spell.ready) */
  protected readyData(dt: number) { return this.ready(dt, this.cdSec); }

  canEnchant() { return !!this.data.enchant && this.enchants < ENCHANT_MAX; }
}

/**
 * Моды очарования (эффекты ID_08/ID_09 строки заклинания). 179 «Фея»: оригинал при пересчёте
 * (V_Artifact_Manager.c:19627, цикл по списку 8000+ID) берёт значения ×2, если в списке артефактов есть 179
 * (List.Contains(0xb3); поле эффекта 729 игра не читает). Текст окна очарования удваивается так же (V_Ability_Manager.c:6048).
 */
export function enchantMods(d: SpellData): Mod[] {
  const m = d.enchant?.mods ?? [];
  if (!W.artifacts?.hasNum(179)) return m;
  return m.map((x) => ({ ...x, v: x.v * 2, text: x.text.replace(String(Math.abs(x.v)), String(Math.abs(x.v) * 2)) }));
}

/** SpellDef из данных: тексты уровней, свойства — всё из таблиц оригинала */
export function defFromData(d: SpellData, create: (def: SpellDef) => Spell): SpellDef {
  const levelText: Record<number, string[]> = {};
  for (const l of d.levels) levelText[l.level] = l.mods.map((m) => m.text);
  const attrs: Record<number, AttrDef[]> = {};
  for (const lvl of d.propLevels) {
    attrs[lvl] = (d.props[lvl] ?? []).map((p, i) => ({
      id: String(p.id), name: p.name, tint: PROP_TINTS[i % 3],
      lines: [...p.mechanics, ...p.mods.filter((m) => m.op !== 'note').map((m) => m.text)],
    }));
  }
  const def: SpellDef = {
    id: d.key, name: d.ours, icon: 'spell_' + d.key, desc: d.desc,
    kind: d.kind, maxLevel: d.maxLevel, attrLevels: d.propLevels, levelText, attrs,
    create: () => create(def),
  };
  return def;
}
