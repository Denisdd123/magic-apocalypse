import { unityWait } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import type Phaser from 'phaser';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, PX, TICK, U } from './_orig';

/** UnitApply_ShootingRange: цель дальше 23 ед. (взвешенно) — молния не бьёт */
const RANGE = 23;
/** Приоритет цели (боссы/эпики UnitID 41–46 ×0.5) */
const prio = (uid: number) => (uid >= 41 && uid <= 46 ? 0.5 : 1);
const DEG = Math.PI / 180;

// ——— кадры оригинала (холсты Unity: ThunderA/B 256×1024, ThunderD 512×1024, Explosion7 512², Explosion38 240×308, Explosion58 700²) ———
const O = 'vfx/thunder/orig/';
const seq = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `${pre}_${String(i + 1).padStart(2, '0')}`);
const A0 = 'ThunderA0', B_BOLT = ['ThunderB0', 'ThunderB1', 'ThunderB2'], D_BOLT = Array.from({ length: 6 }, (_, i) => `ThunderD${i}`);
const EX7 = seq('Explosion7', 8), EX38 = seq('Explosion38', 8), EX58 = seq('Explosion58', 7);
// слияния (холсты Unity: ThunderE/F/H 512×1024, ThunderG 256×1024, Explosion21/82 280×308, Explosion79 520², Explosion106 720²)
const bolts = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`);
const E_BOLT = bolts('ThunderE', 5), F_BOLT = bolts('ThunderF', 5), G_BOLT = bolts('ThunderG', 3), H_BOLT = bolts('ThunderH', 7);
const EX21 = seq('Explosion21', 9), EX79 = seq('Explosion79', 10), EX82 = seq('Explosion82', 8), EX106 = seq('Explosion106', 10);
/** Explosion106_AnimationB: кольцо-волна — Z_Database.SpriteList_Explosion10[83] / Explosion11[83] (Explosion83_10 / _11, 720²) */
const RING106 = ['Explosion83_10', 'Explosion83_11'];
/** список загрузки (GameScene.preload): [ключ, путь] */
export const THUNDER_LOAD: [string, string][] = [
  A0, ...B_BOLT, ...D_BOLT, ...EX7, ...EX38, ...EX58,
  ...E_BOLT, ...F_BOLT, ...G_BOLT, ...H_BOLT, ...EX21, ...EX79, ...EX82, ...EX106, ...RING106,
].map((k): [string, string] => [k, `${O}${k}.webp`]);
/** Explosion79_Animation: сторона коллайдера по кадрам (0.05 с), на 8-м кадре коллайдер выключен */
const C79 = [2.0, 2.8, 3.2, 3.5, 3.5, 3.5, 4.0];

/** Explosion58_AnimationA: сетка 0.03 с; кадры 01×2, пусто, 02×2, 03×2, пусто, 04×2, 05×2, пусто, 06×2, 07×2 (0 = пустой спрайт) */
const EX58_SEQ = [0, 0, -1, 1, 1, 2, 2, -1, 3, 3, 4, 4, -1, 5, 5, 6, 6];
const EX58_FR = EX58_SEQ.map((i) => EX58[Math.max(0, i)]);
/** ThunderD_AnimationA: [кадр D (-1 пусто), пауза с] */
const D_SEQ: [number, number][] = [[0, 0.08], [-1, 0.03], [1, 0.08], [2, 0.08], [-1, 0.03], [3, 0.08], [4, 0.08], [5, 0.08]];

/** Взрыв с окнами урона: [конец окна (с), половина стороны квадрата, урон]; список задетых общий на все окна */
interface Boom { x: number; y: number; t: number; hits: Set<number>; win: [number, number, number][]; i: number; stun: number }

/**
 * #7 Молния — 1:1 по коду оригинала (docs/orig/spells/thunder.md, карточка tasks/thunder.md).
 * Play_ThunderA: wait(PSpeed) (поле 0xC10 = UnitApply_ThunderPSpeed, dump.cs); цикл: Num молний ОДНОВРЕМЕННО,
 * k-я — в k-го ближайшего (d = (|dx|+|dy|)·приоритет); цель дальше 23 ед. — wait 0.1 и стоп залпа; затем wait(PSpeed 2 с).
 * Снаряда нет: взрыв (ID 7) сразу в точке цели — квадрат 1.5 × (0.35·Area + 0.35) ед. (60 px), урон только 0.06 с;
 * разряд ThunderA0 160×814 px, центр на 409 px выше цели, гаснет 9 тиков (α −0.12); кольцо 512 px × масштаб, 8 кадров по 0.06.
 * Свойства: 416 Гром (ID 38: 2–3 удара цепочкой через 0.12 с, сдвиг ±0.6 ед., квадрат 0.9×0.88·Area),
 * 417 Грозовой взрыв (Play_ThunderC: по одной каждые 0.1 с в точку маг ± (3.3, 5) ед., ID 41: 2.25 × (0.45·Area + 0.75), окно 0.03 с),
 * 418 Суд (одна молния, Area +20 % за каждую, ID 58: квадрат 1.65·k·1.25·e полный урон 0.03 с, затем ×2 и половина урона 0.03 с).
 * Слияния (StartInformation_B, разобрано 2026-12-03, docs/orig/spells/thunder.md §«Слияния по коду»):
 *  1 Гнев небес — Play_ThunderC, шаг ThunderDSpeed 0.035 с, ID 21 в точку маг ± (3.8, 5.8) ед.; урон ×5, число ×3;
 *  13 Орбитальная — Play_Thunder_Com02: центр = маг + (cos·R(1,4), sin·R(1,5)), Num ударов ID 79 вокруг центра ±R(1,4.8), i-й с задержкой 0.02·i + 0.03 с;
 *  17 Взрыв молний — Play_Thunder_Com03: 5 волн через 0.2 с, в волне x — Num·(1 + 0.3x) ударов ID 82 на дистанции (0.88x + 1.2)·R;
 *  52 Астрапе — Play_ThunderA (ComID 4): ID 106 в точку маг ± (3, 5) ед., урон ×0.5 + ударная волна (×0.5, оглушение 0.2 с).
 *  Ульты (StartInformation_B §7b + корутины, decomp C_Battle_AllyUnit.c Play_ThunderC :27040, Play_Thunder_Com03):
 *  1 Штормбрингер — ThunderDamage ×3 (поверх ×5), DSpeed 0.15; Play_ThunderC при Contains(1): ApplyNum = Num·0.2,
 *    шаг — сразу 6 молний ID 21 (Bullet_Create 21 доп. аргументы не читает), ⌈Num·0.2⌉ шагов через 0.15 с.
 *  17 Дес Шторм — ThunderDamage ×3 (поверх ×12), DSpeed 0.15; Com03 при Contains(17): 8 волн (x = 0..7),
 *    в волне ⌈Num·(1 + 0.2x)⌉ ударов на дистанции (0.65x + 1.2)·R, между волнами 0.15 с.
 */
class Thunder extends DataSpell {
  private co: Co | null = null;
  private booms: Boom[] = [];
  private mode = -1;

  // ———— числа (StartInformation_B) ————
  /** Area = round(100·(100 + AreaU + MSizeU [+ num·20 у Суда])%)·0.01 */
  private area(extra = 0): number { return this.sizeFactor(extra); }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 2) * this.cdGlobal); }
  private get num(): number { return this.count; }
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }
  /** урон слияния; ульты 1 и 17 — ещё ×3 (ThunderDamage ×3 в ветке ульты) */
  private get dmgU(): number { return this.dmg * (this.ult(1) || this.ult(17) ? 3 : 1); }
  /** 416 / 417 / 418 / база / слияние (10000 + id) — какую корутину крутить (смена перезапускает её, как StopCoroutine/StartCoroutine) */
  private get kind(): number {
    for (const c of [1, 13, 17, 52]) if (this.hasCombo(c)) return 10000 + c;
    return this.hasProp(417) ? 417 : this.hasProp(418) ? 418 : this.hasProp(416) ? 416 : 0;
  }

  onChange() {
    super.onChange();
    const k = this.kind;
    if (!this.co || k !== this.mode) {
      this.mode = k;
      this.co = new Co(k === 417 || k === 10001 ? this.loopC() : k === 10013 ? this.loopCom02() : k === 10017 ? this.loopCom03() : this.loopA());
    }
  }

  destroy() { this.booms.length = 0; this.co = null; }

  update(dt: number) {
    if (!this.co) this.onChange();
    // таймеры цепочки Грома — до корутины, чтобы новый таймер не терял кадр
    const due = this.timers;
    this.timers = [];
    for (const q of due) { q.t -= dt; if (q.t > 1e-6) this.timers.push(q); else q.fn(); }
    this.co!.update(dt);
    this.updateBooms(dt);
  }

  // ———— Play_ThunderA ————
  private *loopA(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const P = W.player;
      const list = W.enemies.list.filter((e) => e.alive)
        .map((e) => ({ e, d: ((Math.abs(e.x - P.x) + Math.abs(e.y - P.y)) / U) * prio(e.type.uid) }))
        .sort((a, b) => a.d - b.d);
      if (!list.length) { yield 0.1; continue; }
      const judg = this.hasProp(418);
      const n = judg ? 1 : this.num;
      let far = false;
      for (let i = 0; i < n; i++) {
        const t = list[i];
        if (!t) break;
        if (t.d > RANGE) { far = true; break; }
        if (this.hasCombo(52)) this.astrape(P.x + (Math.random() * 6 - 3) * U, P.y + (Math.random() * 10 - 5) * U);
        else if (judg) this.judgment(t.e.x, t.e.y);
        else if (this.hasProp(416)) this.clap(t.e.x, t.e.y, 1 + ((Math.random() * 2) | 0));
        else this.strike(t.e.x, t.e.y);
      }
      if (far) { yield 0.1; continue; }
      yield this.pSpeed * this.fifth();
    }
  }

  // ———— Play_ThunderC (417): первая пауза — поле 0xC08 по библии (это UnitApply_ThunderNum), берём PSpeed как у ThunderA ————
  // Слияние 1: та же корутина, BulletID 21, ThunderDSpeed = 0.035 с
  private *loopC(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const n = this.num;
      const wrath = this.hasCombo(1);
      if (this.ult(1)) {
        // Штормбрингер: ⌈Num·0.2⌉ шагов, в каждом сразу 6 молний ID 21, шаг ThunderDSpeed 0.15 с
        const steps = n * 0.2;
        for (let y = 0; y < steps; y++) {
          const P = W.player;
          for (let j = 0; j < 6; j++) this.wrath(P.x + (Math.random() * 7.6 - 3.8) * U, P.y + (Math.random() * 11.6 - 5.8) * U);
          yield 0.15;
        }
        yield this.pSpeed * this.fifth();
        continue;
      }
      for (let i = 0; i < n; i++) {
        const P = W.player;
        if (wrath) this.wrath(P.x + (Math.random() * 7.6 - 3.8) * U, P.y + (Math.random() * 11.6 - 5.8) * U);
        else this.blast(P.x + (Math.random() * 6.6 - 3.3) * U, P.y + (Math.random() * 10 - 5) * U);
        yield wrath ? 0.035 : 0.1;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  // ———— Play_Thunder_Com02 (слияние 13): все Num ударов сразу вокруг одной точки, i-й — с задержкой (ThunderF_Animation) ————
  private *loopCom02(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const P = W.player, a = Math.random() * 2 * Math.PI;
      const cx = P.x + Math.cos(a) * (1 + Math.random() * 3) * U, cy = P.y + Math.sin(a) * (1 + Math.random() * 4) * U;
      const n = this.num;
      for (let i = 0; i < n; i++) this.orbital(cx, cy, i);
      yield this.pSpeed * this.fifth();
    }
  }

  // ———— Play_Thunder_Com03 (слияние 17): 5 волн, в волне x — Num·(1 + 0.3x) ударов на дистанции (0.88x + 1.2), между волнами ThunderDSpeed 0.2 с ————
  private *loopCom03(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      // ульта 17 (Дес Шторм): 8 волн, +20 % за волну, дистанция 0.65x + 1.2, шаг 0.15 с
      const u = this.ult(17), waves = u ? 8 : 5, grow = u ? 0.2 : 0.3, step = u ? 0.65 : 0.88;
      for (let x = 0; x < waves; x++) {
        const P = W.player, d = step * x + 1.2, tgt = this.num * (grow * x + 1);
        let k = 0;
        do {
          const a = Math.random() * 2 * Math.PI;
          this.bolts82(P.x + Math.cos(a) * (0.75 + Math.random() * 0.5) * d * U, P.y + Math.sin(a) * (0.9 + Math.random() * 0.5) * d * U);
          k++;
        } while (k < tgt);
        yield u ? 0.15 : 0.2;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  // ———— взрывы ————
  /** ID 7: квадрат 1.5·s, s = 0.35·Area + 0.35; урон 0.06 с */
  private strike(x: number, y: number) {
    const s = 0.35 * this.area() + 0.35;
    this.addBoom(x, y, [[unityWait(0.06), 1.5 * s / 2 * U, this.dmg]]);
    this.bolt(x, y, 'A');
    this.ring(x, y, EX7, 0.06, s * PX);
  }

  /** ID 38 (Гром): квадрат 0.9 × 0.88·Area; Spec01 > 0 — через 4 тика следующий удар рядом (±0.6 ед.) */
  private clap(x: number, y: number, spec: number) {
    const s = 0.88 * this.area();
    this.addBoom(x, y, [[unityWait(0.06), 0.9 * s / 2 * U, this.dmg]]);
    this.bolt(x, y, 'B');
    W.fx.anim(x, y, EX38, 0.06, 0.06, s * PX);
    if (spec > 0) {
      const nx = x + (Math.random() * 1.2 - 0.6) * U, ny = y + (Math.random() * 1.2 - 0.6) * U;
      this.later(4 * TICK, () => this.clap(nx, ny, spec - 1));
    }
  }

  /** ID 41 (Грозовой взрыв): квадрат 2.25 × (0.45·Area + 0.75), окно 0.03 с, затем 7 кадров по 0.05 с */
  private blast(x: number, y: number) {
    const s = 0.45 * this.area() + 0.75;
    this.addBoom(x, y, [[TICK, 2.25 * s / 2 * U, this.dmg]]);
    this.bolt(x, y, 'C');
    // кадры Explosion7_01..08 (Explosion41_Animation берёт SpriteList_ExplosionNN[7]): 0.03 + 7×0.05 с, 1-й кадр белый, дальше (0, 1, 0.9)
    this.ring(x, y, EX7, 0.05, s * PX, 0.03, (img, n) => { if (n >= 1) img.setTint(0x00ffe6); else img.clearTint(); });
  }

  /**
   * ID 58 (Суд), ExplosionAttack case 0x3a (asm 0x11956d4): пара (0.4, 0.1)·(Area − 1) + 1 пишется в
   * ApplyExplosionArea_Plus = k и ApplyExplosionExpand = e. Спрайт ObjExplosionSprite: масштаб 1.25·e; на нём же
   * BoxCollider 1.65·k (локально) → в мире 1.65·k·1.25·e. Полный урон 0.03 с, затем коллайдер ×2 и урон ×0.5 ещё 0.03 с.
   */
  private judgment(x: number, y: number) {
    const area = this.area(Math.max(0, this.num * 20));
    const k = 0.4 * (area - 1) + 1, e = 0.1 * (area - 1) + 1, s = 1.25 * e;
    const half = 1.65 * k * s / 2 * U;
    this.addBoom(x, y, [[TICK, half, this.dmg], [2 * TICK, half * 2, this.dmg * 0.5]]);
    this.bolt(x, y, 'D');
    // Explosion58_AnimationA: цвет (1, 1, 0.85), сетка 0.03 с с пустыми кадрами
    const sc = s * PX;
    W.fx.anim(x, y, EX58_FR, 0.03, 0.03, sc, sc, {
      hook: (img, t) => {
        const n = Math.min(EX58_SEQ.length - 1, t < TICK ? 0 : 1 + Math.floor((t - TICK) / TICK));
        img.setTint(0xffffd9).setAlpha(EX58_SEQ[n] < 0 ? 0 : 1);
      },
    });
  }

  /** ID 21 (Гнев небес): Explosion_Animation — квадрат 2.05 × (0.5 + 0.9·Area), урон 0.06 с; кадры Explosion21 0.06 + 0.04 с, цвет (1, 1, 0.87) */
  private wrath(x: number, y: number) {
    const s = 0.5 + 0.9 * this.area();
    this.addBoom(x, y, [[unityWait(0.06), 2.05 * s / 2 * U, this.dmgU]]);
    this.bolt(x, y, 'E');
    this.ring(x, y, EX21, 0.04, s * PX, 0.06, (img, n) => { if (n >= 1) img.setTint(0xffffde); else img.clearTint(); });
  }

  /** ID 79 (Орбитальная): ждёт 0.02·i + 0.03 с; масштаб (0.6 − 0.02·i) + 0.2·Area; коллайдер растёт 2 → 4 за 7 кадров по 0.05 с (каждый враг — 1 раз) */
  private orbital(cx: number, cy: number, i: number) {
    // Bullet_Create 0x4f (C_Battle_AllyUnit.c, case 0x4f): радиусы по x и по y — два отдельных Random(1, 4.8), наводки на врагов нет
    const b = Math.random() * 2 * Math.PI;
    const x = cx + Math.cos(b) * (1 + Math.random() * 3.8) * U, y = cy + Math.sin(b) * (1 + Math.random() * 3.8) * U;
    this.later(unityWait(0.02 * i + 0.03), () => {
      const s = 0.6 - 0.02 * i + 0.2 * this.area(), d = this.dmg;
      this.addBoom(x, y, C79.map((c, k): [number, number, number] => [unityWait(0.05) * (k + 1), c * s / 2 * U, d]));
      this.bolt(x, y, 'F');
      W.fx.anim(x, y, EX79, 0.05, 0.05, s * PX);
    });
  }

  /** ID 82 (Взрыв молний): квадрат 1.2 × 0.75·Area, урон 0.05 с; разряд ThunderG0–2, кадры Explosion82 по 0.05 с */
  private bolts82(x: number, y: number) {
    const s = 0.75 * this.area();
    this.addBoom(x, y, [[unityWait(0.05), 1.2 * s / 2 * U, this.dmgU]]);
    this.bolt(x, y, 'G');
    this.ring(x, y, EX82, 0.05, s * PX);
  }

  /** ID 106 (Астрапе): урон ×0.5, квадрат 2.5 × (0.3·Area + 0.35) на 5 кадров по 0.065 с;
   *  сразу же второй взрыв 106 (SpecialVar01 = 1): коллайдер 5.8 на ObjExplosionSprite — растёт вместе с кольцом (см. shock106), тот же урон, оглушение 0.2 с */
  private astrape(x: number, y: number) {
    const area = this.area(Math.max(0, this.num * 20));
    const s = 0.3 * area + 0.35, d = this.dmg * 0.5;
    this.addBoom(x, y, [[5 * unityWait(0.065), 2.5 * s / 2 * U, d]]);
    const st = this.shock106(x, y, area);
    // Explosion106_AnimationB (C_Battle_AllyExplosion.c:4779): List_Hit очищается и коллайдер включается в шаге 0, выключается в начале шага 17
    // (≈0.63 с); всё это время BoxCollider 5.8 × 5.8 стоит на растущем спрайте → бьёт всё внутри квадрата 5.8·scale, каждого врага один раз
    this.addBoom(x, y, st.slice(0, 17).map((q): [number, number, number] => [q.end, 5.8 * q.sc / 2 * U, d]), 0.2);
    this.bolt(x, y, 'H');
    // Explosion106_AnimationA: кадры по 0.065 с, масштаб +0.02 за кадр
    W.fx.anim(x, y, EX106, 0.065, 0.065, s * PX, s * PX, {
      hook: (img, _t, n) => { const k = (s + 0.02 * n) * PX; img.setScale(k, k); },
    });
  }

  /**
   * Explosion106_AnimationB (второй взрыв 106, SV01 = 1; decomp C_Battle_AllyExplosion.c:4779): растущее кольцо.
   * Масштаб спрайта сразу 0.6, затем каждый шаг += Expand (= 0.05·Area), Expand ×0.88 при шагах 0–11 (пауза 0.04 с, Explosion83_10),
   * далее ×0.8 при шагах 12–20 (пауза 0.03 с, Explosion83_11); альфа шага i = 1.8 − 0.09·i (кроп до 1; шаг 20 — 0).
   */
  private shock106(x: number, y: number, area: number): { end: number; sc: number }[] {
    const st: { end: number; sc: number; a: number; f: number }[] = [];
    let e = 0.05 * area, sc = 0.6, t = 0;
    for (let i = 0; i <= 20; i++) {
      sc += e; e *= i < 12 ? 0.88 : 0.8;
      t += unityWait(i < 12 ? 0.04 : 0.03);
      st.push({ end: t, sc, a: Math.max(0, Math.min(1, 1.8 - 0.09 * i)), f: i < 12 ? 0 : 1 });
    }
    W.fx.anim(x, y, [RING106[0], RING106[0]], 0.01, 0.01, st[0].sc * PX, st[0].sc * PX, {
      last: t - 0.01,
      hook: (img, tt) => {
        let i = st.findIndex((q) => tt < q.end - 1e-9); if (i < 0) i = st.length - 1;
        const q = st[i];
        img.setTexture(RING106[q.f]).setScale(q.sc * PX).setAlpha(q.a);
      },
    });
    return st;
  }

  /** кольцо Explosion7 (1-й кадр dt0, остальные dt), случайный поворот 0..360 (Euler z = Random.Range(0, 361)) */
  private ring(x: number, y: number, fr: string[], dt: number, sc: number, dt0 = dt, tint?: (img: Phaser.GameObjects.Image, n: number) => void) {
    const rot = Math.random() * 361 * DEG;
    W.fx.anim(x, y, fr, dt0, dt, sc, sc, { hook: (img, _t, n) => { img.setRotation(rot); tint?.(img, n); } });
  }

  /** разряд с неба: Sprite_Thunder pos (0, 7.2 ед.), scale (1.1, 1.4); альфа по тикам 0.03 с.
   *  A — ThunderA0, α 1 − 0.12·i (9 тиков); B (416) — ThunderB0..2 случайный, α 1 − 0.15·i (4 тика), затем 0.4 − 0.1·i (4 тика);
   *  C (417) — ThunderA0, 1-й тик белый α 1, затем (0, 1, 0.9) α 1 − 0.125·i, i = 1..7; D (418) — ThunderD0..5 по ThunderD_AnimationA */
  private bolt(x: number, y: number, kind: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H') {
    const by = y - 7.2 * U, sx = 1.1 * PX, sy = 1.4 * PX;
    const fx = W.fx;
    // слияния: E (21) — ThunderE0..4 по 0.05 с, наклон ±15°; F (79) — ThunderF0..4 по 0.08 с; H (106) — ThunderH0..6 по 0.07 с
    // E (21, Гнев небес) — ThunderE_Animation (C_Battle_AllyExplosion.c:23616): E0 белая 0.05 с; с шансом 1/2 пустой кадр 0.03 с;
    // затем E1..E4 по 0.05 с цветом (1, 1, 0.87), E4 ещё 3 шага по 0.05 с с альфой 0.6 / 0.4 / 0.2. Transform_ThunderField (поворот −15..+15°)
    // — родитель разряда, стоит в центре взрыва: разряд (0, 7.2) поворачивается вокруг точки удара, а не вокруг своего центра.
    if (kind === 'E') {
      const th = (Math.random() * 31 - 15) * DEG, r = -th;        // Unity z против часовой; Phaser — по часовой
      const bx = x + Math.sin(r) * 7.2 * U, byy = y - Math.cos(r) * 7.2 * U;
      type Step = { tex: number; a: number; tint: boolean; w: number };
      const stp: Step[] = [{ tex: 0, a: 1, tint: false, w: 0.05 }];
      if (Math.random() < 0.5) stp.push({ tex: -1, a: 1, tint: false, w: 0.03 });
      stp.push({ tex: 1, a: 1, tint: true, w: 0.05 }, { tex: 2, a: 1, tint: true, w: 0.05 }, { tex: 3, a: 1, tint: true, w: 0.05 },
        { tex: 4, a: 1, tint: true, w: 0.05 }, { tex: 4, a: 0.6, tint: true, w: 0.05 }, { tex: 4, a: 0.4, tint: true, w: 0.05 }, { tex: 4, a: 0.2, tint: true, w: 0.05 });
      const ends: number[] = []; let tt0 = 0; for (const q of stp) { tt0 += unityWait(q.w); ends.push(tt0); }
      fx.anim(bx, byy, [E_BOLT[0], E_BOLT[0]], 0.01, 0.01, sx, sy, {
        last: tt0 - 0.01,
        hook: (img, tt) => {
          let i = ends.findIndex((e) => tt < e - 1e-9); if (i < 0) i = ends.length - 1;
          const q = stp[i];
          img.setRotation(r).setAlpha(q.tex < 0 ? 0 : q.a);
          if (q.tex >= 0) img.setTexture(E_BOLT[q.tex]);
          if (q.tint) img.setTint(0xffffde); else img.clearTint();
        },
      });
      return;
    }
    // слияния: F (79) — ThunderF0..4 по 0.08 с; H (106) — ThunderH0..6 по 0.07 с
    if (kind === 'F' || kind === 'H') {
      const keys = kind === 'F' ? F_BOLT : H_BOLT, dt = kind === 'F' ? 0.08 : 0.07;
      fx.anim(x, by, keys, dt, dt, sx, sy);
      return;
    }
    // G (82) — ThunderG0–2 случайный, гаснет как B
    if (kind === 'G') kind = 'B';
    if (kind === 'D') {
      // сетка 0.01 с не нужна: паузы кратны 0.01 — разворачиваем в таблицу кадров по времени
      const keys: string[] = [], T: number[] = [];
      let t = 0;
      for (const [f, w] of D_SEQ) { keys.push(f < 0 ? D_BOLT[0] : D_BOLT[f]); T.push(f < 0 ? -1 : t); t += unityWait(w); }
      const ends: number[] = []; t = 0; for (const [, w] of D_SEQ) { t += unityWait(w); ends.push(t); }
      fx.anim(x, by, keys, 0.06, 0.06, sx, sy, {
        last: 0.12,
        hook: (img, tt) => {
          let i = ends.findIndex((e) => tt < e - 1e-9); if (i < 0) i = ends.length - 1;
          img.setTexture(keys[i]).setAlpha(T[i] < 0 ? 0 : 1);
        },
      });
      return;
    }
    const tex = kind === 'B' ? (G_BOLT.length && this.hasCombo(17) ? G_BOLT : B_BOLT)[(Math.random() * 3) | 0] : A0;
    const n = kind === 'A' ? 9 : 8;
    fx.anim(x, by, [tex], n * TICK, n * TICK, sx, sy, {
      last: n * TICK,
      hook: (img, t) => {
        const i = Math.min(n - 1, Math.floor(t / TICK + 1e-6));
        let a: number;
        if (kind === 'A') a = 1 - 0.12 * i;
        else if (kind === 'B') a = i < 4 ? 1 - 0.15 * i : 0.4 - 0.1 * (i - 4);
        else a = i === 0 ? 1 : 1 - 0.125 * i;
        img.setAlpha(a);
        if (kind === 'C' && i > 0) img.setTint(0x00ffe6); else img.clearTint();
      },
    });
  }

  private addBoom(x: number, y: number, win: [number, number, number][], stun = 0) {
    const b: Boom = { x, y, t: 0, hits: new Set(), win, i: 0, stun };
    this.booms.push(b);
    this.tickBoom(b);
  }

  private tickBoom(b: Boom) {
    while (b.i < b.win.length && b.t >= b.win[b.i][0] - 1e-6) b.i++;
    if (b.i >= b.win.length) return false;
    const [, half, dmg] = b.win[b.i];
    boxDamage(b.x, b.y, 0, half, half, dmg, this.def.id, b.hits, b.stun);
    return true;
  }

  private updateBooms(dt: number) {
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.t += dt;
      if (!this.tickBoom(b)) { this.booms[i] = this.booms[this.booms.length - 1]; this.booms.pop(); }
    }
  }

  private timers: { t: number; fn: () => void }[] = [];
  private later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
}

export const THUNDER = defFromData(SPELL_BY_ID[7], (def) => new Thunder(def, SPELL_BY_ID[7]));
