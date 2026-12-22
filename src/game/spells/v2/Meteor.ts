import Phaser from 'phaser';
import { DEPTH, unityWait } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, PX, TICK, U } from './_orig';

const DEG = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** мешок мест падения: 3 × 4 ячейки вокруг мага (ед., y вверх); в центре (y = 0) ячеек нет */
const CELL_X = [-2, 0, 2], CELL_Y = [4.5, 2, -2, -4.5];

// ——— кадры оригинала (холсты Unity, PPU 100: масштаб = localScale × PX на px холста) ———
const seq = (pre: string, n: number, w = 1) => Array.from({ length: n }, (_, i) => `${pre}${String(i + 1).padStart(w, '0')}`);
const EXP = seq('mt_Explosion9_', 10, 2);   // Explosion9_01..10 (11–15 пустые)
const EX32 = seq('mt_Explosion32_', 14, 2), EX54 = seq('mt_Explosion54_', 15, 2);   // 443 / 445: SpriteList_Explosion01..15[Apply_ExplosionID] (холсты 600 / 720 px, pivot по центру)
const EX25 = seq('mt_Explosion25_', 11, 2), EX93 = seq('mt_Explosion93_', 12, 2), EX97 = seq('mt_Explosion97_', 13, 2).map((k) => k + '_s');   // 41: кадры сглажены ×2 (research/tools/smooth_meteor.py), масштаб /2
const RD = seq('mt_MeteorD', 3), RH = seq('mt_MeteorH', 3), EX122 = seq('mt_Explosion122_', 12, 2);   // H/122 — ульта 5: кадры Resources/spritedata оригинала КАК ЕСТЬ (сглаженные _s размывали — отзыв 2026-12-17)
const RA = seq('mt_MeteorA', 3), RC = seq('mt_MeteorC', 5), RE = seq('mt_MeteorE', 5);
const LAND2 = ['mt_MeteorLand2A', 'mt_MeteorLand2B', 'mt_MeteorLand2C'];
const T = { land8: 'mt_MeteorLand8', land1: 'mt_MeteorLand1', land3: 'mt_MeteorLand3', land6: 'mt_MeteorLand6_s' };   // land6 — подложка слияния 41, сглажена ×2
/** [ключ, путь от public] — грузит GameScene.preload */
export const METEOR_LOAD: [string, string][] = [
  ...EXP, ...EX32, ...EX54, ...EX25, ...EX122, ...RH, T.land8, ...EX93, ...EX97, ...RD, ...RA, ...RC, ...RE, ...LAND2, 'mt_TrailMeteor', T.land1, T.land3, T.land6,
].map((k): [string, string] => [k, `vfx/meteor/orig/${k.slice(3)}.webp`]);
/** TrailRenderer: картинка MeteorA1, ширина 1 ед., цвет материала; time — по ID взрыва (C_Battle_AllyExplosion) */
interface Trail { time: number; color: number; tex?: string; flip?: boolean }
const TR_A: Trail = { time: 0.45, color: 0xff0000 };   // Material_MeteorA (1,0,0)
const TR_D: Trail = { time: 0.3, color: 0xff1601 };    // Material_MeteorD (1,0.086,0.004), слияние 5
/** камень: кадры, пауза кадра, поворот (по траектории) */
interface Rock { fr: string[]; dt: number; rot: 'ang' | 'up' | 0; k?: number }
const ROCK_A: Rock = { fr: RA, dt: 0.04, rot: 'ang' };    // MeteorA_AnimationA 0.04 с
const ROCK_D: Rock = { fr: RD, dt: 0.04, rot: 'ang' };
const ROCK_H: Rock = { fr: RH, dt: 0.04, rot: 'ang' };    // ульта 5: MeteorH_AnimationA — MeteorH1..3 по 0.04 с (d__100, 0x736040)    // MeteorD_AnimationA 0.04 с (C_Battle_AllyExplosion.c:20551, Z+0x398, кадры 1..3)
const ROCK_C: Rock = { fr: RC, dt: 0.06, rot: 0 };        // MeteorC_AnimationA 0.06 с
const ROCK_E: Rock = { fr: RE, dt: 0.06, rot: 'up' };     // MeteorE_AnimationA 0.06 с (кадр смотрит вниз)
const ROCK_EU: Rock = { fr: RE, dt: 0.05, rot: 'up' };    // ульта 35: MeteorEU_AnimationA — те же 5 кадров MeteorE, шаг 0.05 с (C_Battle_AllyExplosion.c d__109, 0x735f14)
/** Визуальный объект с временной шкалой: step(t) вернул false — убрать */
interface Vis { img: Phaser.GameObjects.Image; t: number; step: (v: Vis, dt: number) => boolean }
interface Job { t: number; fn: () => void }

/** параметры взрыва ExplosionAttack: scale = Area·base + plus; коллайдер cw×ch × scale */
interface Expl { base: number; plus: number; cw: number; ch: number; delay?: number; cy?: number; stun?: number; fr?: string[]; dt0?: number; dt?: number; k?: number }
const EX9: Expl = { base: 0.95, plus: 0.25, cw: 3, ch: 2.5 };          // ID 9 (база, 444)
const XP32: Expl = { base: 1.05, plus: 0, cw: 3.15, ch: 2.65, fr: EX32 };       // 443: Explosion32 ×14 по 0.06 (MeteorB_Animation → Explosion9_Animation, c:19944) (Plus по умолчанию 0 — C_Battle_AllyExplosion.c, ExplosionAttack)
const XP54: Expl = { base: 0.3, plus: 0.5, cw: 6.5, ch: 6, cy: 0.5, fr: EX54 };          // 445: Explosion54 ×15 по 0.06; коллайдер center (0, 0.5) (c:25888)
// Explosion9_Animation берёт кадры Explosion{ID}_NN (SpriteList_Explosion01..15[Apply_ExplosionID], c:18186-18300), паузы Delay_BoxCollider (кадр 1) / Delay_ExplosionAni (остальные)
const XP25: Expl = { base: 0.55, plus: 0.3, cw: 4, ch: 4, fr: EX25, dt0: 0.04, dt: 0.04 };   // слияние 5: Explosion25 ×11, 0.04/0.04 (case 0x19, c:25469+)
const XP93: Expl = { base: 0.23, plus: 0.55, cw: 7.5, ch: 6, cy: 0.5, fr: EX93 };  // слияние 35: Explosion93 ×12, 0.06; Area_Plus 0x3f0ccccd = 0.55 (первый: 0.9, урон ×1.5), c:26194
// ульта 5 «Граунд Зеро» (ID 25, SpecialVar03 = 1, ExplosionAttack case 0x19): Material_MeteorH, BaseExplosionScale 0.6, Area_Plus 0.6, коллайдер (4.65, 4.25, 4), Apply_ExplosionID 0x7a (122)
const XPH: Expl = { base: 0.6, plus: 0.6, cw: 4.65, ch: 4.25, fr: EX122, dt0: 0.04, dt: 0.04 };   // Delay_BoxCollider = Delay_ExplosionAni = 0.04 (case 0x19, SpecialVar03 = 1, c:25509)
/** ульта 5: ускорение падения (Тип Б, 2026-12-17) */
const ULT5_FALL = 1.25;
const TR_H: Trail = { time: 0.8, color: 0xff0101, tex: 'mt_MeteorH1' };   // текстура следа = _MainTex Material_MeteorH = MeteorH1 (285×127), UV scale x −1: у Unity Trail u=0 у головы → с −1 у головы край u=1; у нас картинка правым краем (u=1) и так у головы — зеркалить НЕ надо (Денис 2026-12-22: с flip метеоры «задом наперёд»)   // TrailRenderer.time 0.8 (case 0x19, SV03 = 1); Material_MeteorH._Color = (1, 0.0039, 0.0039, 1) (Assets/Material/Material_MeteorH.mat; _MainTex = MeteorH1, Mode 2 fade)
const TR_H5: Trail = { ...TR_H, time: TR_H.time / ULT5_FALL };
// ульта 35 «Гигантский удар» (ID 93, SpecialVar03 = 1, case 0x5d): Area_Plus 1.5, коллайдер (7.5, 10, 4) center (0, 0.5, 5), StunTime 0.15 (C_Battle_AllyExplosion.c:26194+)
const XPU: Expl = { base: 0.23, plus: 1.5, cw: 7.5, ch: 10, cy: 0.5, fr: EX93, stun: 0.15 };
const XP97: Expl = { base: 0.55, plus: 0.55, cw: 2.25, ch: 3.5, delay: 0.03, fr: EX97, dt0: 0.03, dt: 0.04, k: 2 }; // слияние 41: Explosion97 ×13, 0.03/0.04 (case 0x61, c:26272; 0x366c0/c4)

/**
 * #10 Метеорит — 1:1 по коду оригинала (docs/orig/spells/meteor.md, карточка tasks/meteor.md):
 * Play_Meteor: wait(PSpeed); залп Num метеоров с паузой MeteorDSpeed 0.15 с (444: 0.1), места — мешок 12 ячеек
 * x ∈ {−2, 0, 2}, y ∈ {±2, ±4.5} ед. ± 0.2 (на мага не падает; при ≤ 4 в мешке — новый без последней), затем wait(PSpeed).
 * Падение MeteorA: прямая под Random(−75°, −68°) сверху-слева, старт 20 ед., 26 тиков × 0.7015 ед. (0.78 с),
 * взрыв Explosion9: прямоугольник 3×2.5 × (Area·0.95 + 0.25), урон один раз; подпалина MeteorLand1 0.6 с без урона.
 * Свойства: 443 Извержение (без падения, лесенка SV01·0.15 с, взрыв 3.15×2.65 × Area·1.05, лавовый кратер ×0.25:
 * квадрат 1.25 ед. × Size, удар раз в 0.495 с, живёт 1.0 с + 0.6 с угасания, на 0.92 ед. ниже), 444 Дождь (данные ×3, пауза 0.1),
 * 445 Астероид (один, Area + 50 %·Num, падение 2:1 за 22 тика, взрыв 6.5×6 × (Area·0.3 + 0.5)).
 * Слияния (числа §9.3/§9.4; полностью — партия 6; ульты 5 и 35 — ult(5) в warClimate/warFall, giantStrike/giantFall): 5 Военный климат (Com01: поток в ±4.6 × ±5.8 ед., урон ×7),
 * 35 Великое столкновение (3 падения через 0.3 с почти вертикально), 41 Пламенный шторм (Com03: «ромашка» 5–8 лучей).
 */
class Meteor extends DataSpell {
  private co: Co | null = null;
  private vis: Vis[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  private jobs: Job[] = [];
  private bag: number[] = [];
  private lastCell = -1;
  /** артефакт 129: счётчик залпов; артефакт 140: идёт дополнительный залп */
  private powerN = 0;
  private extraCast = false;

  /** 129 Небесный календарь (эффект 336 = N): начало каждого каста (Play_Meteor, Com01, Com03: Apply_MeteorCastNum / MeteorCastPowerNum) —
   *  N залпов ×1, следующий ×1.5 (урон и площадь), затем счётчик с нуля */
  private calPower(): number {
    const calN = W.stats.artFx[336] ?? 0;
    if (calN < 1) return 1;
    if (this.powerN < calN) { this.powerN++; return 1; }
    this.powerN = 0; return 1.5;
  }

  /** Area = (100 + AreaU)% */
  private get area(): number { return this.sizeFactor(); }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 4.5) * this.cdGlobal); }
  /** VolcanoTime = (100 + MTimeU)·0.01 × (100 − MTimeD)·0.01 → 1.0 с */
  private get volcanoT(): number { return Math.max(0.01, (1 + this.pctOf('duration') / 100) * W.stats.durMul); }

  onChange() {
    super.onChange();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    for (const v of this.vis) v.img.destroy();
    for (const i of this.pool) i.destroy();
    this.vis = []; this.pool = []; this.jobs = []; this.co = null;
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    for (let i = this.jobs.length - 1; i >= 0; i--) {
      const j = this.jobs[i];
      j.t -= dt;
      if (j.t <= 1e-6) { this.jobs[i] = this.jobs[this.jobs.length - 1]; this.jobs.pop(); j.fn(); }
    }
    for (let i = this.vis.length - 1; i >= 0; i--) {
      const v = this.vis[i];
      v.t += dt;
      if (!v.step(v, dt)) {
        v.img.setVisible(false); this.pool.push(v.img);
        this.vis[i] = this.vis[this.vis.length - 1]; this.vis.pop();
      }
    }
  }

  private after(t: number, fn: () => void) { if (t <= 0) fn(); else this.jobs.push({ t, fn }); }

  private img(tex: string, depth: number, add: boolean) {
    const img = this.pool.pop() ?? W.scene.add.image(0, 0, tex);
    img.setTexture(tex).setOrigin(0.5).setVisible(true).setAlpha(1).setRotation(0).setScale(1).clearTint().setDepth(depth)
      .setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    return img;
  }
  private addVis(img: Phaser.GameObjects.Image, step: (v: Vis, dt: number) => boolean) { this.vis.push({ img, t: 0, step }); }

  // ———— Play_Meteor ————
  private *loop(): Generator<number, void, unknown> {
    if (this.once) { yield* this.pandora(); this.castDone = true; return; }
    if (this.hasCombo(5)) { yield* this.warClimate(); return; }
    if (this.ult(35)) { yield* this.giantStrike(); return; }
    yield this.pSpeed;
    for (;;) {
      // 129 Небесный календарь (эффект 336 = 3): каждый 4-й залп — урон и взрыв ×1.5 (и у Com01/Com03 — C_Battle_AllyUnit.c:16928, :17230)
      const pw = this.calPower();
      if (this.hasCombo(41)) yield* this.flameStorm(pw);
      else {
        const big = this.hasProp(445) || this.hasCombo(35);
        const n = this.hasCombo(35) ? 3 : this.hasProp(445) ? 1 : this.count;
        const ds = this.hasCombo(35) ? 0.3 : this.hasProp(444) ? 0.1 : 0.15;
        // 445: Area = (100 + AreaU + Num·50)% (Num до сброса в 1)
        const area = this.hasProp(445) && !this.hasCombo(35) ? this.area + this.count * 0.5 : this.area;
        for (let i = 0; i < n; i++) {
          const [cx, cy] = this.cell();
          const x = W.player.x + cx * U, y = W.player.y - cy * U;
          if (this.hasCombo(35)) this.impact(x, y, area, i === 0, pw);
          else if (big) this.asteroid(x, y, area, pw);
          else if (this.hasProp(443)) this.volcano(x, y, area, i, pw);
          else this.fallA(x, y, area, pw);
          if (i + 1 < n) yield ds;
        }
      }
      // 140 Портал (эффект 338 = 20%): весь залп повторяется ещё раз, без цепочки;
      // есть и у слияния 41 (Play_Meteor_Com03, C_Battle_AllyUnit.c:17253, тоже 0.33 с)
      if (!this.extraCast && (W.stats.artFx[338] ?? 0) >= 1 + Math.floor(Math.random() * 100)) {
        this.extraCast = true;
        yield 0.33;   // обычный Play_Meteor (и у слияния 35); 0.9 — только ульта 35
        continue;
      }
      this.extraCast = false;
      if (this.once) return;
      yield this.pSpeed * this.fifth();
    }
  }

  /** ульта слияния N выбрана (Z.List_ApplyUltimateON.Contains(N), @0x790) */
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  /**
   * Ульта 35 «Гигантский удар» — ветка Contains(35) в Play_Meteor (C_Battle_AllyUnit.c:16715-16770, @0x1077554):
   * wait PSpeed; затем один метеор (MeteorNum = 1) строго в точке мага — без мешка ячеек и без разброса, без «первого» ×1.5;
   * Apply_MeteorPower в Bullet_Create не передаётся (= 1). Допкаст (AddCastRan, 140 Портал): wait 0.9 и повтор;
   * иначе wait PSpeed + 0.5 (синергия КД-каста — fifth()).
   */
  private *giantStrike(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      this.calPower();   // счётчик 129 крутится, но в ульте Power не передаётся (Bullet_Create без PowerVar)
      this.giantFall(W.player.x, W.player.y);
      if (!this.extraCast && (W.stats.artFx[338] ?? 0) >= 1 + Math.floor(Math.random() * 100)) {
        this.extraCast = true;
        yield 0.9;
        continue;
      }
      this.extraCast = false;
      yield (this.pSpeed + 0.5) * this.fifth();
    }
  }

  /**
   * Один метеор ульты 35 (ID 93, SpecialVar03 = 1): MeteorEU_AnimationB (meteor.md §9.4): строго вертикально, старт +10 ед., 22 × 0.375,
   * камень scale Area·0.25 + 1.0; взрыв Area·0.23 + 1.5, коллайдер 7.5 × 10, оглушение 0.15 с; ObjExplosion сдвинут по y на Random(1, 4) ед.;
   * след MeteorLand 6: Size = Area·0.35 + 1.2, scale Size·1.45, на 0.15 ед. выше точки. Урон: данные ×12 (слияние) × 4 (ульта, @0x11dd4b0).
   */
  private giantFall(x: number, y: number) {
    const area = this.area, dmg = this.dmg * 4;
    // Transform_ObjExplosion = корень префаба ExplosionAlly_Meteor (C_BattleField.unity) → сдвигается ВСЁ (взрыв, поле камня, затем след):
    // y += Random(1, 4) вверх — подтверждено asm (VA 0x1193d88: fadd s1, s9, s10). След: (ObjExplosion.x, ObjExplosion.y + 0.15) (asm 0x11b39b0, 0x6358c4 = +0.15).
    const ey = y - rnd(1, 4) * U;
    this.fall(x - 0.1 * U, ey + 0.2 * U, Math.PI / 2, 10, 0.375, 22, TICK, area * 0.25 + 1.0, () => {
      this.explode(x, ey, area, dmg, XPU);
      this.scorch(x, ey - 0.15 * U, (area * 0.35 + 1.2) * 1.45, T.land3);
    }, ROCK_EU, null);   // Trail выключен (case 0x5d)
  }

  /**
   * Ящик Пандоры, ветка 2 (Play_Pandora, C_Battle_AllyUnit.c:18337): wait 0.5; изучено 10041 (слияние 41) — кольца
   * как у Пламенного шторма; иначе MeteorNum метеоров текущего BulletID_Meteor из того же мешка 12 ячеек,
   * пауза 0.2 с (у Play_Meteor — DSpeed 0.15). Без Небесного календаря и Портала (их нет в Play_Pandora).
   * Ульта 35 — см. giantStrike / giantFall; ульта 5 — warFall.
   */
  private *pandora(): Generator<number, void, unknown> {
    yield 0.5;
    // ульта 35 проверяется раньше 41 (Play_Pandora @0x107aabc, c:18346): один метеор ульты в точке мага
    if (this.ult(35)) { this.giantFall(W.player.x, W.player.y); return; }
    if (this.hasCombo(41)) { yield* this.flameStorm(1); return; }
    const n = this.hasCombo(35) ? 3 : this.hasProp(445) ? 1 : this.count;
    const area = this.hasProp(445) && !this.hasCombo(35) ? this.area + this.count * 0.5 : this.area;
    for (let i = 0; i < n; i++) {
      const [cx, cy] = this.cell();
      const x = W.player.x + cx * U, y = W.player.y - cy * U;
      if (this.hasCombo(35)) this.impact(x, y, area, i === 0, 1);
      else if (this.hasCombo(5)) this.warFall(x, y);
      else if (this.hasProp(445)) this.asteroid(x, y, area, 1);
      else if (this.hasProp(443)) this.volcano(x, y, area, i, 1);
      else this.fallA(x, y, area, 1);
      if (i + 1 < n) yield 0.2;
    }
  }

  /** мешок 12 ячеек: при ≤ 4 оставшихся — новый мешок без последней выпавшей; ± 0.2 ед. по обеим осям */
  private cell(): [number, number] {
    if (this.bag.length <= 4) { this.bag = []; for (let k = 0; k < 12; k++) if (k !== this.lastCell) this.bag.push(k); }
    const k = this.bag.splice((Math.random() * this.bag.length) | 0, 1)[0];
    this.lastCell = k;
    return [CELL_X[k % 3] + rnd(-0.2, 0.2), CELL_Y[(k / 3) | 0] + rnd(-0.2, 0.2)];
  }

  // ———— падения ————
  /**
   * Камень летит от (x, y) − dir·startU, шаг stepU за тик (tick с), nSteps шагов, затем onLand.
   * dir — экранный угол полёта. scale — масштаб спрайта MeteorA (360×200).
   */
  private fall(x: number, y: number, ang: number, startU: number, stepU: number, nSteps: number, tick: number, scale: number, onLand: () => void, rk: Rock = ROCK_A, tr: Trail | null = TR_A) {
    const c = Math.cos(ang), s = Math.sin(ang);
    // лента под камнем; голова — Trail.localPosition = right × 2 (в масштабе камня), хвост — путь за time секунд
    const tail = tr ? this.img(tr.tex ?? 'mt_TrailMeteor', DEPTH.top - 0.1, false).setRotation(ang).setOrigin(1, 0.5).setTint(tr.color).setFlipX(!!tr.flip).setVisible(false) : null;
    const rock = this.img(rk.fr[0], DEPTH.top, false).setRotation(rk.rot === 'ang' ? ang : rk.rot === 'up' ? ang - Math.PI / 2 : 0).setScale(PX * scale / (rk.k ?? 1));
    let i = 0, acc = 0;
    const place = () => rock.setPosition(x - c * (startU - stepU * i) * U, y - s * (startU - stepU * i) * U);
    place();
    this.addVis(rock, (_v, dt) => {
      acc += dt;
      rock.setTexture(rk.fr[Math.floor(_v.t / rk.dt) % rk.fr.length]);
      while (acc >= tick && i < nSteps) { acc -= tick; i++; }
      place();
      if (tail) {
        const head = 2 * scale * U, len = Math.min(stepU * i, (stepU / tick) * tr!.time) * U;
        tail.setVisible(len > 0).setPosition(rock.x + c * head, rock.y + s * head).setDisplaySize(len, U);
        tail.setAlpha(0, 1, 0, 1);   // градиент: голова белая → хвост прозрачный
        if (i >= nSteps) this.fadeTrail(tail, len, tr!.time);
      }
      if (i >= nSteps) { onLand(); return false; }
      return true;
    });
  }

  /** после взрыва: 8 тиков по 0.03 с alpha × 0.85, хвост догоняет голову за time секунд */
  private fadeTrail(tail: Phaser.GameObjects.Image, len: number, time: number) {
    const hx = tail.x, hy = tail.y;
    this.addVis(tail, (v) => {
      const k = Math.pow(0.85, Math.floor(v.t / TICK));
      tail.setPosition(hx, hy).setDisplaySize(len * Math.max(0, 1 - v.t / time), U).setAlpha(0, k, 0, k);
      return v.t < 8 * TICK;
    });
  }

  /** MeteorA_AnimationB: угол Random(−75°, −68°) (экран: вниз-вправо), старт 20 ед., 26 × 0.7015 ед. */
  private fallA(x: number, y: number, area: number, pw: number) {
    const ang = rnd(68, 75) * DEG, dmg = this.dmg * pw; // урон — при Bullet_Create
    this.fall(x, y, ang, 20, 0.7015, 26, TICK, 1.25, () => {
      this.explode(x, y, area * pw, dmg, EX9);
      this.scorch(x, y, area * pw * 1.1, T.land1);
    });
  }

  /** 443 (ID 32, MeteorB): без падения, wait SV01·0.15, взрыв + лавовый кратер на 0.92 ед. ниже */
  private volcano(x: number, y: number, area: number, i: number, pw: number) {
    const dmg = this.dmg * pw;
    this.after(unityWait(i * 0.15), () => {
      this.explode(x, y, area * pw, dmg, XP32);
      this.crater(x, y + 0.92 * U, area * pw, dmg * 0.25);
    });
  }

  /** 445 (ID 54, MeteorC): local(i) = (−4.88 + 0.22i, 9.76 − 0.44i), i = 1..22 по 0.03 с; камень Area·0.38 */
  private asteroid(x: number, y: number, area: number, pw: number) {
    const ang = Math.atan2(0.44, 0.22);   // экран: вниз-вправо, наклон 2:1
    const L = Math.hypot(4.88, 9.76), dmg = this.dmg * pw; // урон — при Bullet_Create
    this.fall(x, y, ang, L, Math.hypot(0.22, 0.44), 22, TICK, area * 0.38, () => {
      this.explode(x, y, area * pw, dmg, XP54);
      // MeteorC_AnimationB (c:20235, @0x12b26e0): Start_MeteorLand(тип 3, Size = ApplyExplosionArea·0.38 — то же число, что масштаб камня), тип 3: scale = Size·1.1
      this.scorch(x, y, area * pw * 0.38 * 1.1, T.land3, 0x333333);
    }, ROCK_C);
  }

  /** 35 (ID 93, MeteorE): поле повёрнуто на 15–21° против часовой, старт +11 ед. по up, 22 × 0.48 ед. */
  private impact(x: number, y: number, area: number, first: boolean, pw: number) {
    const th = Math.floor(rnd(15, 22)) * DEG;
    // up Unity (−sin θ, cos θ) → экран (−sin θ, −cos θ); полёт — обратно
    const ang = Math.atan2(Math.cos(th), Math.sin(th));
    const dmg = this.dmg * (first ? 1.5 : 1) * pw, ex = first ? { ...XP93, plus: 0.9 } : XP93;
    // Префаб ExplosionAlly_Meteor (C_BattleField.unity): Obj_MeteorField стоит в localPosition (−0.1, −0.2) от точки взрыва,
    // камень — его ребёнок: путь +11 − 22·0.48 = 0.44 ед. по «up» поля → камень садится в (−0.1, −0.2) + 0.44·up (экран: x −0.1, y +0.2)
    this.fall(x - 0.1 * U, y + 0.2 * U, ang, 11, 0.48, 22, TICK, (first ? 0.45 : 0) + area * 0.3 + 0.2, () => {
      this.explode(x, y, area * pw, dmg, ex);
      // MeteorLand 6: Size = ApplyExplosionArea·0.38 (0x6360fc), scale = Size·1.45, спрайт MeteorLand3 (содержимое холста на 140 px ниже пивота)
      // MeteorE_AnimationB (asm 0x11b4208: s1 − 0.5): MeteorLand ставится в localPosition ObjExplosion + (0, −0.5) — тень на 0.5 ед. НИЖЕ точки удара (верно)
      // цвет (0.2, 0.1, 0.1) из Start_MeteorLand тут же перетирается MeteorLand_DurationA (0.1, 0.1, 0.1) в том же кадре → сразу 0x1a1a1a
      this.scorch(x, y + 0.5 * U, area * pw * 0.38 * 1.45, T.land3);
    }, ROCK_E, null);   // ExplosionAttack 93: Trail выключен
  }

  /**
   * 5 Военный климат (Com01, ID 25, MeteorD; без ульты 5), C_Battle_AllyUnit.c:16873-17010.
   * Залп = MeteorNum метеоров в ±4.6 × ±5.8 ед., пауза между ними PSpeed'·Random(0.2, 1.0) (после последнего паузы нет).
   * Конец залпа: 140 Портал (эффект 338 = %) — с шансом весь залп повторяется после 0.03 с (IsMeteorAddCast, без цепочки,
   * «пятый элемент» на допкасте не вызывается); иначе пауза PSpeed'·fifth()·Random(0.7, 1.0).
   */
  private *warClimate(): Generator<number, void, unknown> {
    const ps = () => Math.max(0.02, (this.pSpeed + 2) / (this.count * 0.5 + 23));
    // Ульта 5 «Граунд Зеро» (Contains(5) в Play_Meteor_Com01, c:17020-17070): область (1.0, 2.5) вместо (0.6, 1.8) → ±5.0 × ±6.5 ед.;
    // все паузы ровно PSpeed (без Random(0.2, 1.0) между метеоритами и без Random(0.7, 1.0) в конце)
    const ult = this.ult(5), ax = ult ? 5.0 : 4.6, ay = ult ? 6.5 : 5.8;
    yield ps();   // состояние 0: WaitForSeconds(UnitApply_MeteorPSpeed)
    for (;;) {
      const pw = this.calPower();   // 129: Bullet_Create(..., Apply_MeteorPower) у Com01 (C_Battle_AllyUnit.c:16928, :16990)
      for (let i = 1; i <= this.count; i++) {
        this.warFall(W.player.x + rnd(-ax, ax) * U, W.player.y - rnd(-ay, ay) * U, pw);
        if (i < this.count) yield ps() * (ult ? 1 : rnd(0.2, 1.0));
      }
      if (!this.extraCast && (W.stats.artFx[338] ?? 0) >= 1 + Math.floor(Math.random() * 100)) {
        this.extraCast = true;
        yield 0.03;
        continue;
      }
      this.extraCast = false;
      yield ps() * this.fifth() * (ult ? 1 : rnd(0.7, 1.0));
    }
  }

  /** один метеор ID 25 (MeteorD; при ульте 5 — MeteorH) */
  private warFall(x: number, y: number, pw = 1) {
    const area = this.area * pw, dmg = this.dmg * (7 / 6) * pw;   // данные ×6, код ×7
    if (this.ult(5)) {
      // MeteorH_AnimationB (§9.4): старт −20 ед., 35 × 0.52 ед. по 0.035 с (1.225 с), scale 1.8, шлейф 0.8 с; урон ещё ×9 (@0x11da09c);
      // кратер MeteorLand 9 — чисто визуальный, без урона (§9.1)
      // Тип Б (решение Дениса 2026-12-17, REPORT_ULT2): падение в 1.25 раза быстрее оригинала — шаг 0.05 с (WaitForSeconds 0.035 при 60 кадр/с) → 0.04 с,
      // 1.75 с → 1.4 с. Путь, кадры камня (0.04 с), взрыв, кратер не меняются; шлейф той же длины (time ×0.8)
      this.fall(x, y, rnd(68, 75) * DEG, 20, 0.52, 35, unityWait(0.035) / ULT5_FALL, 1.8, () => {
        this.explode(x, y, area, dmg * 9, XPH);
        // MeteorH_AnimationB (C_Battle_AllyExplosion.c:22075): MeteorLand ставится в ObjExplosion.y − 1.2 (вторая компонента, asm-сверка 2026-12-22) → на 1.2 ед. НИЖЕ точки удара
        this.scorch(x, y + 1.2 * U, area * 1.1, T.land8);   // MeteorLand8 (Size×1.1)
      }, ROCK_H, TR_H5);
      return;
    }
    this.fall(x, y, rnd(68, 75) * DEG, 20, 0.76, 24, TICK, 1.5, () => {
      this.explode(x, y, area, dmg, XP25);
      this.scorch(x, y, area * 1.1, T.land1);
    }, ROCK_D, TR_D);
  }

  /** 41 Пламенный шторм (Com03, ID 97): лучи 360/AddNum от 90°, шаг 1.84 ед., центр маг + 0.5 ед. вверх, ряд за рядом через 0.2 с */
  private *flameStorm(pw = 1): Generator<number, void, unknown> {
    const A = this.area;
    const k = A >= 1.99 ? 3 : A >= 1.66 ? 2 : A >= 1.33 ? 1 : 0;
    const rays = 5 + k, dmg = this.dmg * pw * (10 + 5 * k) / 10;   // данные ×10
    const n = this.count, step = 360 / rays;
    // Play_Meteor_Com03: centerX/centerY берутся один раз в начале каста (центр не едет за магом)
    const cx = W.player.x, cy = W.player.y - 0.5 * U;
    for (let row = 1; row <= n; row++) {
      for (let j = 0; j < rays; j++) {
        const a = (90 - step * j) * DEG;
        // Bullet_Create 97 (C_Battle_AllyUnit.c:41253): разброс Random(−0.2, 0.2) ед. по обеим осям
        const x = cx + (1.84 * row * Math.cos(a) + rnd(-0.2, 0.2)) * U, y = cy - (1.84 * row * Math.sin(a) + rnd(-0.2, 0.2)) * U;
        this.explode(x, y, A * pw, dmg, XP97);
        this.scorch(x, y, A * pw * 0.9 / 2, T.land6, 0xffffff, 0xffffff);   // MeteorLand 7 — без урона
      }
      yield 0.2;
    }
  }

  // ———— взрывы и следы ————
  /** ExplosionAttack + Explosion9_Animation: кадр 01 (вспышка) — коллайдер 0.06 с, затем 9 кадров дыма по 0.06 с */
  private explode(x: number, y: number, area: number, dmg: number, ex: Expl) {
    const sc = area * ex.base + ex.plus;
    const hl = (ex.cw / 2) * sc * U, hw = (ex.ch / 2) * sc * U;
    const oy = -(ex.cy ?? 0) * sc * U;
    this.after(unityWait(ex.delay ?? 0), () => {
      boxDamage(x, y + oy, 0, hl, hw, dmg, this.def.id);
      // ульта 35: UnitApply_StunTime у ExplosionAttack — оглушение тех, кого задел коллайдер
      if (ex.stun) {
        W.enemies.grid.query(x, y + oy, Math.hypot(hl, hw) + 40, (e) => {
          if (Math.abs(e.x - x) <= hl + e.r && Math.abs(e.y - (y + oy)) <= hw + e.r) W.enemies.stun(e, ex.stun!);
        });
      }
    });
    // Explosion9_01..10 по 0.06 с, localScale = Area·base + plus
    W.fx.anim(x, y, ex.fr ?? EXP, ex.dt0 ?? 0.06, ex.dt ?? 0.06, sc * PX / (ex.k ?? 1));
  }

  /** MeteorLand_DurationA: тинт (0.1)·, alpha 1 − 0.1·i, 10 шагов по 0.06 с; scale = Size·k × PX на px холста; без урона. tint0 — первый шаг (тип 3/6: 0.2) */
  private scorch(x: number, y: number, scale: number, tex: string, tint0 = 0x1a1a1a, tint = 0x1a1a1a) {
    const im = this.img(tex, DEPTH.zone, false).setPosition(x, y).setTint(tint0).setScale(PX * scale);
    this.addVis(im, (v) => { im.setTint(v.t < 0.06 ? tint0 : tint).setAlpha(1 - 0.1 * Math.floor(v.t / 0.06)); return v.t < 0.6; });
  }

  /** MeteorLand тип 2 (443): scale Size·0.5, коллайдер 2.5 × scale, удар в первые 0.165 с каждого периода 0.495 с, живёт VolcanoTime + 0.6 с */
  private crater(x: number, y: number, size: number, dmg: number) {
    const sc = size * 0.5, half = 1.25 * sc * U, life = this.volcanoT;
    const im = this.img(LAND2[0], DEPTH.zone, false).setPosition(x, y).setScale(PX * sc);
    const hits = new Set<number>();
    let period = -1;
    this.addVis(im, (v) => {
      if (v.t < life) {
        const p = Math.floor(v.t / 0.495), ph = v.t - p * 0.495;
        if (p !== period) { period = p; hits.clear(); }
        im.setTexture(LAND2[Math.min(2, Math.floor(ph / 0.165))]);
        if (ph < 0.165) boxDamage(x, y, 0, half, half, dmg, this.def.id, hits);
        return true;
      }
      im.setAlpha(Math.max(0, 1 - 0.1 * Math.floor((v.t - life) / 0.06)));
      return v.t < life + 0.6;
    });
  }
}

export const METEOR = defFromData(SPELL_BY_ID[10], (def) => new Meteor(def, SPELL_BY_ID[10]));
