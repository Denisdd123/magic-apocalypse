import { JOURNAL, RESEARCH, RESEARCH_COST, SUBJECTS, SUBJECT_PRICE, ZONE_REWARD } from '../data/meta';
import { applyEff, artifactIdByNum } from './Artifacts';
import { W } from './World';

/**
 * Мета-прогресс оригинала между забегами (docs/orig/META_RESEARCH.md): золото, алмазы, «Подопытные», «Исследование».
 * Сохранение — свой ключ localStorage (старые ключи игры, напр. ma_class, не трогаем). Поля оригинала (Z_Database):
 * Game_Money_Gold / Game_Money_Gem, Array_ExperimentON[1..25], Game_ApplyExperimentID, Array_Research_Level[1..22],
 * Game_ResearchLevel (куплено очков; свободные Game_ResearchPoint = куплено − вложено), Array_JournalProgress.
 */
const KEY = 'ma_meta';
const VER = 1;

export interface MetaSave {
  v: number;
  gold: number;
  gems: number;
  /** Array_ExperimentON: индекс = номер подопытного − 1 */
  subj: boolean[];
  /** Game_ApplyExperimentID (1…25), по умолчанию 1 (Z_Database$$Awake) */
  sel: number;
  /** Array_Research_Level: индекс = номер пункта − 1 */
  res: number[];
  /** Game_ResearchLevel — сколько очков куплено за всё время */
  bought: number;
  /** Array_JournalProgress: выполненные записи дневника (id) */
  journal: number[];
  /** List_Book_Ultimate: номера слияний, чей ультимейт хоть раз выбран (книга ультимейтов) */
  ultBook: number[];
  /** Game_GuideNumA (Z_Database+0x8c4, сохраняется): 0→1→2 — подсказки комбинаций, 2→3 — подсказки ульт A/B (ULT_BOOK.md §3) */
  guideA: number;
  /** Array_AreaBestScoreNum (int[22]): лучшее время забега в секундах; индекс = Game_AreaID (зона 14, сложность 1 — индекс 21, у нас сложности нет) */
  best: number[];
}

function fresh(): MetaSave {
  return { v: VER, gold: 0, gems: 0, subj: SUBJECTS.map((s) => s.n === 1), sel: 1, res: RESEARCH.map(() => 0), bought: 0, journal: [], ultBook: [], guideA: 0, best: new Array(22).fill(0) };
}

function load(): MetaSave {
  const d = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const o = JSON.parse(raw) as Partial<MetaSave>;
    const n = (x: unknown, def: number) => (typeof x === 'number' && isFinite(x) ? x : def);
    d.gold = Math.max(0, Math.floor(n(o.gold, 0)));
    d.gems = Math.max(0, Math.floor(n(o.gems, 0)));
    if (Array.isArray(o.subj)) d.subj = SUBJECTS.map((s, i) => s.n === 1 || !!o.subj![i]);
    d.sel = n(o.sel, 1);
    if (!d.subj[d.sel - 1]) d.sel = 1;
    if (Array.isArray(o.res)) d.res = RESEARCH.map((r, i) => Math.max(0, Math.min(r.max, Math.floor(n(o.res![i], 0)))));
    d.bought = Math.max(0, Math.floor(n(o.bought, 0)));
    const used = d.res.reduce((a, b) => a + b, 0);
    if (d.bought < used) d.bought = used;
    if (Array.isArray(o.journal)) d.journal = o.journal.filter((x) => typeof x === 'number');
    if (Array.isArray(o.ultBook)) d.ultBook = o.ultBook.filter((x) => typeof x === 'number');
    d.guideA = Math.max(0, Math.min(3, Math.floor(n(o.guideA, 0))));
    if (Array.isArray(o.best)) d.best = d.best.map((_, i) => Math.max(0, Math.floor(n(o.best![i], 0))));
  } catch { /* битое сохранение — с нуля */ }
  return d;
}

export const meta: MetaSave = load();
/** Game_AreaMaxNum (Z_GPGSManager.MainMenu_Inf, Z_GPGSManager.c:21283): 1, затем N+1 за каждую полученную запись журнала N
 * (Array_JournalProgress[N] = 1 в End_Battle при победе в зоне N — runReward) */
export function maxZone(): number {
  let z = 1;
  for (const id of meta.journal) if (id >= 1 && id <= 14) z = Math.max(z, id + 1);
  return z;
}
/** Array_JournalProgress[зона − 1] ≥ 1: зона хоть раз пройдена (запись дневника N = зона N) */
export const zoneCleared = (z: number) => meta.journal.includes(z);
/** Индекс Array_AreaBestScoreNum: зона 14 со сложностью 1 — 21 (AreaLevelInf @0x1123918), иначе номер зоны */
const bestIdx = (z: number, lvl: number) => (z === 14 && lvl === 1 ? 21 : z);
/** Лучшее время зоны, с (Array_AreaBestScoreNum[зона]); 0 — забегов ещё не было */
export const bestTime = (z: number, lvl = 0) => meta.best[bestIdx(z, lvl)] ?? 0;
/**
 * End_Battle (C_Battle_Manager @0x10ba3c0…): если Game_SurvivalTime > Array_AreaBestScoreNum[Game_AreaID] и < 999999 —
 * записать round(время). Вызывается в конце любого забега (смерть / победа), не в тестовых.
 */
export function recordBestTime() {
  const z = W.waves?.zone ?? 1, t = W.time, lvl = z === 14 ? W.waves?.level ?? 0 : 0;
  if (z >= 1 && z <= 14 && t > bestTime(z, lvl) && t < 999999) { meta.best[bestIdx(z, lvl)] = Math.round(t); saveMeta(); }
}
export function saveMeta() { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch { /* приватный режим */ } }

// ---------------- Исследование ----------------
/** Всего очков на все пункты (сумма «최대레벨») = 107 */
export const RESEARCH_MAX = RESEARCH.reduce((a, r) => a + r.max, 0);
/** Game_ResearchPoint: свободные очки */
export const freePoints = () => meta.bought - meta.res.reduce((a, b) => a + b, 0);
/** Цена следующего очка (Dictionary_AllStat «연구포인트 적용» строки bought + 1); null — больше купить нельзя */
export function nextPointCost(): number | null {
  if (meta.bought >= RESEARCH_MAX) return null; // в таблице цены до 128, но вложить больше 107 некуда (наше ограничение)
  return RESEARCH_COST[meta.bought + 1] ?? null;
}
export function buyPoint(): boolean {
  const c = nextPointCost();
  if (c === null || meta.gold < c) return false;
  meta.gold -= c; meta.bought++; saveMeta();
  return true;
}
/** Button_Research_Select: вложить свободное очко в пункт n */
export function investPoint(n: number): boolean {
  const r = RESEARCH[n - 1];
  if (!r || freePoints() <= 0 || meta.res[n - 1] >= r.max) return false;
  meta.res[n - 1]++; saveMeta();
  return true;
}
/** Button_Research_Cancel: вернуть очко из пункта n в свободные (без штрафа) */
export function refundPoint(n: number): boolean {
  if (!(meta.res[n - 1] > 0)) return false;
  meta.res[n - 1]--; saveMeta();
  return true;
}
/** Значение K-го эффекта пункта на уровне lvl: значение 1-го уровня + шаг × (lvl − 1) (AbilityStatApply, V_Ability_Manager.c:74184) */
export function researchValue(n: number, lvl: number, k = 0): number {
  const r = RESEARCH[n - 1];
  if (!r.eff.length) return r.base + r.step * (Math.max(1, lvl) - 1);
  const [, v, s] = r.eff[k];
  return v + s * (Math.max(1, lvl) - 1);
}

// ---------------- Плата за вход в зону ----------------
/** Button_AreaSpecialSheet_Start @0x1123444: зона 6 — 1000 золота, зона 14 — 200 самоцветов; за каждый забег. Бонуса в бою плата не даёт */
export const ZONE_FEE: Readonly<Record<number, { cur: 'gold' | 'gems'; cost: number }>> = { 6: { cur: 'gold', cost: 1000 }, 14: { cur: 'gems', cost: 200 } };
export const canPayZone = (z: number) => !ZONE_FEE[z] || meta[ZONE_FEE[z].cur] >= ZONE_FEE[z].cost;
export function payZoneEntry(z: number) {
  const f = ZONE_FEE[z];
  if (!f || !canPayZone(z)) return;
  meta[f.cur] -= f.cost; saveMeta();
}

// ---------------- Подопытные ----------------
export function buySubject(n: number): boolean {
  if (meta.subj[n - 1] || meta.gems < SUBJECT_PRICE) return false;
  meta.gems -= SUBJECT_PRICE; meta.subj[n - 1] = true; saveMeta();
  return true;
}
export function selectSubject(n: number) { if (meta.subj[n - 1]) { meta.sel = n; saveMeta(); } }

// ---------------- Начало забега ----------------
/**
 * V_Ability_Manager.Start_Ability (@0x1101460–0x1101cd0) + AbilityStatApply: Learn 90040 + выбранный и 90041 + i для
 * каждого купленного (бонус «для всех классов» — от всех купленных), исследование — уровни Array_Research_Level;
 * стартовые артефакты (특수값01..05) — только выбранного; «Поддержка» 282 — стартовая мана-валюта 50 × уровень.
 * Вызывать после applyClass (Stats/Player/SpellBook/ArtifactSet уже созданы).
 */
export function applyMetaStart() {
  const s = W.stats;
  for (const sb of SUBJECTS) if (meta.subj[sb.n - 1]) for (const [e, v] of sb.eff) applyEff(s, e, v);
  RESEARCH.forEach((r, i) => {
    const lvl = meta.res[i];
    if (lvl <= 0) return;
    if (r.id === 282) { W.mana += researchValue(r.n, lvl); return; }
    r.eff.forEach((_, k) => applyEff(s, r.eff[k][0], researchValue(r.n, lvl, k)));
  });
  W.player.hp = s.maxHp; // макс. HP мог вырасти (Живучесть)
  const sel = SUBJECTS[meta.sel - 1];
  // подопытный 1 + Game_AreaMaxNum > 11 → ещё артефакт 209 «Свободный стрелок» (Start_Ability, V_Ability_Manager.c:4611, 0xd1)
  const arts = [...(sel?.arts ?? []), ...(meta.sel === 1 && maxZone() > 11 ? [209] : [])];
  for (const num of arts) { const id = artifactIdByNum(num); if (id) W.artifacts.add(id); }
  run.cellGold = 0; run.killGold = 0; run.killInc = 0.05; run.credited = false;
  run.obId = -1; run.obA = 0; run.obB = 0;
  run.applyInc = killApply();
}

// ---------------- Золото забега ----------------
/** Состояние забега: Reward_ItemCellGold, Kill_RewardGold, Kill_RewardGoldInc, Apply_Kill_RewardGoldInc (C_Battle_Manager) */
export const run = { cellGold: 0, killGold: 0, killInc: 0.05, applyInc: 0.05, credited: false, obId: -1, obA: 0, obB: 0 };

/**
 * Обмен обелиска (V_Artifact_Manager.Create_Artifact c:3246–3500, Button_Obelisk_Change_Decision c:30518, End_Battle @0x10b9c60).
 * ObeliskChangeID (static +0x14) — «последняя смена карты, для которой кнопку уже показывали» (-1 при старте зоны);
 * NumA (+0x18) — обмены обелиска 9/10 (за алмазы), NumB (+0x1c) — сломанного 11 (за золото); обнуляются в C_Battle_Manager.Start.
 * Кнопка есть, только пока Num < 4 и ID < AreaChangeNum; при показе ID = AreaChangeNum → после обмена кнопки нет (один обмен на обелиск).
 * Цена (cost, sale): алмазы 50/0, 100/50, 150/150, 200/300; золото 5000/0, 10000/5000, 15000/15000, 20000/30000.
 * В окне показан остаток (деньги − sale), кнопка активна при остатке ≥ cost. Списание — в конце забега (obeliskPenalty).
 */
const OB_GEM: [number, number][] = [[50, 0], [100, 50], [150, 150], [200, 300]];
const OB_GOLD: [number, number][] = [[5000, 0], [10000, 5000], [15000, 15000], [20000, 30000]];
export interface ObeliskOffer { gold: boolean; cost: number; left: number; can: boolean }
/** Вызывается при открытии окна обелиска (type 9/10/11); ставит ObeliskChangeID. null — кнопки нет. */
export function obeliskOffer(type: number): ObeliskOffer | null {
  const gold = type === 11, n = gold ? run.obB : run.obA;
  if (n >= 4 || run.obId >= W.waves.areaChangeNum) return null;
  run.obId = W.waves.areaChangeNum;
  const [cost, sale] = (gold ? OB_GOLD : OB_GEM)[n];
  const left = (gold ? meta.gold : meta.gems) - sale;
  return { gold, cost, left, can: left >= cost };
}
/** Button_Obelisk_Change_Decision: NumA/NumB += 1 */
export function obeliskDecide(type: number) { if (type === 11) run.obB++; else run.obA++; }
/** End_Battle: суммарный штраф {gems, gold} (отрицательные) */
export function obeliskPenalty() {
  let gems = 0, gold = 0;
  for (let i = 0; i < Math.min(run.obA, 4); i++) gems += OB_GEM[i][0];
  for (let i = 0; i < Math.min(run.obB, 4); i++) gold += OB_GOLD[i][0];
  return { gems: -gems, gold: -gold };
}
/** ApplyRewardGoldIncRatio = clamp(1 + эффект 109 × 0.01, 0, …) (StartInformation_B @0x11c6f50; «Пространственно-временной контур» 95) */
const goldIncRatio = () => Math.max(0, 1 + (W.stats.artFx[109] ?? 0) * 0.01);
/** ApplyGoldBonusRatio (StartInformation_B @0x11c601c) = clamp(1 + AllyUnitVar_PointBonusRatio × 0.01, 0, …); PointBonusRatio пишет только
 *  AbilityStatApply, case 0x38 (эффект 56) — а эффекта 56 нет ни в одной таблице (Ability/Class/MagicCom/Synergy), ни у подопытных, ни у исследований →
 *  в игре всегда 1. Формула подключена на случай появления источника (artFx[56]). */
const goldBonus = () => Math.min(9999999, Math.max(0, 1 + (W.stats.artFx[56] ?? 0) * 0.01));
/** BounsPointRate — «구역 골드 보상 배율» зоны, % */
const zoneRate = () => ZONE_REWARD[W.waves?.zone ?? 1]?.gold ?? 0;
const killApply = () => Math.min(9999999, Math.max(0, run.killInc * goldIncRatio()));

/** Play_Unit_Death (C_Battle_EnemyUnit.c:1660): не IsDestroy → Kill_RewardGold += Apply_Kill_RewardGoldInc */
export function onKillGold() { run.killGold += run.applyInc; }

/** EnemyLevelUp (@0x10d1d5c…0x10d2060, asm): на отметках EnemyLevelNum Kill_RewardGoldInc ×k; каждый проход Apply = min(Inc × ratio, 9999999) */
const KILL_INC_STEP: Record<number, number> = { 720: 0.8, 1080: 0.6, 1440: 0.5, 1800: 0.4, 2160: 0.3, 2340: 0.2 };
export function onLevelNumGold(n: number) {
  const k = KILL_INC_STEP[n];
  if (k) run.killInc *= k;
  run.applyInc = killApply();
}

/** ItemCellObtain (@0x11b1da4, C_Battle_Manager.c:26521): клетки 21/22/23 → Reward_ItemCellGold */
export function cellGold(type: 1 | 2 | 3): number {
  const R = (a: number, b: number) => a + Math.floor(Math.random() * (b - a)); // Random.Range(int, int) — верх не включается
  const base = Math.trunc(1 * (zoneRate() + 100) * goldBonus() * goldIncRatio()) * 0.01;
  let g: number;
  if (type === 3) g = Math.trunc(base * R(5000, 7001) * 0.01) * 100;
  else if (type === 2) g = Math.trunc(base * (R(700, 851) * 0.1)) * 10;
  else g = Math.trunc(base * R(70, 86));
  run.cellGold += g;
  return g;
}

export interface RunReward { gold: number; gems: number; journal: number[] }
/**
 * End_Battle (C_Battle_Manager.c:28146+): золото = int(int((Bouns+100)·GoldBonus)·0.01·Kill_RewardGold) + Reward_ItemCellGold;
 * алмазы (зоны ≠ 12, 13, 14) — по Game_SurvivalTime: ≥181 «무한01», ≥361 «02», ≥541 «03», ≥721 «04», ≥901 «05»,
 * затем «05» за каждые 180 с до 1801; победа (+0x1d4) — первая невыполненная запись дневника зоны: + «일지 보상 보석 개수».
 * Штраф за обмены обелиска (ObeliskChangeNumA/B) вычитается при зачислении — creditRun / obeliskPenalty.
 */
export function runReward(won: boolean): RunReward {
  const t = W.time, z = W.waves?.zone ?? 1;
  let gold = Math.trunc(Math.trunc(1 * (zoneRate() + 100) * goldBonus()) * 0.01 * run.killGold) + run.cellGold;
  let gems = 0;
  const inf = ZONE_REWARD[z]?.gemInf ?? [0, 0, 0, 0, 0];
  if (z !== 12 && z !== 13 && z !== 14) {
    [181, 361, 541, 721, 901].forEach((th, i) => { if (t >= th) gems += inf[i]; });
    for (let th = 1081; th <= 1801; th += 180) if (t >= th) gems += inf[4];
  }
  const journal: number[] = [];
  if (won) {
    const j = JOURNAL.find((e) => e.zone === z && !meta.journal.includes(e.id));
    if (j) { gems += j.gems; journal.push(j.id); }
  }
  if (gold > 1500000) { gold = 1000; gems = 1; } // античит оригинала
  if (gems > 1500) gems = 100;
  return { gold: Math.max(0, gold), gems: Math.max(0, gems), journal };
}

/** Зачислить награду забега один раз (Game_Money_Gold/Gem += …) */
export function creditRun(r: RunReward): () => void {
  if (run.credited) return () => {};
  run.credited = true;
  const was = { gold: meta.gold, gems: meta.gems, journal: meta.journal.slice() };
  const ob = obeliskPenalty();
  meta.gold = Math.max(0, meta.gold + r.gold + ob.gold); meta.gems = Math.max(0, meta.gems + r.gems + ob.gems);
  for (const id of r.journal) if (!meta.journal.includes(id)) meta.journal.push(id);
  saveMeta();
  // «Бесконечный режим» с экрана победы: забег продолжается — откат, полная награда придёт в конце
  return () => { Object.assign(meta, was); run.credited = false; saveMeta(); };
}
