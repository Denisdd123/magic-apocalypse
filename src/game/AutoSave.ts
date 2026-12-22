import { COMBOS } from '../data/spells_data';
import { ZONE_REWARD } from '../data/meta';
import { artifactById } from './Artifacts';
import { runClass } from './classState';
import { meta, run, saveMeta } from './Meta';
import { DataSpell } from './spells/DataSpell';
import { SPELLS } from './SpellBook';
import { W } from './World';

/**
 * Автосохранение забега (C_Battle_Manager.StartAutoSave c:34080 → Z_GPGSManager.AutoSaveLocalData_Save).
 * Сохраняется состояние забега, а не поле: мобы, снаряды и предметы на земле после восстановления — с нуля, обелиск ставится заново.
 * Когда: 1) FirstSaveON — первый выбор карточки после 10 с (ур. < 31, не зона 14; X_Select_Ability c:2060); 2) конец волны-зачистки
 * (Play_BossWaveEffect_End c:7842); 3) конец Play_AreaChange (c:5527); 4) возрождение (Play_Arise); 5) смерть — с Game_ProgressNum = 1.
 * Сброс — End_Battle (c:32259) и «Отмена». В меню (MainMenuInformation @0x1111b30): сейв жив → «Продолжить прерванную игру?»,
 * сейв с флагом смерти → «Возврат золота» (золото > 10, не больше 228500), иначе молча стирается.
 */
const KEY = 'ma_autosave', VER = 1;
const GOLD_CAP = 228500;

type Json = unknown;
/** значение → JSON; undefined — не сохраняемое (объекты сцены, функции, экземпляры классов) */
function enc(v: unknown): Json {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
  if (Array.isArray(v)) { const a = v.map(enc); return a.includes(undefined) ? undefined : a; }
  if (v instanceof Map) { const a = enc([...v].map((e) => [...e])); return a === undefined ? undefined : { $m: a }; }
  if (v instanceof Set) { const a = enc([...v]); return a === undefined ? undefined : { $s: a }; }
  if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o: Record<string, Json> = {};
    for (const [k, x] of Object.entries(v)) { const e = enc(x); if (e === undefined) return undefined; o[k] = e; }
    return o;
  }
  return undefined;
}
function dec(v: Json): unknown {
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === 'object') {
    const o = v as Record<string, Json>;
    if ('$n' in o) return Number(o.$n);
    if ('$m' in o) return new Map(dec(o.$m) as [unknown, unknown][]);
    if ('$s' in o) return new Set(dec(o.$s) as unknown[]);
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, dec(x)]));
  }
  return v;
}
type Bag = Record<string, Json>;
const snap = (obj: object, skip: string[] = []): Bag => {
  const o: Bag = {};
  for (const [k, v] of Object.entries(obj)) { if (skip.includes(k)) continue; const e = enc(v); if (e !== undefined) o[k] = e; }
  return o;
};
/** только поля, которые у свежего объекта есть (старый сейв после обновления игры не добавит лишнего) */
const put = (obj: object, bag: Bag) => { for (const [k, v] of Object.entries(bag)) if (k in obj) (obj as Bag)[k] = dec(v); };

/** временные прибавки: их держат живые руны и заклинания, после восстановления — с нуля */
const TEMP_STATS = ['tempAmp', 'shieldAmp', 'runeAmp', 'runeSpeed', 'runePickup', 'cdSpeedBonus', 'furyMul'];
/** заклинание уже прибавило своё к Stats (Армагеддон, Плащ, Круг магии) — иначе после восстановления прибавит второй раз */
const SPELL_FLAGS = ['regenApplied', 'manaOn', 'xpApplied'];
const PLAYER_KEYS = ['hp', 'level', 'xp', 'levelAdd', 'pendingLevels', 'pendingSpecial', 'pendingRandom', 'regenT'];
const ART_SKIP = ['longinusQ', 'gravityQ', 'desperadoT', 'schemeN', 'schemeT', 'standT', 'potionN'];

interface SpellSave { key: string; level: number; attrs: string[]; enchants: number; fusion: number; off: boolean; flags: Bag }
export interface RunSave {
  v: number;
  /** Game_ProgressNum: 1 — маг погиб, а забег не был закончен как надо */
  dead: boolean;
  zone: number; areaLevel: number; loop: boolean; classId: number;
  time: number; kills: number; mana: number; dmgBy: Json;
  /** Kill_RewardGold + Reward_ItemCellGold — для «Возврата золота» */
  gold: number;
  freeRevive: boolean; first: boolean;
  stats: Bag; player: Bag; unitSize: number;
  waves: Bag; areas: Bag; clearing: number; bosses: [number, number] | null;
  obelisk: number;
  book: Bag; spells: SpellSave[];
  arts: Bag; deck: Bag; pickups: Bag; merchantT: number | null; stage: number;
  runGold: Bag; classMods: Json; land: { type: number; rotate: boolean; weather: number };
}

/** FirstSaveON (C_Battle_Manager +0x1d8) и то, чего нет в W */
export const saveCtl = { first: false, freeRevive: true, classId: 1 };

type LandLike = { type: number; rotate: boolean };

export function saveRun(dead = false) {
  if (W.test || !W.player || !W.waves) return;
  const w = W.waves, a = w.areas, P = W.player;
  if (w.won && !w.loopOn) return;   // победа: End_Battle сейчас сотрёт сейв
  const land = (W.scene as unknown as { land: LandLike }).land;
  const pend = a.pendingLand();     // смена карты начата, пол ещё старый
  const ob = W.pickups.items.find((it) => it.kind === 'chest' && it.chest! >= 9);
  const s: RunSave = {
    v: VER, dead, zone: w.zone, areaLevel: w.level, loop: w.loopOn, classId: saveCtl.classId,
    time: W.time, kills: W.kills, mana: W.mana, dmgBy: enc(W.dmgBy),
    gold: run.killGold + run.cellGold, freeRevive: saveCtl.freeRevive, first: saveCtl.first,
    stats: snap(W.stats, TEMP_STATS), unitSize: P.unitSize,
    player: Object.fromEntries(PLAYER_KEYS.map((k) => [k, enc((P as unknown as Bag)[k])])),
    // зачистка сохраняется как Battle_ClearWaveON + ApplyMonsterClearCondition: после восстановления волна идёт заново
    waves: snap(w, ['clearOn', 'clearKills', 'clearPhase', 'spawnStopped', 'enforce', 'camZoom', 'bossNum', 'onlyBoss', 'circleT', 'epicSet', 'bossSet', 'victory', 'zone', 'level']),
    clearing: w.clearOn ? w.clearCond : 0, bosses: w.clearOn ? w.waveBoss : null,
    areas: snap(a, ['phase', 't', 'step', 'fade', 'zone', 'level', 'target']),
    obelisk: ob ? ob.chest! : 0,
    book: snap(W.book, ['spells', 'overmindProps', 'overmindBases']),
    spells: [...W.book.spells].map(([key, sp]) => ({
      key, level: sp.level, attrs: [...sp.attrs], off: sp.off,
      enchants: sp instanceof DataSpell ? sp.enchants : 0, fusion: sp instanceof DataSpell ? sp.fusion?.id ?? 0 : 0,
      flags: Object.fromEntries(SPELL_FLAGS.filter((k) => k in sp).map((k) => [k, enc((sp as unknown as Bag)[k])])),
    })),
    arts: snap(W.artifacts, ART_SKIP), deck: snap(W.artifacts.deck),
    pickups: { chestNum: enc((W.pickups as unknown as Bag).chestNum), chestNeed: enc((W.pickups as unknown as Bag).chestNeed) },
    merchantT: W.zone.merchantLeft, stage: W.zone.stage,
    runGold: snap(run), classMods: enc(runClass.mods),
    land: { type: pend?.type ?? land.type, rotate: pend?.rotate ?? land.rotate, weather: pend?.weather ?? (w.areaWait ? a.last : a.id) },
  };
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* приватный режим / нет места */ }
}

/** AutoSaveLocalData_SaveReset */
export function resetSave() { try { localStorage.removeItem(KEY); } catch { /* приватный режим */ } }

export function readSave(): RunSave | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as RunSave | null;
    return s && s.v === VER && s.stats && s.waves && s.book ? s : null;
  } catch { return null; }
}

/** int((Kill_RewardGold + Reward_ItemCellGold) × (BounsPointRate + 100) × 0.01), потолок 228500; ≤ 10 — возвращать нечего */
export function refundGold(s: RunSave): number {
  const g = Math.trunc(Math.trunc(s.gold) * ((ZONE_REWARD[s.zone]?.gold ?? 0) + 100) * 0.01);
  return g > 10 && g <= 2000000 ? Math.min(GOLD_CAP, g) : 0;
}
/** Button_AutoSave_Restore_OUT: золото + сброс сейва */
export function takeRefund(g: number) { meta.gold += g; saveMeta(); resetSave(); }

/** Разложить сейв по свежим объектам забега (вызывать вместо applyClass / applyMetaStart) */
export function restoreRun(s: RunSave) {
  const w = W.waves, P = W.player, B = W.book, A = W.artifacts;
  W.time = s.time; W.kills = s.kills; W.mana = s.mana; W.dmgBy = dec(s.dmgBy) as Map<string, number>;
  put(W.stats, s.stats);
  runClass.id = s.classId; runClass.mods = dec(s.classMods) as typeof runClass.mods;
  put(run, s.runGold); run.credited = false;
  put(w, s.waves); put(w.areas, s.areas);
  w.waveSerial++;
  put(A, s.arts); put(A.deck, s.deck);
  put(W.pickups, s.pickups);
  W.zone.stage = s.stage; W.zone.merchantLeft = s.merchantT;
  put(B, s.book);
  for (const q of s.spells) {
    const def = SPELLS.find((d) => d.id === q.key);
    if (!def) continue;
    const sp = B.add(def);
    sp.level = q.level; sp.attrs = new Set(q.attrs); sp.off = q.off;
    if (sp instanceof DataSpell) { sp.enchants = q.enchants; sp.fusion = COMBOS.find((c) => c.id === q.fusion) ?? null; }
    put(sp, q.flags);
  }
  B.syncOvermind();
  put(P, s.player); P.setUnitSize(s.unitSize);
  A.owned = A.owned.filter((id) => !!artifactById(id));
  A.afterRestore();
  for (const sp of B.spells.values()) sp.onChange();
  P.hp = Math.max(1, Math.min(W.stats.maxHp, s.player.hp as number));
}
