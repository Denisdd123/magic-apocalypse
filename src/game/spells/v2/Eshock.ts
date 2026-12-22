import Phaser from 'phaser';
import { DEPTH } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, PX, U } from './_orig';

const DEG = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Приоритет цели (боссы/эпики UnitID 41–46 ×0.5) */
const prio = (uid: number) => (uid >= 41 && uid <= 46 ? 0.5 : 1);

// ——— кадры оригинала (холсты Unity целиком, PPU 100: масштаб в игре = localScale × PX на 1 px холста) ———
const seq = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `${pre}_${String(i + 1).padStart(2, '0')}`);
/** Incinerate11 600×200 (база, 470), Incinerate45 220×100 (471), Explosion124 512² (взрыв 471), Incinerate16 848×300 (472) */
const I11 = seq('Incinerate11', 10), I45 = seq('Incinerate45', 9), EX124 = seq('Explosion124', 6), I16 = seq('Incinerate16', 11);
/** слияния: Incinerate28 800×160 (22, ID 85), Incinerate32 700×128 (47, ID 101) */
const I28 = seq('Incinerate28', 11), I32 = seq('Incinerate32', 11);
const DIR = 'vfx/eshock/orig/';
export const ESHOCK_LOAD: [string, string][] = [...I11, ...I45, ...EX124, ...I16, ...I28, ...I32].map((k): [string, string] => [k, `${DIR}${k}.webp`]);
/** ElectricB: кадр Incinerate16 на шаг (−1 = Sprite_Trans) */
const FRAMES_B = [0, 1, -1, 2, 3, -1, 4, 5, -1, 6, 7, 8, 9, 10];

/**
 * ElectricA_Animation: [кадр Incinerate11 (−1 = Sprite_Trans), центр коллайдера x, размер x, пауза] (локальные ед. до ×1.2·BulletSize).
 * Коллайдер на дочернем Sprite_Electric со сдвигом +2.85 → в корне хит-зона «бежит» от мага наружу.
 */
const STEPS_A: [number, number, number, number][] = [
  [0, -2.75, 0.3, 0.03], [1, -2.35, 1.0, 0.03], [-1, -2.35, 1.0, 0.03],
  [2, -1.45, 2.8, 0.06], [3, -0.5, 4.6, 0.06], [-1, -0.5, 4.6, 0.03],
  [4, 0.5, 4.8, 0.06], [5, 0.9, 4.0, 0.06], [-1, 0.9, 4.0, 0.03],
  [6, 1.4, 3.0, 0.06], [7, 1.9, 2.0, 0.05], [8, 2.5, 0.8, 0.04],
  [9, 0, 0, 0.03],
];

/** ElectricB_Animation (472): [виден, центр x, размер x, пауза] */
const STEPS_B: [boolean, number, number, number][] = [
  [true, -3.22, 0.3, 0.03], [true, -2.75, 1.1, 0.03], [false, 0, 0, 0.03],
  [true, -1.6, 3.2, 0.06], [true, -0.3, 4.8, 0.06], [false, 0, 0, 0.03],
  [true, 0.9, 5.0, 0.06], [true, 1.33, 4.2, 0.06], [false, 0, 0, 0.03],
  [true, 1.7, 3.5, 0.06], [true, 2.33, 2.2, 0.06], [true, 3.03, 0.8, 0.05],
  [true, 0, 0, 0.04], [true, 0, 0, 0.03],
];

/** ElectricE_Animation (22, ID 85): [кадр Incinerate28, центр x, размер x, пауза]; последний шаг — коллайдер OFF */
const STEPS_E: [number, number, number, number][] = [
  [0, -3.7, 0.5, 0.03], [1, -3, 1.5, 0.03], [2, -1.75, 4, 0.04], [3, -0.5, 6.5, 0.04], [4, 0.5, 7, 0.04],
  [5, 1, 6, 0.05], [6, 2, 4, 0.05], [7, 2.5, 3, 0.06], [8, 3, 2, 0.06], [9, 3.5, 1, 0.07], [10, 0, 0, 0.07],
];
/** ElectricF_Animation (34, ID 92): [кадр Incinerate11, центр x, размер x, пауза]; на кадре 05 (0.13 с) деление; жизнь 0.25 с */
const STEPS_F: [number, number, number, number][] = [
  [0, -2.75, 0.3, 0.03], [1, -2.35, 1.0, 0.03], [2, -1.45, 2.8, 0.03], [3, -0.5, 4.6, 0.04],
  [4, 0.5, 4.8, 0.03], [5, 0.9, 4.0, 0.03], [6, 1.4, 3.0, 0.03], [7, 1.9, 2.0, 0.03],
];
/** тинт ветки по floor(SpecialVar01 mod 10) = номеру звена */
const TINT_F = [0xebf5ff, 0xd9e6ff, 0xbfd1ff, 0xadbfff];
/** ElectricG_Animation (47, ID 101), после паузы Random(0.03, 0.15): [кадр Incinerate32, центр x, размер x, пауза, сдвиг корня вперёд (ед.)] */
const STEPS_G: [number, number, number, number, number][] = [
  [0, -3.22, 0.3, 0.03, 0], [1, -2.75, 1.1, 0.03, 0.07], [2, -1.6, 3.2, 0.04, 0.07], [3, -0.3, 4.8, 0.05, 0.07],
  [4, 0.9, 5, 0.05, 0.07], [5, 1.33, 4.2, 0.05, 0.07], [6, 1.7, 3.5, 0.05, 0.07], [7, 2.33, 2, 0.04, 0.07],
  [8, 3.03, 0.5, 0.04, 0.07], [9, 0, 0, 0.04, 0], [10, 0, 0, 0.04, 0],
];

interface Shock {
  x: number; y: number; ang: number; s: number; dmg: number;
  hits: Set<number>; img: Phaser.GameObjects.Image; flip: boolean;
  /** текущий коллайдер в корне: от a до b ед. вдоль направления (до масштаба), полутолщина hw (наших ед.) */
  a: number; b: number; hw: number; on: boolean;
  /** отступление (Денис 2026-12-12, 22/47): смещение от мага и сдвиг картинки — разряд едет за магом каждый кадр */
  fol?: { ox: number; oy: number; dx: number; dy: number };
}

/**
 * #13 Электрический удар — 1:1 по коду оригинала (docs/orig/spells/eshock.md, карточка tasks/eshock.md).
 * Play_Electric: wait(PSpeed); цикл: AttackNum залпов (1; между ними 0.225 с), в залпе Num разрядов В ОДИН КАДР,
 * у мага в случайном направлении (Aim 900 → ±180°); затем wait(PSpeed 2 с).
 * Разряд НЕ летит: неподвижный отрезок 5.75·1.2·BulletSize ед. (≈370 px) от точки мага +0.45 ед.,
 * BulletSize = Size·Random(0.92, 1.15)·Random(0.8, 1.0); хит-зона высотой 0.22·1.2·BS «бежит» от мага наружу по шагам
 * ElectricA_Animation, жизнь 0.57 с; пробой 999 — каждый враг раз за разряд. Шанс усиления ElectricEnforceRan — ×2.5, красный.
 * Свойства: 470 Цепная молния (1–3 звена из EndPoint01 через 0.24 с, зигзаг ±40°/±16°, ×0.925),
 * 471 Высокая производительность (ID 124: короткая молния ×1.5 летит 0–6 шагов по 0.62 ед. за 0.05 с, взрыв 3.125 ед.),
 * 472 Сверхпроводимость (ID 57: по одному каждые 0.15 с в ближайшего, ±12°, Incinerate16, жизнь 0.63 с).
 * Слияния (StartInformation_B, docs/orig/spells/eshock.md §9.3–9.5):
 *  34 Сердце грозы — Play_Electric, ID 92 (ElectricF): масштаб ElectricSize, высота 0.18, на 0.13 с заряд делится на 2
 *     (каждый ×0.8 урона и размера), глубина 1–3, урон ×8; ульта «Арка» (ID 114) — arc(), ElectricFU_Animation;
 *  22 Буйство — Play_Electric_Com01: 3–7 залпов через 0.16 с, ID 85 (Incinerate28, масштаб 1.05×0.925·Size, +1.285 ед., ElectricE), урон ×8;
 *  47 Дыхание молнии — Play_Electric_Com03: Num раз по 4 разряда ID 101 по направлению движения, веер Aim 240 (±48°), через 0.075 с
 *     (Incinerate32, масштаб 1.8 × (0.5·Size + 0.8), +1.25 ед., ElectricG), урон ×6 в коде (текст ×7);
 *  63 Дисчардж — Play_Electric, ID 125: молния 471 (0–4 шага по 0.6 ед.) → взрыв 124 + 3 молнии (Random(0,90) + 0/120/240°),
 *     каждая 15 шагов по 1.15 ед. за 0.03 с; урон ×20 в коде (текст ×12).
 *  Доноры этих слияний выключаются (SpellBook: все, кроме DONOR_KEEP).
 */
class Eshock extends DataSpell {
  private co: Co | null = null;
  private mode = -1;
  private shocks: Shock[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  private seq: { done: boolean; co: Co }[] = [];

  /** ульта: Z.List_ApplyUltimateON.Contains(n) (Play_Electric @0x106793c) */
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  // ———— числа (StartInformation_B) ————
  private get sizePct(): number { return this.sizeUD()[0] + W.stats.sizeU * 100; }
  /** ElectricSize = (100 + AreaU + MSizeU)%; у 471 = 1 (бонусы размера идут в урон) */
  private get size(): number { return this.hasProp(471) ? 1 : this.sizeFactor(); }
  private get damage(): number { return (this.hasProp(471) ? this.dmgOf(this.data.base.dmgPct ?? 500, this.sizePct) : this.dmg) * this.codeFix; }
  /** ElectricDamage слияния зашит в StartInformation_B, а в данных — текст (эффект 1121): 47 ×6 вместо ×7, 63 ×20 вместо ×12 */
  private get codeFix(): number { return this.hasCombo(47) ? 6 / 7 : this.hasCombo(63) ? 20 / 12 : 1; }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 2) * this.cdGlobal); }
  /** AttackNum: эффект 423 в данных не используется → 1 */
  private readonly attackNum = 1;
  /** ElectricEnforceRan (Z+0xf28): пишет только эффект 434 (AbilityStatApply case 0x1b2), его нет ни в одной таблице → в оригинале всегда 0 */
  private readonly enforceRan = 0;
  private get kind(): number {
    if (this.hasCombo(22)) return 10022;
    if (this.hasCombo(47)) return 10047;
    if (this.hasCombo(34)) return 0;
    return this.hasProp(472) ? 472 : 0;
  }

  onChange() {
    super.onChange();
    const k = this.kind;
    if (!this.co || k !== this.mode) {
      this.mode = k;
      this.co = new Co(k === 472 ? this.loopSC() : k === 10022 ? this.loopCom01() : k === 10047 ? this.loopCom03() : this.loop());
    }
  }

  destroy() {
    for (const s of this.shocks) s.img.destroy();
    for (const i of this.pool) i.destroy();
    this.shocks = []; this.pool = []; this.seq = []; this.co = null;
  }

  update(dt: number) {
    if (!this.proxy) {
      if (!this.co) this.onChange();
      this.co!.update(dt);
    }
    for (let i = this.seq.length - 1; i >= 0; i--) {
      const j = this.seq[i];
      j.co.update(dt);
      if (j.done) { this.seq[i] = this.seq[this.seq.length - 1]; this.seq.pop(); }
    }
    const P = W.player;
    for (const s of this.shocks) {
      if (s.fol) { s.x = P.x + s.fol.ox; s.y = P.y + s.fol.oy; s.img.setPosition(s.x + s.fol.dx, s.y + s.fol.dy); }
      this.collide(s);
    }
  }

  // ———— Play_Electric ————
  private *loop(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      for (let i = 1; i <= this.attackNum; i++) {
        const P = W.player;
        for (let k = 0; k < this.count; k++) {
          const ang = Math.random() * Math.PI * 2;
          if (this.ult(34)) {
            // Ульта 34 «Арка» (Play_Electric, eshock.md стр. 52): разряды по одному, после каждого (и последнего) Wait(0.03); BulletID 114
            this.run(this.arc(P.x, P.y, ang));
            yield 0.03;
            continue;
          }
          if (this.hasCombo(34)) this.run(this.heart(P.x, P.y, ang));
          else if (this.hasProp(471)) this.run(this.high(P.x, P.y, ang));
          else {
            const chain = this.hasProp(470) ? ((1 + Math.random() * 3) | 0) * 10 : 0;
            this.run(this.shockA(P.x, P.y, ang, this.size * rnd(0.92, 1.15), chain));
          }
        }
        if (i < this.attackNum) yield 0.225;
      }
      // ульта 34: wait = ElectricPSpeed + 0.3 (0x7363e0), дальше та же логика castNum / ×0.5
      yield (this.pSpeed + (this.ult(34) ? 0.3 : 0)) * this.fifth();
    }
  }

  // ———— Play_Superconductivity (472): по одному каждые 0.15 с в ближайшего ————
  private *loopSC(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      for (let k = 0; k < this.count; k++) {
        const P = W.player;
        let best = null as null | { x: number; y: number }, bd = Infinity;
        for (const e of W.enemies.list) {
          if (!e.alive) continue;
          const d = (Math.abs(e.x - P.x) + Math.abs(e.y - P.y)) * prio(e.type.uid);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) {
          const ang = Math.atan2(best.y - P.y, best.x - P.x) + rnd(-60, 60) * 0.2 * DEG;
          this.run(this.superB(P.x, P.y, ang));
        }
        yield 0.15;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  // ———— Play_Electric_Com01 (22): AttackNum = Random(3, 8) залпов, между ними 0.16 с ————
  private *loopCom01(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const n = 3 + ((Math.random() * 5) | 0);
      for (let r = 1; r <= n; r++) {
        const P = W.player;
        for (let k = 0; k < this.count; k++) this.run(this.shockE(P.x, P.y, Math.random() * Math.PI * 2));
        if (r < n) yield 0.16;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  // ———— Play_Electric_Com03 (47): Num раз по 4 разряда к точке маг + moveVector (или _moveVectorLast), пауза 0.075 с ————
  private *loopCom03(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const n = this.count;
      for (let x = 0; x < n; x++) {
        const P = W.player, ang = Math.atan2(P.faceY, P.faceX);   // разброс ±48° — в shockG
        for (let k = 0; k < 4; k++) this.run(this.shockG(P.x, P.y, ang));
        yield 0.075;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  /**
   * Bullet_Create(маг, BulletID_Electric, цель) из Unit_DistanceAttack (Фокусник): один разряд текущего вида от мага.
   * 2/59/124/85 — Aim 900 (цель не важна), 57 Сверхпроводимость — в цель ±12°, 47 — по направлению мага ±48°.
   */
  bulletCreate(tx: number, ty: number) {
    const P = W.player, k = this.kind, ang = Math.random() * Math.PI * 2;
    if (k === 472) this.run(this.superB(P.x, P.y, Math.atan2(ty - P.y, tx - P.x) + rnd(-60, 60) * 0.2 * DEG));
    else if (k === 10022) this.run(this.shockE(P.x, P.y, ang));
    else if (k === 10047) this.run(this.shockG(P.x, P.y, Math.atan2(P.faceY, P.faceX)));
    else if (this.ult(34)) this.run(this.arc(P.x, P.y, ang));
    else if (this.hasCombo(34)) this.run(this.heart(P.x, P.y, ang));
    else if (this.hasProp(471)) this.run(this.high(P.x, P.y, ang));
    else this.run(this.shockA(P.x, P.y, ang, this.size * rnd(0.92, 1.15), this.hasProp(470) ? ((1 + Math.random() * 3) | 0) * 10 : 0));
  }

  /** запустить анимацию разряда отдельной корутиной */
  private run(g: Generator<number, void, unknown>) {
    const job = { done: false, co: null as unknown as Co };
    job.co = new Co((function* () { yield* g; job.done = true; })());
    this.seq.push(job);
  }

  private img(tex: string): Phaser.GameObjects.Image {
    // Sprite_Electric (сцена C_BattleField): материал EffectSprite_Mat, шейдер Sprites/Default — обычная альфа, не ADD; код материал не меняет
    const i = this.pool.pop() ?? W.scene.add.image(0, 0, tex).setDepth(DEPTH.projectile);
    return i.setTexture(tex).setVisible(true).setAlpha(1).clearTint();
  }

  private add(x: number, y: number, ang: number, s: number, dmg: number, hw: number, tex: string): Shock {
    const sh: Shock = { x, y, ang, s, dmg, hits: new Set(), img: this.img(tex), flip: Math.random() < 0.5, a: 0, b: 0, hw, on: false };
    sh.img.setRotation(ang).setFlipY(sh.flip);
    this.shocks.push(sh);
    return sh;
  }

  private remove(sh: Shock) {
    const i = this.shocks.indexOf(sh);
    if (i >= 0) { this.shocks[i] = this.shocks[this.shocks.length - 1]; this.shocks.pop(); }
    sh.img.setVisible(false); this.pool.push(sh.img);
  }

  /** хит-зона: отрезок [a, b] ед. (корень, до масштаба s) вдоль направления, полутолщина hw */
  private collide(sh: Shock) {
    if (!sh.on || sh.b <= sh.a) return;
    const k = sh.s * U, hl = (sh.b - sh.a) / 2 * k, mid = (sh.a + sh.b) / 2 * k;
    const c = Math.cos(sh.ang), s = Math.sin(sh.ang);
    const x = sh.x + c * mid, y = sh.y + s * mid;
    // boxDamage бьёт каждого из hits один раз
    boxDamage(x, y, sh.ang, hl, sh.hw, sh.dmg, this.def.id, sh.hits);
  }

  /** спрайт отрезка: кадр f (Incinerate11_f+1 целиком), центр спрайта на +2.85 ед. от корня, масштаб s·PX */
  private drawA(sh: Shock, f: number, tint?: number) {
    if (f < 0) { sh.img.setVisible(false); return; }
    const c = Math.cos(sh.ang), s = Math.sin(sh.ang), d = 2.85 * sh.s * U;
    sh.img.setVisible(true).setTexture(I11[f]).setPosition(sh.x + c * d, sh.y + s * d).setScale(sh.s * PX);
    if (tint !== undefined) sh.img.setTint(tint);
  }

  /** ElectricA_Animation (база, 470) */
  private *shockA(px: number, py: number, ang: number, bs: number, chain: number): Generator<number, void, unknown> {
    let dmg = this.damage, tint: number | undefined;
    if (Math.random() * 100 + 1 <= this.enforceRan) { dmg *= 2.5; tint = 0xff3333; }
    bs *= rnd(0.8, 1.0);
    const s = 1.2 * bs;
    // старт +0.45 ед. вперёд; Sprite_Electric сдвинут на +2.85 (локальные ед.)
    const ox = px + Math.cos(ang) * 0.45 * U, oy = py + Math.sin(ang) * 0.45 * U;
    const sh = this.add(ox, oy, ang, s, dmg, 0.22 * s / 2 * U, I11[0]);
    sh.on = true;
    for (let i = 0; i < STEPS_A.length; i++) {
      const [f, cx, sx, w] = STEPS_A[i];
      if (i === 12) sh.on = false;
      else { sh.a = cx - sx / 2 + 2.85; sh.b = cx + sx / 2 + 2.85; }
      this.drawA(sh, f, tint);
      if (i === 6 && chain >= 10) this.link(sh, bs, chain);
      yield w;
    }
    this.remove(sh);
  }

  /** 470: новое звено из EndPoint01 (локально x 5.7): k = 0, 2 — назад к началу (±40°), k = 1, 3 — вперёд к EndPoint02 (±16°) */
  private link(sh: Shock, bs: number, chain: number) {
    const c = Math.cos(sh.ang), s = Math.sin(sh.ang);
    const ex = sh.x + c * 5.7 * sh.s * U, ey = sh.y + s * 5.7 * sh.s * U;
    const k = chain % 10;
    let tx: number, ty: number, aim: number;
    if (k % 2 === 0) { tx = sh.x; ty = sh.y; aim = 200; }
    else { tx = sh.x + c * 6.0 * sh.s * U; ty = sh.y + s * 6.0 * sh.s * U; aim = 80; }
    const a = Math.atan2(ty - ey, tx - ex) + rnd(-aim, aim) * 0.2 * DEG;
    // новое звено стартует прямо из EndPoint01 (без сдвига +0.45)
    const back = 0.45 * U;
    this.run(this.shockA(ex - Math.cos(a) * back, ey - Math.sin(a) * back, a, bs * 0.925, chain - 9));
  }

  /**
   * ElectricF_Animation (34, ID 92). chain = SpecialVar01: у первого −1 (сдвиг +0.45 ед., глубина Random(1,4)·10),
   * у веток SpecialVar01 − 9: 10 → 1; 20 → 11 → 2; 30 → 21 → 12 → 3.
   */
  private *heart(px: number, py: number, ang: number, bs = this.size, dmg = this.damage, chain = -1): Generator<number, void, unknown> {
    let ox = px, oy = py;
    if (chain === -1) {
      ox += Math.cos(ang) * 0.45 * U; oy += Math.sin(ang) * 0.45 * U;
      chain = ((1 + Math.random() * 3) | 0) * 10;
    }
    const k = chain % 10, tint = TINT_F[k];
    const c = Math.cos(ang), s = Math.sin(ang);
    const sh = this.add(ox, oy, ang, bs, dmg, 0.18 * bs / 2 * U, I11[0]);
    sh.on = true;
    for (let i = 0; i < STEPS_F.length; i++) {
      const [f, cx, sx, w] = STEPS_F[i];
      sh.a = cx - sx / 2 + 2.85; sh.b = cx + sx / 2 + 2.85;
      this.drawA(sh, f, tint);
      if (i === 4 && chain >= 10) {
        // из EndPoint01 (5.7) две ветки: k=0 назад к началу ±80°, k=1 к EndPoint02 (6.0) ±100°, k=2 назад ±160°
        const ex = ox + c * 5.7 * bs * U, ey = oy + s * 5.7 * bs * U;
        const to = k % 2 === 0 ? { x: px, y: py } : { x: ox + c * 6.0 * bs * U, y: oy + s * 6.0 * bs * U };
        const aim = [400, 500, 800, 900][k];
        for (let n = 0; n < 2; n++) {
          const a = Math.atan2(to.y - ey, to.x - ex) + rnd(-aim, aim) * 0.2 * DEG;
          this.run(this.heart(ex, ey, a, bs * 0.8, dmg * 0.8, chain - 9));
        }
      }
      yield w;
    }
    this.remove(sh);
  }

  /**
   * ElectricFU_Animation (ульта 34 «Арка», ID 114; C_Battle_AllyBullet.c:2446 / BulletAttack case 0x72 :22438).
   * Геометрия и кадры — как у 472 (ElectricB): коллайдер высота 0.85, корень +0.8 ед. вперёд (+0.45 первому), SV = Random(2,5)·10;
   * масштаб (S·0.9 + 0.185, S·0.8 + c); на шаге 7 при SV ≥ 10 — ОДНА ветка из EndPoint01 (не две, урон не падает ×0.8, размер ×0.925), SV − 9.
   * Паузы шагов: 0.03 0.03 0.03 0.04 0.05 0.03 0.05 0.05 0.03 0.05 0.04 0.03 0.03 0.03. Урон ×12 (levelup.md §7b, строка 34) поверх ×8 слияния.
   * y-масштаб = S·0.8 + 0.2: в декомпиляции слагаемое — безымянная fVar38 = регистр s8, который общий пролог BulletAttack (asm 0x102d0b4: ldr s8,[0x636248]) загружает константой 0.2 до таблицы переходов
   * (0x102d12c); в ветке 0x72 (asm 0x1031ce0: fadd s1, s3, s8) s8 не меняется. x-масштаб S·0.9 + 0.185 (0x636 0xb4). BulletSize — как у ID 92 (ElectricSize);
   * вид ульты 34 — спрайтов Incinerate (SpriteList[16] ID 114) нет, берём Incinerate16 (кадры 472, та же сетка шагов).
   */
  private *arc(px: number, py: number, ang: number, bs = this.size, chain = -1, vx = px, vy = py): Generator<number, void, unknown> {
    const dmg = this.damage * 12;
    const c = Math.cos(ang), s = Math.sin(ang);
    let ox = px + c * 0.8 * U, oy = py + s * 0.8 * U;
    if (chain === -1) { ox += c * 0.45 * U; oy += s * 0.45 * U; chain = (2 + ((Math.random() * 3) | 0)) * 10; }
    const sx = bs * 0.9 + 0.185, sy = bs * 0.8 + 0.2;
    const sh = this.add(ox, oy, ang, sx, dmg, 0.85 * sy / 2 * U, I16[0]);
    sh.on = true;
    const W_ = [0.03, 0.03, 0.03, 0.04, 0.05, 0.03, 0.05, 0.05, 0.03, 0.05, 0.04, 0.03, 0.03, 0.03];
    const d = 2.85 * sx * U;
    for (let i = 0; i < STEPS_B.length; i++) {
      const [vis, cx, w0] = STEPS_B[i];
      if (i === 7 && chain >= 10) {
        // EndPoint01 = корень + 5.7·scale; k = SV mod 10 (ElectricFU_Animation, C_Battle_AllyBullet.c:2611–2670):
        // 0/2 — к ApplyPUnit_Vector (у первого — точка каста мага в момент выстрела, у детей — вектор, переданный родителем), Aim 200;
        // 1/3 — вектор := EndPoint02 (6.0), Aim 80. Ребёнку передаётся вектор родителя (после замены).
        const ex = ox + c * 5.7 * sx * U, ey = oy + s * 5.7 * sx * U, k = chain % 10;
        const tx = k % 2 === 0 ? vx : ox + c * 6.0 * sx * U, ty = k % 2 === 0 ? vy : oy + s * 6.0 * sx * U;
        const aim = k % 2 === 0 ? 200 : 80;
        const a = Math.atan2(ty - ey, tx - ex) + rnd(-aim, aim) * 0.2 * DEG;
        // ребёнок: BulletAttack в EndPoint01, корень +0.8 ед. вперёд добавляет сам arc (как в оригинале)
        this.run(this.arc(ex, ey, a, bs * 0.925, chain - 9, tx, ty));
      }
      if (i === 12) sh.on = false;
      else if (w0 > 0) { sh.a = cx - w0 / 2 + 2.85; sh.b = cx + w0 / 2 + 2.85; }
      const f = FRAMES_B[i];
      sh.img.setVisible(vis && f >= 0);
      if (f >= 0) sh.img.setTexture(I16[f]).setPosition(sh.x + c * d, sh.y + s * d).setScale(sx * PX, sy * PX);
      yield W_[i];
    }
    this.remove(sh);
  }

  /** ElectricH_Animation (471, ID 124): короткая молния ×1.5 летит, затем взрыв в EndPoint01 */
  private *high(px: number, py: number, ang: number): Generator<number, void, unknown> {
    const dmg = this.damage, S = 1.5;
    const c = Math.cos(ang), s = Math.sin(ang);
    // корень на 3 ед. позади мага; Sprite_Electric сдвиг +2.85, EndPoint01 x 3.9
    let rx = px - c * 3 * U, ry = py - s * 3 * U;
    const sh = this.add(rx, ry, ang, S, dmg, 0.35 * S / 2 * U, I45[0]);
    sh.on = true;
    const c63 = this.hasCombo(63);
    // 471: ApplyTimeNum = Random(0, 7), шаг 0.62; 63 (ElectricHC01): Random(0, 5), шаг 0.6
    const N = (Math.random() * (c63 ? 5 : 7)) | 0, stepU = c63 ? 0.6 : 0.62;
    const d = 2.85 * S * U;
    const set = (cx: number, sx: number, f: number) => {
      sh.x = rx; sh.y = ry;
      sh.a = cx - sx / 2 + 2.85; sh.b = cx + sx / 2 + 2.85;
      sh.img.setVisible(true).setTexture(I45[f]).setPosition(rx + c * d, ry + s * d).setScale(S * PX);
    };
    set(-0.7, 0.3, 0); yield 0.03;
    set(-0.35, 1.0, 1); yield 0.05;
    set(-0.2, 1.25, 2); yield 0.05;
    for (let count = 1; count <= N; count++) {
      rx += c * stepU * U; ry += s * stepU * U;
      set(0.05, 2.0, 3 + (count - 1) % 3); yield 0.05;
    }
    const ex = rx + c * 3.9 * S * U, ey = ry + s * 3.9 * S * U;
    this.explode124(ex, ey, dmg);
    // 63: три молнии ID 125 (SpecialVar01 = 1) из EndPoint01, угол Random(0, 90) + 0/120/240° (свой у каждой)
    if (c63) for (let a = 0; a < 360; a += 120) this.run(this.child125(ex, ey, -((Math.random() * 91) | 0) - a, dmg));
    sh.on = false;
    // кадры 07, 08, 09 по 0.03 с (позиция корня — последняя)
    for (let f = 6; f < 9; f++) {
      sh.img.setTexture(I45[f]).setPosition(rx + c * d, ry + s * d);
      yield 0.03;
    }
    this.remove(sh);
  }

  /** ElectricHC01 «ребёнок» (63): корень на 3 ед. позади точки, масштаб 1.25; 3 кадра на месте, затем 5 × (04, 05, 06) с шагом 1.15 ед. по 0.03 с */
  private *child125(px: number, py: number, deg: number, dmg: number): Generator<number, void, unknown> {
    const S = 1.25, ang = deg * DEG, c = Math.cos(ang), s = Math.sin(ang);
    let rx = px - c * 3 * U, ry = py - s * 3 * U;
    const sh = this.add(rx, ry, ang, S, dmg, 0.35 * S / 2 * U, I45[0]);
    sh.on = true;
    const d = 2.85 * S * U;
    const set = (cx: number, sx: number, f: number) => {
      sh.x = rx; sh.y = ry;
      sh.a = cx - sx / 2 + 2.85; sh.b = cx + sx / 2 + 2.85;
      sh.img.setVisible(true).setTexture(I45[f]).setPosition(rx + c * d, ry + s * d).setScale(S * PX);
    };
    set(-0.7, 0.3, 0); yield 0.03;
    set(-0.35, 1.0, 1); yield 0.03;
    set(-0.2, 1.25, 2); yield 0.03;
    for (let i = 0; i < 5; i++) {
      for (let f = 3; f < 6; f++) { rx += c * 1.15 * U; ry += s * 1.15 * U; set(0.05, 2.0, f); yield 0.03; }
    }
    sh.on = false;
    for (let f = 6; f < 9; f++) { sh.img.setTexture(I45[f]); yield 0.03; }
    this.remove(sh);
  }

  /** ElectricE_Animation (22, ID 85): у мага +1.285 ед., масштаб (1.05, 0.925)·ElectricSize, высота коллайдера 0.3; не летит, 0.54 с */
  private *shockE(px: number, py: number, ang: number): Generator<number, void, unknown> {
    let dmg = this.damage, tint: number | undefined;
    if (Math.random() * 100 + 1 <= this.enforceRan) { dmg *= 2.5; tint = 0xff3333; }
    const sx = 1.05 * this.size, sy = 0.925 * this.size;
    const c = Math.cos(ang), s = Math.sin(ang);
    const sh = this.add(px + c * 1.285 * U, py + s * 1.285 * U, ang, sx, dmg, 0.3 * sy / 2 * U, I28[0]);
    if (tint !== undefined) sh.img.setTint(tint);
    sh.on = true;
    const d = 2.85 * sx * U;
    sh.fol = { ox: sh.x - W.player.x, oy: sh.y - W.player.y, dx: c * d, dy: s * d };   // отступление: в оригинале стоит на земле
    for (const [f, cx, w0, w] of STEPS_E) {
      sh.x = W.player.x + sh.fol.ox; sh.y = W.player.y + sh.fol.oy;
      if (f === 10) sh.on = false;
      else { sh.a = cx - w0 / 2 + 2.85; sh.b = cx + w0 / 2 + 2.85; }
      sh.img.setVisible(true).setTexture(I28[f]).setPosition(sh.x + c * d, sh.y + s * d).setScale(sx * PX, sy * PX);
      yield w;
    }
    this.remove(sh);
  }

  /** ElectricG_Animation (47, ID 101): у мага +1.25 ед., масштаб (1.8, 0.5·Size + 0.8), высота 0.42; ползёт по 0.07 ед. */
  private *shockG(px: number, py: number, ang0: number): Generator<number, void, unknown> {
    // Play_Electric_Com03 передаёт в Bullet_Create Aim = 240 (asm 0x1068088: w28 = 0x43700000; библия ошибочно писала «Aim 0»):
    // BulletAngle = направление + Random(−Aim, Aim)·0.2° (C_Battle_AllyBullet.c:18638) → веер ±48°, как на кадрах оригинала (47_lightning_breath)
    const ang = ang0 + rnd(-240, 240) * 0.2 * DEG;
    const sx = 1.8, sy = 0.5 * this.size + 0.8;
    const c = Math.cos(ang), s = Math.sin(ang);
    const sh = this.add(px + c * 1.25 * U, py + s * 1.25 * U, ang, sx, this.damage, 0.42 * sy / 2 * U, I32[0]);
    sh.img.setVisible(false);                      // Sprite_Trans на время паузы
    yield rnd(0.03, 0.15);
    sh.on = true;
    const d = 2.85 * sx * U;
    sh.fol = { ox: c * 1.25 * U, oy: s * 1.25 * U, dx: c * d, dy: s * d };   // отступление: в оригинале стоит на земле
    for (const [f, cx, w0, w, mv] of STEPS_G) {
      sh.fol.ox += c * mv * U; sh.fol.oy += s * mv * U;
      sh.x = W.player.x + sh.fol.ox; sh.y = W.player.y + sh.fol.oy;
      if (f >= 9) sh.on = false;
      else { sh.a = cx - w0 / 2 + 2.85; sh.b = cx + w0 / 2 + 2.85; }
      sh.img.setVisible(true).setTexture(I32[f]).setPosition(sh.x + c * d, sh.y + s * d).setScale(sx * PX, sy * PX);
      yield w;
    }
    this.remove(sh);
  }

  /** Explosion124: квадрат 2.5 × 1.25 = 3.125 ед., окно 0.03 с, кадры 5 × 0.045 с; Area не влияет */
  private explode124(x: number, y: number, dmg: number) {
    const half = 2.5 * 1.25 / 2 * U;
    const hits = new Set<number>();
    // ExplosionAttack case 0x7c: корень взрыва (и квадрат коллайдера) повёрнут на Random(0, 361)°
    const rot = ((Math.random() * 361) | 0) * DEG;
    this.run((function* (self: Eshock) {
      boxDamage(x, y, rot, half, half, dmg, self.def.id, hits);
      yield 0.015;
      boxDamage(x, y, rot, half, half, dmg, self.def.id, hits);
    })(this));
    W.fx.anim(x, y, EX124, 0.03, 0.045, 1.25 * PX, 1.25 * PX, { hook: (img) => { img.setRotation(rot); } });
  }

  /** ElectricB_Animation (472, ID 57): Incinerate16 848×300, тинт (0.7, 0.9, 1), scale (1.22, 1.16)·Size, h 0.55, +0.8 ед., 0.63 с */
  private *superB(px: number, py: number, ang: number): Generator<number, void, unknown> {
    const bs = this.size, sx = 1.22 * bs, sy = 1.16 * bs;
    const c = Math.cos(ang), s = Math.sin(ang);
    const sh = this.add(px + c * 0.8 * U, py + s * 0.8 * U, ang, sx, this.damage, 0.55 * sy / 2 * U, I16[0]);
    sh.img.setTint(0xb3e6ff);
    sh.on = true;
    for (let i = 0; i < STEPS_B.length; i++) {
      const [vis, cx, w0, w] = STEPS_B[i];
      if (i === 12) sh.on = false;
      else if (w0 > 0) { sh.a = cx - w0 / 2 + 2.85; sh.b = cx + w0 / 2 + 2.85; }
      const f = FRAMES_B[i], d = 2.85 * sx * U;
      sh.img.setVisible(vis && f >= 0);
      if (f >= 0) sh.img.setTexture(I16[f]).setPosition(sh.x + c * d, sh.y + s * d).setScale(sx * PX, sy * PX);
      yield w;
    }
    this.remove(sh);
  }
}

export const ESHOCK = defFromData(SPELL_BY_ID[13], (def) => new Eshock(def, SPELL_BY_ID[13]));
