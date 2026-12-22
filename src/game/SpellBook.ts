import { useSpell } from './lazyTex';
import type { Stats } from './Stats';
import type { Spell, SpellDef, AttrDef } from './spells/Spell';
import { ALL_SPELLS } from './spells/registry';
import { DataSpell, PROP_TINTS } from './spells/DataSpell';
import { COMBOS, SPELL_BY_ID, type ComboData } from '../data/spells_data';
import { ABILITY, MERGE } from '../data/orig';
import { W } from './World';
import { applyEff } from './Artifacts';
import { maxZone, meta, saveMeta } from './Meta';

export const SPELLS: SpellDef[] = ALL_SPELLS;
const KEY_BY_ID: Record<number, string> = Object.fromEntries(Object.values(SPELL_BY_ID).map((d) => [d.id, d.key]));

export interface PassiveDef {
  id: string; name: string; icon: string; max: number;
  text: string[];
  /** k — множитель значений пар (синергия 6 «Оракл» = 1.25; levelup.md §5) */
  apply(s: Stats, k?: number): void;
}

/**
 * «Добавочные» пассивки 9031..9039 (уровни сверх максимума): AbilityStatApply, ветка ≥ 9001 (balance.md §пассивки):
 * эффект = 효과ID_02 строки id, сила = 특수값01; по 9 карт на пассивку (기술 습득01 = 9). [эффект, сила, текст]
 */
export const ADD_PASSIVE: Record<number, [number, number, string]> = {
  31: [4, 3, 'Сила +3%'], 32: [6, 1, 'Перезарядка всех заклинаний -1%'], 33: [20, 10, 'Макс. здоровье +10%'],
  34: [30, 2, 'Скорость передвижения +2%'], 35: [8, 2, 'Размер всех заклинаний +2%'], 36: [10, 3, 'Длительность всех заклинаний +3%'],
  37: [14, 1, 'Шанс критического удара +1%'], 38: [40, 10, 'Радиус сбора предметов +10%'], 39: [15, 5, 'Множитель критического урона +5%'],
};

/** Обычные пассивки оригинала (id 30–39) */
export const PASSIVES: PassiveDef[] = [
  { id: 'p30', name: 'Продвинутая магия', icon: 'pas_30', max: 3, text: ['Урон слияний заклинаний +15%'], apply: (s, k = 1) => { s.comboDmg += 0.15 * k; } },
  { id: 'p31', name: 'Интеллект', icon: 'pas_31', max: 5, text: ['Сила +10%'], apply: (s, k = 1) => { s.atkPct += 0.1 * k; } },
  { id: 'p32', name: 'Быстрый запуск', icon: 'pas_32', max: 3, text: ['Перезарядка всех заклинаний -5%'], apply: (s, k = 1) => s.addCdr(0.05 * k) },
  { id: 'p33', name: 'Живучесть', icon: 'pas_33', max: 5, text: ['Макс. здоровье +20%', 'Исцеление от крупицы жизни +10%'], apply: (s, k = 1) => { s.hpPct += 0.2 * k; s.lifeOrbHeal += 0.1 * k; } },   // лечение 20 % — только при выборе карточки (pick)
  { id: 'p34', name: 'Ускорение', icon: 'pas_34', max: 2, text: ['Скорость передвижения +10%'], apply: (s, k = 1) => { s.speed += 0.1 * k; } },
  { id: 'p35', name: 'Рассеивание', icon: 'pas_35', max: 3, text: ['Размер всех заклинаний +5%'], apply: (s, k = 1) => { s.size += 0.05 * k; } },
  { id: 'p36', name: 'Концентрация', icon: 'pas_36', max: 3, text: ['Длительность всех заклинаний +10%'], apply: (s, k = 1) => { s.duration += 0.1 * k; } },
  { id: 'p37', name: 'Меткость', icon: 'pas_37', max: 3, text: ['Шанс критического удара +5%'], apply: (s, k = 1) => { s.crit += 0.05 * k; } },
  { id: 'p38', name: 'Поиск', icon: 'pas_38', max: 3, text: ['Радиус сбора предметов +33%'], apply: (s, k = 1) => { s.pickup += 0.33 * k; } },
  { id: 'p39', name: 'Разрыв', icon: 'pas_39', max: 3, text: ['Множитель критического урона +15%'], apply: (s, k = 1) => { s.critMult += 0.15 * k; } },
];

const group = (s: Stats, keys: string[], v: number) => keys.forEach((k) => s.addSpellDmg(k, v));

/** Особые («красные») пассивки оригинала 301–324: 1 уровень, редкая карточка */
export const SPECIALS: PassiveDef[] = [
  { id: 's301', name: 'Повелитель огня', icon: 'spas_301', max: 1, text: ['Урон Пламенного ядра, Падения звезды, Пламени пасти, Кипящей земли +25%'], apply: (s) => group(s, ['fireball', 'meteor', 'incinerate', 'lava'], 0.25) },
  { id: 's302', name: 'Туча', icon: 'spas_302', max: 1, text: ['Урон Гнева туч, Разряда, Поля разрядов, Разреза света +25%'], apply: (s) => group(s, ['thunder', 'eshock', 'ezone', 'flash'], 0.25) },
  { id: 's303', name: 'Гнев природы', icon: 'spas_303', max: 1, text: ['Урон Смерча, Ледяной бури, Чёрного прилива, Ледяного венца +25%'], apply: (s) => group(s, ['cyclone', 'blizzard', 'tsunami', 'frostnova'], 0.25) },
  { id: 's304', name: 'Энергетика', icon: 'spas_304', max: 1, text: ['Урон Сгустков силы, Луча бездны, Духов-стражей, Кольца сфер +25%'], apply: (s) => group(s, ['ebolt', 'ray', 'spirit', 'satellite'], 0.25) },
  { id: 's305', name: 'Аркана', icon: 'spas_305', max: 1, text: ['Сила +15%'], apply: (s) => { s.atkPct += 0.15; } },
  { id: 's306', name: 'Ангел-хранитель', icon: 'spas_306', max: 1, text: ['Воскрешений +1', 'Макс. здоровье +30%'], apply: (s) => { s.revives++; W.player.heal(Math.round(s.maxHp * 0.3)); s.hpPct += 0.3; } },   // [20,30]: Button_SelectAbility лечит 30 % макс. HP
  { id: 's307', name: 'Тихое пение', icon: 'spas_307', max: 1, text: ['Перезарядка всех заклинаний -7%'], apply: (s) => s.addCdr(0.07) },
  { id: 's308', name: 'Военная магия', icon: 'spas_308', max: 1, text: ['Сила +8%', 'Размер всех заклинаний +8%'], apply: (s) => { s.atkPct += 0.08; s.size += 0.08; } },
  { id: 's309', name: 'Хранитель времени', icon: 'spas_309', max: 1, text: ['Время действия рун +12%', 'Длительность всех заклинаний +12%'], apply: (s) => { s.runeDur += 0.12; s.duration += 0.12; } },
  { id: 's310', name: 'Первооткрыватель', icon: 'spas_310', max: 1, text: ['Скорость передвижения +3%', 'Радиус сбора +50%'], apply: (s) => { s.speed += 0.03; s.pickup += 0.5; } },
  { id: 's311', name: 'Мощный удар', icon: 'spas_311', max: 1, text: ['Множитель критического урона +30%'], apply: (s) => { s.critMult += 0.3; } },
  { id: 's312', name: 'Печать', icon: 'spas_312', max: 1, text: ['Скорость всех врагов -8%'], apply: (s) => { s.enemySlow += 0.08; } },
  { id: 's313', name: 'Проклятие', icon: 'spas_313', max: 1, text: ['Макс. здоровье всех врагов -6%'], apply: (s) => { s.enemyHpRed += 0.06; } },
  { id: 's314', name: 'Чакра', icon: 'spas_314', max: 1, text: ['Урон всех заклинаний +20%'], apply: (s) => { s.magicDmg += 0.2; } },
  { id: 's315', name: 'Завод маны', icon: 'spas_315', max: 1, text: ['Сферы маны появляются на 20% чаще'], apply: (s) => { s.orbRate += 0.2; } },
  { id: 's316', name: 'Доктор', icon: 'spas_316', max: 1, text: ['Максимальный уровень +3'], apply: (s) => { s.levelMaxPlus += 3; } },
  { id: 's317', name: 'Магия крови', icon: 'spas_317', max: 1, text: ['Приумножение атаки +10%', 'Восстановление здоровья -0,25%/с'], apply: (s) => { s.amp += 0.1; s.regen -= 0.0025; } },
  { id: 's318', name: 'Адреналин', icon: 'spas_318', max: 1, text: ['Сила, шанс крита и скорость +5%'], apply: (s) => { s.atkPct += 0.05; s.crit += 0.05; s.speed += 0.05; } },
  { id: 's319', name: 'Джаггернаут', icon: 'spas_319', max: 1, text: ['Сила +10%', 'Получаемый урон -15%'], apply: (s) => { s.atkPct += 0.1; s.addArmor(0.15); } },
  { id: 's320', name: 'Священник', icon: 'spas_320', max: 1, text: ['Макс. здоровье врагов -3%', 'Восстановление здоровья +0,3%/с'], apply: (s) => { s.enemyHpRed += 0.03; s.regen += 0.003; } },
  { id: 's321', name: 'Жуть', icon: 'spas_321', max: 1, text: ['Здоровье элитных врагов -10%'], apply: (s) => { s.eliteHpU -= 10; } },
  { id: 's322', name: 'Аристократ', icon: 'spas_322', max: 1, text: ['Рядом появляется сундук с сокровищами'], apply: () => { const P = W.player; W.pickups.chest(P.x + 70, P.y); } },
  // Button_SelectAbility при особой 323 (X_Select_Ability.c:1824): каждая дополнительная пассивка 31–39 получает +1 уровень
  // (9031–9039 в Learn, −1 копия, LevelAdd +1), пока есть копии и LevelAdd < ApplyLevelAddMax; обычные пассивки не трогает
  { id: 's323', name: 'Наставник', icon: 'spas_323', max: 1, text: ['Все дополнительные пассивки получают +1 уровень'], apply: (s) => {
    const P = W.player, B = W.book;
    for (let id = 31; id <= 39; id++) {
      if (!(B.addLeft[id - 30] > 0 && P.levelAdd < P.levelAddMax)) continue;
      B.addLeft[id - 30]--; P.levelAdd++; B.learn.push(9000 + id);
      applyEff(s, ADD_PASSIVE[id][0], ADD_PASSIVE[id][1]);
    }
  } },
  { id: 's324', name: 'Флорист', icon: 'spas_324', max: 1, text: ['Скидка у Торговца +7%'], apply: (s) => { s.merchantCostRatio -= 7; } },
];

export interface Choice {
  kind: 'spell' | 'passive' | 'heal' | 'enchant' | 'combo' | 'special';
  id: string;
  /** id оригинала (Dictionary_Ability; у слияния — 10000 + j) */
  oid: number;
  icon: string;
  title: string;
  level: number;          // уровень, который будет получен
  lines: string[];
  isNew: boolean;
  attr: boolean;          // этот уровень даёт выбор свойства
  combo?: ComboData;
  /** «добавочная» пассивка 9031..9039 (уровень сверх максимума, 추가패시브) */
  add?: boolean;
}

/** Экран левел-апа, собранный по V_Ability_Manager.Create_Ability (levelup.md §2) */
export interface LevelScreen {
  choices: Choice[];
  /** «Вернуть N% маны»: N и доступна ли кнопка (AbilityRetrunNum ≤ ApplyManaRepayUseNum) */
  refundPct: number;
  refundOn: boolean;
  /** List_ApplyMagicComPossible — кнопка «Слияние» мигает, если не пусто */
  merges: ComboData[];
  /** экран особых пассивок («Единорог»): уровень не растёт */
  special?: boolean;
  /** класс 6 (Арканист): кнопки возврата нет (Create_Ability: hide(exitBtn)) */
  noRefund?: boolean;
  /** IsRandomMagicUp: заголовок «Выбор заклинания», одна карточка, выход «Не изучать» (без возврата маны) */
  random?: boolean;
}

const SPELL_IDS = new Set(Object.keys(KEY_BY_ID).map(Number));
const DEF_BY_OID = (oid: number) => SPELLS.find((d) => d.id === KEY_BY_ID[oid]);
/** Group «каждый уровень одно и то же» / «колонка = уровень» живут в данных уровней заклинаний 2.2 (сверено с levelup.md §5) */
const randInt = (a: number, b: number) => a + Math.floor(Math.random() * (b - a)); // Random.Range(int): b не включается
/** Слияния 26–28 в оригинале закрыты до зоны 4 (Game_AreaMaxNum ≤ 3) — решение Дениса 2026-11-26: в 3.0 открыты всегда. 60 — только после 26 и ровно 2 слияний (условие зоны ≥ 7 снято). */

/** Демо 3.0 beta (решение Дениса 2026-11-26): игроку предлагаются только эти слияния, остальные включим позже */
export const BETA_MERGES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63]);

/**
 * Донор слияния замолкает: секция слияний StartInformation_B в ветке Contains(10000+id) делает StopCoroutine
 * корутин донора / SetActive(false) его объектов. Проход по всем веткам — research/tools/merge_stops.py
 * (итог research/merge_stops.txt, HOLES.md Г7). Не гасят донора только эти ветки: 9 и 57 (Щит не гасят корутиной, но ставят ShieldAllOFF → Shield.normalOn выключает щит),
 * 26 (Маг. круг не трогают; 28 обнуляет его уровень → Stop Play_MagicCircle). Доноры-пассивки (18, 27, 40) не заклинания.
 */
const DONOR_KEEP = new Set([9, 26, 57]);

export class SpellBook {
  spells = new Map<string, Spell>();
  passives = new Map<string, number>();
  specials = new Set<string>();
  /** изученные слияния и заклинания-доноры, ушедшие в слияние (больше не предлагаются) */
  fusions = new Set<number>();
  consumed = new Set<string>();
  /** очарованные заклинания (ID оригинала 1–21): метка 8000+ID в List_AllyAbilityLearn — ставится и на неизученные */
  enchanted = new Set<number>();

  // ---- состояние оригинала (Z_Database) ----
  /** List_AllyAbilityLearn: заклинания, пассивки, свойства (361+), особые (301+), слияния (10000+j) */
  learn: number[] = [];
  /** List_AllyAbilityPossible: id с повторами, одна копия = один оставшийся уровень */
  possible: number[] = [];
  private armaOn = false;
  private advOn = false;
  /** AbilityRetrunNum — возвратов подряд; AbilityRetrunRatio; AbilityReturn_ID1..4 */
  refunds = 0;
  private returnRatio = 1;
  private returnIds: number[] = [];
  /** MagicComLearnNum */
  mergeNum = 0;
  /** List_SpecialPassive_ID / _Level (C_Battle_Manager.Start) */
  private spId: number[] = [];
  private spLv: number[] = [];
  /** List_SpecialPassivePlus_ID: 6 особых вне расписания — экран «Единорога» */
  private spPlus: number[] = [];
  /** Game_BattleClassID */
  classId = 0;
  /** List_ApplyUltimatePossible: слияния, чей ультимейт можно взять (Button_MagicCom_Decision, levelup.md §7b) */
  ultPossible: number[] = [];
  /** List_ApplyUltimateON: взятый ультимейт (номер слияния), 0 — нет. В забеге он один */
  ultOn = 0;

  constructor() {
    // Z_Database.ResetInformation: пул = все id 1..39 с 요구레벨 0, по 최대레벨 копий
    for (let id = 1; id <= 39; id++) {
      const a = ABILITY[id];
      if (a && a.reqLevel === 0) for (let k = 0; k < a.maxLevel; k++) this.possible.push(id);
    }
    this.rollSpecialSchedule();
  }

  /** Расписание особых пассивок и «Очарования» на забег (levelup.md §4, C_Battle_Manager$$Start) */
  private rollSpecialSchedule() {
    this.spId = []; this.spLv = [];
    const A = [301, 302, 303, 304], B: number[] = [], L: number[] = [], L1: number[] = [], L2: number[] = [];
    for (let i = 301; i <= 324; i++) B.push(i);
    // C_Battle_Manager.Start: особая пассивка из мастерства класса не выпадает (у нас мастерство всегда полное)
    const c = this.classId;
    const rmB = (v: number) => { const i = B.indexOf(v); if (i >= 0) B.splice(i, 1); };
    if (c === 8) rmB(306);
    if (c === 18) rmB(307);
    if (c === 14) rmB(316);
    for (let i = 5; i <= 100; i++) L.push(i);
    for (let i = 10; i <= 50; i++) L1.push(i);
    for (let i = 51; i <= 100; i++) L2.push(i);
    const take = (arr: number[]) => arr.splice(randInt(0, arr.length), 1)[0];
    const del = (arr: number[], v: number) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); };
    for (let s = 0; s < 12; s++) {
      let id: number, lv: number;
      if (s <= 2) { id = take(A); del(B, id); lv = take(L); }
      else if (s <= 4) { id = take(B); lv = take(L1); del(L, lv); }
      else if (s <= 6) { id = take(B); lv = take(L2); del(L, lv); }
      else if (s <= 8) { id = take(B); lv = take(L); }
      else if (s === 9) { id = 329; lv = take(L1); del(L, lv); }
      else if (s === 10) { id = 329; lv = take(L2); del(L, lv); }
      else { id = 329; lv = take(L); }
      this.spId.push(id); this.spLv.push(lv);
    }
    this.spPlus = [];
    for (let i = 0; i < 6; i++) this.spPlus.push(take(B));
  }

  /** List_AllyMagicLevel[id]: сколько раз изучено id + свойства этого заклинания */
  magicLevel(id: number) {
    let n = 0;
    for (const x of this.learn) if (x === id || (x >= 361 && x < 7000 && ABILITY[x]?.parent === id)) n++;
    return n;
  }

  add(def: SpellDef) {
    useSpell(def.id);
    const sp = def.create();
    this.spells.set(def.id, sp);
    if (sp instanceof DataSpell && this.enchanted.has(sp.data.id)) sp.enchants = 1;
    sp.onChange();
    this.syncOvermind();
    return sp;
  }

  /**
   * 26 «Сверхразум» — ветка Contains(10026) в StartInformation_B (VA 0x11c2760…0x11c40a4): локальные копии
   * Learn и List_AllyMagicLevel, по которым запускаются корутины, подменяются: Learn' = слияния 10000+j и их traitA
   * (+ 362–367, если основа — Маг. пуля), MagicLevel' = 1 только у заклинаний-основ слияний (파생기술ID traitA), прочие 0.
   * Итог: кастуют только основы слияний, поведение меняют только свойства-основы. Прибавки свойств к статам
   * (AbilityStatApply) не трогаются.
   */
  overmindProps: Set<number> | null = null;
  private overmindBases = new Set<number>();
  syncOvermind() {
    if (!this.globalCombos.has(26)) { this.overmindProps = null; return; }
    const props = new Set<number>(), bases = new Set<number>();
    for (const x of this.learn) {
      const m = x > 10000 && x < 10100 ? MERGE[x - 10000] : undefined;
      if (!m?.traitA) continue;
      props.add(m.traitA);
      const sp = ABILITY[m.traitA]?.parent ?? 0;
      if (sp) bases.add(sp);
    }
    if (bases.has(1)) for (let i = 362; i <= 367; i++) if (this.learn.includes(i)) props.add(i);
    this.overmindProps = props; this.overmindBases = bases;
    const donors = new Set<string>();
    for (const id of this.fusions) {
      const c = COMBOS.find((k) => k.id === id);
      if (c && !DONOR_KEEP.has(id)) donors.add(KEY_BY_ID[c.donor.spell]);
    }
    for (const [key, sp] of this.spells) {
      const oid = sp instanceof DataSpell ? sp.data.id : 0;
      const on = this.overmindBases.has(oid) && !donors.has(key);
      if (!on && !sp.off) { sp.off = true; sp.destroy(); }
      else if (on && sp.off) sp.off = false;
      sp.onChange();
    }
  }

  /** Стартовое заклинание забега: как изученная карточка (Learn + 1 копия из пула) */
  learnStart(oid: number) {
    this.learn.push(oid);
    this.dropCopy(oid);
    const def = DEF_BY_OID(oid);
    if (def && !this.spells.has(def.id)) this.add(def);
  }

  /** Класс забега: пары «−id : уровни» строки Dictionary_Class (List_AllyMagicLevel[id] += v) */
  learnClass(list: [number, number][]) {
    for (const [oid, v] of list) {
      const n = Math.round(v);
      if (oid >= 301 && oid <= 324) {
        if (this.specials.has('s' + oid)) continue;
        this.learn.push(oid);
        this.specials.add('s' + oid);
        SPECIALS.find((p) => p.id === 's' + oid)?.apply(W.stats);
        continue;
      }
      if (oid >= 30 && oid <= 39) {
        const def = PASSIVES.find((p) => p.id === 'p' + oid)!;
        for (let k = 0; k < n; k++) { this.learn.push(oid); this.dropCopy(oid); def.apply(W.stats, this.passiveK()); }
        this.passives.set(def.id, this.magicLevel(oid));
        continue;
      }
      const def = DEF_BY_OID(oid);
      if (!def) continue;
      for (let k = 0; k < n; k++) { this.learn.push(oid); this.dropCopy(oid); }
      const sp = this.spells.get(def.id) ?? this.add(def);
      sp.level = this.magicLevel(oid);
      sp.onChange();
    }
  }

  /** Класс выбран — расписание особых пассивок заново (в оригинале класс известен до C_Battle_Manager.Start) */
  setClass(id: number) { this.classId = id; this.rollSpecialSchedule(); }

  dropCopy(id: number) { const i = this.possible.indexOf(id); if (i >= 0) this.possible.splice(i, 1); }

  update(dt: number) {
    for (const s of this.spells.values()) if (!s.off) s.update(dt);
    if (this.globalCombos.size && (this.globT -= dt) <= 0) { this.globT = 0.5; this.applyGlobal(); }
  }

  /** Сверхразум: за каждый уровень заклинаний приумножение +1,5%, размер +0,5%, КД −0,3%. Врата: сила +20% за каждое слияние. */
  private applyGlobal() {
    const s = W.stats, g = this.globApplied;
    // L = Σ List_AllyMagicLevel[1..21] (StartInformation_B @0x11c3938): уровни заклинаний вместе с их свойствами
    let lv = 0;
    for (let id = 1; id <= 21; id++) lv += this.magicLevel(id);
    const want = {
      amp: this.globalCombos.has(26) ? 0.015 * lv : 0,
      size: this.globalCombos.has(26) ? 0.005 * lv : 0,
      cdr: this.globalCombos.has(26) ? Math.min(0.99, 0.003 * lv) : 0,
      atk: this.globalCombos.has(28) ? 0.2 * this.fusions.size : 0,
    };
    // 60: L = сумма уровней всех изученных заклинаний (StartInformation_B @0x11c39a0)
    if (this.globalCombos.has(60)) {
      let sum = 0;
      for (const id of SPELL_IDS) sum += this.magicLevel(id);
      s.deusDmg = sum * 0.01;
      s.deusCd = Math.min(0.9, sum * 0.001);
    }
    s.amp += want.amp - g.amp; s.size += want.size - g.size; s.atkPct += want.atk - g.atk;
    if (want.cdr !== g.cdr) { s.cdr = 1 - (1 - s.cdr) / (1 - g.cdr) * (1 - want.cdr); }
    this.globApplied = want;
  }

  /** слияния, где основа — пассивка (Сверхразум 26, Врата созидания 28): общий эффект, не привязанный к заклинанию */
  globalCombos = new Set<number>();
  private globT = 0;
  private globApplied = { amp: 0, size: 0, cdr: 0, atk: 0 };

  /** Квота слияний: эффект 35 + 1 за уровни > 23, > 48, > 73 */
  comboQuota() {
    const L = W.player.level;
    return Math.round(W.stats.artFx[35] ?? 0) + (L > 23 ? 1 : 0) + (L > 48 ? 1 : 0) + (L > 73 ? 1 : 0);
  }

  /** List_ApplyMagicComPossible (Create_Ability, levelup.md §2 шаг 3) */
  availableMerges(): number[] {
    if (this.comboQuota() <= this.mergeNum || this.learn.includes(10060)) return []; // после 60 слияний нет
    const learned = this.learn.slice();
    const rm = (v: number) => { const i = learned.indexOf(v); if (i >= 0) learned.splice(i, 1); };
    for (const x of this.learn) {
      if (x <= 10000) continue;
      const m = MERGE[x - 10000];
      if (!m) continue;
      rm(m.traitA); rm(m.traitB);
      if (ABILITY[m.traitA]?.parent === 1 || ABILITY[m.traitB]?.parent === 1) for (let i = 362; i <= 367; i++) while (learned.includes(i)) rm(i);
    }
    const out: number[] = [];
    for (let j = 1; j <= 63; j++) {
      if (!BETA_MERGES.has(j)) continue;
      const m = MERGE[j];
      if (!m || !m.traitA || !m.traitB) continue;
      if (!learned.includes(m.traitA) || !learned.includes(m.traitB) || learned.includes(10000 + j)) continue;
      const a = ABILITY[m.traitA], b = ABILITY[m.traitB];
      if (this.magicLevel(a.parent) < a.maxLevel || this.magicLevel(b.parent) < b.maxLevel) continue;
      out.push(j);
    }
    // 60 «Деус экс махина»: без ингредиентов — «слияние 26 + ровно 2 слияния» (levelup.md, Button_MagicCom_Decision)
    if (this.mergeNum === 2 && this.learn.includes(10026)) out.push(60);
    return out;
  }

  /** V_Ability_Manager.Create_Ability — обычный уровень (levelup.md §2) */
  buildScreen(): LevelScreen {
    const L = W.player.level, s = W.stats;
    // 1) Армагеддон — с уровня 6;  2) «Продвинутая магия» — после 2 слияний
    if (!this.armaOn && L >= ABILITY[14].reqLevel) {
      this.armaOn = true;
      for (let k = ABILITY[14].maxLevel - this.learn.filter((x) => x === 14).length; k > 0; k--) this.possible.push(14);
    }
    if (!this.advOn && this.mergeNum >= 2) {
      this.advOn = true;
      for (let k = ABILITY[30].maxLevel - this.learn.filter((x) => x === 30).length + Math.round(s.artFx[113] ?? 0); k > 0; k--) this.possible.push(30);
    }
    // возврат маны: AbilityRetrunRatio 1 / 0.5 / 0.2 по числу возвратов подряд (≥ 3 — не меняется)
    if (W.player.level >= W.player.levelMax) return this.buildAddScreen();
    this.returnRatio = this.refunds === 0 ? 1 : this.refunds === 1 ? 0.5 : this.refunds === 2 ? 0.2 : this.returnRatio;
    const repay = 20 + (s.artFx[61] ?? 0);
    const repayUse = Math.round((s.artFx[121] ?? 0) + 2);
    // 3 карточки, 4-я — с шансом эффекта 58
    let n = s.extraCardChance >= randInt(1, 101) ? 4 : 3;
    // класс 6: без кнопки возврата и без весов (levelup.md §2).
    // Тип Б, решение Дениса 2026-12-22: Арканист — 1 карточка, +2 %/ур. (в оригинале 2, с шансом 4-й — 3)
    const arc = this.classId === 6;
    if (arc) n = 1;
    const pool = [...new Set(this.possible)];
    if (arc && L <= 3) for (let i = pool.length - 1; i >= 0; i--) if (pool[i] >= 31 && pool[i] <= 39) pool.splice(i, 1);
    if (!arc && pool.length >= 5) {
      if (L <= 3) for (let i = pool.length - 1; i >= 0; i--) if (pool[i] >= 31 && pool[i] <= 39) pool.splice(i, 1);
      for (const r of this.returnIds) { const i = pool.indexOf(r); if (i >= 0) pool.splice(i, 1); }
      this.returnIds = [];
      const base = pool.length;
      for (let k = 0; k < base; k++) {
        const id = pool[k];
        if (!this.learn.includes(id)) continue;
        const w = ABILITY[id].type === 'magic' ? 7 : ABILITY[id].type === 'passive' ? 5 : 0;
        for (let c = 0; c < w; c++) pool.push(id);
      }
    }
    const ids: number[] = [];
    for (let slot = 0; slot < n && pool.length; slot++) {
      const id = pool[randInt(0, pool.length)];
      for (let i = pool.length - 1; i >= 0; i--) if (pool[i] === id) pool.splice(i, 1);
      ids.push(id);
    }
    // особая пассивка / «Очарование» по расписанию — в слот 0
    const si = this.spLv.indexOf(L + 1);
    if (si >= 0 && this.refunds === 0 && ids.length) ids[0] = this.spId[si];
    const choices = ids.map((id) => this.card(id)).filter((c): c is Choice => !!c);
    // пустой пул оригинал не обрабатывает (исключение); у нас — передышка, чтобы игра не встала
    if (!choices.length) choices.push({ kind: 'heal', id: 'heal', oid: 0, icon: 'life_heart', title: 'Передышка', level: 0, lines: ['Восстановить 30% здоровья'], isNew: false, attr: false });
    const merges = this.availableMerges().map((j) => COMBOS.find((c) => c.id === j)).filter((c): c is ComboData => !!c);
    return {
      choices,
      refundPct: Math.max(0, Math.min(100, Math.floor(repay * this.returnRatio))),
      refundOn: this.refunds <= repayUse,
      merges,
      noRefund: arc,
    };
  }

  /** Create_Ability, IsRandomMagicUp (levelup.md §2): AbilityNum = 1 из Distinct(List_AllyAbilityPossible), без весов */
  buildRandomScreen(): LevelScreen {
    const pool = [...new Set(this.possible)];
    const c = pool.length ? this.card(pool[randInt(0, pool.length)]) : null;
    return { choices: c ? [c] : [], refundPct: 0, refundOn: true, merges: [], random: true };
  }

  /** Create_Ability, IsSpecialMagicUp (levelup.md §2): 3 (4) первых из List_SpecialPassivePlus_ID; кнопка возврата — обычная */
  buildSpecialScreen(): LevelScreen {
    const s = W.stats;
    let n = s.extraCardChance >= randInt(1, 101) ? 4 : 3;
    if (this.classId === 6) n = 1; // Тип Б, решение Дениса 2026-12-22: Арканист — 1 карточка, +2 %/ур.
    this.returnRatio = this.refunds === 0 ? 1 : this.refunds === 1 ? 0.5 : this.refunds === 2 ? 0.2 : this.returnRatio;
    return {
      choices: this.spPlus.slice(0, n).map((id) => this.card(id)).filter((c): c is Choice => !!c),
      refundPct: Math.max(0, Math.min(100, Math.floor((20 + (s.artFx[61] ?? 0)) * this.returnRatio))),
      refundOn: this.refunds <= Math.round((s.artFx[121] ?? 0) + 2),
      merges: [],
      special: true,
      noRefund: this.classId === 6,
    };
  }

  /** List_AllyMagicAddLevel[1..9]: остаток «добавочных» карт пассивок 31..39 (ResetInformation: 기술 습득01 = 9) */
  addLeft = [0, 9, 9, 9, 9, 9, 9, 9, 9, 9];

  /** Множитель пассивок: синергия 6 «Оракл» (Array_SynergyVar[6] = 25 → ×1.25) */
  passiveK() { return W.artifacts.synNum(6) ? 1.25 : 1; }

  /** «Оракл» получен: AbilityStatApply пересчитывает всё заново — уже изученные уровни пассивок тоже ×1.25 */
  oracleRetro() {
    for (const p of PASSIVES) { const n = this.magicLevel(Number(p.id.slice(1))); for (let i = 0; i < n; i++) p.apply(W.stats, 0.25); }
  }

  /** Эффект 113 (артефакт 122 «Кубики»): v раз в Learn добавляются 30..39 — +1 уровень каждой обычной пассивки
   *  (V_Artifact_Manager.Button_Artifact_Select @0x122b…, ветка ID_01 == 0x71); копии в пуле не убираются → макс. уровень +v */
  freePassives(v: number) {
    for (let r = 0; r < v; r++) for (let id = 30; id <= 39; id++) {
      const def = PASSIVES.find((p) => p.id === 'p' + id)!;
      this.learn.push(id);
      this.passives.set(def.id, this.magicLevel(id));
      def.apply(W.stats, this.passiveK());
    }
  }

  /** Create_Ability, IsAbilityLevelAddUp (levelup.md §2): только «добавочные» пассивки с остатком ≥ 1 */
  private buildAddScreen(): LevelScreen {
    const s = W.stats;
    this.returnRatio = this.refunds === 0 ? 1 : this.refunds === 1 ? 0.5 : this.refunds === 2 ? 0.2 : this.returnRatio;
    const pool: number[] = [];
    for (let i = 1; i <= 9; i++) if (this.addLeft[i] >= 1) pool.push(30 + i);
    let n = s.extraCardChance >= randInt(1, 101) ? 4 : 3;
    if (this.classId === 6) n = 1; // Тип Б, решение Дениса 2026-12-22: Арканист — 1 карточка, +2 %/ур.
    const ids: number[] = [];
    for (let k = 0; k < n && pool.length; k++) ids.push(pool.splice(randInt(0, pool.length), 1)[0]);
    const choices: Choice[] = ids.map((id) => {
      const p = PASSIVES.find((x) => x.id === 'p' + id)!;
      return { kind: 'passive', id: p.id, oid: id, icon: p.icon, title: p.name, level: this.magicLevel(id) + 9 - this.addLeft[id - 30] + 1, lines: [ADD_PASSIVE[id][2]], isNew: false, attr: false, add: true };
    });
    if (!choices.length) choices.push({ kind: 'heal', id: 'heal', oid: 0, icon: 'life_heart', title: 'Передышка', level: 0, lines: ['Восстановить 30% здоровья'], isNew: false, attr: false });
    return {
      choices,
      refundPct: Math.max(0, Math.min(100, Math.floor((20 + (s.artFx[61] ?? 0)) * this.returnRatio))),
      refundOn: this.refunds <= Math.round((s.artFx[121] ?? 0) + 2),
      merges: this.availableMerges().map((j) => COMBOS.find((c) => c.id === j)).filter((c): c is ComboData => !!c),
      noRefund: this.classId === 6,
    };
  }

  /** Карточка по id оригинала (X_Select_Ability.OnEnable) */
  private card(id: number): Choice | null {
    const a = ABILITY[id];
    if (!a) return null;
    if (SPELL_IDS.has(id)) {
      const def = DEF_BY_OID(id)!;
      const ml = this.magicLevel(id);
      if (ml === 0) return { kind: 'spell', id: def.id, oid: id, icon: def.icon, title: def.name, level: 1, lines: [def.desc], isNew: true, attr: false };
      const lvl = ml + 1;
      const attr = lvl === a.traitA || lvl === a.traitB || lvl === a.traitC;
      return { kind: 'spell', id: def.id, oid: id, icon: def.icon, title: def.name, level: lvl, lines: attr ? ['Можно изучить свойство!'] : def.levelText[lvl] ?? [], isNew: false, attr };
    }
    if (id >= 30 && id <= 39) {
      const p = PASSIVES.find((x) => x.id === 'p' + id)!;
      const lvl = this.magicLevel(id) + 1;
      return { kind: 'passive', id: p.id, oid: id, icon: p.icon, title: p.name, level: lvl, lines: p.text, isNew: lvl === 1, attr: false };
    }
    if (id === 329) return { kind: 'enchant', id: 'enchant', oid: 329, icon: 'enchant', title: a.name, level: 0, lines: a.lines.map((l) => l.text), isNew: false, attr: false };
    if (id >= 301 && id <= 324) {
      return { kind: 'special', id: 's' + id, oid: id, icon: 'spas_' + id, title: a.name, level: 0, lines: a.lines.map((l) => l.text.replace(/[[\]]/g, '').replace(/[〈〉]/g, '')), isNew: false, attr: false };
    }
    return null;
  }

  /**
   * Выбор карточки (X_Select_Ability.Button_SelectAbility): уровень персонажа +1, карточка в Learn, −1 копия из пула.
   * Свойство: id заклинания в Learn не идёт — вернуть 3 фиксированных свойства (Start_AbilityCh), их выбор → chooseAttr.
   */
  pick(c: Choice, special = false): { spell: Spell; options: AttrDef[] } | null {
    const P = W.player;
    if (!special && c.add) P.levelAdd++; // 추가패시브: растёт LevelAdd, не Level (@0x1144464)
    else if (!special) {
      P.level++; // Button_SelectAbility: на экране особых уровень не растёт
      this.archChest();
    }
    this.refunds = 0;
    if (c.add) {
      // Button_SelectAbility: MagicAddLevel[id−30] −= 1; Learn += id + 9000 → AbilityStatApply ≥ 9001: эффект 효과ID_02 силой 특수값01
      const [e, v] = ADD_PASSIVE[c.oid];
      this.addLeft[c.oid - 30]--;
      this.learn.push(9000 + c.oid);
      if (e === 20) P.heal(Math.round(W.stats.maxHp * 0.2)); // Unit_HpRecovery: сумма пар эффекта 20 строки id (33: 20 %)
      applyEff(W.stats, e, v);
      return null;
    }
    if (c.kind === 'heal') { P.heal(W.stats.maxHp * 0.3); return null; }
    if (c.kind === 'enchant') { this.learn.push(329); return null; } // окно выбора открывает GameScene
    if (c.kind === 'special') {
      this.learn.push(c.oid);
      this.specials.add(c.id);
      SPECIALS.find((p) => p.id === c.id)?.apply(W.stats);
      return null;
    }
    this.dropCopy(c.oid);
    if (c.kind === 'passive') {
      const def = PASSIVES.find((p) => p.id === c.id)!;
      this.learn.push(c.oid);
      this.passives.set(def.id, this.magicLevel(c.oid));
      // эффект 20 строки карточки 33 (X_Select_Ability.c:1305): лечение при выборе; «Кубики» и пересчёт «Оракла» не лечат
      if (def.id === 'p33') P.heal(Math.round(W.stats.maxHp * 0.2 * this.passiveK()));
      def.apply(W.stats, this.passiveK());
      return null;
    }
    const def = DEF_BY_OID(c.oid)!;
    if (c.attr) {
      const sp = this.spells.get(def.id)!;
      const ml = this.magicLevel(c.oid) + 1;
      const a = ABILITY[c.oid];
      const ch = ml === a.traitA ? 0 : ml === a.traitB ? 1 : 2;
      // Start_AbilityCh: первое свойство этого заклинания + (0,1,2) или (3,4,5)
      let first = 0;
      for (let id = 361; id < 700; id++) if (ABILITY[id]?.parent === c.oid && ABILITY[id].type === 'trait') { first = id; break; }
      const ids = [0, 1, 2].map((k) => first + ch * 3 + k);
      const all = Object.values(def.attrs).flat();
      const options = ids.map((id, i): AttrDef => {
        const o = all.find((x) => x.id === String(id));
        return o ?? { id: String(id), name: ABILITY[id]?.name ?? '?', lines: (ABILITY[id]?.lines ?? []).map((l) => l.text), tint: PROP_TINTS[i] };
      });
      return { spell: sp, options };
    }
    this.learn.push(c.oid);
    const sp = this.spells.get(def.id);
    if (!sp) { this.add(def); return null; }
    sp.level = this.magicLevel(c.oid);
    sp.onChange();
    return null;
  }

  /** Выбрано свойство: id свойства в Learn поднимает уровень заклинания на 1 (пара −N:1) */
  chooseAttr(sp: Spell, a: AttrDef) {
    this.learn.push(Number(a.id));
    sp.attrs.add(a.id);
    const oid = Number(Object.entries(KEY_BY_ID).find(([, k]) => k === sp.def.id)?.[0]);
    sp.level = this.magicLevel(oid);
    sp.onChange();
  }

  /** «Вернуть N% маны» (V_Ability_Manager.Button_AbilityExit, levelup.md §6b). Уровень не растёт. */
  refund(scr: LevelScreen) {
    const P = W.player;
    if (!scr.special) this.refunds++; // Button_AbilityExit: IsSpecialMagicUp не считается возвратом
    P.xp += P.xpNeed * Math.max(0, Math.min(1, scr.refundPct / 100));
    if (P.xp >= P.xpNeed) { P.xp -= P.xpNeed; P.pendingLevels++; } // ApplyLevelUpNum += 1 — сразу новый экран
    if (!scr.special) this.returnIds = scr.choices.slice(0, 4).map((c) => c.oid).filter((id) => id > 0 && id <= 45);
  }

  /** Класс 19 (Археолог): каждый 20-й уровень — сундук рядом, CreateItem_Character(5, 1). Проверка X_Select_Ability.c:1932/2181,
   *  V_Ability_Manager.c:49258/62011: (L·0xCCCCCCCD + 0x19999998) ror 2 < 0xCCCCCCD — это L % 20 == 0 (как в тексте класса) */
  private archChest() { if (this.classId === 19 && W.player.level % 20 === 0) W.pickups.chestAt(5); }

  /** Button_MagicCom_Decision: уровень +1, слияние в Learn */
  learnMerge(c: ComboData) {
    W.player.level++;
    this.archChest();
    this.learn.push(10000 + c.id);
    this.mergeNum++;
    this.refunds = 0;
    this.applyCombo(c);
    this.checkUlt(c);
  }

  /** Button_MagicCom_Decision: Game_AreaMaxNum ≥ 12, ультимейта ещё нет, 궁극기 조건 = класс забега = подопытный
   *  (условие 25 — только подопытный «Тыквоголовый Джек»), levelup.md §7b */
  checkUlt(c: ComboData) {
    const u = c.ultimate;
    if (!u || !u.classId || this.ultOn || maxZone() < 12 || this.ultPossible.includes(c.id)) return;
    const ok = u.classId === 25 ? meta.sel === 25 : u.classId === this.classId && u.classId === meta.sel;
    if (ok) this.ultPossible.push(c.id);
  }

  /** Create_Ability: Level == 99 и список не пуст → вместо карточек экран ультимейта (Obj_CanvasUltimate) */
  ultReady() { return W.player.level === 99 && !this.ultOn && this.ultPossible.length > 0; }

  /** Button_Ultimate_Decision @0x1116ae0: уровень +1, ультимейт в List_ApplyUltimateON и в книгу, AbilityRetrunNum = 0 */
  learnUlt(j: number) {
    const P = W.player;
    P.level++;
    this.archChest();
    this.ultOn = j;
    if (!meta.ultBook.includes(j)) { meta.ultBook.push(j); saveMeta(); }
    // StartInformation_B пересчитывает ветку ульты: перезапуск основы слияния, как в applyCombo
    const c = COMBOS.find((x) => x.id === j);
    const base = c && this.spells.get(KEY_BY_ID[c.base.spell]);
    if (base) { base.destroy(); base.onChange(); }
    this.refunds = 0;
  }

  /** Слияние: основа получает модификаторы и механику слияния. Learn донора не трогается (AbilityStatApply ≥ 10001
   *  только применяет эффекты ID_01..), но его атака гаснет (StartInformation_B, кроме DONOR_KEEP). */
  applyCombo(c: ComboData) {
    this.fusions.add(c.id);
    const base = this.spells.get(KEY_BY_ID[c.base.spell]) as DataSpell | undefined;
    // перезапуск основы: корутины многих заклинаний (Метеор 5, Метель, Вихрь, Огн. шар) выбирают ветку слияния
    // только в начале цикла — без перезапуска слияние, взятое посреди забега, не включалось
    if (base) { base.fusion = c; base.destroy(); base.onChange(); }
    else this.globalCombos.add(c.id);
    if (!DONOR_KEEP.has(c.id)) {
      const donor = this.spells.get(KEY_BY_ID[c.donor.spell]);
      if (donor) { donor.off = true; donor.destroy(); }
    }
    for (const m of c.mods) if (m.stat === 'revive' && m.op === 'add') W.stats.revives += m.v;
    for (const e of MERGE[c.id]?.effects ?? []) {
      if (!e) continue;
      if (e[0] === 35) W.stats.artFx[35] = (W.stats.artFx[35] ?? 0) + e[1]; // квота слияний
      if (e[0] === 106) W.stats.levelMaxPlus += e[1]; // макс. уровень
      // AbilityStatApply ≥ 10001 кладёт ID_01..10 слияния в общий switch эффектов: 16 → приумножение (37 +25 %),
      // 24 → AllyUnitVar_HpRegenRateNum (+0xa4c; 57: −10 = −0,1 %/с). Остальные ID — свойства заклинаний (моды основы).
      if (e[0] === 16 || e[0] === 24) applyEff(W.stats, e[0], e[1]);
    }
    this.globT = 0;
    this.syncOvermind();
  }

  /** Очарование: Button_MagicUpgrade_Decision @0x112fbe0 кладёт 8000+ID — заклинание может быть ещё не изучено,
   *  тогда усиление включится при изучении (add) */
  enchant(oid: number) {
    if (!oid || this.enchanted.has(oid)) return;
    this.enchanted.add(oid);
    const sp = this.spells.get(ALL_SPELLS[oid - 1]?.id ?? '');
    if (sp instanceof DataSpell && sp.canEnchant()) { sp.enchants++; sp.onChange(); }
  }

  /** карточка слияния для показа */
  comboChoice(c: ComboData): Choice {
    const nm = (id: number) => SPELL_BY_ID[id]?.ours ?? PASSIVES.find((p) => p.id === 'p' + id)?.name ?? ABILITY[id]?.name ?? '?';
    const num = String(c.id).padStart(2, '0');
    return {
      kind: 'combo', id: 'combo' + c.id, oid: 10000 + c.id, icon: 'combo_' + num + '_' + c.en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
      title: c.name, level: 0, isNew: false, attr: false, combo: c,
      lines: [...(c.base.spell ? [`${nm(c.base.spell)} + ${nm(c.donor.spell)}`] : []), ...c.mechanics, ...c.mods.filter((m) => m.op !== 'note').map((m) => m.text)],
    };
  }

  destroy() { for (const s of this.spells.values()) s.destroy(); this.spells.clear(); }
}
