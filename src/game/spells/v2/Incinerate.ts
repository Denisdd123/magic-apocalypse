import Phaser from 'phaser';
import { SPELL_BY_ID } from '../../../data/spells_data';
import { DEPTH, unityWait } from '../../../config';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, OrigBullets, PX, U, type OBullet, TICK } from './_orig';

const DEG = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** ASpeed: пауза между облачками потока */
const ASPEED = 0.07;
/** AccuracyAim 80 · 0.2 = ±16° */
const AIM = 16;

// ——— кадры оригинала (холсты Unity: Incinerate1 300×280, Explosion50 380×380; PPU 100 → масштаб = localScale × PX) ———
const seq = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `${pre}_${String(i + 1).padStart(2, '0')}`);
const CLOUD = seq('Incinerate1', 10), EX50 = seq('Explosion50', 14);
/** 19 Инферно: BulletAttack 84 (C_Battle_AllyBullet.c:21156) — SpriteList[26] = Incinerate26_01..10 (холст 380×352);
 *  55 Адское пламя: взрыв 109 (Explosion109_Animation, C_Battle_AllyExplosion.c:5018) — SpriteList_Explosion[29] = Explosion29_01..10 (300²) */
const INF = seq('Incinerate26', 10), EX29 = seq('Explosion29', 10);
/** список загрузки (GameScene.preload): [ключ, путь от public] */
export const INCINERATE_LOAD: [string, string][] = [...CLOUD, ...EX50, ...INF, ...EX29].map((k): [string, string] => [k, `vfx/incinerate/orig/${k}.webp`]);

/** вид облачка: стартовый цвет и сдвиг цвета за тик, множители урона/размера, масштаб (sx, sy) = S·k + plus */
interface Kind { c: [number, number, number]; d: [number, number, number]; pw: number; sz: number; kx: number; ky: number; px: number; py: number; cy: number;
  /** коллайдер по x (доля scale.x; у 15 — 1.0), альфа: a0 + da·t (Incinerate_Moving: 0.9 − 0.045·t; Incinerate84_Moving: 1 − 0.09·t) */
  cx?: number; a0?: number; da?: number }
const BASE: Kind = { c: [1, 1, 0.5], d: [0.01, 0.1, 0.05], pw: 1, sz: 1, kx: 0.75, ky: 0.75, px: 0.2, py: 0.2, cy: 0.8 };
/** 488 Пламенный удар: ступени по номеру облачка в касте */
const STEPS: [number, number, number, [number, number, number], [number, number, number]][] = [
  [30, 4, 1.5, [0.3, 0.7, 1.0], [0.03, 0.07, 0.01]],
  [24, 3.25, 1.375, [0.475, 0.775, 0.875], [0.025, 0.0775, 0.02]],
  [17, 2.5, 1.25, [0.65, 0.85, 0.75], [0.02, 0.085, 0.03]],
  [9, 1.75, 1.125, [0.825, 0.925, 0.625], [0.015, 0.0925, 0.04]],
];
/** 19 Инферно, BulletAttack 84 (C_Battle_AllyBullet.c:21156; константы цвета прочитаны из libil2cpp 0x6369d0…0x637f88):
 *  [SV01 ≥, урон ×, BulletSize ×, сдвиг ·BulletSpeed, цвет (R, G, B), убыль за тик (dR, dG, dB)]; SV01 = Apply_IncinerateNum (1, 2, …) */
const INFERNO: [number, number, number, number, [number, number, number], [number, number, number]][] = [
  [24, 30, 2, 0.04, [0.985, 1, 1], [0.0985, 0.01, 0.01]],
  [17, 22, 1.7, 0.03, [0.35, 0.85, 1], [0.0035, 0.0085, 0.01]],
  [12, 16, 1.5, 0.02, [0.3, 0.7, 1], [0.03, 0.07, 0.01]],
  [8, 12, 1.3, 0.01, [0.475, 0.775, 0.875], [0.025, 0.0775, 0.02]],
  [5, 9, 1.2, 0, [0.65, 0.85, 0.75], [0.02, 0.085, 0.03]],
  [2, 7, 1.1, 0, [0.825, 0.925, 0.625], [0.015, 0.0925, 0.04]],
  [0, 6, 1, 0, [1, 1, 0.5], [0.01, 0.1, 0.05]],
];
/** 55: Explosion109_Animation — цвет кадров 01..10 (кадр 10 — 0.03 с, затем пусто); цикл SV01 = 2 раза */
const EX29_COL = [[1, 1, 0.6], [1, 0.9, 0.45], [1, 0.8, 0.3], [1, 0.7, 0.2], [1, 0.6, 0.15], [1, 0.5, 0.1], [1, 0.4, 0.05], [1, 0.3, 0], [1, 0.2, 0], [1, 0.1, 0]];
/** 55 ульта: Explosion129_Animation (C_Battle_AllyExplosion.c:7122) — те же Explosion29_01..10 (все 10 кадров), свои цвета
 *  (кадр 10 держит цвет кадра 09), Delay_ExplosionAni 0.03 (ID 0x81) — все кадры по 0.03 с */
const EX29_COL129 = [[1, 0.95, 0.75], [1, 0.8875, 0.6975], [1, 0.7, 0.54], [1, 0.575, 0.435], [1, 0.45, 0.33], [1, 0.325, 0.225], [1, 0.075, 0.12], [1, 0, 0.015], [1, 0, 0], [1, 0, 0]];
const EX29_T129 = Array.from({ length: 11 }, (_, i) => i * 0.03);
/** моменты смены кадров 01..10 и конец цикла: 0.03, 0.03, далее Delay_ExplosionAni 0.035, кадр 10 — 0.03 */
const EX29_T = [0.03, 0.03, 0.035, 0.035, 0.035, 0.035, 0.035, 0.035, 0.035, 0.03]
  .reduce((t, w) => [...t, t[t.length - 1] + unityWait(w)], [0]);   // каждая пауза — WaitForSeconds, до целого кадра

const rgb = (c: number[]) => {
  const k = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (k(c[0]) << 16) | (k(c[1]) << 8) | k(c[2]);
};

/**
 * #15 Испепеление — 1:1 по коду оригинала (docs/orig/spells/incinerate.md, карточка tasks/incinerate.md):
 * Play_Incinerate: wait(PSpeed 4 с) ПЕРЕД залпом; затем FireNum облачков через 0.07 с, каждое рождается у мага
 * и летит по направлению ДВИЖЕНИЯ мага в момент рождения ±16° (маг движется — поток гнётся).
 * Облачко (ID 15): 6.82 ед/с (387 px/с), scale Size·0.75 + 0.2, ×1.115 за тик 0.03; коллайдер (1.0 × 0.8) × scale;
 * кадры 01..06 по 0.05 с, на 07 скорость ×0.5 и рост ×1.01, на 09 коллайдер выкл.; жизнь 0.42 с; пробой 999, каждого врага раз.
 * Свойства: 488 Пламенный удар (ступени по номеру облачка в касте: ×1.75 с 10-го … ×4 голубое с 31-го),
 * 489 Пироман (на КАЖДОЕ облачко 2 языка-взрыва 72 px после кадров 4 и 7), 490 Пламя Цербера (3 облачка за тик: 0, ±40°, розовые).
 * Слияния (числа карточки; полностью — партия 6): 11 Огненное дыхание (5 потоков по 72°), 19 Инферно (ступени ×6…×30),
 * 55 Адское пламя (цикл углов, 2 взрыва на облачко).
 */
class Incinerate extends DataSpell {
  private co: Co | null = null;
  /** 55: ApplyFireNum корутины Com03 (0..5) */
  private fireNum = 0;
  /** ульта 55: Play_Ultimate55 (вторая корутина) и земля (0.3, 0.05, 0, α 0.35), не гаснет */
  private co55: Co | null = null;
  private g55: Phaser.GameObjects.Rectangle | null = null;
  private fire55 = 0;
  private clouds = new OrigBullets();
  private booms: { x: number; y: number; t: number; at: number; until: number; half: number; hy: number; dmg: number; hits: Set<number> }[] = [];

  private get size(): number { return this.sizeFactor(); }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 4) * this.cdGlobal); }
  /** BSpeed = 62·(Range+100)·0.01·0.1; шаг за тик 0.03 — BSpeed·0.033 */
  private get rangeK(): number { return (this.pctOf('range') + 100) / 100; }
  /** BulletAniDeley = (Range·0.01 + 1)·0.05 */
  private get aniDelay(): number { return this.rangeK * 0.05; }

  onChange() {
    super.onChange();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    this.clouds.destroy();
    this.booms = []; this.co = null; this.co55 = null;
    this.g55?.destroy(); this.g55 = null;
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    const u55 = this.hasCombo(55) && this.ult(55);
    if (u55) {
      if (!this.co55) this.co55 = new Co(this.ult55());
      this.co55.update(dt);
      if (!this.g55) this.g55 = W.scene.add.rectangle(0, 0, 14.4 * U, 25.6 * U, 0x4d0d00).setDepth(DEPTH.zone).setAlpha(0.35);
      this.g55.setPosition(W.player.x, W.player.y);
    } else if (this.co55) { this.co55 = null; this.g55?.destroy(); this.g55 = null; }
    this.clouds.update(dt);
    this.updateBooms(dt);
  }

  // ———— Play_Incinerate ————
  private *loop(): Generator<number, void, unknown> {
    for (;;) {
      yield this.pSpeed * this.fifth();
      const n = this.count;
      if (this.hasCombo(19) && this.ult(19)) {
        // ульта 19 (Play_Incinerate_Com02 при Contains(19), decomp C_Battle_AllyUnit.c, asm 0x1074de8..0x1074fac):
        // ApplyFireNum 0..7 → (AimPlus, PowerVar01) из пар 0x736ed0…; на 7 — сброс без записи (повтор −26/0.6); счётчик живёт всю игру.
        // SV01 = x / FireNum (x = 0, 1, …), пауза 0.05 с после каждого чётного x (облачка парами).
        const cyc: [number, number][] = [[0, 1.2], [12, 1], [-12, 1], [22, 0.8], [-22, 0.8], [26, 0.6], [-26, 0.6]];
        for (let x = 0; x < n; x++) {
          const k = this.fireNum19; this.fireNum19 = (k + 1) % 8;
          if (k < 7) this.last19 = cyc[k];
          this.cloud116(this.moveAng() + this.last19[0] * DEG, x / n, this.last19[1]);
          if (x % 2 === 0 && x < n - 1) yield 0.05;
        }
        continue;
      }
      if (this.hasCombo(19)) {
        const cyc = [0, 8, -8, 16, -16];
        for (let i = 0; i < n; i++) { this.cloud(this.moveAng() + cyc[i % 5] * DEG, i, 1); if (i < n - 1) yield 0.06; }
        continue;
      }
      if (this.hasCombo(55) && this.ult(55)) { continue; }   // ульта 55: Com03 молчит — «применяется постоянно» ведёт Play_Ultimate55 (ДОПУЩЕНИЕ, см. HOLES.md)
      if (this.hasCombo(55)) {
        // Play_Incinerate_Com03 (C_Battle_AllyUnit.c:14018; asm 0x107521c..0x10753b4: w28 — цикл из ДВУХ Bullet_Create за шаг):
        // ApplyFireNum 0..5 → (AimPlus, SV01) из пар 0x736ed0…0x737068; на 5 — сброс без записи (повтор −28/0.8). Счётчик живёт всю игру.
        // Apply_IncinerateNum = номер шага (z = 9.9 + num·0.0001 → новые облачка ПОД старыми)
        const cyc: [number, number][] = [[0, 1.2], [14, 1], [-14, 1], [28, 0.8], [-28, 0.8], [-28, 0.8]];
        for (let i = 0; i < n; i++) {
          // ульта 55: Com03 работает дальше, но BulletID 129 (StartInformation_B перезапускает Com03 и Play_Ultimate55 — levelup.md §7b)
          for (let k = 0; k < 2; k++) { const [a, p] = cyc[this.fireNum]; this.fireNum = (this.fireNum + 1) % 6; this.cloud(this.moveAng() + a * DEG, i, p, this.ult(55)); }
          if (i < n - 1) yield ASPEED;
        }
        continue;
      }
      for (let i = 0; i < n; i++) {
        const a = this.moveAng();
        if (this.hasCombo(11)) for (let k = 0; k < 5; k++) this.cloud(a + k * 72 * DEG, i, 1);
        else if (this.hasProp(490)) for (const k of [0, 40, -40]) this.cloud(a + k * DEG, i, 1);
        else this.cloud(a, i, 1);
        if (i < n - 1) yield ASPEED;
      }
    }
  }

  /** Play_Ultimate55 (@0x118b094): бесконечно по 2 языка за такт (пары (0°, 1.2), (±15°, 1), (±30°, 0.8), 6-й шаг — повтор), направление — бег; пауза ASpeed */
  private *ult55(): Generator<number, void, unknown> {
    const cyc: [number, number][] = [[0, 1.2], [15, 1], [-15, 1], [30, 0.8], [-30, 0.8], [-30, 0.8]];
    let x = 0, num = 0;
    for (;;) {
      if (x >= this.count) { num = 0; x = 0; }
      num++;
      for (let k = 0; k < 2; k++) { const [a, p] = cyc[this.fire55]; this.fire55 = (this.fire55 + 1) % 6; this.cloud(this.moveAng() + a * DEG, num - 1, p, true); }
      yield ASPEED;
      x++;
    }
  }

  /** урон ульты 55 (StartInformation_B): BaseDamage × (100 + (FireNum/BaseFireNum − 1)·100 + (1 − PSpeed/BasePSpeed)·100)·0.01 × Attack × 36
   *  (clamp по MTimeD не учитываем; % всей магии оригинал сюда не добавляет) */
  private get dmg55(): number {
    const b = this.data.base, n0 = b.count ?? 1, p0 = b.cd ?? 4;
    const F = Math.max(0, 1 + (this.count / n0 - 1) + (1 - this.pSpeed / p0));
    return W.stats.spellDamage((b.dmgPct ?? 100) * F * 36, 1 + W.stats.comboDmg, true);
  }

  private fireNum19 = 0;
  private last19: [number, number] = [0, 1.2];
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  /**
   * Облачко 116 — ульта 19 «Инквизитор» (BulletAttack case 0x74, C_Battle_AllyBullet.c:22667; Incinerate116_Animation/_Moving :10880/:11097).
   * IncinerateDamage ×3.3 (§7b). Ступень по SV01 = доля каста: ≥ 0.6 — урон ×30, BulletSize ×2, сдвиг BS·0.04, цвет (0.985, 1, 1);
   * ≥ 0.4 — ×20, ×1.5, BS·0.03, (0.35, 0.85, 1); иначе ×10, ×1, BS·0.01, (0.475, 0.775, 0.875). Ступень ×15 (×1.25) в оригинале
   * проверяет SpecialVar03, а его Bullet_Create передаёт 0 — она недостижима (как в оригинале).
   * Затем pos += right·(BulletSize·0.165 + 0.2); scale ((0.15·BS + 1.85)·P, (0.145·BS + 0.65)·P), P = PowerVar01 цикла; коллайдер (1, 1.25);
   * разброс AccuracyAim = TestAim + 90 → ±18°. Moving: старт BS·0.015, каждый тик 0.03 с — BS·0.06, scale ×SizeUpRatio (1.15, −0.005 за тик, ≥ 1),
   * цвет − d·t, альфа 1 − 0.055·t. Кадры Incinerate26_01 (0.03 с), 02 (0.05), 03..10 по BulletAniDeley; на 07 скорость ×0.75, на 09 коллайдер выкл.
   */
  private cloud116(dir: number, frac: number, power: number) {
    const P = W.player, S = this.size, bs = 6.2 * this.rangeK, ani = this.aniDelay;
    const st = frac >= 0.6 ? INFERNO[0] : frac >= 0.4 ? INFERNO[1] : INFERNO[3];
    const mul = frac >= 0.6 ? 30 : frac >= 0.4 ? 20 : 10, B = S * (frac >= 0.6 ? 2 : frac >= 0.4 ? 1.5 : 1), shift = frac >= 0.6 ? 0.04 : frac >= 0.4 ? 0.03 : 0.01;
    const ang = dir + rnd(-18, 18) * DEG, c = Math.cos(ang), s = Math.sin(ang);
    const fwd = (bs * shift + B * 0.165 + 0.2 + bs * (0.015 + 0.06)) * U;
    const sx0 = (0.15 * B + 1.85) * power, sy0 = (0.145 * B + 0.65) * power;
    const col = st[4], dc = st[5];
    const t1 = unityWait(0.03), t2 = t1 + unityWait(0.05), aw = unityWait(ani);
    const life = t2 + 8 * aw;
    this.clouds.fire({
      x: P.x + c * fwd, y: P.y + s * fwd, ang, sp: 0, life,
      tex: INF[0], scaleX: sx0, scaleY: sy0, tint: rgb(col), normal: true,
      hl: 0.5 * sx0 * U, hw: 0.625 * sy0 * U, pierce: 999, dmg: this.dmg * 3.3 * mul, src: this.def.id,
      data: { acc: 0, n: 0, sx: sx0, sy: sy0, up: 1.15, v: bs * 0.06 * U, slow: false },
      step: (b) => {
        const d = b.data;
        while (d.acc + TICK <= b.t) {
          d.acc += TICK;
          d.sx *= d.up; d.sy *= d.up;
          const t = d.n; d.n++;
          d.up = Math.min(2, Math.max(1, d.up - 0.005));
          b.x += Math.cos(b.ang) * d.v; b.y += Math.sin(b.ang) * d.v;
          b.img.setTint(rgb([col[0] - dc[0] * t, col[1] - dc[1] * t, col[2] - dc[2] * t])).setAlpha(Math.max(0, 1 - 0.055 * t));
        }
        if (!d.slow && b.t >= t2 + 4 * aw) { d.slow = true; d.v *= 0.75; }
        const f = b.t < t1 ? 0 : b.t < t2 ? 1 : Math.min(9, 2 + Math.floor((b.t - t2) / aw));
        b.hl = f >= 8 ? 0 : 0.5 * d.sx * U; b.hw = 0.625 * d.sy * U;
        b.img.setScale(PX * d.sx, PX * d.sy).setTexture(INF[f]);
      },
    });
  }

  /** направление движения мага (_moveVector, стоит — последнее) */
  private moveAng() { return Math.atan2(W.player.faceY, W.player.faceX); }

  /** Bullet_Create кейс 15 / 47 / 64 / 65 / 84 / 109 */
  private cloud(dir: number, i: number, power: number, u55 = false) {
    const P = W.player, S = this.size;
    let k: Kind = BASE, pw = power, sz = 1;
    const c11 = this.hasCombo(11), c19 = this.hasCombo(19), c55 = this.hasCombo(55);
    if (c11) k = { ...BASE, c: [1, 0.6, 0.1], d: [0.01, 0.06, 0.01], kx: 0.7, ky: 0.2, px: 0.25, py: 0.25, cy: 0.7 };
    else if (this.hasProp(490)) k = { ...BASE, c: [1, 0.6, 0.9], d: [0.01, 0.05, 0.09], kx: 0.75, ky: 0.5, px: 0, py: 0 };
    if (this.hasProp(488) && !c11 && !c19) {
      const st = STEPS.find((s) => i >= s[0]);
      if (st) { pw *= st[1]; sz = st[2]; k = { ...k, c: st[3], d: st[4] }; }
      if (!this.hasProp(490)) k = { ...k, px: 0.15, py: 0.15 };
    }
    // case 65 (Пламя Цербера / слияние 11): AccuracyAim = C_Battle_Manager.TestAim (static +0x250, пишется только в .cctor/Start = 0) → разброса нет
    // (C_Battle_AllyUnit.c:39802-39890; у case 15 — константа 80 → ±16°). Раньше облачка дёргались от случайных ±16°
    // case 84 / 109 (C_Battle_AllyUnit.c:40648, 41787): AccuracyAim = TestAim + 30 → ±6°
    const aim = c19 || c55 ? 30 * 0.2 : AIM;
    const ang = c11 || this.hasProp(490) ? dir : dir + rnd(-aim, aim) * DEG;
    const c = Math.cos(ang), s = Math.sin(ang);
    const bs = u55 ? 8.5 : 6.2 * this.rangeK;       // UnitApply_BulletSpeed (ед. за «шаг»); ульта 55: IncinerateBSpeed = 8.5
    // Incinerate_Moving: на старте pos += right·BS·0.01 и сразу первый шаг BS·0.033 (до первого Wait 0.03) — раньше этого шага не было,
    // облачко рождалось на 0.2 ед. позади (C_Battle_AllyBullet.c:12503: состояние 0 падает в общий шаг)
    let fwd = (S * 0.125 + (c11 ? 0.25 : 0)) * U + bs * (0.01 + 0.033) * U;
    let sx0 = (S * k.kx + k.px) * sz, sy0 = (S * k.ky + k.py) * sz, cx = 1, tex = CLOUD, a0 = 0.9, da = -0.045;
    if (c19) {
      // BulletAttack 84 (C_Battle_AllyBullet.c:21156–21363): ступень по SV01 = Apply_IncinerateNum (i + 1); BulletSize ×= ступень,
      // pos += right·BS·(0.04 / 0.03 / 0.02 / 0.01 / 0), затем pos += right·(BulletSize·0.15 + 0.2); scale (BS·0.6 + 0.35, BS·0.3 + 0.35),
      // коллайдер (1.25, 1.35); Incinerate84_Moving: старт BS·0.015 + шаг BS·0.033, альфа 1 − 0.09·t
      const st = INFERNO.find((q) => i + 1 >= q[0])!;
      pw *= st[1];
      const B = S * st[2];
      k = { ...BASE, c: st[4], d: st[5], cy: 1.35 };
      fwd = (bs * st[3] + B * 0.15 + 0.2 + bs * (0.015 + 0.033)) * U;
      sx0 = B * 0.6 + 0.35; sy0 = B * 0.3 + 0.35; cx = 1.25; tex = INF; a0 = 1; da = -0.09;
    } else if (c55) {
      // BulletAttack 109 (C_Battle_AllyBullet.c:22345–22436): спрайты Incinerate1, цвет (1, 0.9, 0.3) − (0.003, 0.1, 0.1)·t;
      // scale (SV01·(BS·0.2 + 1.85), SV01·(BS·0.2 + 0.65)), SV01 = PowerVar01 цикла Com03 (1.2 / 1 / 0.8 — только размер, урон не меняет:
      // asm 0x1075374..0x10753ac, s4 → param_5 → SV01); коллайдер (1, 1.25); pos += right·0.465·((BS − 1)·0.2 + 1)
      pw = 1;
      k = { ...BASE, c: [1, 0.9, 0.3], d: [0.003, 0.1, 0.1], cy: 1.25 };
      sx0 = power * (S * 0.2 + 1.85); sy0 = power * (S * 0.2 + 0.65);
      if (u55) {
        // BulletAttack 129 (C_Battle_AllyBullet.c:23437): те же Incinerate1, scale SV01·(BS·0.225 + 1.85 / 0.65), рост 1.12, цвет (1, 0.95, 0.75) − (0, 0.125, 0.105)·t
        k = { ...BASE, c: [1, 0.95, 0.75], d: [0, 0.125, 0.105], cy: 1.25 };
        sx0 = power * (S * 0.225 + 1.85); sy0 = power * (S * 0.225 + 0.65);
      }
      fwd = (0.465 * ((S - 1) * 0.2 + 1) + bs * (0.01 + 0.033)) * U;
    }
    k = { ...k, cx, a0, da };
    const ani = this.aniDelay, step = bs * 0.033 * U;
    const life = 6 * ani + 4 * TICK;
    const dmg = (u55 ? this.dmg55 : this.dmg) * pw;
    const pyro = this.hasProp(489) && !c11 && !c19 && !c55;
    const mv = u55 ? 0.5 : 1;
    const ob = this.clouds.fire({
      // 55: Play_Incinerate_Com03 передаёт в Bullet_Create (маг + _moveVector) (C_Battle_AllyUnit.c:14120, как у Когтей 544): старт на единицу впереди мага по курсу (стоит — по последнему)
      // Тип Б (Денис 2026-12-20, ульта 55): огонь начинался ~1.9 ед. от мага («через два моба») — у ульты _moveVector берём ×0.5 (≈1.4 ед.), слияние 55 не трогаем
      x: P.x + (c55 ? W.player.faceX * U * mv : 0) + c * fwd, y: P.y + (c55 ? W.player.faceY * U * mv : 0) + s * fwd, ang, sp: 0, life,
      tex: tex[0], scaleX: sx0, scaleY: sy0, tint: u55 ? rgb(k.c) : c55 ? rgb([1, 0.95, 0.5]) : rgb(k.c), normal: true,
      hl: 0.5 * cx * sx0 * U, hw: (k.cy / 2) * sy0 * U, pierce: 999, dmg, src: this.def.id,
      data: { acc: 0, n: 0, sx: sx0, sy: sy0, up: u55 ? 1.12 : 1.115, v: step, booms: 0, u55 },
      step: (b) => this.move(b, k, ani, pyro, c55, tex),
    });
    // 55: Bullet_Create case 0x6d (C_Battle_AllyUnit.c:41787) — z = 9.9 + Apply_IncinerateNum·0.0001: облачко следующего шага рисуется ПОД предыдущими
    ob.img.setDepth(c55 ? DEPTH.projectile - (i + 1) * 1e-4 : DEPTH.projectile);
  }

  /** Incinerate_Moving + Incinerate_Animation: тик 0.03 */
  private move(b: OBullet, k: Kind, ani: number, pyro: boolean, c55: boolean, tex: string[]) {
    const d = b.data;
    while (d.acc + TICK <= b.t) {
      d.acc += TICK; d.n++;
      // после кадров 01..06 (6·ani) — кадр 07: скорость ×0.5, рост ×1.01; кадр 09 — коллайдер выкл.
      if (d.acc >= 6 * ani && d.up !== 1.01) { d.up = 1.01; d.v *= 0.5; }
      if (d.acc >= 6 * ani + 0.06) b.hl = 0;
      d.sx *= d.up; d.sy *= d.up;
      b.x += Math.cos(b.ang) * d.v; b.y += Math.sin(b.ang) * d.v;
      if (b.hl > 0) { b.hl = 0.5 * (k.cx ?? 1) * d.sx * U; b.hw = (k.cy / 2) * d.sy * U; }
      b.img.setScale(PX * d.sx, PX * d.sy);
      // цвет/альфа по EffectNum до приращения (0, 1, 2 …): первый тик — исходный цвет
      const t = d.n - 1;
      b.img.setTint(rgb([k.c[0] - k.d[0] * t, k.c[1] - k.d[1] * t, k.c[2] - k.d[2] * t]));
      b.img.setAlpha(Math.max(0, (k.a0 ?? 0.9) + (k.da ?? -0.045) * t));
      // 489 Пироман: после кадра 4 и после кадра 7 — язык; 55: после кадра 5 и после кадра 9 — взрыв
      if (pyro && ((d.booms === 0 && d.acc >= 4 * ani) || (d.booms === 1 && d.acc >= 6 * ani + TICK))) {
        d.booms++;
        const r = rnd(-0.2, 2.85);
        this.boom(b.x + (rnd(-1.5, 1.5) + Math.cos(b.ang) * r) * U, b.y + (rnd(-1.5, 1.5) + Math.sin(b.ang) * r) * U,
          (1.7 * 0.75 * this.size / 2) * U, b.dmg, 0.09, 0.84, 1.275 * 1.25 * this.size);
      }
      if (c55 && ((d.booms === 0 && d.acc >= 5 * ani) || (d.booms === 1 && d.acc >= 6 * ani + 0.09))) {
        const first = d.booms === 0; d.booms++;
        // Incinerate109_Animation кейсы 5/9: две РАЗНЫЕ случайные длины по x и y (Random 1..2 / 1.2..2.2), затем + right·1.58 / 2.92;
        // ExplosionAttack(Area 1, SV01 = 2 у первого, 3 у второго: 0x40000000 / 0x40400000)
        const lo = first ? 1 : 1.2, rx = rnd(lo, lo + 1), ry = rnd(lo, lo + 1), a = Math.random() * Math.PI * 2, f = first ? 1.58 : 2.92;
        const x = b.x + (Math.cos(a) * rx + Math.cos(b.ang) * f) * U, y = b.y + (Math.sin(a) * ry + Math.sin(b.ang) * f) * U;
        // ульта 55 (ID 0x81): оба вызова — SV01 = 2 (C_Battle_AllyBullet.c:11404, :11504); 3 у второго — только слияние 55
        this.boom109(x, y, b.dmg, first || d.u55 ? 2 : 3, d.u55);
      }
    }
    // Incinerate_Animation: 01..06 по BulletAniDeley, 07..10 по 0.03
    const f = b.t < 6 * ani ? Math.floor(b.t / ani) : 6 + Math.min(3, Math.floor((b.t - 6 * ani) / TICK));
    b.img.setTexture(tex[f]);
  }

  // ———— взрывы ————
  private boom(x: number, y: number, half: number, dmg: number, at: number, life: number, _px: number) {
    // язык пламени (Explosion64): Explosion50_01..14, паузы 0.03, 0.03, далее 0.06; BaseScale 0.75 (Area 1)
    if (life > 0) {
      W.fx.anim(x, y, EX50, 0.03, 0.06, 0.75 * PX, 0.75 * PX, {
        last: 0.03,
        hook: (img, t) => { img.setTexture(EX50[t < TICK ? 0 : t < 3 * TICK ? 1 : Math.min(13, 2 + Math.floor((t - 3 * TICK) / (2 * TICK)))]); },
      });
    }
    this.booms.push({ x, y, t: 0, at, until: at + 1e-3, half, hy: half, dmg, hits: new Set() });
  }

  /**
   * Взрыв 109 (55 Адское пламя): ExplosionAttack(Area 1, SV01 2) @C_Battle_AllyBullet.c:10545 → Explosion109_Animation (C_Battle_AllyExplosion.c:5018):
   * scale = Area·BaseScale (0.7, 0.8), кадры Explosion29_01..10 с цветом жёлтый → красный (EX29_COL), коллайдер 3.5 × 3.5 включён на кадрах 04–05
   * (список попаданий чистится при включении), цикл повторяется SV01 = 2 раза.
   */
  private boom109(x: number, y: number, dmg: number, sv: number, u55 = false) {
    const T = u55 ? EX29_T129 : EX29_T, COL = u55 ? EX29_COL129 : EX29_COL, C = T[10];
    const frame = (t: number) => { const u = t % C; let n = 0; while (n < 9 && u >= T[n + 1]) n++; return n; };
    W.fx.anim(x, y, EX29, 0.03, u55 ? 0.03 : 0.035, 0.7 * PX, 0.8 * PX, {
      last: sv * C - 0.03 - 8 * (u55 ? 0.03 : 0.035),
      hook: (img, t) => {
        const n = frame(t), col = COL[n];
        // z взрыва 15.005 (кейсы 5/9) — дальше облачков (z 9.9): рисуется ПОД пламенем
        img.setTexture(EX29[n]).setTint(rgb(col)).setVisible(t < sv * C).setDepth(DEPTH.projectile - 0.5);
      },
    });
    for (let k = 0; k < sv; k++) this.booms.push({ x, y, t: 0, at: k * C + T[3], until: k * C + T[5], half: 3.5 * 0.7 / 2 * U, hy: 3.5 * 0.8 / 2 * U, dmg, hits: new Set() });
  }

  private updateBooms(dt: number) {
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      const was = b.t;
      b.t += dt;
      if (b.t >= b.at && was < b.until) boxDamage(b.x, b.y, 0, b.half, b.hy, b.dmg, this.def.id, b.hits);
      if (b.t >= b.until) {
        this.booms[i] = this.booms[this.booms.length - 1]; this.booms.pop();
      }
    }
  }
}

export const INCINERATE = defFromData(SPELL_BY_ID[15], (def) => new Incinerate(def, SPELL_BY_ID[15]));
