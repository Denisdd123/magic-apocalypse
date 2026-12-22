import type { Mod } from '../data/spells_data';
import { W } from './World';

/**
 * StartInformation_B @0x11c180c (asm, Ghidra-декомпиляция падает по таймауту): по Game_BattleClassID − 1 (таблица 0x6549ae)
 * поле урона своего заклинания *= 1 + 3·⌊Level/5⌋·0.01; класс 6 — урон всех заклинаний *= 1 + Level·0.01;
 * класс 14 — MagicDamageRatioU += Level (аддитивно, @0x11c1a54); 8, 18, 19, 20, 24 — ничего.
 */
const LEVEL_SPELL: Record<number, string> = {
  1: 'bolt', 2: 'satellite', 3: 'frostnova', 4: 'thunder', 5: 'meteor', 7: 'spirit', 9: 'ray', 10: 'cyclone', 11: 'fireball',
  12: 'eshock', 13: 'ebolt', 15: 'lava', 16: 'ezone', 17: 'tsunami', 21: 'blizzard', 22: 'flash', 23: 'incinerate',
};

export interface RunClass {
  id: number;
  /** модификаторы заклинаний от класса (читает DataSpell.mods) */
  mods: Record<string, Mod[]>;
}

/** Выбранный класс текущего забега */
export const runClass: RunClass = { id: 1, mods: {} };

/** Множитель урона заклинания key от уровня персонажа (StartInformation_B) */
export function classDmgMul(key: string): number {
  const c = runClass.id, L = W.player?.level ?? 1;
  if (c === 6) return 1 + L * 0.02; // Тип Б, решение Дениса 2026-12-22: Арканист — 1 карточка, +2 %/ур. (в оригинале 0.01)
  return LEVEL_SPELL[c] === key ? 1 + 3 * Math.floor(L / 5) * 0.01 : 1;
}
/** Доп. % урона всей магии (класс 14: MagicDamageRatioU += Level) */
export function classMagicUp(): number { return runClass.id === 14 ? (W.player?.level ?? 1) : 0; }

