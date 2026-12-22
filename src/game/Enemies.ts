import Phaser from 'phaser';
import { DEPTH, LOOT, MAX_ENEMIES, ORIG_U, roundEven } from '../config';
import { MANA_BALL_KILLS, UNIT_STAT, type UnitStat } from '../data/orig';
import { EnemyBullets, type Gun } from './EnemyBullets';
import { Grid } from './Grid';
import { RUNE_BY_ID, camViewNow } from './Pickups';
import { ensureMobTextures, isMageMob, mageDir, mageTex, mobDeath, mobFrames, mobTex, mobTexScale, mobVisible, ucolor } from './mobLook';
import { W } from './World';
import { onKillGold } from './Meta';

/** DetonateDead_Area по UnitID (Start_Unit, C_Battle_EnemyUnit.c:7337–8625): обычные 0.65, боссы 41–46 — свои */
const DET_AREA: Record<number, number> = { 41: 1.05, 42: 1.1, 43: 1.15, 44: 1.0, 45: 1.0, 46: 0.95 };
/** Взрыв смерти босса/эпика (ExplosionAttack 0x18, SpecialVar01 = 1 → Apply_ExplosionID 0x53, C_Battle_AllyExplosion.c:25438):
 * цвет по SpecialVar03 — 0 белый (41–44), 1 (1, 0, 0) у 45, 2 (0.5, 1, 1) у 46 (Start_Unit :8564, :8626) */
const EPIC_TINT: Record<number, number> = { 45: 0xff0000, 46: 0x80ffff };
/** Explosion24A_Animation_A (@0x12a2e4c): кадры Explosion83_01..12 по 0.06 с, коллайдер 8.5 × 8.5 вкл. на 1-м, выкл. на 10-м */
const EPIC_FR = Array.from({ length: 12 }, (_, i) => `shE83_${String(i + 1).padStart(2, '0')}`);
/** Explosion24B (взрыв элитки): кадры ID 70, ключи грузит Artifacts.LONGINUS_LOAD */
/** Найтмэр: значение поля крит-ветки (см. tryDetonate) — решение Дениса 2026-12-22 */
const NIGHTMARE_CRIT = 15;
const EX24B = Array.from({ length: 7 }, (_, i) => `ex70_${i}`);
/** кадры Explosion24 (vfx/class) */
export const EX24 = Array.from({ length: 8 }, (_, i) => `Explosion24_0${i + 1}`);

/**
 * Мобы 3.0 — по коду оригинала (`C_Battle_EnemyUnit.Start_Unit`, `Unit_Move`, `Unit_Attack`, `Unit_HitEffect`;
 * спавн — `C_Battle_Manager.Create_UnitEnemy`). Библия: balance.md §1–§2, spawn.md §1, visual.md §2, §3.2, §7.
 * Числа роста (Z_Database.EnemyUnitVar_*) ведёт Waves.ts (EnemyLevelUp).
 */

export interface EnemyType {
  /** 'boss' — босс, 'big' — Трупер (24), иначе 'u<ID>' (старые проверки 2.2 смотрят на 'boss'/'big') */
  id: string;
  /** ID строки Dictionary_UnitStat */
  uid: number;
  stat: UnitStat;
  /** префикс кадров текстуры (кадры `<tex>_0…`) */
  tex: string;
  hp: number;
  /** особая способность 1: бьёт мага при касании и гибнет без награды */
  kami: boolean;
}

/** 1 единица мира оригинала в наших единицах (≈56.8; см. config.ORIG_U) */
export const ORIG_UNIT = ORIG_U;
const U = ORIG_U;

/** Шаг и пауза ходьбы (Start_Unit @0x1098cfc): v — целое после Math.Round */
/** ApplyMoveSpeedRatioUVar по UnitID (Start_Unit, по умолчанию 1) — доля роста скорости волн */
const SPD_U_K: Record<number, number> = { 24: 0.5, 29: 0.5, 31: 0.5, 33: 0.5, 39: 0.5, 41: 0.65, 42: 0.65, 43: 0.65, 44: 0.65, 45: 0.65, 46: 0.65 };
/** UnitApply_MoveSpeed_Bonus по UnitID (Start_Unit case 8 / 0x1f → 0.025, 0x27 → 0.02) — прибавка к шагу */
const STEP_BONUS: Record<number, number> = { 8: 0.025, 31: 0.025, 39: 0.02 };
/**
 * Появление (Start_Unit → ApplyCreateEffectID / ApplyUnitCreateDelay, C_Battle_EnemyUnit.c:7341–8646, запуск :9514).
 * [эффект, верх Random(0.03, X)]: 3 — Play_CreateEffect03 (шаг альфы 0.06 с), 4 — Play_CreateEffect04 (шаг 0.03 с).
 * Элитки (tag 99, :8957) — эффект 1 (белая заливка hitFlash 0.125 с). Прочие — 0: коллайдер сразу.
 */
const BORN: Record<number, [number, number]> = {
  8: [4, 0.08], 31: [4, 0.08],
  17: [3, 0.5], 18: [3, 0.5], 19: [3, 0.5], 24: [3, 0.5], 29: [3, 0.5], 33: [3, 0.5], 34: [3, 0.5],
  35: [3, 0.3], 36: [3, 0.3], 37: [3, 0.3], 38: [3, 0.3], 39: [3, 0.3], 40: [3, 0.3],
  41: [3, 0.5], 42: [3, 0.5], 43: [3, 0.5], 44: [3, 0.5], 45: [3, 0.5], 46: [3, 0.5],
};
export function moveStep(v: number, bonus = 0): [step: number, delay: number] {
  const step = Math.min(0.18, Math.max(1e-7, v * 0.00135 + 0.018 + bonus));
  return [step, Math.max(0.033, 0.095 - 0.225 * step)];
}
/** Скорость моба в наших ед./с при множителях 1 (для заклинаний и отладки) */
export function origSpeed(v: number): number { const [s, d] = moveStep(v); return (s / d) * U; }

function unitType(uid: number): EnemyType {
  const stat = UNIT_STAT[uid];
  const boss = uid >= 41 && uid <= 46;
  return { id: boss ? 'boss' : uid === 24 ? 'big' : 'u' + uid, uid, stat, tex: mobTex(uid, 0).replace(/_0$/, ''), hp: stat.hp, kami: stat.abilities.includes(1) && !boss };
}
const TYPES = new Map<number, EnemyType>();
export function typeOf(uid: number): EnemyType {
  let t = TYPES.get(uid);
  if (!t) { t = unitType(uid); TYPES.set(uid, t); }
  return t;
}
/** Старые ключи 2.2 (руна-проклятие, галерея) → мобы оригинала */
export const ENEMY_TYPES: Record<string, EnemyType> = {
  basic: typeOf(7), red: typeOf(8), small: typeOf(1), white: typeOf(33), big: typeOf(24),
  w1: typeOf(1), w6: typeOf(6), w11: typeOf(11), w13: typeOf(13), w16: typeOf(16), w31: typeOf(31), w21: typeOf(21), w22: typeOf(22),
  boss0: typeOf(41), boss1: typeOf(42), boss2: typeOf(43), boss3: typeOf(44),
};

export class Enemy {
  /** AreaChangeID на момент создания (Start_Unit читает его: UColor и DeathColorID) */
  areaKey = 1;
  x = 0; y = 0; r = 10; alive = false;
  /** полуширина/полувысота BoxCollider моба (px): касание мага — прямоугольники, как в оригинале */
  hx = 8; hy = 10; oy = 0; // oy — смещение центра коробки вниз от позиции
  hp = 1; maxHp = 1; dmg = 5; xp = 1;
  /** ед./с (для заклинаний, которые читают скорость) */
  speed = 30;
  /** шаг (наши px) и пауза ходьбы (с), таймер шага */
  stepLen = 0; stepDelay = 0.08; stepT = 0;
  /** UnitApply_HitDamageRatio — множитель получаемого урона */
  hitRatio = 1;
  /** пули (Unit_BulletAttack): боссы 42–46, Трупер с AreaChangeNum ≥ 5, элитки со способностью 25 */
  gun: Gun | null = null;
  /** залп прерван заморозкой/оглушением: после них корутина Unit_BulletAttack стартует заново */
  gunHeld = false;
  /** откат удара по магу (Unit_AttackDelay 0.15 с) */
  atkT = 0;
  /** Unit_MoveRush / Unit_MoveActionRush: летит по прямой — курс берётся при старте корутины (появление, конец заморозки/стана);
   *  −1 — обычный ход, ≥ 0 — разброс MoveRan_Max (ед.); aim — курс надо взять заново */
  rush = -1; aim = false; dirX = 0; dirY = 0;
  /** Unit_Move: курс к магу пересчитывается раз в fixMax шагов (FixMoveNumMax; 0 — каждый шаг) */
  fixMax = 0; fixN = 0;
  /** IsFreezeFirst: первая заморозка уже была («Лунный кристалл») */
  frozenOnce = false;
  kx = 0; ky = 0;          // отбрасывание
  stunT = 0; flashT = 0;
  /** UnitApply_StunResistance / FreezeResistance (+0x3b0/+0x3ac): множитель длительности, падает ×0.67 после каждого применения */
  stunRes = 1; freezeRes = 1;
  /** появление: коллайдер выключен bornT с (не толкается, не бьёт мага, не получает урон); bornFx — эффект 0/1/3/4 */
  bornT = 0; bornFx = 0; bornDelay = 0; bornStep = 0; bornAge = 0;
  flashCrit = false;
  freezeT = 0; slowT = 0; slowK = 0;
  /** Сфера тяжести (Play_GravityOrbSlow): SlowStackNum 3→2→1→0 по 0.3 с, скорость ×(1 − 0.25·стак); осталось с */
  gravT = 0;
  /** Unit_MoveDistance (боссы 45/46): Move_MinDistance (ед.; 0 — обычный Unit_Move) */
  minD = 0;
  /** радиус расталкивания */
  frame = 0; frames = 3;
  /** моб 40 в зачистке хард-зоны 14 при AreaEnemyUnitVar = 1: спрайт AUnit51, размер +15 % (Start_Unit c:8335) */
  hard = false;
  /** масштаб юнита UnitApply_UnitSize */
  unitSize = 1;
  /** DetonateDead_Area (Start_Unit): 0.65 (боссы 41–46 — свои) × (ApplyUnitSizeRatioU + 100) × 0.01 */
  detArea = 0.65;
  elite = false;
  /** 0 обычный, 1 элитка (красная), 2 элитка UP (фиолетовая), 3 эпик (tag "100"), 4 босс (tag "109") */
  cat = 0;
  /** призван во время проклятой руны (Transition_EnemyMax ≥ 1): исчезает через 180 с */
  trans = false;
  /** создан во время волны-зачистки (ApplyMonsterClearKillNumPlus > 0, Start_Unit c:9258): Мясник и Имп */
  waveBorn = false;
  /** 1 − DeathResistance (элитки +50): шанс Косы жнеца и Загробного мира (Start_Unit c:9146) */
  deathRes = 1;
  transT = 0;
  /** полоска HP эпика/босса (Obj_MonsterHpBar под мобом) */
  bar?: Phaser.GameObjects.Image;
  barF?: Phaser.GameObjects.Image;
  /** указатель за краем экрана (Obj_UnitEnemyPos: круг-стрелка ItemArrow + череп ReviveCancel_Image) */
  ptr?: Phaser.GameObjects.Image;
  ptrP?: Phaser.GameObjects.Image;
  ptrK = 1;
  ptrOn = false;
  pooled = false;
  mass = 1;
  type!: EnemyType;
  img!: Phaser.GameObjects.Image;
  /** вспышка попадания (SpriteHitFlash: FlashAmount 0.6) — белый силуэт поверх */
  fl!: Phaser.GameObjects.Image;
  back?: Phaser.GameObjects.Image;   // Obj_UnitSprite_Back: силуэт-контур элитки
  eyes?: Phaser.GameObjects.Image;   // Obj_MonsterIcon
  eyesY = 0;
  id = 0;
}

let nextId = 1;

/** Пул обычных мобов (Create_UnitEnemy): AllEnemyNum 450, создавать при свободных > 30, шаг растёт при < 201 */
const POOL = { all: 450, keepFree: 30, slowFree: 201, slowAdd: 120 };
/** Удаление отставших: |dx| ≥ 12.25 или |dy| ≥ 13.4 ед. (C_DestroyArea_A); ±35 ед. — все (C_DestroyArea_B) */
const AREA = { killX: 12.25 * U, killY: 13.4 * U, killFar: 35 * U };
/** Таблица 0x6538a7: множитель дистанции m и пауза после моба */
function spawnRule(id: number, i: number): [m: number, pause: number] {
  const R = (a: number, b: number) => a + Math.random() * (b - a);
  switch (id) {
    case 17: return [R(0.6, 1), i % 3 === 0 ? 0.03 : 0];
    case 18: return [R(0.7, 1), i % 3 === 0 ? 0.03 : 0];
    case 19: return [R(0.8, 1), i % 3 === 0 ? 0.03 : 0];
    case 24: return [R(0.9, 1.2), i % 2 === 0 ? 0.03 : 0];
    case 29: case 33: return [R(0.7, 1.2), 0.08];
    case 31: return [R(0.8, 1), i % 3 === 0 ? 0.03 : 0];
    case 34: return [R(0.6, 1), i % 3 === 0 ? 0.03 : 0];
    case 35: case 36: case 37: case 38: case 39: return [R(1, 1.2), 0];
    default: return [1, 0];
  }
}

/** Unit_MoveDistance: Move_SlowDistance 9 ед., Move_MinSpeedMultiplier 0.2 (Start_Unit 45/46) */
const MOVE_DIST = { slow: 9, minMul: 0.2 };
/** SpriteHitFlash: FlashAmount 0.6, HitwaitTime 0.125 с; крит — (1, 0, 0) */
const FLASH = { amount: 0.6, t: 0.125, hit: 0xffffff, crit: 0xff0000, freeze: 0x5b86b0 };
/** Пул элиток (List_BattleUnitEnemySpecial): 80 объектов */
const POOL_SPECIAL = 80;
/** проходов решателя столкновений за кадр (PhysX оригинала) */
const SOLVER_ITERATIONS = 6;
/** Доля суммы полуразмеров, ближе которой мобы не сходятся. Оригинал: Rigidbody mass 1, drag 1000 (Start_Unit @0x109594c) — PhysX
 * выталкивает коробки целиком; перекрытие видно только из-за того, что клякса больше коробки (UNIT_BOX). Было 0.6 до Г1 */
const PACK = 1;
/** UnitApply_HpMax_Bonus боссов/эпиков по UnitID (Start_Unit, switch по ID @0x1096df4…; 41 — 300000 при AreaChangeNum < 1) */
const BOSS_HP_BONUS: Record<number, number> = { 41: 3000000, 42: 5000000, 43: 12000000, 44: 3000000, 45: 3000000, 46: 3000000 };
/** Размер BoxCollider по UnitID (Start_Unit, C_Battle_EnemyUnit.c:7342–8622); 35–38 ещё center y −0.1 (не перенесено) */
const UNIT_BOX: Record<number, [number, number]> = {
  1: [0.3, 0.3], 6: [0.45, 0.45], 7: [0.45, 0.45], 8: [0.3, 0.3], 11: [0.65, 0.65], 12: [0.6, 0.6], 13: [0.75, 0.75], 14: [0.75, 0.75],
  16: [0.8, 0.8], 17: [0.85, 0.85], 18: [0.85, 0.85], 19: [0.9, 0.9], 21: [1.2, 1.2], 22: [1.3, 1.3], 23: [1.3, 1.3], 24: [0.8, 0.8],
  26: [1.3, 1.3], 27: [1.35, 1.35], 28: [1.35, 1.35], 29: [1.5, 1.5], 31: [0.33, 0.33], 32: [0.65, 0.65], 33: [1.3, 1.3], 34: [0.9, 0.9],
  35: [0.45, 0.7], 36: [0.45, 0.7], 37: [0.45, 0.7], 38: [0.45, 0.7], 39: [0.5, 1], 40: [0.5, 1.1],
  41: [3, 3], 42: [3, 3], 43: [3, 3], 44: [1.5, 3], 45: [2, 2], 46: [1.85, 1.85],
};
/** Контур элиток: LineColor красной #f20d1f, UP #8c40f2 */
const ELITE_LINE = [0, 0xf20d1f, 0x8c40f2];
/** MonsterIcon_PosY по UnitID (Start_Unit), ед. */
const ICON_Y: Record<number, number> = {
  1: 0.6, 6: 0.75, 7: 0.75, 8: 0.9, 11: 0.85, 12: 0.85, 13: 1, 14: 0.85, 16: 1, 17: 1, 18: 1.15, 19: 1.35, 21: 1.45, 22: 1.6, 23: 1.65,
  24: 1.15, 26: 1.55, 27: 1.7, 28: 1.65, 29: 1.55, 31: 0.9, 32: 0.9, 33: 1.6, 34: 1.25, 35: 0.75, 36: 0.75, 37: 0.75, 38: 0.75, 39: 0.85, 40: 1.25,
};
/** Полоска HP эпика/босса (C_BattleField: Obj_MonsterHpBar, ребёнок корня моба — всё × UnitSize; PPU 100):
 * Back = AreaProgressBarD 392×20 (непрозрачны 9 строк, края рваные, серый 170/255) × (0.56, 1.5), цвет (.118, 0, 0) × 170/255 = #140000;
 * Front = Sheet_UIBarTime (белый) под маской AreaProgressBarD × (0.52, 0.55) — видна форма маски, (1, .118, .078);
 * заливка: Front.localPosition.x = −(1 − HP/HPmax)·3.92 (@0x119a870) — слева направо; y −2.7 ед. */
const BAR = { bx: 0.56 * U / 100, by: 1.5 * U / 100, fx: 0.52 * U / 100, fy: 0.55 * U / 100, texW: 392, texH: 20, y: 2.7 * U, front: 0xff1e14, back: 0x140000 };

/** Obj_EnemyPos: localScale по UnitID (Start_Unit case 0x29–0x2e: 0.8 / 0.865 / 0.83 / 0.83 / 0.865 / 0.8; C_Battle_EnemyUnit.c:8417–8681), родитель — корень моба (× UnitSize) */
const PTR_SCALE: Record<number, number> = { 41: 0.8, 42: 0.865, 43: 0.83, 44: 0.83, 45: 0.865, 46: 0.8 };
/** цвет стрелки: босс (1, .078, .059), эпик (.513, .146, 1); череп Sprite_Portrait ×0.75, стрелка ×1.5 (сцена) */
const PTR_TINT = [0, 0, 0, 0x8325ff, 0xff140f];

/** ApplyManaBallDropKillCondition по часам EnemyLevelUp (MANA_BALL_KILLS: [с отметки, убийств]) */
function orbKillsNeed() {
  const t = W.waves.levelNum;
  let n: number = MANA_BALL_KILLS[0][1];
  for (const [from, k] of MANA_BALL_KILLS) if (!from || t >= W.waves.mark(from)) n = k; // @0x10d1744: W[7], W[14], W[21], W[28], W[70]
  return n;
}
/** Unit_AttackDelay (@0x11c7328): 0.15 с */
const ATTACK_DELAY = 0.15;
/** Тело мага (C_BattleField «1000», px): половины BoxCollider 0.21×0.5; contact = 2 × DefaultContactOffset 0.01 */
const BODY = { hitX: 0.105 * U, hitY: 0.25 * U, contact: 0.02 * U };

export class Enemies {
  list: Enemy[] = [];
  private free: Enemy[] = [];
  grid = new Grid<Enemy>();
  aliveCount = 0;
  /** занято объектов пула обычных мобов */
  poolUsed = 0;
  private orbKills = 0;
  private nb: Enemy[] = [];
  // корутина Create_UnitEnemy
  private csWait = 0.55 + 0.5;      // ApplyEnemyStatDelay + 0.5
  private csI = -1;
  private csSerial = -1;
  // корутина Create_UnitEnemySpecial: 5 с, счётчик SuperEnemyCreateDelay_Num
  private spWait = 5; private spNum = 0; private spLeft = 0; private spI = 0; private spGap = 0;
  // корутина Play_Create_UnitEnemy_Transition
  private trLeft = 0; private trI = 0; private trUp = 0; private trWait = 0; private trTypes: number[] = [];
  /** занято объектов пула элиток */
  specialUsed = 0;

  /** пули врагов (Ж9) */
  readonly bullets: EnemyBullets;

  constructor(private scene: Phaser.Scene) {
    this.bullets = new EnemyBullets(scene);
  }

  /** HP моба при спавне (balance.md §2) */
  hpOf(stat: UnitStat): number {
    const Wv = W.waves, s = W.stats;
    return Math.round(stat.hp * Wv.hpBonus * 1 * ((Wv.hpU * 1 + 100) * 0.01) * 1 * (1 - s.enemyHpRed));
  }

  /** cat: 0 обычный, 1 / true элитка, 2 элитка UP, 3 эпик, 4 босс */
  spawn(type: EnemyType, x: number, y: number, catIn: number | boolean = 0, fixedHp = 0) {
    const cat = catIn === true ? 1 : catIn === false ? 0 : catIn;
    const elite = cat === 1 || cat === 2, boss = cat >= 3;
    const regular = cat === 0;
    if (regular && (this.poolUsed >= POOL.all || this.aliveCount >= MAX_ENEMIES)) return null;
    if (elite && this.specialUsed >= POOL_SPECIAL) return null;
    let e = this.free.pop();
    if (!e) {
      e = new Enemy();
      e.img = this.scene.add.image(0, 0, '__DEFAULT').setDepth(DEPTH.enemy);
      e.fl = this.scene.add.image(0, 0, '__DEFAULT').setDepth(DEPTH.enemy).setVisible(false);
      this.list.push(e);
    }
    e.id = nextId++;
    e.type = type; e.x = x; e.y = y; e.alive = true;
    e.elite = elite; e.cat = cat; e.pooled = regular;
    e.trans = false; e.transT = 0;
    e.waveBorn = W.waves.clearOn && W.waves.clearPhase === 'fill';
    e.deathRes = Math.max(0, Math.min(1, 1 - (type.stat.deathResist + (elite ? 50 : 0)) * 0.01));
    if (regular) this.poolUsed++;
    if (elite) this.specialUsed++;
    const st = type.stat, s = W.stats, Wv = W.waves;
    // элитки (Start_Unit, tag "99", spawn.md §3): красная — скорость базы ×0.85, рост ×0.65, размер ×1.25;
    // UP — ×0.7, ×0.65, ×1.5; с эффектом 30: красная размер ×1.05, UP скорость ×0.95, рост ×0.95, размер ×1.1
    const has30 = st.abilities.includes(30);
    // ApplyMoveSpeedRatioUVar (+0x3e8) по UnitID (Start_Unit): 24/29/31/33/39 — 0.5 (C_Battle_EnemyUnit.c:7770…8314),
    // боссы 41–46 — 0.65 (:8383…8639); элитки ниже перезаписывают
    let baseMs = st.moveSpeed, kSpd = SPD_U_K[type.uid] ?? 1, kSize = 1, kSizeU = 1;
    // Start_Unit c:7307, i — номер объекта пула: i % 10 == 0 — курс раз в 5 шагов; i % 5 == 0 — скорость ×0.85, раз в 3;
    // i % 3 == 0 — ×1.1, раз в 3. Номера в пуле у нас нет — берём случайный (доли те же)
    e.fixMax = 0;
    if (!boss) {
      const i = (Math.random() * 30) | 0;
      if (i % 10 === 0) e.fixMax = 5;
      else if (i % 5 === 0) { baseMs *= 0.85; e.fixMax = 3; }
      else if (i % 3 === 0) { baseMs *= 1.1; e.fixMax = 3; }
    }
    e.fixN = e.fixMax;
    if (cat === 1) { if (has30) kSize = 1.05; else { baseMs *= 0.85; kSpd = 0.65; kSize = 1.25; } }
    if (cat === 2) { if (has30) { baseMs *= 0.95; kSpd = 0.95; kSize = 1.1; } else { baseMs *= 0.7; kSpd = 0.65; kSize = 1.5; } }
    // UnitBase_UnitSize × (ApplyEliteMonsterSizeRatio × 1.25 | 1.05) — «Игрушечный замок» (эффект 79) уменьшает и коробку
    if (elite) { kSizeU = 0.5; kSize *= s.eliteSizeRatio; }   // ApplyUnitSizeRatioU × 0.5
    const bossId = BOSS_HP_BONUS[type.uid] !== undefined;
    if (bossId) kSizeU = 0.25;                    // боссы/эпики 41–46: ApplyUnitSizeRatioU × 0.25
    // HP (balance.md §2): база элитки (2·HP + 1500 | 4000) × ApplyEliteMonsterHpRatio, + HpMax_Bonus
    let baseHp = st.hp, bonus = 0;
    // UnitApply_HpMax_Bonus элитки — сумма по AreaChangeNum n (balance.md:70, C_Battle_EnemyUnit @0x109839c): 10000 (n ≥ 0) + 30000 (≥ 1) + 50000 (≥ 2) + 70000 (≥ 3) + 90000 (≥ 4) + 120000 (≥ 5) + 150000 (≥ 6)
    if (cat === 1) { baseHp = (2 * st.hp + 1500) * s.eliteHpRatio; const n = Wv.areaChangeNum; bonus = 10000 + [30000, 50000, 70000, 90000, 120000, 150000].reduce((a, v, i) => a + (n >= i + 1 ? v : 0), 0); }
    if (cat === 2) { baseHp = (2 * st.hp + 4000) * s.eliteHpRatio; bonus = 1000000; }
    if (bossId) bonus = type.uid === 41 && Wv.areaChangeNum < 1 ? 300000 : BOSS_HP_BONUS[type.uid];
    e.maxHp = e.hp = fixedHp ? fixedHp * (1 - s.enemyHpRed)
      : Math.round(baseHp * Wv.hpBonus * ((Wv.hpU + 100) * 0.01) * (1 - s.enemyHpRed)) + bonus;
    if (st.abilities.includes(11)) e.maxHp = e.hp = Math.round(e.maxHp * Math.max(0, 1 + s.largeHpU * 0.01));
    e.dmg = Math.round(st.attack * (Wv.atkU + 100) * 0.01);
    e.gun = this.bullets.gunFor(e, Wv.atkU, Wv.areaChangeNum); e.gunHeld = false; e.frozenOnce = false;
    e.hitRatio = Wv.bossHit * Math.max(0, (100 - Wv.hitD) * 0.01);
    // шаговая ходьба
    const v = Math.round(baseMs * (Wv.spdU * kSpd + 100 + Wv.bossSpeed) * 0.01 * (1 - s.enemySlow));
    const [step, delay] = moveStep(v, STEP_BONUS[type.uid] ?? 0);
    e.stepLen = step * U; e.stepDelay = delay; e.stepT = Math.random() * delay;
    e.speed = (step / delay) * U;
    if (st.moveSpeed <= 0) { e.stepLen = 0; e.stepDelay = 0.12; e.speed = 0; }   // 44 Амадей: Unit_MoveStop — стоит, кадры по 0.12 с
    // Start_Unit, case 0x2d/0x2e (45 Наблюдатель, 46 Ревенант): Move_MinDistance = Random(0.5, 1.25) × 6,
    // Move_SlowDistance 9, Move_MinSpeedMultiplier 0.2 (пара из .rodata 0x6365d0) → корутина Unit_MoveDistance
    e.minD = type.uid === 45 || type.uid === 46 ? (0.5 + Math.random() * 0.75) * 6 : 0;
    // размер: Math.Round(유닛크기 × (100 + SizeU + BossWave_Size)%) × 0.01
    e.hard = type.uid === 40 && Wv.areas.enemyVar === 1 && Wv.clearOn;
    const S = Math.round((st.size + (e.hard ? 15 : 0)) * kSize * (100 + Wv.sizeU * kSizeU + Wv.bossSize) * 0.01) * 0.01;
    e.unitSize = S;
    e.detArea = (DET_AREA[type.uid] ?? 0.65) * (100 + Wv.sizeU * kSizeU) * 0.01;
    // хитбокс: Start_Unit ставит BoxCollider_ObjUnit по UnitID (C_Battle_EnemyUnit.c:7342–8622) — и обычным, и элиткам;
    // без кейса остаётся префаб: обычный 0.44×0.55, элитка 1.66×1.66 (C_BattleField). Объект масштабирован на S
    const box = UNIT_BOX[type.uid] ?? (elite ? [1.66, 1.66] : [0.44, 0.55]);
    e.hx = box[0] * 0.5 * S * U;
    e.hy = box[1] * 0.5 * S * U;
    // center коробки (y Unity вверх): 35–38 −0.1 (case 0x23–0x26), элитка UP любого вида −0.2 (SpecialVarA 2, :L8887)
    e.oy = (cat === 2 ? 0.2 : type.uid >= 35 && type.uid <= 40 ? 0.1 : 0) * S * U;
    e.r = Math.max(e.hx, e.hy);
    e.mass = boss ? 50 : elite ? 4 : 1;
    e.xp = st.mana;
    e.kx = e.ky = 0; e.flashT = 0; e.freezeT = 0; e.slowT = 0; e.slowK = 0; e.gravT = 0; e.atkT = 0;
    e.stunT = 0;
    // Start_Unit @0x1098c70: 1 − (UnitBase_DebuffResistance [+50 у элиток, тег "99" @c:8939]) × 0.01, clamp 0..1
    e.stunRes = e.freezeRes = Math.max(0, Math.min(1, 1 - (st.debuffResist + (elite ? 50 : 0)) * 0.01));
    // вид: кадры по мерке оригинала × UColor (тинт умножением, как SpriteRenderer.color)
    ensureMobTextures(this.scene, type.uid);
    e.frames = mobFrames(type.uid); e.frame = (Math.random() * e.frames) | 0;
    const sc = (ORIG_U / 100) * S / mobTexScale(type.uid);
    const mage = isMageMob(type.uid), mTex = mage ? mageTex(type.uid, e.hard, 7, e.frame) : mobTex(type.uid, e.frame);
    e.img.setTexture(mTex).setVisible(true).setPosition(x, y).setAlpha(1).setRotation(0).setFlipX(false)
      .setScale(sc).setTint(ucolor(type.uid, e.areaKey = Wv.areas.mapKey));
    e.fl.setTexture(mTex).setScale(sc).setFlipX(false).setVisible(false);
    // появление: коллайдер выключен до конца корутины Play_CreateEffect0N
    const born = elite ? [1, 0] : BORN[type.uid];
    e.bornFx = born ? born[0] : 0; e.bornAge = 0;
    if (e.bornFx === 1) { e.bornT = 0.125; e.fl.setVisible(true).setPosition(x, y).setTintFill(0xffffff).setAlpha(1); }
    else if (e.bornFx) {
      e.bornDelay = 0.03 + Math.random() * (born![1] - 0.03);
      e.bornStep = e.bornFx === 3 ? 0.06 : 0.03;
      e.bornT = e.bornDelay + 3 * e.bornStep;   // альфа 0 → 0.25 → 0.5 → 0.75 → 1 + коллайдер
      e.img.setAlpha(0);
    } else e.bornT = 0;
    if (elite) {
      // оригинал (Start_Unit): позади — тот же кадр ×1.072, залитый LineColor (шейдер GUItext)
      if (!e.back) e.back = this.scene.add.image(0, 0, '__DEFAULT').setDepth(DEPTH.enemy - 0.01);
      e.back.setTexture(e.img.texture.key).setVisible(true).setPosition(x, y).setFlipX(false)
        .setScale(sc * 1.072).setTintFill(ELITE_LINE[cat]);
      // значок с глазами: MonsterIcon1 ×0.8 / MonsterIcon2 ×0.9 в мировых ед., на высоте MonsterIcon_PosY × размер
      if (!e.eyes) e.eyes = this.scene.add.image(0, 0, 'monster_icon1').setDepth(DEPTH.enemy + 0.05);
      e.eyesY = (ICON_Y[type.uid] ?? 0) * S * U;
      e.eyes.setTexture(`monster_icon${cat}`).setVisible(true).setPosition(x, y - e.eyesY)
        .setScale((ORIG_U / 100) * (cat === 1 ? 0.8 : 0.9));
      // идёт событие проклятой руны — любая созданная элитка помечается и исчезнет через 180 с (Play_Time_TransitionUnit)
      if (W.pickups && W.pickups.transMax >= 1) { e.trans = true; e.transT = 180; }
    } else if (e.back) { e.back.setVisible(false); e.eyes!.setVisible(false); }
    if (boss) {
      if (!e.bar) {
        e.bar = this.scene.add.image(0, 0, 'pkHpBar').setDepth(DEPTH.enemy + 0.1);
        e.barF = this.scene.add.image(0, 0, 'pkHpBar').setDepth(DEPTH.enemy + 0.2);
      }
      e.bar.setVisible(true).setTintFill(BAR.back).setScale(BAR.bx * S, BAR.by * S);
      e.barF!.setVisible(true).setTintFill(BAR.front).setScale(BAR.fx * S, BAR.fy * S);
      // указатель: C_Battle_EnemyPosCamera (как ItemPosCamera у сундука), создаётся в Start_Unit (case 0x29–0x2e)
      if (!e.ptr) {
        e.ptr = this.scene.add.image(0, 0, 'pkArrow').setDepth(DEPTH.top);
        e.ptrP = this.scene.add.image(0, 0, 'pkSkull').setDepth(DEPTH.top + 0.1);
      }
      e.ptrK = (PTR_SCALE[type.uid] ?? 0.8) * S;
      e.ptr.setTint(PTR_TINT[cat]).setScale(ORIG_U / 100 * e.ptrK * 1.5 * 100 / 320).setVisible(false);
      e.ptrP!.setScale(ORIG_U / 100 * e.ptrK * 0.75 * 90 / 151).setVisible(false);
      e.ptrOn = true;
    } else {
      if (e.bar) { e.bar.setVisible(false); e.barF!.setVisible(false); }
      // объект из пула мог быть боссом: указатель не наследуется (иначе «бесконечные указатели» на обычных мобах)
      e.ptrOn = false;
      if (e.ptr) { e.ptr.setVisible(false); e.ptrP!.setVisible(false); }
    }
    // выбор корутины хода (Start_Unit c:9474): способность 2 без 24 → Unit_MoveRush, разброс MoveRan_Max = Random(0, 2);
    // 39 → Unit_MoveActionRush без разброса. Призванные проклятой руной: у 18/19 способность 2 снята (c:9000), 39 — обычный ход
    const ab = st.abilities;
    e.rush = ab.includes(2) && !ab.includes(24) && !(e.trans && (type.uid === 18 || type.uid === 19)) ? Math.random() * 2
      : type.uid === 39 && !e.trans ? 0 : -1;
    e.aim = true;
    this.aliveCount++;
    return e;
  }

  /** Create_UnitEnemySpecial: раз в 5 с счётчик; на _Con — SuperEnemyCreateNum элиток (первые UP — фиолетовые), пауза 0.15 с */
  private updateSpecial(dt: number) {
    const Wv = W.waves;
    if (this.spLeft > 0) {
      this.spGap -= dt;
      while (this.spGap <= 0 && this.spLeft > 0) {
        if (POOL_SPECIAL - this.specialUsed < 6) { this.spLeft = 0; break; }
        const up = Wv.superUp > this.spI, a = Math.random() * Math.PI * 2, P = W.player;
        const x = P.x + Math.cos(a) * (up ? 6 + Math.random() * 6 : 4 + Math.random() * 8) * U;
        const y = P.y + Math.sin(a) * (up ? 7 + Math.random() * 7 : 5 + Math.random() * 9) * U;
        this.spawn(this.waveType(), x, y, up ? 2 : 1);
        this.spI++; this.spLeft--; this.spGap += 0.15;
      }
      return;
    }
    if (Wv.superCon <= 0 || Wv.spawnStopped) return;
    this.spWait -= dt;
    if (this.spWait > 0) return;
    this.spWait += 5;
    if (++this.spNum >= Wv.superCon) { this.spNum = 0; this.spLeft = Wv.superNum; this.spI = 0; this.spGap = 0; }
  }

  /** Play_Create_UnitEnemy_Transition: N элиток кольцом R(3|6, 9) × R(5|7, 11) ед., первые UP — фиолетовые; 0.3 с, затем 0.09 с */
  queueTransition(n: number, up: number) {
    const ids = new Set<number>([W.waves.enemyId]);
    ids.delete(1); ids.delete(31);
    this.trTypes = ids.size ? [...ids] : [11];
    this.trLeft = n; this.trI = 0; this.trUp = up; this.trWait = 0.3;
  }
  private updateTransition(dt: number) {
    if (this.trLeft <= 0) return;
    this.trWait -= dt;
    while (this.trWait <= 0 && this.trLeft > 0) {
      const i = this.trI++;
      this.trLeft--;
      if (POOL_SPECIAL - this.specialUsed < 4) continue;   // нет места в пуле — моб пропускается
      let id = this.trTypes[(Math.random() * this.trTypes.length) | 0];
      if (id === 0) id = 35 + ((Math.random() * 4) | 0);
      const up = this.trUp > i, a = Math.random() * Math.PI * 2, P = W.player;
      const x = P.x + Math.cos(a) * (up ? 6 + Math.random() * 3 : 3 + Math.random() * 6) * U;
      const y = P.y + Math.sin(a) * (up ? 7 + Math.random() * 4 : 5 + Math.random() * 6) * U;
      this.spawn(typeOf(id), x, y, up ? 2 : 1);
      this.trWait += 0.09;
    }
  }

  /** Точка спавна: эллипс вокруг мага (Create_UnitEnemy) */
  private spawnPoint(m = 1) {
    const a = Math.random() * Math.PI * 2;
    const P = W.player;
    this.sp.x = P.x + Math.cos(a) * (6.5 + Math.random() * 5) * m * U;
    this.sp.y = P.y + Math.sin(a) * (7.5 + Math.random() * 5) * m * U;
    return this.sp;
  }
  private sp = { x: 0, y: 0 };

  /** Тип текущей волны (List_ApplyUnitEnemyDistribution) */
  waveType(): EnemyType {
    let id = W.waves.enemyId;
    if (id === 0) id = 35 + ((Math.random() * 4) | 0);
    return typeOf(id);
  }

  /** Корутина Create_UnitEnemy (spawn.md §1, псевдокод) */
  updateSpawner(dt: number) {
    const Wv = W.waves;
    if (Wv.waveSerial !== this.csSerial) {
      // смена волны / конец зачистки — перезапуск корутины: ждёт ApplyEnemyStatDelay (0 после старта) + 0.5 с
      if (this.csSerial >= 0) { this.csWait = 0.5; this.csI = -1; }
      this.csSerial = Wv.waveSerial;
    }
    this.updateTransition(dt);
    if (Wv.spawnStopped) return;
    this.updateSpecial(dt);
    this.csWait -= dt;
    let guard = 0;
    while (this.csWait <= 0 && guard++ < 1000) {
      if (this.csI < 0) this.csI = 0;
      const num = Wv.createNum;
      let paused = false;
      while (this.csI < num) {
        const pc = POOL.all - this.poolUsed;
        let d = pc >= POOL.slowFree ? POOL.all / (pc > 0 ? Math.min(POOL.all, pc) : 1)
          : (POOL.all + POOL.slowAdd) / (pc - POOL.keepFree >= 1 ? Math.min(POOL.all, pc - POOL.keepFree) : 1);
        d = Math.min(num, Math.max(1, d));
        const i = this.csI;
        this.csI += d;
        if (pc > POOL.keepFree) {
          const type = this.waveType();
          const [m, pause] = spawnRule(type.uid, i);
          const p = this.spawnPoint(m);
          this.spawn(type, p.x, p.y);
          if (pause > 0) { this.csWait += pause; paused = true; break; }
        }
      }
      if (paused) continue;
      this.csI = -1;
      this.csWait += Wv.applyCreateDelay;
    }
  }

  /** Тихо убрать (Unit_Destroy_Simple): без опыта, сферы, счётчика */
  /** Unit_Destroy: убрать врага без маны и без счёта убийств (Щит) */
  remove(e: Enemy) { if (e.alive) this.despawn(e); }

  private despawn(e: Enemy) {
    e.alive = false;
    this.release(e);
  }

  /** Вернуть объект в пул и спрятать картинки */
  private release(e: Enemy) {
    if (e.pooled) { e.pooled = false; this.poolUsed--; }
    if (e.elite) this.specialUsed--;
    e.img.setVisible(false); e.fl.setVisible(false);
    if (e.back) { e.back.setVisible(false); e.eyes!.setVisible(false); }
    if (e.bar) { e.bar.setVisible(false); e.barF!.setVisible(false); }
    if (e.ptr) { e.ptr.setVisible(false); e.ptrP!.setVisible(false); }
    e.ptrOn = false;
    this.free.push(e);
    this.aliveCount--;
  }

  update(dt: number) {
    const P = W.player;
    const g = this.grid;
    g.clear();
    for (const e of this.list) if (e.alive && e.bornT <= 0) g.insert(e);
    if (this.dets.length) this.detonate();
    if (this.epicBlasts.length) this.epicBlast(dt);
    const nb = this.nb;

    for (const e of this.list) {
      if (!e.alive) continue;
      let dx = P.x - e.x, dy = P.y - e.y;
      const adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
      const boss = e.cat >= 3;
      // призванные проклятой руной: 180 с — Transition_EnemyMax = 0, сундука нет, моб исчезает
      if (e.trans && (e.transT -= dt) <= 0) {
        W.pickups.transMax = 0; W.pickups.transNum = 0;
        W.fx.burst(e.x, e.y, 40, 0xb8343f, 0.4);
        this.despawn(e); continue;
      }

      if (e.cat === 0 ? (adx >= AREA.killX || ady >= AREA.killY) : (adx >= AREA.killFar || ady >= AREA.killFar)) {
        // C_DestroyArea_B (±35 ед.) удаляет всех; эпиков и боссов переносим к магу, чтобы не сломать счёт ApplyBossNum
        if (boss) { const p = this.spawnPoint(); e.x = p.x; e.y = p.y; }
        // элитки проклятой руны (UnitCreateID 3) не удаляются (Unit_Destroy_Simple_All их пропускает) — иначе сундук не выпадет
        else if (!e.trans) { this.despawn(e); continue; }
        dx = P.x - e.x; dy = P.y - e.y;
      }
      const d = Math.sqrt(dx * dx + dy * dy) || 1;

      if (e.bornT > 0) this.updateBorn(e, dt);

      // Unit_Move: шаг → кадр → пауза
      if (e.freezeT > 0) { e.freezeT -= dt; e.aim = true; if (e.freezeT <= 0 && e.flashT <= 0) e.fl.setVisible(false); }
      else if (e.stunT > 0) { e.stunT -= dt; e.aim = true; }
      else {
        if (e.slowT > 0) e.slowT -= dt;
        if (e.gravT > 0) e.gravT -= dt;
        e.stepT -= dt;
        if (e.stepT <= 0) {
          e.stepT += e.stepDelay;
          if (e.stepT < 0) e.stepT = 0;
          let sp = e.stepLen * (e.slowT > 0 ? 1 - e.slowK : 1);
          if (e.gravT > 0) sp *= 1 - 0.25 * Math.ceil(e.gravT / 0.3 - 1e-6);
          // Unit_MoveDistance (0x10ca948): шаг × (0.2 + 0.8 × clamp((d − Min) / (9 − Min), 0, 1)), d — до мага в ед.
          // (3D, но z мага 10 и моба 10.1 — разница 0.1, не учитываем). Не останавливается: у мага ползёт на 20 %.
          if (e.minD > 0) sp *= MOVE_DIST.minMul + (1 - MOVE_DIST.minMul) * Math.min(1, Math.max(0, (d / U - e.minD) / (MOVE_DIST.slow - e.minD)));
          if (e.rush >= 0) {
            if (e.aim) {
              const rx = dx + (Math.random() * 2 - 1) * e.rush * U, ry = dy + (Math.random() * 2 - 1) * e.rush * U, rd = Math.hypot(rx, ry) || 1;
              e.dirX = rx / rd; e.dirY = ry / rd;
            }
          } else if (e.aim || ++e.fixN >= e.fixMax) { e.fixN = 0; e.dirX = dx / d; e.dirY = dy / d; }
          e.aim = false;
          e.x += e.dirX * sp; e.y += e.dirY * sp;
          e.frame = (e.frame + 1) % e.frames;
          let tex: string;
          if (isMageMob(e.type.uid)) {   // направление к магу → ApplyMotionNum + зеркало (Unit_Move c:4690)
            const [base, fl] = mageDir(dx, dy);
            tex = mageTex(e.type.uid, e.hard, base, e.frame % 3);
            e.img.setFlipX(fl); e.fl.setFlipX(fl);
          } else tex = mobTex(e.type.uid, e.frame);
          e.img.setTexture(tex); e.fl.setTexture(tex); if (e.elite) e.back!.setTexture(tex);
        }
      }
      if (e.kx || e.ky) {
        e.x += e.kx * dt; e.y += e.ky * dt;
        e.kx *= 0.86; e.ky *= 0.86;
        if (Math.abs(e.kx) + Math.abs(e.ky) < 2) e.kx = e.ky = 0;
      }
    }

    // пули врагов (Ж9): залпы живых стрелков и полёт пуль
    // Play_Status_Freeze / _Stun (c:868, 1142): StopCoroutine(Unit_BulletAttack), после — StartCoroutine (перезарядка с нуля)
    for (const e of this.list) if (e.alive && e.gun) {
      if (e.freezeT > 0 || e.stunT > 0) { e.gunHeld = true; continue; }
      if (e.gunHeld) { e.gunHeld = false; this.bullets.restart(e); }
      e.gun.co.update(dt);
    }
    this.bullets.update(dt);

    // Касание мага (Г8). Мобов касается только тело «1000» (BoxCollider 0.21×0.5, z 5…15): мобы стоят на z 10.1–10.2
    // (Create_UnitEnemy), а «1001»/«1002»/«1005» — дети мага на мировом z 20.5/19.5 (там же сундуки, z 19.5) — они для
    // предметов, мобов не держат. Призрак сдвигает тело на z +8 (Play_GhostEffect) — поэтому мобы сквозь него проходят.
    // Любой контакт с телом → OnCollisionStay → Unit_Attack (раз в 0.15 с у каждого моба). Контакты — по позициям ПОСЛЕ
    // шагов (Translate) и ДО расталкивания этого кадра, как контакты шага PhysX.
    for (const e of this.list) {
      if (!e.alive) continue;
      if (e.atkT > 0) e.atkT -= dt;
      if (P.ghost || e.atkT > 0 || e.bornT > 0) continue;
      const dx = P.x - e.x, dy = P.y - e.y - e.oy;
      if ((dx < 0 ? -dx : dx) >= BODY.hitX + e.hx + BODY.contact || (dy < 0 ? -dy : dy) >= BODY.hitY + e.hy + BODY.contact) continue;
      e.atkT = ATTACK_DELAY;
      P.hitBy = e; // Щит: кто коснулся (Unit_AttackShield)
      P.hurt(e.dmg);
      P.hitBy = null;
      if (!e.alive) continue; // щит уничтожил врага
      // Unit_Attack (C_Battle_EnemyUnit.c:10988), особая способность 1: Hp = 0, IsDestroy = 1 → обычный Play_Unit_Death
      // (своя DUnit-анимация смерти и DeathColor, без награды золотом)
      if (e.type.kami) this.kill(e, true);   // тег элитки Unit_Attack не проверяет — элитка-камикадзе тоже гибнет
    }

    this.separate();

    for (const e of this.list) {
      if (!e.alive) continue;
      // тело 1000 — обычный Rigidbody (масса 1, заморожен только поворот): моб и маг расталкивают друг друга
      // по оси меньшего проникновения (босс/элитка тяжелее). Толчок мага копится в pushX/Y и гасится в Player.move.
      if (!P.ghost && e.bornT <= 0) {
        const dx = P.x - e.x, dy = P.y - e.y - e.oy;
        const ox = BODY.hitX + e.hx - (dx < 0 ? -dx : dx), oy = BODY.hitY + e.hy - (dy < 0 ? -dy : dy);
        if (ox > 0 && oy > 0) {
          const wp = e.cat >= 3 ? 1 : e.elite ? 0.8 : 0.5;
          if (ox < oy) { const k = dx < 0 ? -ox : ox; P.pushX += k * wp; e.x -= k * (1 - wp); }
          else { const k = dy < 0 ? -oy : oy; P.pushY += k * wp; e.y -= k * (1 - wp); }
        }
      }

      if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0) this.baseFlash(e); }
      e.img.setPosition(e.x, e.y);
      if (e.fl.visible) e.fl.setPosition(e.x, e.y);
      if (e.elite) { e.back!.setPosition(e.x, e.y).setFlipX(e.img.flipX); e.eyes!.setPosition(e.x, e.y - e.eyesY); }
      if (e.bar) {
        const S = e.unitSize, by = e.y + BAR.y * S;
        e.bar.setPosition(e.x, by);
        e.barF!.setPosition(e.x, by).setCrop(0, 0, BAR.texW * Math.max(0, Math.min(1, e.hp / e.maxHp)), BAR.texH);
      }
      if (e.ptr && e.ptrOn && e.bornT <= 0) {
        // C_Battle_EnemyPosCamera: вне вьюпорта — у края (0.1…0.9), стрелка повёрнута на моба, череп не вращается
        const cam = this.scene.cameras.main, view = camViewNow(this.scene);
        const inView = view.contains(e.x, e.y);
        e.ptr.setVisible(!inView); e.ptrP!.setVisible(!inView);
        if (!inView) {
          const z = cam.zoom, snap = (v: number, o: number) => o + Math.round((v - o) * z) / z;
          const ax = snap(Phaser.Math.Clamp(e.x, view.x + view.width * 0.1, view.right - view.width * 0.1), view.x);
          const ay = snap(Phaser.Math.Clamp(e.y, view.y + view.height * 0.1, view.bottom - view.height * 0.1), view.y);
          e.ptr.setPosition(ax, ay).setRotation(Math.atan2(e.y - W.player.y, e.x - W.player.x));
          e.ptrP!.setPosition(ax, ay);
        }
      }
    }
  }

  /**
   * Расталкивание: в оригинале у мобов BoxCollider 0.44×0.55·S без поворота (Rigidbody mass 1, drag 1000), но движение —
   * переносом transform, поэтому физика мягкая и в толпе тела заметно перекрываются (около половины, видно на видео).
   * Выталкивание по оси меньшего проникновения коробок, сжатых в PACK раз.
   */
  private separate() {
    const g = this.grid, nb = this.nb;
    g.clear();
    for (const e of this.list) if (e.alive && e.bornT <= 0) g.insert(e);
    for (let it = 0; it < SOLVER_ITERATIONS; it++) {
      for (const e of this.list) {
        if (!e.alive || e.bornT > 0) continue;
        const n = g.near(e.x, e.y, (e.hx + e.hy) * 2, nb, 32);
        for (let i = 0; i < n; i++) {
          const o = nb[i];
          if (o === e) continue;
          let dx = e.x - o.x; const dy = e.y + e.oy - o.y - o.oy;
          if (dx === 0 && dy === 0) dx = e.id > o.id ? 0.01 : -0.01;
          const px = (e.hx + o.hx) * PACK - Math.abs(dx), py = (e.hy + o.hy) * PACK - Math.abs(dy);
          if (px <= 0 || py <= 0) continue;
          const we = o.mass / (e.mass + o.mass), wo = 1 - we;
          if (px < py) { const k = dx < 0 ? -px : px; e.x += k * we; o.x -= k * wo; }
          else { const k = dy < 0 ? -py : py; e.y += k * we; o.y -= k * wo; }
        }
      }
    }
  }

  /** Нанести урон врагу. Возвращает true, если враг погиб. */
  damage(e: Enemy, amount: number, kx = 0, ky = 0, src = ''): boolean {
    if (!e.alive || e.bornT > 0) return false;   // коллайдер ещё выключен (появление)
    const s = W.stats, A = W.artifacts;
    // крит: Random.Range(1, 101) ≤ CriRan (C_Battle_EnemyUnit.Unit_Damage @0x109a40c)
    const crit = Math.round(s.crit * 100) >= 1 + Math.floor(Math.random() * 100);
    if (A.hitFx) amount = A.onDamage(e, amount, crit, src);
    else if (crit) amount *= s.critMult;
    if (s.highHpBonus && e.hp >= e.maxHp * 0.75) amount *= 1 + s.highHpBonus;
    amount *= e.hitRatio;
    amount = roundEven(amount);   // Unit_Damage: Math.Round
    if (src) W.dmgBy.set(src, (W.dmgBy.get(src) ?? 0) + Math.min(amount, e.hp));
    e.hp -= amount;
    if (A.hitFx && e.hp > 0) A.afterHit(e);   // Гидра и Магический меч — после удара
    // Unit_HitEffect / _Cri: заливка FlashColor с FlashAmount 0.6 на 0.125 с
    if (crit || !e.flashCrit || e.flashT <= 0) {
      e.flashCrit = crit;
      e.flashT = FLASH.t;
      e.fl.setVisible(true).setPosition(e.x, e.y).setTintFill(crit ? FLASH.crit : FLASH.hit).setAlpha(FLASH.amount);
    }
    if (kx || ky) { const k = e.type.id === 'boss' ? 0 : e.elite || e.type.id === 'big' ? 0.25 : 1; e.kx += kx * k; e.ky += ky * k; }
    if (e.hp <= 0) { this.kill(e); return true; }
    return false;
  }

  /** взрывы «DetonateDead», ждущие следующего кадра (коллайдер оригинала включается в Explosion24_Animation) */
  private dets: { x: number; y: number; dmg: number; area: number; elite: 0 | 1 | 2; crit: boolean }[] = [];
  /** взрывы смерти боссов/эпиков (Unit_DetonateDead_Epic); f — масштаб объекта = DetonateDead_Area × 1.35 */
  private epicBlasts: { x: number; y: number; t: number; dmg: number; f: number; tint: number; hits: Set<number> }[] = [];

  /** Unit_DetonateDead_Epic → ExplosionAttack(HpMax × 0.05, Area, SV01 = 1, SV03): квадрат 8.5 ед. × f, урон один раз каждому
   * (List_EnemyUnitID_Damage), пока коллайдер включён (кадры 1–9). Explosion24A_Animation_B (подложка Citadel, α 0.1→0) не рисуем */
  private epicBlast(dt: number) {
    for (let i = this.epicBlasts.length - 1; i >= 0; i--) {
      const b = this.epicBlasts[i];
      if (b.t === 0) {
        const sc = b.f * ORIG_U / 100;
        W.fx.anim(b.x, b.y, EPIC_FR, 0.06, 0.06, sc, sc, { hook: (img) => img.setTint(b.tint) });
      }
      if (b.t < 9 * 0.06) {
        const half = 8.5 / 2 * b.f * ORIG_U;
        this.grid.query(b.x, b.y, half * Math.SQRT2, (o) => {
          if (!o.alive || b.hits.has(o.id)) return;
          const qx = Math.max(-half, Math.min(half, o.x - b.x)), qy = Math.max(-half, Math.min(half, o.y - b.y));
          if ((o.x - b.x - qx) ** 2 + (o.y - b.y - qy) ** 2 > o.r * o.r) return;
          b.hits.add(o.id);
          this.damage(o, b.dmg);
        });
      } else { this.epicBlasts[i] = this.epicBlasts[this.epicBlasts.length - 1]; this.epicBlasts.pop(); continue; }
      b.t += dt;
    }
  }

  /**
   * Тёмный маг (эффект 118 → AllyUnitVar_DetonateDeadRan). Play_Unit_Death (C_Battle_EnemyUnit.c:2286):
   * не IsDestroySimple и нет спецэффекта 11 → ApplyDetonateDeadRan (Random(1, 101) из Start_Unit) ≤ UnitApply_DetonateDeadRan
   * (= round(Z), StartInformation_B @0x11c6d18) → DetonateDead_Damage = HpMax × 0.75 (UnitApply_DetonateDeadDamageRatioNum,
   * константа @0x11c6dd4) → ExplosionAttack(ID 24, Area = DetonateDead_Area).
   * Графиня (эффект 148 = EliteMonsterExplosionON): элитке Start_Unit ставит Ran = −1000 (c:8972) — взрывается всегда,
   * Unit_DetonateDead_Elite (c:11144): с шансом Тёмного мага HpMax × 0.75 (SV01 = −2), иначе × 0.3 (SV01 = −1).
   * Площадь × UnitApply_DetonateDeadSizeRatio = 1 + эффект 98 / 100 (Найтмэр: 15; @0x11c6dfc).
   * Крит-ветка (C_Battle_AllyExplosion.c:25338): Random(0, 81) < статик AllyUnit +4 → урон ×1.5, Delay 0.05, scale 3.3, коллайдер 3.5
   * (перекрывает и ветки элиток). В оригинале поле никто не пишет (= 0, ветка мертва), текст синергии 2 обещает «иногда урон
   * значительно усиливается». РЕШЕНИЕ ДЕНИСА 2026-12-22: включить; значение поля = 15 (число синергии 2 из таблицы) → шанс 15/81 ≈ 18.5 %.
   */
  private tryDetonate(e: Enemy) {
    if (e.type.stat.abilities.includes(11)) return;
    const elite = e.elite && (W.stats.artFx[148] ?? 0) > 0;
    const ran = Math.round(W.stats.artFx[118] ?? 0);
    const hit = 1 + Math.floor(Math.random() * 100) <= ran || (!elite && W.artifacts.necroBoom(e));
    if (!elite && !hit) return;
    const crit = W.artifacts.synNum(2) && Math.floor(Math.random() * 81) < NIGHTMARE_CRIT;
    this.dets.push({
      x: e.x, y: e.y, dmg: e.maxHp * (hit ? 0.75 : 0.3) * (crit ? 1.5 : 1), elite: elite ? (hit ? 2 : 1) : 0, crit,
      // крит-ветка (c:25343) площадь на DetonateDeadSizeRatio (+0x254) не умножает — только обычная и элитные (c:25362, :25381)
      area: e.detArea * (crit ? 1 : 1 + (W.stats.artFx[98] ?? 0) / 100),
    });
  }

  /**
   * ExplosionAttack ID 24 (C_Battle_AllyExplosion.c:25333). SpecialVar01 = 0: BaseExplosionScale 0.88, коллайдер 1.9, Delay 0.03;
   * Explosion24_Animation: 8 кадров, 01–02 белые, с 3-го цвет (1, 0, 0).
   * Элитка (−1 / −2): scale 1.35 / 1.45, коллайдер 3.5, Delay 0.04; Explosion24B_Animation (c:8524): 7 кадров списков
   * Explosion01..07 [70], 01–02 белые, с 3-го цвет (1, 0.2, 0.4) / (1, 0.8, 0.8). Урон — один раз всем, кого коснулся квадрат.
   */
  private detonate() {
    const list = this.dets; this.dets = [];
    for (const d of list) {
      const scale = d.crit ? 3.3 : d.elite === 0 ? 0.88 : d.elite === 1 ? 1.35 : 1.45;
      const half = ((d.crit || d.elite ? 3.5 : 1.9) * scale * d.area / 2) * ORIG_U;
      this.grid.query(d.x, d.y, half * Math.SQRT2, (o) => {
        if (!o.alive) return;
        const qx = Math.max(-half, Math.min(half, o.x - d.x)), qy = Math.max(-half, Math.min(half, o.y - d.y));
        if ((o.x - d.x - qx) ** 2 + (o.y - d.y - qy) ** 2 > o.r * o.r) return;
        this.damage(o, d.dmg);
      });
      const sc = scale * d.area * ORIG_U / 100, dt = d.crit ? 0.05 : d.elite ? 0.04 : 0.03;
      const tint = d.elite === 0 ? 0xff0000 : d.elite === 1 ? 0xff3366 : 0xffcccc;
      W.fx.anim(d.x, d.y, d.elite ? EX24B : EX24, dt, dt, sc, sc, { hook: (img, _t, n) => { if (n >= 2) img.setTint(tint); else img.clearTint(); } });
    }
  }

  /** simple — IsDestroySimple («Колокол смерти»): всё как при обычной смерти, но без взрыва трупа */
  /** quiet — без DUnit-анимации смерти (Колокол смерти рисует своё таяние) */
  kill(e: Enemy, destroyed = false, simple = false, quiet = false) {
    if (!e.alive) return;
    e.alive = false;
    if (!simple) this.tryDetonate(e);
    this.release(e);
    W.kills++;
    if (!destroyed) onKillGold(); // Play_Unit_Death: не IsDestroy → Kill_RewardGold
    W.waves.onKill();
    W.pickups.onKill();
    // мана = «마나량» моба (UNIT_STAT, у элиток и боссов тоже) × бонусы, потолок 0.0035 × ManaCost (Play_Unit_Death)
    W.player.killMana(e.xp);
    if (W.artifacts.killFx) W.artifacts.onKill(e);
    if (e.cat >= 3 || (e.type.uid >= 41 && e.type.uid <= 46)) {
      W.zone.bossDied(e);
      // Play_Unit_Death, case 0x29–0x2e, не IsDestroy: DetonateDead_Damage = HpMax × 0.05 → Unit_DetonateDead_Epic
      if (!destroyed && e.type.uid >= 41 && e.type.uid <= 46) this.epicBlasts.push({ x: e.x, y: e.y, t: 0, dmg: e.maxHp * 0.05, f: e.detArea * 1.35, tint: EPIC_TINT[e.type.uid] ?? 0xffffff, hits: new Set() });
      // тег не «99» → дальше общий счётчик сфер маны (switchD default)
      this.orbCount(e);
      return;
    }
    // DUnit-анимация смерти (Unit_DeathMotion), цвет DeathColor
    if (!quiet) mobDeath(W.fx, e.type.uid, e.x, e.y, e.unitSize, e.type.stat.size + (e.hard ? 15 : 0), e.areaKey, e.hard);
    if (e.elite) {
      // Play_Unit_Death, tag "99": счёт проклятой руны, затем Random(1, 400): ≤270 средняя, ≤395 большая, 396–399 руны 31–34
      W.pickups.eliteKilled(e.x, e.y);
      const r = 1 + ((Math.random() * 399) | 0);
      if (r >= 396) W.pickups.rune(RUNE_BY_ID[31 + r - 396], e.x, e.y);
      else W.orbs.drop(e.x, e.y, r <= 270 ? 'm' : 'l');
      return;
    }
    this.orbCount(e);
  }

  /** сфера маны за каждые N убийств: BaseManaBallDropKillCondition 12 → 20/22/24/26/28 по EnemyLevelNum (spawn.md §2)
   * «Завод маны» (эффект 142 −20): порог = round(база × (100 − 20) × 0.01) (StartInformation_B @0x11c68d8) */
  private orbCount(e: Enemy) {
    if (++this.orbKills >= Math.round(orbKillsNeed() * Math.max(0, 1 - W.stats.orbRate))) {
      this.orbKills = 0;
      // CreateItem_Position(−1): Random(1, 111) ≤ ApplyManaBallDropKill_SRan → малая, иначе средняя;
      // SRan = 98, со «Спецификой» (116) — 0 (StartInformation_B @0x11c69ec): малых из врагов нет
      const t = !W.stats.artFx[63] && Math.random() < LOOT.smallOrbChance ? 's' : 'm';
      W.orbs.drop(e.x, e.y, W.artifacts.genieBall() ? 'l' : t);
    }
  }

  /** Поле Obj_EnemyCrossGround_Destroy (руна очищения): прямоугольник ±hw × ±hh вокруг мага */
  clearBox(hw: number, hh: number) { this.clearCircle(hw, hh); }

  /** Круг зачистки (C_DestroyEnemy_Damage → Unit_Destroy_Damage): гибнут все, кроме иммунных (эффект 11 у боссов) */
  clearCircle(halfW: number, halfH: number) {
    const P = W.player;
    for (const e of this.list) {
      if (!e.alive || e.type.stat.abilities.includes(11)) continue;
      if (Math.abs(e.x - P.x) <= halfW + e.r && Math.abs(e.y - P.y) <= halfH + e.r) this.kill(e);
    }
  }

  /** Отброс от точки (Unit_Damage c:9902, коды 10031 / 10037): по каждой оси отдельно c / Δ ед. × KnockbackResistance, не больше lim;
   *  KnockbackResistance = 1 − 0.3·(1 − DebuffResistance) (Start_Unit c:9331), у Амадея (44) — 0 */
  knock(e: Enemy, x: number, y: number, c: number, lim: number) {
    const res = e.type.uid === 44 ? 0 : 1 - 0.3 * Math.min(1, (e.type.stat.debuffResist + (e.elite ? 50 : 0)) * 0.01);
    const k = (d: number) => Math.max(-lim, Math.min(lim, (d === 0 ? c * 10 : c / d) * res)) * U;
    const kx = k((x - e.x) / U), ky = k((y - e.y) / U);
    e.x -= kx; e.y -= ky;
  }

  freeze(e: Enemy, sec: number) {
    if (!e.alive || e.bornT > 0 || e.type.id === 'boss' || !(e.freezeRes > 0)) return;
    // C_Battle_EnemyUnit @0x119a2a0 (c:10003): Status_Freeze(sec × FreezeResistance), затем сопротивление × 0.67
    const d = sec * e.freezeRes; e.freezeRes *= 0.67;
    e.freezeT = Math.max(e.freezeT, d);
    // Play_Status_Freeze c:884: первая заморозка — MoveSpeed ×(100 + FreezeSlowRatio)%; эффект 57 = −10 («Лунный кристалл» 80), навсегда
    if (!e.frozenOnce) { e.frozenOnce = true; if (W.artifacts.hasNum(80)) { e.stepLen *= 0.9; e.speed *= 0.9; } }
    if (e.flashT <= 0) this.baseFlash(e);
  }

  /** Без вспышки: оверлей скрыт; заморозка — синяя подсветка (вид — партия 5) */
  /** Play_CreateEffect01/03/04: альфа ступенями, по окончании — коллайдер (bornT = 0) */
  private updateBorn(e: Enemy, dt: number) {
    e.bornAge += dt; e.bornT -= dt;
    if (e.bornFx === 1) { if (e.bornT <= 0) { e.bornT = 0; this.baseFlash(e); } return; }
    if (e.bornT <= 0) { e.bornT = 0; e.img.setAlpha(1); return; }
    const k = e.bornAge < e.bornDelay ? 0 : Math.min(3, 1 + Math.floor((e.bornAge - e.bornDelay) / e.bornStep));
    e.img.setAlpha(k * 0.25);
  }

  private baseFlash(e: Enemy) {
    if (e.freezeT > 0) e.fl.setVisible(true).setPosition(e.x, e.y).setTintFill(FLASH.freeze).setAlpha(FLASH.amount);
    else e.fl.setVisible(false);
  }
  /** c:10017: Status_Stun(sec × StunResistance), затем сопротивление × 0.67; 0 — иммунитет (боссы/эпики, 40 в обычном виде) */
  stun(e: Enemy, sec: number) {
    if (!e.alive || e.type.id === 'boss' || !(e.stunRes > 0)) return;
    const d = sec * e.stunRes; e.stunRes *= 0.67;
    e.stunT = Math.max(e.stunT, d);
  }
  slow(e: Enemy, k: number, sec: number) { if (!e.alive) return; e.slowK = Math.max(e.slowT > 0 ? e.slowK : 0, k); e.slowT = Math.max(e.slowT, sec); }

  visible(pad = 0): Enemy[] {
    const v = this.scene.cameras.main.worldView, out: Enemy[] = [];
    for (const e of this.list) if (e.alive && e.bornT <= 0 && e.x > v.x - pad && e.x < v.right + pad && e.y > v.y - pad && e.y < v.bottom + pad) out.push(e);
    return out;
  }

  nearestN(x: number, y: number, n: number, maxR = 9999): Enemy[] {
    const c: [number, Enemy][] = [];
    const r2 = maxR * maxR;
    for (const e of this.list) { if (!e.alive || e.bornT > 0) continue; const d = (e.x - x) ** 2 + (e.y - y) ** 2; if (d <= r2) c.push([d, e]); }
    c.sort((a, b) => a[0] - b[0]);
    return c.slice(0, n).map((p) => p[1]);
  }

  nearest(x: number, y: number, maxR = 9999, skip?: Set<Enemy>): Enemy | null {
    let best: Enemy | null = null, bd = maxR * maxR;
    for (const e of this.list) {
      if (!e.alive || e.bornT > 0 || (skip && skip.has(e))) continue;
      const dx = e.x - x, dy = e.y - y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  randomVisible(): Enemy | null {
    const v = this.scene.cameras.main.worldView;
    const cand: Enemy[] = [];
    for (const e of this.list) if (e.alive && e.bornT <= 0 && v.contains(e.x, e.y)) cand.push(e);
    return cand.length ? cand[(Math.random() * cand.length) | 0] : null;
  }
}
