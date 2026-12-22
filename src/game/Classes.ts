import { CLASS } from '../data/orig';
import type { Stat } from '../data/spells_data';
import { applyEff } from './Artifacts';
import { W } from './World';
import { runClass } from './classState';
export { runClass } from './classState';

/**
 * Классы (학파) оригинала — Dictionary_Class 1–24.
 * В начале забега Start_Ability кладёт в Learn строку 90000 + класс, AbilityStatApply (ветка ≥ 90001, V_Ability_Manager.c:72347+2355)
 * применяет пары эффектов: 1–3 — главный бонус (класс открыт), 4 — мастерство ≥ 4, 5 — ≥ 10, 6 — ≥ 22, 7 — «для всех классов» (отдельная ветка).
 * В 3.0 по решению Дениса (2026-12-03): главный бонус + все 3 мастерства сразу, 7-й эффект не берём.
 */
export const CLASS_IDS = Array.from({ length: 24 }, (_, i) => i + 1);
export const CLASS_EN = ['wizard', 'astronomer', 'cryomancer', 'shaman', 'warlock', 'arcanist', 'summoner', 'bishop', 'occultist', 'druid',
  'pyromancer', 'sorcerer', 'alchemist', 'scholar', 'witch', 'electromancer', 'arbiter', 'archmage', 'archaeologist', 'magician', 'mage',
  'battlemage', 'warlord', 'black_mage'];
export const classIcon = (id: number) => `art/icons/class_${String(id).padStart(2, '0')}_${CLASS_EN[id - 1]}.webp`;

/** Эффект-ID → [заклинание, стат, знак]. Смысл ID — по полям AllyUnitVar_* (balance.md §3), stat/op — как у тех же текстов в spells_data */
const SPELL_MOD: Record<number, [string, Stat, 'pct' | 'add', 1 | -1]> = {
  153: ['bolt', 'count', 'add', 1], 158: ['bolt', 'cd', 'pct', -1],
  184: ['fireball', 'count', 'add', 1], 194: ['fireball', 'cd', 'pct', -1],
  214: ['thunder', 'count', 'pct', 1], 219: ['thunder', 'cd', 'pct', -1],
  231: ['shield', 'count', 'add', 1], 233: ['shield', 'cd', 'pct', -1],
  254: ['tsunami', 'count', 'pct', 1], 259: ['tsunami', 'cd', 'pct', -1],
  274: ['spirit', 'count', 'pct', 1], 281: ['spirit', 'cd', 'pct', -1],
  293: ['ezone', 'size', 'pct', 1], 296: ['ezone', 'interval', 'pct', -1],
  309: ['satellite', 'count', 'pct', 1], 311: ['satellite', 'speed', 'pct', 1],
  323: ['meteor', 'count', 'add', 1], 327: ['meteor', 'cd', 'pct', -1],
  375: ['frostnova', 'size', 'pct', 1], 378: ['frostnova', 'cd', 'pct', -1],
  393: ['cyclone', 'count', 'add', 1], 406: ['cyclone', 'cd', 'pct', -1],
  426: ['eshock', 'count', 'pct', 1], 431: ['eshock', 'cd', 'pct', -1],
  468: ['incinerate', 'size', 'pct', 1], 472: ['incinerate', 'cd', 'pct', -1],
  486: ['ebolt', 'count', 'pct', 1], 493: ['ebolt', 'cd', 'pct', -1],
  514: ['blizzard', 'count', 'pct', 1], 519: ['blizzard', 'cd', 'pct', -1],
  534: ['ray', 'count', 'pct', 1], 542: ['ray', 'cd', 'pct', -1],
  583: ['lava', 'count', 'add', 1], 590: ['lava', 'cd', 'pct', -1],
  606: ['flash', 'size', 'pct', 1], 609: ['flash', 'cd', 'pct', -1],
};

// Тип Б, решение Дениса 2026-12-22: Арканист — 1 карточка, +2 %/ур.
// наши цифры мастерства поверх таблицы: получение маны (38) 10 → 15, приумножение атаки (16) 10 → 20
const OUR_EFF: Record<number, Record<number, number>> = { 6: { 38: 15, 16: 20 } };

/** Эффекты 1–6 строки класса (7-й — «для всех классов» — не берём) */
export function classEffects(id: number): [number, number][] {
  const row = CLASS[id];
  return ((row?.effects.slice(0, 6) ?? []).filter((e): e is [number, number] => !!e && e[0] !== 1 && e[0] !== 0) as [number, number][])
    .map(([e, v]): [number, number] => [e, OUR_EFF[id]?.[e] ?? v]);
}

/** Применить класс в начале забега (после создания Stats/SpellBook/Player). */
export function applyClass(id: number) {
  runClass.id = id; runClass.mods = {};
  W.book.setClass(id);
  const row = CLASS[id];
  const learn: [number, number][] = [];
  for (const [eid, v] of classEffects(id)) {
    if (eid < 0) { learn.push([-eid, v]); continue; }
    const sm = SPELL_MOD[eid];
    if (sm) {
      const [key, stat, op, sign] = sm;
      (runClass.mods[key] ??= []).push({ stat, op, v: sign * v, text: '' });
      continue;
    }
    if (eid === 2) { W.player.pendingLevels += Math.round(v); continue; } // AllyUnitGlobal_StartAbilityNum → стартовые экраны
    applyEff(W.stats, eid, v);
  }
  W.book.learnClass(learn);
  return row;
}
