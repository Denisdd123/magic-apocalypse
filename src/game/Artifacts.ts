import { boxDamage } from './spells/v2/_orig';
import type Phaser from 'phaser';
import type { Stats } from './Stats';
import { W } from './World';
import type { RuneType } from './Pickups';
import type { Enemy } from './Enemies';
import { DEPTH, ORIG_U, unityWait } from '../config';
import { ALL_SPELLS } from './spells/registry';
import { ART_DATA, SYN_DATA, type ArtData, type SynData } from '../data/artifacts_data';
import { SYNERGY } from '../data/orig/synergies';
import type { DataSpell } from './spells/DataSpell';
import { CYCLONE } from './spells/v2/Cyclone';
import { METEOR } from './spells/v2/Meteor';
import { TSUNAMI } from './spells/v2/Tsunami';
import { ArtifactDeck, MERCHANT_BASE, VISIT_MUL, type ChestType } from './ArtifactDeck';

// Артефакты и синергии оригинала (182 + 63). Числа и тексты — из таблиц (src/data/artifacts_data.ts, генерируется),
// здесь — толкование ID эффектов и механика. Что требует хука в чужом коде — помечено todo (см. TODO_ART / TODO_SYN).

export type Rarity = 'common' | 'rare' | 'epic' | 'special' | 'legend';

/** Цвета по редкости (ui.md «Цвета контура и фона»): надпись, контур карточки, фон */
export const RARITY: Record<Rarity, { name: string; color: string; frame: string; bg: string }> = {
  common: { name: 'Обычный артефакт', color: '#d8d8d8', frame: '#858585', bg: '#030303' },
  rare: { name: 'Редкий артефакт', color: '#1ba9e3', frame: '#1a6691', bg: '#010204' },
  epic: { name: 'Героический артефакт', color: '#cd50ff', frame: '#9130ab', bg: '#040104' },
  special: { name: 'Особый артефакт', color: '#ff3c64', frame: '#c71a47', bg: '#040102' },
  legend: { name: 'Легендарный артефакт', color: '#e3851b', frame: '#99591f', bg: '#040301' },
};

export interface ArtifactDef {
  id: string;
  /** номер в таблице оригинала (41–222) */
  num: number;
  name: string;
  en: string;
  /** устарело, UI переходит на icon */
  emoji: string;
  /** ключ текстуры/картинки: public/v2/artifacts/<icon>.webp */
  icon: string;
  rarity: Rarity;
  /** «요구레벨» 1…5 */
  grade: number;
  text: string[];
  apply?(s: Stats): void;
  /** Периодический эффект: раз в period сек. (сокращается artifactCdr) */
  period?: number;
  onTick?(): void;
  /** Разовый эффект при получении */
  onGet?(): void;
  /** что из механики не реализовано (нужен хук в чужом коде) */
  todo?: string;
}

export interface SynergyDef {
  id: string; num: number; name: string; en: string;
  emoji: string;
  /** ключ картинки: public/v2/synergies/<icon>.webp */
  icon: string;
  parts: string[];
  text: string[];
  apply(s: Stats): void;
  todo?: string;
}

// ---------------- толкование ID эффектов ----------------
type SpellOp = 'dmg' | 'count' | 'cd' | 'crit' | 'countPct';
/** ID эффекта → [заклинание, что меняет] (ID = номер свойства заклинания в таблице Ability) */
const SPELL_EFF: Record<number, [string, SpellOp]> = {
  151: ['bolt', 'dmg'], 153: ['bolt', 'count'], 158: ['bolt', 'cd'], 170: ['bolt', 'crit'],
  181: ['fireball', 'dmg'], 184: ['fireball', 'count'], 194: ['fireball', 'cd'],
  211: ['thunder', 'dmg'], 214: ['thunder', 'countPct'], 219: ['thunder', 'cd'],
  251: ['tsunami', 'dmg'], 259: ['tsunami', 'cd'],
  271: ['spirit', 'dmg'], 273: ['spirit', 'count'], 281: ['spirit', 'cd'], 287: ['spirit', 'crit'],
  291: ['ezone', 'dmg'],
  306: ['satellite', 'dmg'], 308: ['satellite', 'count'],
  321: ['meteor', 'dmg'], 323: ['meteor', 'count'], 327: ['meteor', 'cd'],
  371: ['frostnova', 'dmg'], 378: ['frostnova', 'cd'],
  391: ['cyclone', 'dmg'], 406: ['cyclone', 'cd'],
  421: ['eshock', 'dmg'], 424: ['eshock', 'count'], 431: ['eshock', 'cd'],
  461: ['incinerate', 'dmg'], 463: ['incinerate', 'count'], 472: ['incinerate', 'cd'],
  481: ['ebolt', 'dmg'], 485: ['ebolt', 'count'], 486: ['ebolt', 'countPct'],
  511: ['blizzard', 'dmg'], 514: ['blizzard', 'countPct'], 519: ['blizzard', 'cd'],
  531: ['ray', 'dmg'], 533: ['ray', 'count'], 542: ['ray', 'cd'],
  566: ['mcircle', 'cd'],
  581: ['lava', 'dmg'], 583: ['lava', 'count'], 590: ['lava', 'cd'],
  601: ['flash', 'dmg'], 609: ['flash', 'cd'],
};

/** Статовая часть эффекта. Всё, что не стат и не обрабатывается в ArtifactSet, кладётся в s.artFx[ID] (для будущих хуков). */
export function applyEff(s: Stats, id: number, v: number) {
  const sp = SPELL_EFF[id];
  if (sp) {
    const [k, op] = sp;
    if (op === 'dmg') s.addSpellDmg(k, v / 100);
    else if (op === 'count') s.addSpellCount(k, v);
    else if (op === 'cd') s.spellCdr[k] = 1 - (1 - (s.spellCdr[k] ?? 0)) * (1 - v / 100); // PSpeedRatioU *= (100 − v)% — перемножается (balance.md §3)
    else if (op === 'crit') s.spellCrit[k] = (s.spellCrit[k] ?? 0) + v / 100;
    else s.artFx['countPct:' + k] = (s.artFx['countPct:' + k] ?? 0) + v / 100; // читает DataSpell.count
    return;
  }
  switch (id) {
    case 4: s.atkPct += v / 100; break;
    case 6: s.addCdr(v / 100); break;
    case 8: s.size += v / 100; break;
    case 9: s.sizeD += v / 100; break;          // Плазма: размер −20%
    case 10: s.duration += v / 100; break;
    case 14: s.crit += v / 100; break;
    case 15: s.critMult += v / 100; break;
    case 16: s.amp += v / 100; break;
    case 17: s.magicDmg += v / 100; break;
    case 20: s.hpPct += v / 100; break;
    case 21: s.hpMulD *= (100 - v) * 0.01; break; // HpMaxRatioD *= (100−v)% (AbilityStatApply @0x1109cf0) — Нежить −25%
    case 23: s.addArmor(v / 100); break;
    case 24: s.regen += v / 10000; break;      // 30 → 0,3%/с
    case 25: s.evasion += v / 100; break;
    case 26: s.merchantCostRatio += v; break;
    case 127: s.chestCostRatio += v; break;
    case 132: s.startOrbs += v / 100; break;      // AllyUnitVar_StartManaBallCreateNumRatio: стартовых кристаллов ×(1 + v %) (исследование 278)
    case 71: s.fieldItemRate += v / 100; break;   // AllyUnitVar_FieldItemCreateRatio: ApplyFieldItemCreateRan = 195·(1 + v %) (исследование 279)
    case 133: s.createDelayRatio += v; break;
    case 30: s.speed += v / 100; break;
    case 36: s.lifeOrbHeal += v / 100; break;
    case 38: s.xpGain += v / 100; break;
    case 40: s.pickup += v / 100; break;
    case 49: s.revives += v; break;
    case 54: s.enemyHpRed = 1 - (1 - s.enemyHpRed) * (100 + v) * 0.01; break; // EnemyHpRatio ×(100+v)% — перемножается
    case 55: s.enemySlow += -v / 100; break;
    case 58: s.extraCardChance += v; break;
    case 76: s.ampK += v / 100; break;         // Сердце дракона: ×1,3 к накопленному приумножению (само не добавляет)
    case 77: s.sizeK += v / 100; break;        // Усилитель: ×1,28 ко всему размеру заклинаний (по тексту, решение Дениса)
    case 90: s.comboDmg += v / 100; break;
    case 93: s.highHpBonus += v / 100; break;
    case 110: s.artifactCdr = 1 - (1 - s.artifactCdr) * (100 + v) * 0.01; break; // ArtifactCooltimeRatio *= (100+v)% (@0x110ab10)
    case 135: s.runeDur += v / 100; break;
    case 106: s.levelMaxPlus += v; break;     // макс. уровень (AllyUnitVar_LevelMaxNum): 117 +5, 168 +1
    case 143: s.eliteHpU += v; break;
    case 83: s.largeHpU += v; break;   // «Мутировавший ген»: HP крупных (особый эффект 11 — боссы)
    default:
      if (id >= 700 && id <= 724) return; // служебные: 704 предел, 706 перезарядка, 708 % взрыва, 717/724 подписи
      s.artFx[id] = (s.artFx[id] ?? 0) + v;
  }
}

/** Что не реализовано (нужен код в заклинаниях / SpellBook / UI / волнах) */
// 95: TimeSpeedRatio (эффект 47) в оригинале пишется, но в бою не читается (только окно характеристик) — время не ускоряется;
//     золото (109 ApplyRewardGoldIncRatio) — награда вне забега, у нас её нет.
// 120: красного экрана при низком HP у нас нет вообще — отключать нечего (остаётся +50 % HP).
const TODO_ART: Record<number, string> = {
};

const TODO_SYN: Record<number, string> = {
  // 35 «Брокер»: бесплатны только товары дешевле 84 (таких цен нет) и только со скидкой смены зоны — в зоне 1 не действует

};

const GRADE: Rarity[] = ['common', 'common', 'rare', 'epic', 'special', 'legend'];
const P_RUNES: RuneType[] = ['fury', 'invuln', 'greed', 'cleanse'];

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function around(minR: number, maxR: number) {
  const a = Math.random() * Math.PI * 2, d = rnd(minR, maxR), P = W.player;
  return { x: P.x + Math.cos(a) * d, y: P.y + Math.sin(a) * d };
}
/** урон в % ATK оригинала */
const origDmg = (pct: number) => W.stats.spellDamage(pct);

/** ApplyLevelUpNum += n: n экранов подряд, уровень растёт при каждом выборе (levelup.md §6a) */
function addLevels(n: number) { W.player.pendingLevels += n; }
function spawnChests(n: number, id: 5 | -6 | 7 = 5) { for (let i = 0; i < n; i++) W.pickups.chestAt(id); }
/** «Монета» 400 × k, «Гоблин» 777 × k, k — по MerchantNum */
/** «Монета» 218 / «Гоблин» 222: столько маны даёт покупка сейчас (для «□» в описании) */
export function coinsNow(n: number) { return Math.round((n === 218 ? 400 : 777) * VISIT_MUL[Math.min(W.artifacts?.merchantNum ?? 0, 6)]); }
function coins(base: number) { W.mana += Math.round(base * VISIT_MUL[Math.min(W.artifacts.merchantNum, 6)]); }

/** Периодические эффекты (перезарядка — из таблицы, ID 706) */
const TICK: Record<number, () => void> = {
  47: () => { const p = around(20, 40); W.orbs.drop(p.x, p.y, 'life', 0); },                 // Мясо
  50: () => { W.artifacts.desperadoT = 8; },                                                 // Десперадо
  // Сфера тяжести: Play_GravityOrb @0x1172cec — ждёт ApplyGravityOrbCooldown, затем 4 взрыва 68 на маге через 0.35 с
  72: () => { for (let i = 0; i < 4; i++) W.artifacts.gravityQ.push(i * 0.35); },
  // Лист мирового древа: Play_Worldtree @0x108c7d8 — раз в ApplyWorldtreeCooldown, если OnlyBossON + ApplyObeliskON == 0,
  // CreateItem_Character(17, 1): плод в R(2.5, 3.5) ед. от мага (spawn.md §плод)
  73: () => { if (W.zone.bossFight) return; const p = around(2.5 * ORIG_U, 3.5 * ORIG_U); W.pickups.tree(p.x, p.y); },
  83: () => W.artifacts.pandora(),                                                          // Ящик Пандоры
  // Часовой механизм = Spring оригинала: Play_Spring @0x1182478 раз в ApplySpringCooldown с → Play_SpringEffect @0x11825f0:
  // Obj_SpringGround_Stun (BoxCollider 7.2×12.8 × масштаб 40 — весь экран и далеко за ним) 0.88 с, кто в нём — C_AllStun_Spring:
  // Status_Stun(2 с); Obj_SpringGround_Back (UI_WhiteGround × 40, z 70 — под юнитами) белый, альфа 0.6 − 0.06·i, 11 шагов по 0.08 с
  85: () => {
    const P = W.player, U = ORIG_U;
    W.enemies.grid.query(P.x, P.y, 300 * U, (e) => { if (Math.abs(e.x - P.x) <= 144 * U && Math.abs(e.y - P.y) <= 256 * U) W.enemies.stun(e, 2); });
    const cam = W.scene.cameras.main;
    const r = W.scene.add.rectangle(-cam.width, -cam.height, cam.width * 3, cam.height * 3, 0xffffff, 1).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.ground + 0.5);
    W.fx.fadeRect(r, 0.6, 0.06, 0, 10, 0.08);
  },
  176: () => { const r = 1 + ((Math.random() * 11) | 0); W.pickups.activate(r < 4 ? 'fury' : r < 7 ? 'invuln' : r < 10 ? 'cleanse' : 'greed'); }, // Play_RuneActive: Random(1,12) 3/3/3/2          // Ковчег Завета
  // Копьё Лонгина: Play_LonginusActive @0x1076xxx — без «Гадхэнд» (синергия 20) 3 удара через 0.5 с, с ней — 1 удар;
  // Bullet_Create 106: точка = маг + (R(−4.5, 4.5), R(−6.5, 6.5)) ед.; урон UnitApply_LonginusDamage = (100 + 10·(Level + LevelAdd))% атаки
  // (StartInformation_B @0x11c6c18). Взрыв 106 = как у Астрапе (thunder.md §52): ×0.5, квадрат 2.5·s, затем 5.8·s с оглушением 0.2 с
  // Гадхэнд: один удар, но это ОТДЕЛЬНАЯ ветка ExplosionAttack (SpecialVar03 = 20): урон ×7.5 вместо ×0.5, точка маг ± 1 ед., другой вид — см. longinusStrike
  201: () => { W.artifacts.longinusQ.push(...(W.artifacts.synNum(20) ? [0] : [0, 0.5, 1])); },
};

/** кадры Копья Лонгина (красные взрывы 106): [ключ, путь от public] — подключить в GameScene.preload */
const E70 = Array.from({ length: 7 }, (_, i) => `ex70_${i}`);
const LG_H = Array.from({ length: 7 }, (_, i) => `lg_H${i}`);
const LG_E = Array.from({ length: 10 }, (_, i) => `lg_E${i + 1}`);
const E5 = ['Explosion5_02', 'Explosion5_03', 'Explosion5_04'];   // Explosion5_Animation: SpriteList_Explosion02..04 [5]

/** ExplosionAttack ID 5 (взрыв спутника, «Энергия ядра»; case 5 @C_Battle_AllyExplosion.c:25090): BaseExplosionScale 0.95, коллайдер 0.7,
 *  Delay_BoxCollider = Delay_ExplosionAni = 0.03 (0x3cf5c28f ×2); Explosion5_Animation (@0x12a9044, c:12877): три кадра (02, 03, 04), затем пусто.
 *  Area = UnitApply_SatelliteExplosionArea = AllyUnitVar_SatelliteExplosionAreaNum (эффект 315 = 100) × 0.01 = 1 (@0x11c88fc) */
function explosion5(x: number, y: number) {
  const sc = 0.95 * ORIG_U / 100;
  W.fx.anim(x, y, E5, 0.03, 0.03, sc, sc, { hook: (img) => { img.clearTint(); } });
}

export const LONGINUS_LOAD: [string, string][] = [
  ...LG_H.map((k, i): [string, string] => [k, `vfx/longinus/ThunderH${i}.webp`]),
  ...LG_E.map((k, i): [string, string] => [k, `vfx/longinus/Explosion106_${String(i + 1).padStart(2, '0')}.webp`]),
  ...E5.map((k): [string, string] => [k, `vfx/artifacts/${k}.webp`]),
  ['lg_W10', 'vfx/longinus/Explosion83_10.webp'],
  ['lg_W11', 'vfx/longinus/Explosion83_11.webp'],
  ...E70.map((k, i): [string, string] => [k, `vfx/artifacts/Explosion70_${String(i + 1).padStart(2, '0')}.webp`]),
];

/** Explosion70 (Глаз смотрящего — SpecialVar01 1, Мимик — 2): 7 кадров Explosion70_01..07 по 0.06 с (Delay_BoxCollider = Delay_ExplosionAni = 0.06,
 *  _UNK_00737418 @C_Battle_AllyExplosion.c:25055), scale 1.9 (case 0x46, c:25971), PPU 100, обычная альфа; цвета по кадрам — Explosion70_Animation_A / _B (c:13574 / 13874) */
const E70_COL: Record<1 | 2, number[]> = {
  1: [0xffffff, 0xffffe6, 0xff2e66, 0xff2e66, 0xff2e66, 0xff2e66, 0xff2e66],   // A: кадр 1 белый, 2 (1,1,0.9), с 3-го (1,0.18,0.4)
  2: [0xffffff, 0xffffe6, 0xffe680, 0xffe680, 0xffe680, 0xffe680, 0xffe680],   // B: с 3-го (1,0.9,0.5)
};
function explosion70(x: number, y: number, v: 1 | 2) {
  const k = 1.9 * ORIG_U / 100, col = E70_COL[v];
  W.fx.anim(x, y, E70, 0.06, 0.06, k, k, { last: 0.06, hook: (img, _t, n) => { img.setTint(col[n]).setDepth(DEPTH.top); } });
}

/** Один удар Копья Лонгина — ExplosionAttack 106 при SpecialVar02 = 12 (красная версия, @C_Battle_AllyExplosion.c:26503).
 *  Без «Гадхэнд» (SV03 = 0): цвет (1, 0.25, 0.35), урон ×0.5, пауза кадра 0.04 с, ObjExplosionSprite scale 1.5 (+0.02 за кадр, 10 кадров Explosion106),
 *  коллайдер 2.5 (вкл. 5 кадров), разряд ThunderH0..6 по 0.07 с с тем же цветом; Explosion106_AnimationA в 1-м кадре создаёт вторую
 *  «волну» (SV01 = 1, оглушение 0.2 с): коллайдер 5.8, спрайт Explosion83_10 → _11, scale 0.8 + Expand (0.12, ×0.9 / ×0.88 / ×0.85), α 1.8 − 0.09·i, i = 0..20.
 *  С «Гадхэнд» (SV03 = 20, Play_LonginusActive @0x1076658 кладёт 20.0 в стек): цвет (1, 0.2, 0.2), урон ×7.5 (×15·0.5), пауза 0.05 с, scale 1.6,
 *  точка маг ± (1, 1) ед., волна Explosion106_12_AnimationC (scale 2.4, Expand 0.24, α 1.25 − 0.05·i, i = 0..25) и тёмно-красная подложка (0.1, 0, 0, 0.8 − 0.04·i) 20 тиков по 0.08 с.
 *  Area = 1: Bullet_Create case 0x6a при SpecialVar02 = 12 передаёт в ExplosionAttack 1.0 (C_Battle_AllyUnit.c:41622) */
function longinusStrike(syn: boolean) {
  const P = W.player, U = ORIG_U, PXs = U / 100, sc = W.scene;
  const sp = syn ? 1 : 4.5, sq = syn ? 1 : 6.5;
  const x = P.x + (Math.random() * 2 - 1) * sp * U, y = P.y + (Math.random() * 2 - 1) * sq * U;
  const d = origDmg(100 + 10 * (P.level + P.levelAdd)) * (syn ? 7.5 : 0.5);
  const col = syn ? 0xff3333 : 0xff4059;
  const dly = unityWait(syn ? 0.05 : 0.04), s1 = syn ? 1.6 : 1.5;
  // разряд: Sprite_Thunder (0, 7.2), scale (1.1, 1.4); цвет Explosion_Color, α 1; кадры 0.07 с
  W.fx.anim(x, y - 7.2 * U, LG_H, 0.07, 0.07, 1.1 * PXs, 1.4 * PXs, { hook: (img) => { img.setTint(col); } });
  // 1-я вспышка: 10 кадров Explosion106 по dly, scale s1 + 0.02·n
  W.fx.anim(x, y, LG_E, dly, dly, s1 * PXs, s1 * PXs, { hook: (img, _t, n) => { const k = (s1 + 0.02 * n) * PXs; img.setScale(k, k).setTint(col); } });
  // подложка Гадхэнда: UI_WhiteGround 720×1280 × 2 (14.4 × 25.6 ед.), мёртвый цвет (0.1, 0, 0)
  if (syn) {
    const gr = sc.add.rectangle(x, y, 14.4 * U, 25.6 * U, 0x1a0000).setDepth(DEPTH.ground + 0.5).setAlpha(0.8);
    W.fx.fadeRect(gr, 0.8, 0.04, 0, 19, 0.08);
  }
  // коллайдеры и волна — тиком
  const hit1 = new Set<number>(), hit2 = new Set<number>();
  const img = sc.add.image(x, y, 'lg_W10').setDepth(DEPTH.fx).setTint(col).setScale(0.8 * PXs);
  const last = syn ? 25 : 20, colOff = syn ? 21 : 17;
  const step = (i: number) => (syn ? (i < 12 ? [0.04, 0.9] : i < 21 ? [0.035, 0.9] : [0.03, 0.95]) : (i < 12 ? [0.04, 0.9] : i < 17 ? [0.035, 0.88] : [0.03, 0.85]));
  let t = 0, i = 0, nextT = 0, sc2 = 0.8, e = syn ? 0.24 : 0.12, c2 = true;
  W.artifacts.longinusT.push((dt) => {
    t += dt;
    // 1-й коллайдер 2.5 включён 5 кадров (до состояния 5), размер по текущему scale
    if (t < 5 * dly) {
      const f = 2.5 * (s1 + 0.02 * Math.min(9, Math.floor(t / dly))) / 2 * U;
      boxDamage(x, y, 0, f, f, d, 'Копьё Лонгина', hit1);
    }
    while (i <= last && t >= nextT - 1e-9) {
      if (i === colOff) c2 = false;
      const [w, f] = step(i);
      img.setTexture(i < 12 ? 'lg_W10' : 'lg_W11').setAlpha(Math.max(0, Math.min(1, (syn ? 1.25 - 0.05 * i : 1.8 - 0.09 * i))));
      sc2 += e; e *= f; img.setScale(sc2 * PXs);
      nextT += unityWait(w); i++;
    }
    if (c2 && i > 0) { const h = 5.8 * sc2 / 2 * U; boxDamage(x, y, 0, h, h, d, 'Копьё Лонгина', hit2, 0.2); }
    if (i > last && t >= nextT - 1e-9) { img.destroy(); return false; }
    return true;
  });
}

/** Одна волна Сферы тяжести (взрыв 68, GravityOrb_Animation @0x12b1524): кольцо Explosion68 (362 px, 100 px/ед.),
 *  BoxCollider 3×3 × ScaleVar; ScaleVar от 0.25 растёт каждые 0.03 с на 0.065 − 0.001·i (i = 0..35),
 *  с «Гравитацией» (синергия 29) — на 0.085 − 0.00085·i (i = 0..40). Цвет (0.2, 1, 0.6) / (0.3, 1, 0.7), альфа 3.5 − 0.1·i / 4.5 − 0.1·i.
 *  Враг в коллайдере — Play_GravityOrbSlow (стаки 3→0 по 0.3 с); спецэффект 10 (боссы, Атлас, Серафим) — не действует */
function gravityWave() {
  const P = W.player, U = ORIG_U, syn = W.artifacts.synNum(29), N = syn ? 41 : 36;
  const hit = new Set<Enemy>(), x = P.x, y = P.y;
  let sc = 0.25, i = 0, acc = 0;
  const img = W.scene.add.image(x, y, 'Explosion68').setDepth(DEPTH.fx).setTint(syn ? 0x4dffb3 : 0x33ff99);
  const step = () => {
    const h = 1.5 * sc * U;
    W.enemies.grid.query(x, y, h * 1.5, (e) => {
      if (hit.has(e) || Math.abs(e.x - x) > h + e.r || Math.abs(e.y - y) > h + e.r || e.type.stat.abilities.includes(10)) return;
      hit.add(e); e.gravT = 0.9;
    });
  };
  const tick = (dt: number) => {
    acc += dt;
    while (acc >= 0.03 && i < N) {
      acc -= 0.03;
      sc += syn ? 0.085 - 0.00085 * i : 0.065 - 0.001 * i;
      img.setScale(sc * U / 100).setAlpha(Math.min(1, (syn ? 4.5 : 3.5) - 0.1 * i));
      step(); i++;
    }
    if (i >= N) { img.destroy(); return false; }
    return true;
  };
  img.setScale(sc * U / 100); step();
  W.artifacts.gravityWaves.push(tick);
}

/** Коса жнеца: Unit_InstantDeath @0x119aa2c → BulletHitStart(DeadlyAttackID). ID 11 (Start_Unit) — BulletHit11_Animation:
 *  спрайт BulletHit 11 (221 px, 100 px/ед.), масштаб 1, без поворота; белый 0.05 с, затем красный (1, 0, 0) альфа 1/0.75/0.5/0.25 по 0.05 с.
 *  С «Некромантом» (синергия 9) ID = 11 + 1 = 12 — в BulletHitStart такого нет, анимации нет */
function reaperHit(x: number, y: number) {
  const sc = W.scene, img = sc.add.image(x, y, 'Bullet11Hit').setScale(ORIG_U / 100).setDepth(DEPTH.fx);
  let i = 0;
  sc.time.addEvent({ delay: 50, repeat: 4, callback: () => {
    if (++i > 4) { img.destroy(); return; }
    img.setTint(0xff0000).setAlpha(1 - 0.25 * (i - 1));
  } });
}

/** Разовые эффекты при получении */
const ON_GET: Record<number, () => void> = {
  66: () => { for (let i = 0; i < 50; i++) { const p = around(2 * ORIG_U, 10 * ORIG_U); W.orbs.drop(p.x, p.y, 'l'); } }, // Камень мудреца: CreateItem_Character(−3, 50)
  75: () => { spawnChests(3); spawnChests(1, 7); }, // Богатство: 3 сундука + Хранилище реликвий
  165: () => spawnChests(2, -6),           // Карта сокровищ
  // эффект 103 → ApplyRandomMagicNum: экраны «Выбор заклинания» (Create_Ability, IsRandomMagicUp; levelup.md §2, §6a)
  69: () => { W.player.pendingRandom += 3; },   // Карты таро
  182: () => { W.player.pendingRandom += 4; },  // Магия ИИ
  117: () => addLevels(5),                 // Хроники Акаши (эффект 105: ApplyLevelUpNum += 5)
  122: () => W.book.freePassives(1),       // Кубики (эффект 113)
  217: () => addLevels(3),                 // Сова
  198: () => { W.artifacts.deck.roulette = true; },   // Золотая рулетка: сразу окно с одним легендарным (GameScene)
  202: () => W.artifacts.pickBond(),       // Связь
  218: () => coins(400),
  222: () => coins(777),
};

/** Особые эффекты синергий (сверх eff из таблицы) */
const SYN_EXTRA: Record<number, (s: Stats) => void> = {
  7: (s) => { s.revives += 1; },           // Архангел: возрождение +1
  28: (s) => { s.sizeD -= 0.2; },           // Андроид: дебафф Плазмы (−20% размера) снят; Киборг — в ArtifactSet
};

function makeArt(d: ArtData): ArtifactDef {
  const def: ArtifactDef = {
    id: d.key, num: d.num, name: d.name, en: d.en, emoji: '', icon: d.icon, rarity: GRADE[d.grade] ?? 'common', grade: d.grade, text: d.text,
    apply: (s) => { for (const [e, v] of d.eff) applyEff(s, e, v); },
  };
  const period = d.eff.find((e) => e[0] === 706)?.[1];
  if (TICK[d.num] && period) { def.period = period; def.onTick = TICK[d.num]; }
  if (ON_GET[d.num]) def.onGet = ON_GET[d.num];
  if (TODO_ART[d.num]) def.todo = TODO_ART[d.num];
  return def;
}

export const ARTIFACTS: ArtifactDef[] = ART_DATA.map(makeArt);
const BY_ID = new Map(ARTIFACTS.map((a) => [a.id, a]));
const KEY_BY_NUM = new Map(ARTIFACTS.map((a) => [a.num, a.id]));
/** ключ артефакта по номеру таблицы (41–222) */
export const artifactIdByNum = (n: number) => KEY_BY_NUM.get(n);

function makeSyn(d: SynData): SynergyDef {
  const def: SynergyDef = {
    id: d.key, num: d.num, name: d.name, en: d.en, emoji: '', icon: d.icon,
    parts: d.parts.map((n) => KEY_BY_NUM.get(n)!).filter(Boolean), text: d.text,
    apply: (s) => { for (const [e, v] of d.eff) applyEff(s, e, v); SYN_EXTRA[d.num]?.(s); },
  };
  if (TODO_SYN[d.num]) def.todo = TODO_SYN[d.num];
  return def;
}

export const SYNERGIES: SynergyDef[] = SYN_DATA.map(makeSyn);
const SYN_KEY_BY_NUM = new Map(SYNERGIES.map((s) => [s.num, s.id]));

export const artifactById = (id: string) => BY_ID.get(id)!;
export const synergiesOf = (id: string) => SYNERGIES.filter((s) => s.parts.includes(id));

// поля Stats, которые меняются «на лету» (зависят от других статов, HP, маны, убийств…)
const DYN_KEYS = ['atkPct', 'amp', 'crit', 'critMult', 'magicDmg', 'cdr', 'hpPct', 'comboDmg', 'xpGain', 'lifeOrbHeal', 'enemyHpRed', 'speed', 'regen'] as const;
type DynKey = typeof DYN_KEYS[number];

type CountedSpell = { count?: number; level: number; def: { id: string; kind: string; maxLevel: number }; onChange(): void };

/** Артефакты и синергии текущего забега */
// Номера, для которых нужны хуки (флаги ниже пересчитываются при каждом add — в горячем коде только проверка булева поля)
const HIT_ARTS = [50, 60, 70, 74, 98, 102, 113, 123, 144, 147, 154, 158, 193, 196, 197, 210];
const HIT_SYNS = [32, 38];
const KILL_ARTS = [101, 172, 193];
const KILL_SYNS = [2, 9, 36];
const ORB_ARTS = [87, 100, 106, 160];
const HURT_ARTS = [54, 94, 106];
const SCAN_ARTS = [80, 88, 154, 187];

// состояние по врагу: слот = id & MASK (id растут, живых ≤ 480 — коллизии практически исключены)
const MASK = 8191;

export class ArtifactSet {
  owned: string[] = [];
  /** колоды сундуков и торговца этого забега */
  deck = new ArtifactDeck(W.waves?.zone ?? 1);
  /** MerchantNum: сколько раз приходил торговец (растёт на отметке времени) */
  merchantNum = 0;
  synergies = new Set<string>();
  private timers = new Map<string, number>();
  /** откат периодического артефакта для значка слева сверху: доля оставшегося времени (null — нет артефакта) */
  cdFrac(num: number): { icon: string; frac: number } | null {
    const id = KEY_BY_NUM.get(num), t = id ? this.timers.get(id) : undefined;
    if (!id || t === undefined) return null;
    const def = artifactById(id);
    return { icon: def.icon, frac: Math.min(1, t / Math.max(0.01, (def.period ?? 30) * this.artCdMul())) };
  }
  onSynergy: ((s: SynergyDef) => void) | null = null;

  /** быстрые флаги для хуков в Enemies.damage/kill, Player.hurt, Orbs, Pickups */
  hitFx = false;
  killFx = false;
  orbFx = false;
  hurtFx = false;
  private scanFx = false;

  private nums = new Set<number>();
  private cur = new Map<number, number>();
  private synNums = new Set<number>();
  private gotKills = new Map<number, number>(); // номер артефакта → W.kills при получении
  /** оставшееся время Десперадо */
  desperadoT = 0;
  /** доп. здоровье (Жизненный щит), поглощает урон раньше HP */
  extraHp = 0;
  /** задержки ударов Копья Лонгина, с */
  longinusQ: number[] = [];
  longinusT: ((dt: number) => boolean)[] = [];
  /** Сфера тяжести: задержки волн, с, и живые волны (tick → false, когда волна кончилась) */
  gravityQ: number[] = [];
  gravityWaves: ((dt: number) => boolean)[] = [];
  private ffCd = 0;          // Силовое поле
  private potionCd = 0;      // Зелье здоровья
  private potionN = 0;       // сколько порций ещё впереди (Play_HpPotion: 3 по 1 с)
  private potionT = 0;
  private standT = 0;        // Военный флаг
  private lastKills = 0;
  private lastHp = -1;
  private wolfNext = 0;      // Оборотень: следующий порог убийств
  private gilNext = 0;       // Гильгамеш
  private dnaN = 0; private dnaAmp = 0; private dnaHp = 0;
  private bondKey: string | null = null;
  private bondPending = false;
  /** окно «Связь» (показывает GameScene) */
  onBond: (() => void) | null = null;
  /** разовые касты Ящика Пандоры (после конца каста живут ещё 6 с, чтобы снаряды долетели) */
  private ghosts: { sp: DataSpell; t: number }[] = [];

  /**
   * Play_Pandora (C_Battle_AllyUnit.c:17797): wait ApplyPandoraCooldown → wait 0.5 → Random(1, 4): вихрь / метеор / цунами.
   * Каст берёт ТЕКУЩИЕ UnitApply_* и BulletID мага: число, свойства ур. 7 и слияния изученного заклинания;
   * не изучено — базовые значения таблицы (= ур. 1). Урон × Synergy44_Var («Хаос» ×2). Перезарядка — после конца каста.
   */
  pandora() {
    const def = [CYCLONE, METEOR, TSUNAMI][(Math.random() * 3) | 0];
    const sp = def.create() as DataSpell;
    const own = W.book.spells.get(def.id) as DataSpell | undefined;
    if (own) { sp.level = own.level; sp.attrs = new Set(own.attrs); sp.enchants = own.enchants; sp.fusion = own.fusion; }
    sp.dmgMul = this.synNums.has(44) ? 2 : 1;
    sp.once = true; sp.onChange();
    this.ghosts.push({ sp, t: 6 });
  }
  /** идёт каст Пандоры — её таймер стоит */
  private pandoraBusy() { return this.ghosts.some((g) => !g.sp.castDone); }
  private dynT = 0;
  private scanT = 0;
  private dyn: Record<DynKey, number> = Object.fromEntries(DYN_KEYS.map((k) => [k, 0])) as Record<DynKey, number>;
  private dynSpell: Record<string, number> = {};
  private dynArmor = 0;
  // удары и убийства
  private sClov = new Uint8Array(MASK + 1);   // Клевер: Unit_CriTriggerHitNum — счётчик на каждом враге
  private underKills = 0;    // Загробный мир: ApplyDeadlyAttackKillNum — на 101…149 удары убивают, на 150 счёт с нуля
  private killedByUnder: Enemy | null = null;
  private reaped: Enemy | null = null;   // убит Косой жнеца (для Некроманта)
  private boomDepth = 0;
  private bellN = 0;         // Колокол смерти: собранные сферы
  private schemeN = 0;       // Схема маны: стаки
  private schemeT = 5;
  private auraR = 0; private auraR2 = 0; private auraK = 0;
  private aura: Phaser.GameObjects.Image | null = null;
  // по врагу
  private sId = new Int32Array(MASK + 1).fill(-1);
  private sBorn = new Float32Array(MASK + 1);
  private sFlags = new Uint8Array(MASK + 1);   // 1 — осмотрен, 2 — уже был заморожен, 4 — уже получал урон
  private sHydra = new Uint16Array(MASK + 1); // HydraAttackNum: все попадания по врагу
  private sSaw = new Uint8Array(MASK + 1);
  private sBurn = new Uint16Array(MASK + 1);
  private sExpl = new Uint8Array(MASK + 1);   // SatelliteExplosionNum: удары спутника чередуются «взрыв / обычный»

  has(id: string) { return this.nums.has(BY_ID.get(id)?.num ?? -1); }
  hasNum(n: number) { return this.nums.has(n); }
  synNum(n: number) { return this.synNums.has(n); }

  add(id: string) {
    if (this.has(id)) return;
    const def = artifactById(id);
    if (!def) return;
    const s = W.stats, P = W.player;
    this.owned.push(id);
    this.nums.add(def.num);
    this.gotKills.set(def.num, W.kills);
    if (def.num === 194) this.wolfNext = W.kills + 2500;
    if (def.num === 219) P.pendingSpecial = 1;              // Единорог: ApplySpecialMagicNum = 1
    def.apply?.(s);
    if (def.num === 107) P.setUnitSize(1 + (s.artFx[32] ?? 0) / 100); // Книга сказок: маг −25 % (UnitSizeRatio, эффект 32)
    const eff = ART_DATA.find((d) => d.num === def.num)!.eff;
    for (const [e, v] of eff) if (e === 51) this.deck.keys += v; // «Связка ключей»
    if (def.period && def.onTick) this.timers.set(id, def.period * this.artCdMul());
    // ДНК: каждый полученный обелиск (легендарный артефакт) — +8% приумножения и здоровья, эффективность −15% за раз
    if (def.rarity === 'legend' && this.nums.has(118)) {
      const k = 0.08 * Math.pow(0.85, this.dnaN++);
      this.dnaAmp += k; this.dnaHp += k;
    }
    this.checkSynergies();
    this.refreshFlags();
    def.onGet?.();
    this.recompute();
    // лечение при взятии: сумма значений эффекта 20 этого артефакта, % макс. HP; заклинания пересчитывают число снарядов
    const heal = eff.reduce((t, [e, v]) => t + (e === 20 ? v : 0), 0);
    if (heal) P.heal(Math.round(heal * s.maxHp * 0.01));
    for (const sp of W.book.spells.values()) sp.onChange();
  }

  /** после автосохранения: быстрые флаги и ореол Экскалибура по списку артефактов (сами бонусы уже в Stats) */
  afterRestore() { this.lastKills = W.kills; this.lastHp = -1; this.refreshFlags(); }

  private refreshFlags() {
    const a = (l: number[]) => l.some((n) => this.nums.has(n)), y = (l: number[]) => l.some((n) => this.synNums.has(n));
    this.hitFx = a(HIT_ARTS) || y(HIT_SYNS);
    this.killFx = a(KILL_ARTS) || y(KILL_SYNS);
    this.orbFx = a(ORB_ARTS);
    this.hurtFx = a(HURT_ARTS) || this.synNums.has(34);
    this.scanFx = a(SCAN_ARTS) || this.synNums.has(26);
    // Экскалибур: аура (Авалон — ×1,5 и шире)
    if (this.nums.has(197)) {
      const av = this.synNums.has(5);
      // StartInformation_B @0x11e0984: масштаб ореола 1.6 / 1.84 (Авалон), предел |dx|+|dy|+z врага 14.85 / 17.07;
      // z мобов = 10.19 (spawn.md) → ромб |dx|+|dy| < 4.66 / 6.88 ед. Сила: 1 + 0.01·25 (Авалон ×1,5 — как задумано, см. BUGS_ORIG «Баг 4»)
      this.auraR = (av ? 17.07 : 14.85) - 10.19; this.auraR2 = 1; this.auraK = av ? 0.375 : 0.25;
      if (!this.aura) this.aura = W.scene.add.image(W.player.x, W.player.y, 'aura001').setDepth(DEPTH.zone).setTint(0xffe673).setAlpha(0.49);
      const d = 5.12 * (av ? 1.84 : 1.6) * ORIG_U; this.aura.setDisplaySize(d, d);
    }
  }

  /** Button_Artifact_Select: пересчёт при каждом артефакте; нужно «개수» артефактов набора (Магнум Опус — на 1 меньше) */
  private checkSynergies() {
    let changed = true;
    while (changed) {
      changed = false;
      const relax = this.synNums.has(19) ? 1 : 0;
      for (const syn of SYNERGIES) {
        if (this.synergies.has(syn.id)) continue;
        const row = SYNERGY[syn.num];
        let have = 0;
        for (const n of row.artifacts) if (this.nums.has(n)) have++;
        if (have < row.count - relax) continue;
        this.synergies.add(syn.id);
        this.synNums.add(syn.num);
        syn.apply(W.stats);
        this.onSynergyGot(syn.num);
        this.onSynergy?.(syn);
        changed = true;
      }
    }
  }

  private onSynergyGot(num: number) {
    const s = W.stats;
    if (num === 6) W.book.oracleRetro();                                          // Оракл: уже изученные пассивки ×1,25
    if (num === 23) spawnChests(2, -6);                                      // Охотник за сокровищами
    if (num === 26) W.player.setUnitSize(1 + (s.artFx[32] ?? 0) / 100);         // Вондерлэнд: маг −9 % (эффект 32)
    if (num === 31 && this.bondKey) s.addSpellDmg(this.bondKey, 1.2);             // Конфлюкс: Связь ×1,5
    if (num === 33) this.gilNext = W.kills + 2500;                                // Гильгамеш
    if (num === 40) this.potionCd = Math.max(0, this.potionCd - 20 * this.artCdMul());   // Эликсир: уже идущий откат тоже короче
  }

  /** Button_Artifact_Select(202) → MagicUpgradeEffect_Start(2): выбор из всех атакующих заклинаний (изучено или нет) */
  pickBond() { this.onBond?.(); }
  bondChoices() { return [...W.book.spells.values()].filter((sp) => (sp as unknown as CountedSpell).def.kind === 'attack'); }
  applyBond(key: string) {
    this.bondKey = key;
    W.stats.addSpellDmg(key, 2.4 + (this.synNums.has(31) ? 1.2 : 0));
  }

  /** Create_Artifact: артефакты сундука из колоды `List_ArtifactDrop` */
  openChest(type: ChestType) {
    const r = this.deck.open(type, (n) => this.nums.has(n), W.player.level, W.player.levelAdd);
    return { ...r, items: r.ids.map((n) => BY_ID.get(KEY_BY_NUM.get(n)!)!) };
  }

  /** V_Artifact_Manager.List_MerchantSelectCost[1…8]: процент цены слота; все 0 — пора перебросить (Create_Merchant: Random(98,109)) */
  private merchantCost: number[] = new Array(9).fill(0);

  /**
   * Create_Merchant (V_Artifact_Manager.c:4270, 4430): товары визита с ценами. Процент слота берётся из List_MerchantSelectCost
   * (переброс 98–108 %, только если список обнулён). Процент < 84 — скидка: цена зелёная, значок UI_MerchantDiscount;
   * с синергией 35 «Брокер» такой товар бесплатный (процент = 0, значок UI_MerchantDiscount_Free).
   * ТИП Б (решение Дениса 2026-12-17): у оригинала скидка только после смены зоны (12–14); у нас при каждом новом торговце
   * один случайный товар −25 % (процент 75), с шансом 1/6 — −35 % (процент 65, значок UI_MerchantDiscount35).
   */
  merchantGoods() {
    const mul = VISIT_MUL[Math.min(Math.max(this.merchantNum, 1), 7) - 1];
    const ratio = Math.max(0, 100 + W.stats.merchantCostRatio) * 0.01;
    const C = this.merchantCost;
    const ids = this.deck.merchantItems((n) => this.nums.has(n), W.player.level, W.player.levelAdd);
    if (C[1] === 0) {
      for (let i = 1; i <= 8; i++) C[i] = 98 + Math.floor(Math.random() * 11);   // Random(98, 109)
      if (ids.length) C[1 + Math.floor(Math.random() * ids.length)] = Math.random() < 1 / 6 ? 65 : 75;   // Тип Б
    }
    return ids.map((n, i) => {
      const a = BY_ID.get(KEY_BY_NUM.get(n)!)!;
      let disc: 'sale' | 'sale35' | 'free' | undefined;
      if (C[i + 1] < 84) { disc = C[i + 1] <= 65 && C[i + 1] > 0 ? 'sale35' : 'sale'; if (this.synNums.has(35)) { C[i + 1] = 0; disc = 'free'; } }
      return { a, price: Math.round(C[i + 1] * MERCHANT_BASE[a.grade] * ratio * 0.01 * mul), disc };
    });
  }

  /** Button_Merchant_OUT: List_MerchantSelectCost = новый список нулей — следующий торговец перебросит проценты */
  merchantOut() { this.merchantCost = new Array(9).fill(0); }

  /** Play_AreaChange (C_Battle_Manager.c:5464): проценты 1…8 заново 98–108, один случайный слот Random(1,9) — Random(75,80) = 75–79 %.
   *  Вызывать при смене зоны (зоны 12–14) — у нас её пока нет. */
  merchantAreaChange() {
    const C = this.merchantCost;
    for (let i = 1; i <= 8; i++) C[i] = 98 + Math.floor(Math.random() * 11);
    C[1 + Math.floor(Math.random() * 8)] = 75 + Math.floor(Math.random() * 5);
  }

  /** Лимиты CreateItem_Character: легендарных ≥ 15 или артефактов > 119 — сундуков больше нет */
  chestsAllowed() {
    return this.owned.length <= 119 && this.owned.filter((id) => BY_ID.get(id)!.grade === 5).length < 15;
  }

  private artCdMul() { return Math.max(0.2, 1 - W.stats.artifactCdr); }

  /** слот состояния врага; новый враг — обнуляется */
  private slot(e: Enemy) {
    const i = e.id & MASK;
    if (this.sId[i] !== e.id) {
      this.sId[i] = e.id; this.sBorn[i] = W.time; this.sFlags[i] = 0;
      this.sHydra[i] = 0; this.sClov[i] = 0; this.sSaw[i] = 0; this.sBurn[i] = 0; this.sExpl[i] = 0;
    }
    return i;
  }

  // ---------------- хуки ----------------
  /** Enemies.damage (только при hitFx): крит и все модификаторы урона артефактов. Возвращает итоговый урон. */
  onDamage(e: Enemy, amount: number, crit: boolean, src: string): number {
    const s = W.stats, n = this.nums, y = this.synNums, base = amount;
    const i = this.slot(e), first = (this.sFlags[i] & 4) === 0;
    this.sFlags[i] |= 4;
    if (e.deathRes > 0 && !e.trans) {   // особый эффект 6 (боссы, элитки проклятой руны) — иммунитет
      // Загробный мир: заряженные враги гибнут от удара
      if (this.underKills > 100 && Math.random() < e.deathRes) { this.killedByUnder = e; return Infinity; }
      // Коса жнеца: мгновенная смерть при первом ударе
      if (first && n.has(98) && Math.random() < 0.08 * e.deathRes) { this.reaped = e; if (!y.has(9)) reaperHit(e.x, e.y); return Infinity; }
    }
    if (!crit && src) { const sc = s.spellCrit[src]; if (sc && Math.random() < sc) crit = true; } // Сюрикен
    if (!crit && first && n.has(60)) crit = true;                                                // Убийство
    let clover = false;
    if (n.has(70) && ++this.sClov[i] >= 5) { this.sClov[i] = 0; clover = true; crit = true; }          // Клевер
    if (crit) {
      // Unit_Damage: усиленный крит — шанс ApplyCriSumRan (Джокер, 50) + SynergyVar[11] (Трикстер, 100, только на ударе Клевера); множитель 2·k − 1
      const sumP = (s.artFx[138] ?? 0) / 100 + (clover && y.has(11) ? 1 : 0);
      amount *= Math.random() < sumP ? 2 * s.critMult - 1 : s.critMult;                         // Джокер (Трикстер)
    } else if (n.has(123)) amount *= 1.2;                                                          // Таран
    if (n.has(50) && this.desperadoT > 0) amount *= 1.5;                                          // Десперадо: DesperadoDamageRatio — отдельный множитель (Unit_Damage)
    if (n.has(154)) { const fan = y.has(37); if (W.time - this.sBorn[i] > (fan ? 2.5 : 5)) amount *= fan ? 1.3 : 1.15; } // Клеймо (Фанатик)
    if (n.has(196)) amount *= 1 + ((s.artFx[139] ?? 0) / 100) * (1 - e.hp / e.maxHp);            // Затмение: отдельный множитель (Unit_Damage)
    if (this.auraR2 && Math.abs(e.x - W.player.x) + Math.abs(e.y - W.player.y) < this.auraR * ORIG_U) amount *= 1 + this.auraK; // Экскалибур (Play_Excalibur: ромб, множитель)
    if (y.has(32) && e.waveBorn) amount *= 1.15;                                                 // Мясник: BossWaveDamageAddRatio — все созданные в волну босса, и сами боссы
    // Unit_Damage @0x109a328: HydraAttackNum++ на каждом ударе, с 26-го Гидра не режет HP; Медуза: ×(1 + 0.01·HydraAttackNum),
    // 0.01 = List_ApplySynergyVar[38] (=1) × 0.01 (StartInformation_B @0x11c6cb4), без потолка
    if ((n.has(102) || y.has(38)) && this.sHydra[i] < 65535) this.sHydra[i]++;                    // счётчик идёт и без самой Гидры
    if (y.has(38)) amount *= 1 + 0.01 * this.sHydra[i];                                           // Медуза
    if (src === 'satellite') {
      if (n.has(147)) { if (this.sSaw[i] < 50) this.sSaw[i]++; amount *= 1 + 0.01 * this.sSaw[i]; }   // Пильный диск: +1% за удар, 50 ударов = +50% (решение Дениса; в оригинале 0.5% × 50 = +25%)
      // Энергия ядра (OnCollisionEnter, C_Battle_AllyUnit_Satellite.c:1840): при SatelliteExplosionNum = 0 вместо прямого удара — взрыв 5
      // (цель получает его один раз), иначе прямой удар; Unit_Damage (код 10004, c:9986) переключает счётчик 0 ↔ 1 — и у задетых взрывом
      if (n.has(113)) {
        const boom = this.sExpl[i] === 0;
        this.sExpl[i] ^= 1;
        if (boom && this.boomDepth === 0) {
          this.boomDepth++;
          const h = 0.7 * 0.95 * ORIG_U / 2;
          boxDamage(e.x, e.y, 0, h, h, base, 'satellite', new Set([e.id]));
          explosion5(e.x, e.y);
          this.boomDepth--;
        }
      }
    } else if (src === 'incinerate' && n.has(144)) { if (this.sBurn[i] < 65535) this.sBurn[i]++; amount *= 1 + 0.01 * this.sBurn[i]; } // Дыхание дракона: счётчик +1, затем ×(1+0.01·n), без потолка
    return amount;
  }

  /** Enemies.damage после вычета урона (Unit_Damage c:10203): Гидра — HP × 0.99 (до 25 ударов, множители урона её не усиливают),
   *  затем Магический меч: HP < макс × 20 % (Эгосворд 25 %) → 0; порог ставится всем в Start_Unit, боссам тоже */
  afterHit(e: Enemy) {
    const n = this.nums;
    if (n.has(102) && this.sHydra[this.slot(e)] <= 25) e.hp *= 0.99;
    if (n.has(74) && e.hp < e.maxHp * (this.synNums.has(1) ? 0.25 : 0.2)) e.hp = 0;
  }

  /** Некромант: этот враг убит Косой жнеца → взрывается наверняка (C_Battle_EnemyUnit.c:9413) */
  necroBoom(e: Enemy) { return this.reaped === e && this.synNums.has(9); }

  /** Enemies.kill (только при killFx) */
  onKill(e: Enemy) {
    const n = this.nums, y = this.synNums, boss = e.type.id === 'boss';
    if (n.has(193) && ++this.underKills >= 150) this.underKills = 0;                              // Загробный мир
    if (this.killedByUnder === e) { this.killedByUnder = null; if (y.has(36) && n.has(87)) this.bell(1); } // Реквием
    if (this.boomDepth >= 2) return;
    // взрывы при убийстве: урон — доля макс. HP убитого
    // Некромант — тоже там (Коса + синергия 9: ApplyDetonateDeadRan −100 → всегда обычный взрыв 75 % HP)
    // Железная дева (101, эффект 118 = ApplyDetonateDeadRan 15%), Графиня (211, эффект 148) и Найтмэр целиком в Enemies.tryDetonate/detonate (Explosion24) — здесь НЕ дублируем
    if (this.reaped === e) this.reaped = null;
  }

  /** Player.hurt (только при hurtFx): урон после брони → сколько дойдёт до HP (0 — заблокирован) */
  onHurt(d: number): number {
    const P = W.player, s = W.stats;
    if (this.nums.has(54) && this.ffCd <= 0) {                                                    // Силовое поле
      this.ffCd = 60 * this.artCdMul();
      P.invulnT = Math.max(P.invulnT, 3);
      return 0; // эффекта у мага в оригинале нет (кольцо-заглушка убрано)
    }
    if (this.nums.has(94)) d = Math.min(d, Math.round(s.maxHp * 0.3));                                        // Барьер
    if (this.extraHp > 0) { const t = Math.min(this.extraHp, d); this.extraHp -= t; d -= t; }   // Жизненный щит
    return d;
  }

  /** Player.hurt: смертельный удар. true — спасён (Гомункул: 30 %; Play_Unit_Death c:32072 — бросок ДО обычных возрождений, заряд не тратится) */
  saveFromDeath(): boolean {
    if (!this.synNums.has(34) || Math.random() >= 0.3) return false;
    const P = W.player;
    P.hp = W.stats.maxHp; P.invulnT = Math.max(P.invulnT, 3);
    // Play_Unit_Death @0x118b…: ApplyAriseRan → Play_Arise (белая вспышка на весь экран) + Unit_AriseDivine (+4 с) — как обычное воскрешение
    P.invulnT = Math.max(P.invulnT, 0) + 1; // к уже заданным 3 с → 4 с
    W.fx.screenFlash(0xffffff, 0.5, 0.025, 0, 19, 0.03);
    return true;
  }

  /** Play_HpPotionEffect (C_Battle_AllyUnit.c:12619): Sprite_EffectGround_HpPotion = UI_WhiteGround 720×1280 × 2 (14.4 × 25.6 ед.) на маге, z −9 (поверх юнитов),
   *  цвет (0.33, 1, 0), альфа 0.22 − 0.022·i, i = 0..10 по 0.08 с, затем гаснет */
  private potionGround() {
    const sc = W.scene, U = ORIG_U;
    const r = sc.add.rectangle(W.player.x, W.player.y, 14.4 * U, 25.6 * U, 0x54ff00, 1).setDepth(DEPTH.top);
    W.fx.fadeRect(r, 0.22, 0.022, 0, 10, 0.08, () => W.player);
  }

  /** Orbs: подобрана сфера жизни на v лечения (до лечения) */
  onLifeOrb(v: number) {
    const P = W.player, s = W.stats;
    if (this.nums.has(106)) { const over = P.hp + v - s.maxHp; if (over > 0) this.extraHp = Math.min(s.maxHp, this.extraHp + over); } // Жизненный щит
    if (this.nums.has(100)) {                                                                      // Глаз смотрящего
      // Obtain_Item → Bullet_Create(ID 70): урон 10000 (не от атаки), квадрат 4.5 × 1.9 ед.
      const half = (4.5 * 1.9 / 2) * ORIG_U;
      boxDamage(P.x, P.y, 0, half, half, 10000, 'Глаз смотрящего');
      explosion70(P.x, P.y, 1);
    }
  }

  /** Orbs: подобрана сфера маны (value — сколько слито в одну) */
  onManaOrb(value: number) {
    if (this.nums.has(160)) { if (this.schemeN === 0) this.schemeT = 5; this.schemeN += value; } // 5 с от первой крупицы (ManaCircuitCount)                                               // Схема маны
    if (this.nums.has(87)) this.bell(value);                                                      // Колокол смерти
  }

  /** Img_ProgressBar_DeathBell (Play_DeathBellEffect-счётчик): fillAmount = (444 − N) / 444, круглый значок среди откатов (вид — Hud.bell) */
  bellBar(): { frac: number } | null {
    if (!this.nums.has(87)) return null;
    return { frac: (444 - this.bellN) / 444 };
  }

  private bell(k: number) {
    this.bellN += k;
    if (this.bellN < 444) return;
    this.bellN = 0;
    const P = W.player, hw = 3.6 * ORIG_U, hh = 6.4 * ORIG_U, sc = W.scene;
    // Play_DeathBellEffect @0x11661ec: Obj_EnemyDeathBellGround_Destroy (коробка 7.2 × 12.8 ед.) на 0.08 с;
    // C_DestroyEnemy_DeathBell → Unit_Destroy_DeathBell: кроме особого эффекта 6 (элитки, боссы) — Play_Unit_Disappear_DeathBell:
    // коллайдер выкл., альфа 1 − 0.1·i, 10 шагов по 0.08 с, затем Play_Unit_Death (IsDestroy — без взрывов; награда у нас сразу)
    this.boomDepth += 2;
    W.enemies.grid.query(P.x, P.y, Math.hypot(hw, hh), (e) => {
      if (e.elite || e.cat >= 3 || e.type.id === 'boss') return;
      if (Math.abs(e.x - P.x) > hw || Math.abs(e.y - P.y) > hh) return;
      const g = e.img, ghost = sc.add.image(g.x, g.y, g.texture.key, g.frame.name).setScale(g.scaleX, g.scaleY).setFlipX(g.flipX)
        .setOrigin(g.originX, g.originY).setDepth(g.depth).setRotation(g.rotation);
      let i = 0;
      sc.time.addEvent({ delay: 80, repeat: 10, callback: () => { if (++i >= 10) ghost.destroy(); else ghost.setAlpha(1 - 0.1 * i); } });
      W.enemies.kill(e, true, true, true);
    });
    this.boomDepth -= 2;
    // SpriteRenderer_EffectGround_DeathBell: UI_WhiteGround × 2 (14.4 × 25.6 ед. — весь экран), z −9 — поверх юнитов,
    // цвет (0.3, 0.9, 1), альфа 0.2, затем 0.2 − 0.02·i, i = 1..10 по 0.08 с
    const cam = sc.cameras.main;
    const r = sc.add.rectangle(-cam.width, -cam.height, cam.width * 3, cam.height * 3, 0x4de6ff, 1).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.top).setAlpha(0.2);
    W.fx.fadeRect(r, 0.2, 0.02, 0, 10, 0.08);
  }

  private genieN = 0;
  /** «Джинн» (синергия 45): каждая 16-я сфера по счётчику убийств — большая (Synergy45_VarA, Play_Unit_Death) */
  genieBall(): boolean {
    if (!this.synNums.has(45) || ++this.genieN < 16) return false;
    this.genieN = 0;
    return true;
  }

  /** Pickups: подобран сундук (Мимик: взрыв, уничтожающий врагов, и 10 предметов рядом) */
  onChestPick(_x: number, _y: number) {
    if (!this.nums.has(190)) return;
    const P = W.player;
    // TreasureBox.OnCollisionEnter → Bullet_Create(ID 70, SpecialVar01 2) — как «Глаз смотрящего»: урон 10000, квадрат 4.5 × 1.9 ед. вокруг мага
    const half = (4.5 * 1.9 / 2) * ORIG_U;
    boxDamage(P.x, P.y, 0, half, half, 10000, 'Мимик');
    explosion70(P.x, P.y, 2);
    // CreateItem_Character(−2, 10): Random(1,201) на предмет, радиус R(2.5, 3.5) ед. от мага
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, d = rnd(2.5, 3.5) * ORIG_U, px = P.x + Math.cos(a) * d, py = P.y + Math.sin(a) * d;
      const r = 1 + ((Math.random() * 200) | 0);
      if (r <= 155) W.orbs.drop(px, py, 's', 1);
      else if (r <= 176) W.orbs.drop(px, py, 'm', 1);
      else if (r <= 182) W.orbs.drop(px, py, 'l', 1);
      else if (r <= 195) W.orbs.drop(px, py, 'life', 0);
      else if (r === 196) W.pickups.tree(px, py);
      else W.pickups.rune(P_RUNES[r - 197], px, py);   // 197–200 → руны 31–34
    }
  }

  update(dt: number) {
    const P = W.player, s = W.stats;
    if (this.longinusQ.length) {
      for (let i = 0; i < this.longinusQ.length; i++) this.longinusQ[i] -= dt;
      while (this.longinusQ.length && this.longinusQ[0] <= 0) { this.longinusQ.shift(); longinusStrike(this.synNums.has(20)); }
    }
    if (this.longinusT.length) this.longinusT = this.longinusT.filter((f) => f(dt));
    if (this.gravityQ.length) {
      for (let i = 0; i < this.gravityQ.length; i++) this.gravityQ[i] -= dt;
      while (this.gravityQ.length && this.gravityQ[0] <= 0) { this.gravityQ.shift(); gravityWave(); }
    }
    if (this.gravityWaves.length) this.gravityWaves = this.gravityWaves.filter((f) => f(dt));
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      g.sp.update(dt);
      if (g.sp.castDone && (g.t -= dt) <= 0) { g.sp.destroy(); this.ghosts.splice(i, 1); }
    }
    // периодические артефакты
    const pandoraBusy = this.pandoraBusy();
    for (const [id, t] of this.timers) {
      if (pandoraBusy && id === KEY_BY_NUM.get(83)) continue;
      const nt = t - dt;
      if (nt <= 0) {
        const def = artifactById(id);
        def.onTick?.();
        // Play_LonginusActive (c:15086): без Гадхэнда после трёх ударов по WaitForSeconds(0.5) и только потом снова КД — цикл КД + 1.5 с
        const tail = def.num === 201 && !this.synNums.has(20) ? 1.5
          : def.num === 50 ? 8 : 0; // Play_Desperado: 8 с действия, и только потом снова КД
        this.timers.set(id, nt + (def.period ?? 30) * this.artCdMul() + tail);
      } else this.timers.set(id, nt);
    }
    if (this.desperadoT > 0) this.desperadoT -= dt;
    if (this.ffCd > 0) this.ffCd -= dt;
    if (this.potionCd > 0 && this.potionN === 0) this.potionCd -= dt;   // откат — после последней порции
    if (this.bondPending) this.pickBond();
    // Эфир (эффект 67): Play_Regen раз в 1 с ManaGain(ManaCost × MpRegenRateNum × 0.0001); у нас размазано по кадрам, как реген HP
    // На волне босса и при обелиске не капает (AU:20262: OnlyBossON + обелиск == 0)
    if ((W.stats.artFx[67] ?? 0) > 0 && !W.waves.onlyBoss && !W.pickups.obeliskOn) P.manaGain(P.xpNeed * (W.stats.artFx[67] ?? 0) * 0.0001 * dt);
    if (this.schemeN > 0) { this.schemeT -= dt; if (this.schemeT <= 0) this.schemeN = 0; } // Схема маны
    if (this.aura) this.aura.setPosition(P.x, P.y);

    // счётчики убийств
    const dk = W.kills - this.lastKills;
    this.lastKills = W.kills;
    if (dk > 0) {
      if (this.synNums.has(10) && this.desperadoT <= 0) { const id = KEY_BY_NUM.get(50)!, t = this.timers.get(id); if (t !== undefined) this.timers.set(id, t * 0.998 ** dk); } // Дедай
      if (this.nums.has(194) && W.kills >= this.wolfNext) { this.wolfNext += 2500; W.pickups.activate('fury'); }   // Оборотень
      if (this.synNums.has(33) && W.kills >= this.gilNext) { this.gilNext += 2500; W.pickups.activate('greed'); }  // Гильгамеш
    }
    this.standT = P.moving ? 0 : this.standT + dt;

    // осмотр новых врагов (размер/HP при появлении, первая заморозка, время жизни для Клейма)
    if (this.scanFx) { this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 0.2; this.scan(); } }

    // Зелье здоровья (Play_HpPotion): HP ≤ 25 % → 3 порции по round(макс × 0.165) раз в 1 с, первая сразу; Эликсир — round(макс × 0.5) сразу
    if (this.nums.has(65) && !P.dead && this.potionCd <= 0 && P.hp <= s.maxHp * 0.25) {
      this.potionCd = (this.synNums.has(40) ? 30 : 50) * this.artCdMul();   // Эликсир −20 с — по тексту, решение Дениса (в коде оригинала вышло 49,8 с)
      if (this.synNums.has(40)) P.heal(Math.round(s.maxHp * 0.5));
      else { this.potionN = 3; P.heal(Math.round(s.maxHp * 0.165)); this.potionT = 1; }
      this.potionGround();
    }
    else if (this.potionN > 0 && !P.dead && (this.potionT -= dt) <= 0) {
      this.potionT += 1;
      if (--this.potionN > 0) P.heal(Math.round(s.maxHp * 0.165));
    }

    this.dynT -= dt;
    if (this.dynT <= 0 && this.owned.length) { this.dynT = 0.1; this.recompute(); }

    // Некрономикон: HP не выше 50% (снимает Космический ужас)
    if (this.nums.has(115) && !this.synNums.has(27)) P.hp = Math.min(P.hp, s.maxHp * 0.5);
    if (P.hp > s.maxHp) P.hp = s.maxHp;
    this.lastHp = P.hp;
  }

  /** Display_StateBar: порядок как в оригинале (числа Флага, Двигателя, Охотника — прибавка в %) */
  stateIcons(): { id: string; num?: number; fill?: number }[] {
    const out: { id: string; num?: number; fill?: number }[] = [], has = (n: number) => this.nums.has(n), P = W.player;
    const add = (id: string, num: number) => { if (num > 0) out.push({ id, num }); };
    add('arise', W.stats.revives);
    if (has(160) && this.schemeN > 0) out.push({ id: 'mana', num: this.schemeN, fill: Math.min(1, Math.max(0, 1 - this.schemeT / 5)) });
    if (has(171)) add('flag', this.synNums.has(46) ? 20 : Math.min(20, Math.floor(this.standT) * 2));
    if (has(199) && P.moving) add('engine', this.synNums.has(14) ? 60 : 20);
    if (has(164)) add('hunter', Math.floor((W.kills - (this.gotKills.get(164) ?? 0)) / 100) % 26);
    if (has(153) && P.hp >= W.stats.maxHp * 0.75) out.push({ id: 'sacro' });
    return out;
  }

  private scan() {
    const n = this.nums, y = this.synNums;
    for (const e of W.enemies.list) {
      if (!e.alive) continue;
      const i = this.slot(e);
      const f = this.sFlags[i];
      if ((f & 1) === 0) {
        this.sFlags[i] = f | 1;
        if (e.type.id !== 'boss') {
          let k = 1;
          if (y.has(26)) k *= 0.91;                                        // Вондерлэнд: враги меньше
          // Игрушечный замок (162, эффект 79) — при спавне: Stats.eliteSizeRatio в Enemies.spawn
          if (k !== 1) { e.r *= k; e.unitSize *= k; e.img.setScale(e.img.scaleX * k); e.fl.setScale(e.img.scaleX); }
        }
        // Имп: волна босса −10 %, обычная +10 % — по моменту создания, боссам тоже (Start_Unit c:9258)
        if (n.has(187)) { const h = e.waveBorn ? 0.9 : 1.1; e.hp *= h; e.maxHp *= h; }
        // Мутировавший ген: −15 % HP только у мобов со способностью 11 (EU:9246 — это боссы 41–46, не Трупер)
        if (n.has(88) && e.type.stat.abilities.includes(11)) { e.hp *= 0.85; e.maxHp *= 0.85; }
      }
    }
  }

  private add1(k: DynKey, v: number) { if (v) { W.stats[k] += v; this.dyn[k] += v; } }
  /** то же + запомнить для строки «Текущий показатель: □%» (строка 6 таблицы) */
  private addC(n: number, k: DynKey, v: number) { this.add1(k, v); this.cur.set(n, v); }
  /** текущее значение артефакта для строки 6 (доля), undefined — артефакта нет */
  curValue(n: number) { return this.nums.has(n) ? this.cur.get(n) ?? 0 : undefined; }
  private addSpell(k: string, v: number) { if (v) { W.stats.addSpellDmg(k, v); this.dynSpell[k] = (this.dynSpell[k] ?? 0) + v; } }
  private spellOf(k: string) { return W.book.spells.get(k) as unknown as CountedSpell | undefined; }

  /** Пересчёт «живых» бонусов: снять прошлые → посчитать от базовых статов → наложить */
  private recompute() {
    const s = W.stats, P = W.player, has = (n: number) => this.nums.has(n), syn = (n: number) => this.synNums.has(n);
    const maxHpBefore = s.maxHp;
    // 1. снять прошлые
    for (const k of DYN_KEYS) { s[k] -= this.dyn[k]; this.dyn[k] = 0; }
    for (const k in this.dynSpell) { s.addSpellDmg(k, -this.dynSpell[k]); this.dynSpell[k] = 0; }
    if (this.dynArmor) { s.dmgTaken = (s.dmgTaken - this.dynArmor) / (1 - this.dynArmor); this.dynArmor = 0; }

    // Unit_StatBuff (Мантия 109, Магический щит 104): уровень < предела → мана / нужно, иначе 1 (на пределе полоса полная)
    const manaRatio = P.level >= P.levelMax && P.levelAdd >= P.levelAddMax ? 1 : P.xpNeed > 0 ? Math.min(1, P.xp / P.xpNeed) : 0;
    // 2. враги, здоровье
    if (syn(4)) this.add1('enemyHpRed', s.enemyHpRed * 0.15);                      // Веном ×1,15
    if (has(216)) this.add1('hpPct', s.enemyHpRed);                                // Оккультный
    if (has(118)) { this.add1('hpPct', this.dnaHp); this.addC(118, 'amp', this.dnaAmp); } // ДНК
    if (has(166) && !syn(28)) this.add1('lifeOrbHeal', -(1 + s.lifeOrbHeal));      // Киборг: лечения сферой нет
    if (has(104)) { const x = 0.5 * manaRatio; if (x > 0 && x < 1) { s.addArmor(x); this.dynArmor = x; } } // Магический щит
    if (has(195)) { const half = s.xpGain / 2; this.addC(195, 'atkPct', half); if (!syn(27)) this.add1('xpGain', -half); } // Бездна
    // 3. перезарядка
    if (has(78)) this.addC(78, 'cdr', Math.floor(s.speed / 0.03 + 1e-6) * 0.01 * (1 - s.cdr)); // Акселератор
    // 4. крит
    if (has(48)) this.addC(48, 'crit', Math.floor((s.pickup + s.runePickup) / 0.3 + 1e-6) * 0.01); // Окулус
    if (has(49)) this.addC(49, 'crit', Math.floor(s.evasion / 0.03 + 1e-6) * 0.01);    // Карнавал
    if (has(213)) this.add1('critMult', s.crit);                                     // Вдова-мейкер
    if (syn(25)) this.add1('critMult', s.critMult * 0.25);                          // Разбиватель сердец ×1,25
    // 5. приумножение и атака
    if (has(108)) this.add1('amp', Math.floor(s.dmgTaken / 0.1 + 1e-6) * 0.03);     // Эгида
    if (has(109)) this.add1('amp', 0.25 * manaRatio);                                // Мантия Мерлина
    if (has(117)) this.add1('amp', Math.floor(P.level / 2) * 0.01);                  // Хроники Акаши
    if (has(153) && P.hp >= s.maxHp * 0.75) this.add1('amp', 0.75);                  // Неприкосновенность
    if (has(160)) this.add1('amp', 0.01 * this.schemeN);                             // Схема маны
    if (has(164)) this.add1('amp', (Math.floor((W.kills - (this.gotKills.get(164) ?? 0)) / 100) % 26) * 0.01); // Охотник
    if (has(167)) this.add1('amp', 0.03 * this.synNums.size);                        // Пирамида
    if (has(171)) this.add1('amp', syn(46) ? 0.2 : Math.min(0.2, Math.floor(this.standT) * 0.02)); // Военный флаг
    if (has(177)) {                                                                  // Корона
      let ep = 0, sp = 0;
      for (const id of this.owned) { const r = BY_ID.get(id)!.rarity; if (r === 'epic') ep++; else if (r === 'special') sp++; }
      this.addC(177, 'amp', ep * 0.01 + sp * 0.05);
    }
    if (has(199) && P.moving) this.add1('amp', 0.2 * (syn(14) ? 3 : 1));             // Реактивный двигатель (Зеробэк ×3)
    if (has(207)) this.add1('amp', Math.min(0.2, Math.floor(W.mana / 200) * 0.01));  // Магический источник
    if (syn(16)) this.add1('amp', Math.floor(s.cdr / 0.03 + 1e-6) * 0.01);           // Хронос
    if (syn(21) && P.invulnT > 0) this.add1('amp', 1);                               // Паладин
    s.furyMul = syn(24) && s.runeAmp > 0 ? 1.25 : 1;
    if (syn(24)) { if (s.runeAmp <= 0) { this.add1('amp', 0.5); this.add1('speed', 0.25); } } // Кровавая луна
    if (has(200)) this.add1('atkPct', Math.floor(s.cdr / 0.02 + 1e-6) * 0.01);       // Шляпа чародея
    if (syn(13)) this.add1('atkPct', Math.max(0, Math.floor(s.size / 0.03 + 1e-6)) * 0.01); // Нуклеар
    if (syn(17)) {                                                                   // Монарх
      let c = 0, r = 0;
      for (const id of this.owned) { const q = BY_ID.get(id)!.rarity; if (q === 'common') c++; else if (q === 'rare') r++; }
      this.add1('atkPct', c * 0.01 + r * 0.03);
    }
    if (has(163)) this.addC(163, 'atkPct', Math.floor(s.maxHp / 20) * 0.03);              // Гея
    // 6. урон магии
    let matrix = 0;
    if (has(204)) { matrix = (Math.max(0, s.size) + s.duration + s.cdr) * 0.2; this.addC(204, 'magicDmg', matrix); } // Матрица
    if (syn(22)) { this.add1('atkPct', matrix); this.add1('amp', matrix); }          // AGI
    if (has(79)) {                                                                   // Превосходная форма
      let n = 0;
      for (const sp of W.book.spells.values()) if (sp.level >= sp.def.maxLevel) n++;
      this.add1('magicDmg', 0.15 * n);
    }
    if (syn(15)) this.add1('magicDmg', (1 + s.magicDmg) * 0.25);                     // Арбитр ×1,25
    if (syn(39)) this.add1('comboDmg', 0.25 * W.book.fusions.size);                  // Доминус
    if (has(159)) this.add1('atkPct', s.atkPct * 0.5);                               // Власть Титана ×1,5 (последним)
    // 7. по заклинаниям
    if (has(93)) this.addSpell('spirit', 0.1 * (this.spellOf('spirit')?.count ?? 0));        // Волшебная палочка
    if (has(119)) this.addSpell('ray', 0.08 * (this.spellOf('ray')?.count ?? 0));            // Щупальца
    if (has(145)) this.addSpell('blizzard', 0.01 * (this.spellOf('blizzard')?.count ?? 0));  // Снежная корона
    if (has(205)) this.addSpell('ezone', 0.005 * P.level);                                   // Робот
    // прирост макс. HP сразу лечит
    if (s.maxHp > maxHpBefore + 1e-6 && this.lastHp >= 0) P.heal(s.maxHp - maxHpBefore);
  }
}


/** Номер синергии → id (для UI/отладки) */
export const synergyIdByNum = (n: number) => SYN_KEY_BY_NUM.get(n);
