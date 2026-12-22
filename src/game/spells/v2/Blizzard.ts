import Phaser from 'phaser';
import { DEPTH } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import type { Enemy } from '../../Enemies';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, PX, TICK, U } from './_orig';

const DEG = Math.PI / 180;
/** ульта 51: пауза между волнами. Оригинал 0.045 с; 0.5 — отступление «звездопад» (Денис, 2026-12-17) */
const COSMOS_WAVE = 0.5;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** ASpeed: 0.083 с между сосульками (в spells_data поля нет — константа кода, blizzard.md :L22) */
const ASPEED = 0.083;
/** 506 Лютый холод: BlizzardSlowRatioNum = 3 % за стек */
const SLOW_STEP = 0.03;

/** кадры оригинала (холсты Unity: BlizzardA/B 280×120, Explosion17/34/50 — 380×380; PPU 100 → масштаб = localScale × PX) */
const seq = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `${pre}_${String(i + 1).padStart(2, '0')}`);
const NEEDLE = ['bz_BlizzardA1', 'bz_BlizzardA2', 'bz_BlizzardA3'], STAR = ['bz_BlizzardB1', 'bz_BlizzardB2', 'bz_BlizzardB3'];
const EX17F = seq('bz_Explosion17', 7), EX34F = seq('bz_Explosion34', 10), EX50F = seq('bz_Explosion50', 14);
/** комбо 15 / 51: сосульки C и D (по 3 кадра); взрывы Explosion29 / 81 / 105 — по 11 кадров (холсты Unity 300 / 520 / 400 px) */
const NEEDLE_C = ['bz_BlizzardC1', 'bz_BlizzardC2', 'bz_BlizzardC3'], NEEDLE_D = ['bz_BlizzardD1', 'bz_BlizzardD2', 'bz_BlizzardD3'];
const EX29F = seq('bz_Explosion29', 11), EX81F = seq('bz_Explosion81', 11), EX105F = seq('bz_Explosion105', 11);
/** список загрузки (GameScene.preload): [ключ, путь от public]; Explosion50 — общие файлы с Испепелением */
export const BLIZZARD_LOAD: [string, string][] = [
  ...[...NEEDLE, ...STAR].map((k): [string, string] => [k, `vfx/blizzard/orig/${k.slice(3)}.webp`]),
  ...[...EX17F, ...EX34F].map((k): [string, string] => [k, `vfx/blizzard/orig/${k.slice(3)}.webp`]),
  ...[...NEEDLE_C, ...NEEDLE_D, ...EX29F, ...EX81F, ...EX105F].map((k): [string, string] => [k, `vfx/blizzard/orig/${k.slice(3)}.webp`]),
  ...EX50F.map((k): [string, string] => [k, `vfx/incinerate/orig/${k.slice(3)}.webp`]),
  // текстура шлейфа ульты 51: Material_BlizzardD._MainTex = Shader_BlizzardD (490×110, без потерь)
  ['bz_TrailD', 'vfx/blizzard/orig/Shader_BlizzardD.webp'],
];
/** кадр сосульки меняется каждые 0.04 с (BlizzardA/B_AnimationA) */
const NEEDLE_DT = 0.04;
/** Sprite_Blizzard (общий для A–E): цвет (1,1,1,0.882); материал EffectSprite_Mat — обычная альфа (Src 1 / Dst 0) */
const SPRITE_BLIZZARD_A = 0.882;

/** шлейф TrailRenderer (Trail_Explosion у BlizzardE: время 0.6 с, ширина 1 ед. = scene 2843, Material_BlizzardD — аддитив, градиент α 1 → 0 по длине;
 *  после посадки последний ключ градиента (0, t=1) ×0.8 каждые 0.03 с ×8 шагов, затем объект гаснет — BlizzardE_AnimationB, C_Battle_AllyExplosion.c:1511) */
interface Trail { rope: Phaser.GameObjects.Rope; x: number; y: number; c: number; s: number; step: number; n: number; ahead: number; t: number; land: number }
const TRAIL_N = 10, TRAIL_TIME = 0.6, TRAIL_W = 110;

interface Vis { img: Phaser.GameObjects.Image; t: number; step: (v: Vis, dt: number) => boolean }

/** параметры взрыва: scale = Area·base + plus; коллайдер — квадрат coll × scale.
 *  vb/vp — масштаб КАРТИНКИ по коду оригинала (Area·vb + vp), если он не совпадает с хитбоксом; anim — паузы кадров (первый, остальные, последний); exp — Explosion81_AnimationB */
interface Ex { base: number; plus: number; coll: number; frames: string[]; vb?: number; vp?: number; anim?: { f0: number; f: number; last: number }; exp?: boolean }
const EX17: Ex = { base: 0.7, plus: 0.2, coll: 2.05, frames: EX17F };
const EX34: Ex = { base: 0.65, plus: 0.25, coll: 2.5, frames: EX34F };
/** 81 (0x11931c4): scale Area·0.5 + 0.3, коллайдер 4 × scale (растёт вместе со спрайтом), кадры 0.03 / 0.05, каждые 0.035 с scale += 0.05·0.95ⁿ */
const EX81: Ex = { base: 0.5, plus: 0.3, coll: 4, frames: EX81F, vb: 0.5, vp: 0.3, anim: { f0: 0.03, f: 0.05, last: 0.05 }, exp: true };
/** Explosion81_AnimationA: коллайдер с кадра 1 до кадра 10 = 0.03 + 8 × 0.05 с */
const WIN81 = 0.03 + 8 * 0.05;

/**
 * #17 Метель — 1:1 по коду оригинала (docs/orig/spells/blizzard.md, карточка tasks/blizzard.md):
 * Play_Blizzard: wait(PSpeed) один раз; цикл: Num сосулек через ASpeed 0.083 с (20 шт. = 1.66 с), затем wait(PSpeed + 0.15).
 * Сосулька (ID 17): точка = маг + (Random(±2.72), Random(±3.45)) ед.; летит под Random(−70°, −75°) из 20 ед.,
 * 29 тиков × 0.65 ед. (0.87 с); удар — квадрат 2.05 × (Area·0.7 + 0.2), урон раз (окно 0.06 с);
 * заморозка при КАЖДОМ попадании 1.0 с × сопротивление (сопротивление ×0.67).
 * Свойства: 506 Лютый холод (пока идёт метель — раз в 1.0 с всем врагам стек −3 % скорости, в конце сброс),
 * 507 Падающая звезда (ID 34: 37 тиков × 0.5 ед., взрыв 2.5 × (Area·0.65 + 0.25)),
 * 508 Пожар (Play_Blaze: без падения, ±1.8 × ±1.9 ед., 3 взрыва подряд на месте ×0.9/×0.81/×0.729, хитбокс 1.35 ед., без заморозки).
 * Слияния (числа §9; полностью — партия 6): 12 Поджог эфира (ID 29: взрыв делится на 2 ещё раз — 3 взрыва),
 * 15 Зимний шторм (ID 81: ±3.5 × ±5.5 ед., сосулька C), 51 Бытие (Com03: по 1 сосульке D через PSpeed).
 */
class Blizzard extends DataSpell {
  private co: Co | null = null;
  private vis: Vis[] = [];
  private trails: Trail[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  /** 506: флаг «метель идёт», стек и таймер ColdSeason */
  private storm = false;
  private coldT = 0;
  private coldStack = 0;

  /** ульта: Z.List_ApplyUltimateON.Contains(n) (Play_Blizzard_Com03 @0x106576c) */
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }
  /** затемнение земли ульты 51 (SpriteRenderer(this+0x6c8) = (0, 0, 0, 0.2)) */
  private dim: Phaser.GameObjects.Rectangle | null = null;
  /** ульта 51, звездопад: идущие циклы (время, сколько волн уже упало) */
  private rain: { t: number; n: number }[] = [];

  private get area(): number { return this.sizeFactor(); }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 6) * this.cdGlobal); }
  private get aSpeed(): number { return Math.max(0.01, this.stat('interval', ASPEED)); }
  /** ApplyFreezeTime = (100 + эффект 75)% × 1 с; общая длительность (эффект 10) сюда не входит. Эффект 75 даёт только 398 «Абсолютный ноль» */
  private get freezeT(): number { return (W.book.spells.get('frostnova') as DataSpell | undefined)?.hasProp(398) ? 1.25 : 1; }

  onChange() {
    super.onChange();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    this.coldEnd();
    this.dim?.destroy(); this.dim = null;
    this.rain = [];
    for (const v of this.vis) v.img.destroy();
    for (const tr of this.trails) tr.rope.destroy();
    this.trails = [];
    for (const i of this.pool) i.destroy();
    this.vis = []; this.pool = []; this.co = null;
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    this.updateRain(dt);
    this.dim?.setPosition(W.player.x, W.player.y);   // затемнение ульты 51 — ребёнок мага в оригинале, идёт за ним каждый кадр
    if (this.storm && this.hasProp(506) && !this.hasProp(508)) {
      // ColdSeason: стек +1 сразу и далее раз в 1.0 с
      this.coldT -= dt;
      if (this.coldT <= 0) {
        this.coldT += 1.0; this.coldStack++;
        const k = Math.min(0.95, SLOW_STEP * this.coldStack);
        for (const e of W.enemies.list) if (e.alive) { e.slowT = 0; W.enemies.slow(e, k, 1e9); }
      }
    }
    this.updateTrails(dt);
    for (let i = this.vis.length - 1; i >= 0; i--) {
      const v = this.vis[i];
      v.t += dt;
      if (!v.step(v, dt)) {
        v.img.setVisible(false); this.pool.push(v.img);
        this.vis[i] = this.vis[this.vis.length - 1]; this.vis.pop();
      }
    }
  }

  /** шлейф: голова = центр сосульки + ahead ед. вперёд по курсу (Trail.localPosition += right), хвост — путь за последние 0.6 с */
  private updateTrails(dt: number) {
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const tr = this.trails[i];
      tr.t += dt;
      let T = 1;
      if (tr.land >= 0) {
        const k = Math.floor((tr.t - tr.land) / TICK);
        if (k >= 8) { tr.rope.destroy(); this.trails.splice(i, 1); continue; }
        T = Math.pow(0.8, k + 1);
      }
      // пройденный путь (ед.) к моменту τ: step за тик, не больше n тиков
      const dist = (tau: number) => tr.step * Math.max(0, Math.min(tr.n, tau / TICK));
      const sc = U / TRAIL_W;
      const hd = dist(tr.land >= 0 ? tr.land : tr.t);
      // след обрывается в точке взрыва: голова и точки не дальше конца пути (n тиков × step), «+1 ед. вперёд» не выходит за точку падения
      const dMax = tr.step * tr.n;
      const hdd = Math.min(hd + tr.ahead, dMax);
      const hx = tr.x + tr.c * hdd * U, hy = tr.y + tr.s * hdd * U;
      const pts = tr.rope.points, alphas: number[] = [];
      for (let j = 0; j < TRAIL_N; j++) {
        // j = 0 — хвост (левый край текстуры), последний — голова
        const q = (TRAIL_N - 1 - j) / (TRAIL_N - 1);
        const d = Math.min(dist(tr.t - q * TRAIL_TIME) + tr.ahead, dMax) + (j - (TRAIL_N - 1)) * 0.002;
        pts[j].x = (tr.x + tr.c * d * U - hx) / sc;
        pts[j].y = (tr.y + tr.s * d * U - hy) / sc;
        alphas.push(Math.max(0, 1 - q / T));
      }
      tr.rope.setPosition(hx, hy).setScale(sc);
      tr.rope.setAlphas(alphas);
      tr.rope.setDirty();
    }
  }

  /** ColdSeasonSlow_End: стек = 0 у всех */
  private coldEnd() {
    if (!this.coldStack) return;
    for (const e of W.enemies.list) if (e.slowT > 1e6) { e.slowT = 0; e.slowK = 0; }
    this.coldStack = 0; this.coldT = 0;
  }

  private img(tex: string, depth: number, add: boolean) {
    const img = this.pool.pop() ?? W.scene.add.image(0, 0, tex);
    img.setTexture(tex).setVisible(true).setAlpha(1).setRotation(0).setScale(1).clearTint().setDepth(depth)
      .setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    return img;
  }
  private addVis(img: Phaser.GameObjects.Image, step: (v: Vis, dt: number) => boolean) { this.vis.push({ img, t: 0, step }); }

  // ———— корутины ————
  private *loop(): Generator<number, void, unknown> {
    if (this.hasCombo(51)) { yield* this.genesis(); return; }
    if (this.hasProp(508) && !this.hasCombo(12)) { yield* this.blaze(); return; }
    yield this.pSpeed;
    for (;;) {
      this.storm = true; this.coldT = 0;
      const n = this.count;
      for (let i = 0; i < n; i++) {
        if (this.hasCombo(12)) this.ether();
        else if (this.hasCombo(15)) this.winter();
        else if (this.hasProp(507)) this.star();
        else this.shard();
        yield this.aSpeed;
      }
      this.storm = false; this.coldEnd();
      yield (this.pSpeed + 0.15) * this.fifth();
    }
  }

  /** Play_Blaze (508): wait(PSpeed); Num взрывов через ASpeed; wait(PSpeed) без +0.15 */
  private *blaze(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const n = this.count;
      for (let i = 0; i < n; i++) { this.fire(); yield this.aSpeed; }
      yield this.pSpeed * this.fifth();
    }
  }

  /** StartInformation_B, Contains(10051) (VA 0x11debac): BlizzardDamage ×30, BulletID 105, PSpeed = (PSpeed + 2) / (Num·0.5 + 40) в [0.05; ∞) —
   *  «КД уменьшается пропорционально количеству» (при 20 шт. ≈ 0.12 с между сосульками, а не 4 с) */
  private get genPSpeed(): number {
    const p = this.cdOrig(this.data.base.cd ?? 6) * this.cdGlobal;
    // ульта 51: BlizzardPSpeed ×12.5 поверх (levelup.md §7b-числа, строка 51; StartInformation_B 0x11debac)
    return Math.max(0.05, (p + 2) / (this.count * 0.5 + 40)) * (this.ult(51) ? 12.5 : 1);
  }

  /** Play_Blizzard_Com03 (51): по одной сосульке D, k = 1..3, между ними wait(PSpeed) — бесконечно, PSpeed см. genPSpeed */
  private *genesis(): Generator<number, void, unknown> {
    if (this.ult(51)) { yield* this.cosmos(); return; }
    yield this.genPSpeed;
    for (;;) {
      for (let k = 1; k < 4; k++) {
        const x = W.player.x + rnd(-3.6, 3.6) * U, y = W.player.y - rnd(-5.8, 5.8) * U;
        const r = rnd(0.7, 1.1);
        // 105 (0x1193f58): scale (картинка и коллайдер 3.5) Area·r·0.35 + 0.25, кадры 11 × 0.045 (+ пустой 12-й)
        const ex: Ex = { base: r * 0.35, plus: 0.25, coll: 3.5, frames: EX105F, vb: r * 0.35, vp: 0.25, anim: { f0: 0.045, f: 0.045, last: 0.09 } };
        // BlizzardD: старт 17.5 ед., 50 тиков × 0.35 ед. (1.5 с); кадры D1..3 по 0.06 с, scale 1; удар — окно 6 кадров × 0.045 с
        const d = this.dmg; // урон фиксируется при Bullet_Create (иначе берёт множитель «5-го каста» следующего цикла)
        this.fall(x, y, rnd(70, 75) * DEG, 17.5, 0.35, 50, NEEDLE_D[0], 1, 0, () => this.explode(x, y, d, ex, true, 6 * 0.045), NEEDLE_D, 0.06);
        yield this.genPSpeed * this.fifth();
      }
    }
  }

  /**
   * Ульта 51 «Космос» (Play_Blizzard_Com03, ветка Contains(51), blizzard.md §9 / «10.2»; BulletID 119, Bullet_Create 0x1041ba8, ExplosionAttack 0x11935c8):
   * затемнение земли (0, 0, 0, 0.2); wait(PSpeed); 10 волн × 5 сосулек (SV01 = 1..5), после каждой волны wait 0.045; затем wait 0.1 и wait(PSpeed) (×0.5 синергия).
   * Точка = маг + (Random(±3.7), Random(±5.9)); сосулька BlizzardE: старт 20 ед., 40 тиков × 0.5 ед. (1.2 с), −70…−75°, scale 1, кадры D по 0.06 с;
   * взрыв: Explosion105 (кадры) с паузой 0.04, коллайдер 3.0, r = Random(0.7, 0.85): Area·r, урон ×r·0.85, scale = 0.33·Area·r + 0.25, заморозка как у 105.
   * Урон ×3.25 поверх ×30 слияния (levelup.md §7b), PSpeed ×12.5 — в genPSpeed.
   * Затемнение: гаснет только с концом ColdSeason (506) — см. cosmos(). Спрайт Explosion119 отдельный не нужен (Explosion105_Animation).
   */
  private *cosmos(): Generator<number, void, unknown> {
    // Sprite_EffectGround_Blizzard (C_BattleField.unity): ребёнок юнита мага, scale 2, UI_WhiteGround 720×1280 / 100 ppu → 14.4 × 25.6 ед. по центру мага;
    // цвет (0, 0, 0, 0.2) в начале каждого цикла (Play_Blizzard_Com03 c:2092). Выключает его только Play_ColdSeasonEffect_End (c:2548, свойство 506) —
    // без 506 затемнение в оригинале держится до конца забега. Держим так же.
    if (!this.dim) this.dim = W.scene.add.rectangle(W.player.x, W.player.y, 14.4 * U, 25.6 * U, 0x000000, 1).setAlpha(0.2).setDepth(DEPTH.zone);
    yield this.genPSpeed;
    for (;;) {
      // ОТСТУПЛЕНИЕ «звездопад» (решение Дениса 2026-12-17, HOLES): в оригинале 10 волн × 5 сосулек через 0.045 с (50 за 0.45 с, «одновременно»).
      // У нас волны цикла идут раз в COSMOS_WAVE с «в фоне» (this.rain), а сам цикл ждёт, как в оригинале: 10 × 0.045 + 0.1 + PSpeed.
      // Так число сосулек в секунду, урон, точки и КД — как в оригинале; циклы накладываются → непрерывный дождь вместо залпов.
      this.rain.push({ t: 0, n: 0 });
      yield 10 * 0.045;   // Play_Blizzard_Com03 (C_Battle_AllyUnit.c:2033): после КАЖДОЙ из 10 волн WaitForSeconds(0.045), затем 0.1
      yield 0.1;
      yield this.genPSpeed * this.fifth();
    }
  }

  /** волна ульты 51: 5 сосулек BlizzardE (SV01 = 1..5) */
  private cosmosWave() {
    for (let k = 1; k <= 5; k++) {
      const x = W.player.x + rnd(-3.7, 3.7) * U, y = W.player.y - rnd(-5.9, 5.9) * U;
      const r = rnd(0.7, 0.85);
      const ex: Ex = { base: 0.33 * r, plus: 0.25, coll: 3, frames: EX105F, vb: 0.33 * r, vp: 0.25, anim: { f0: 0.04, f: 0.04, last: 0.08 } };
      const d = this.dmg * 3.25 * r * 0.85;   // урон фиксируется при Bullet_Create
      // BlizzardE_AnimationB: старт 20, 40 × 0.5, scale 1; Trail 0.6 с (+1 ед. вперёд, Trail.localPosition += right) — см. updateTrails
      this.fall(x, y, rnd(70, 75) * DEG, 20, 0.5, 40, NEEDLE_D[0], 1, 0, () => this.explode(x, y, d, ex, true, 6 * 0.04), NEEDLE_D, 0.06, 1);
    }
  }

  /** звездопад 51: у каждого цикла 10 волн раз в COSMOS_WAVE с */
  private updateRain(dt: number) {
    for (let i = this.rain.length - 1; i >= 0; i--) {
      const r = this.rain[i];
      r.t += dt;
      while (r.n < 10 && r.t >= r.n * COSMOS_WAVE) { this.cosmosWave(); r.n++; }
      if (r.n >= 10) this.rain.splice(i, 1);
    }
  }

  // ———— падения ————
  /** сосулька от (x, y) − dir·start ед., шаг step ед. за тик, n тиков; затем onLand */
  private fall(x: number, y: number, ang: number, start: number, step: number, n: number, tex: string, k: number, spin: number, onLand: () => void, frames?: string[], fdt = NEEDLE_DT, trailAhead?: number) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const im = this.img(tex, DEPTH.top, false).setRotation(spin ? Math.random() * 6.28 : ang).setScale(PX * k);
    im.setAlpha(SPRITE_BLIZZARD_A);   // Sprite_Blizzard.color.a = 0.88 (сцена C_BattleField): объект общий для A–E, код цвет не меняет
    let tr: Trail | undefined;
    if (trailAhead !== undefined) {
      const pts = Array.from({ length: TRAIL_N }, () => ({ x: 0, y: 0 }));
      const rope = W.scene.add.rope(x, y, 'bz_TrailD', undefined, pts, true).setDepth(DEPTH.fx - 0.1).setBlendMode(Phaser.BlendModes.ADD);
      tr = { rope, x: x - c * start * U, y: y - s * start * U, c, s, step, n, ahead: trailAhead, t: 0, land: -1 };
      this.trails.push(tr);
    }
    let i = 0, acc = 0;
    const place = () => im.setPosition(x - c * (start - step * i) * U, y - s * (start - step * i) * U);
    place();
    this.addVis(im, (v0, dt) => {
      acc += dt;
      if (frames) im.setTexture(frames[Math.floor(v0.t / fdt) % 3]);
      while (acc >= TICK && i < n) { acc -= TICK; i++; }
      place();
      if (spin) im.rotation += spin * dt;
      if (i >= n) { if (tr) tr.land = tr.t; onLand(); return false; }
      return true;
    });
  }

  /** ID 17: маг + (±2.72, ±3.45) ед., угол Random(−70°, −75°), 29 × 0.65 ед. */
  private shard() {
    const x = W.player.x + rnd(-2.72, 2.72) * U, y = W.player.y - rnd(-3.45, 3.45) * U;
    const d = this.dmg; // урон фиксируется при Bullet_Create (иначе берёт множитель «5-го каста» следующего цикла)
    this.fall(x, y, rnd(70, 75) * DEG, 20, 0.65, 29, NEEDLE[0], 1, 0, () => this.explode(x, y, d, EX17, true), NEEDLE);
  }

  /** 507 (ID 34): scale 1.5, 37 × 0.5 ед. (1.11 с) */
  private star() {
    const x = W.player.x + rnd(-2.72, 2.72) * U, y = W.player.y - rnd(-3.45, 3.45) * U;
    const d = this.dmg; // урон фиксируется при Bullet_Create (иначе берёт множитель «5-го каста» следующего цикла)
    this.fall(x, y, rnd(70, 75) * DEG, 20, 0.5, 37, STAR[0], 1.5, 0, () => this.explode(x, y, d, EX34, true), STAR);
  }

  /** 15 (ID 81): маг + (±3.5, ±5.5) ед., сосулька C (кадры C1..3 по 0.04 с) под −72…−78°, 33 × 0.55 ед., scale 2 */
  private winter() {
    const x = W.player.x + rnd(-3.5, 3.5) * U, y = W.player.y - rnd(-5.5, 5.5) * U;
    const d = this.dmg; // урон фиксируется при Bullet_Create (иначе берёт множитель «5-го каста» следующего цикла)
    this.fall(x, y, rnd(72, 78) * DEG, 20, 0.55, 33, NEEDLE_C[0], 2, 0, () => this.explode(x, y, d, EX81, true, WIN81), NEEDLE_C, 0.04);
  }

  // ———— взрывы ————
  /** Explosion_Animation: урон в окне коллайдера (по умолчанию 0.06 с), каждому врагу раз; кадры ≈0.6 с */
  private explode(x: number, y: number, dmg: number, ex: Ex, freeze: boolean, win = 0.06) {
    const sc = this.area * ex.base + ex.plus, half = (ex.coll / 2) * sc * U;
    const hits = new Set<number>();
    const onHit = freeze ? this.freezeHit : null;
    if (ex.anim) {
      // Explosion81_AnimationA/B, Explosion105_Animation: паузы кадров по коду, окно коллайдера win; масштаб картинки vb/vp
      const vs = this.area * ex.vb! + ex.vp!;
      let last = -1;
      W.fx.anim(x, y, ex.frames, ex.anim.f0, ex.anim.f, vs * PX, vs * PX, { last: ex.anim.last, hook: (img, t) => {
        // AnimationB: каждые 0.035 с (первый раз сразу) scale += 0.05·0.95ⁿ  →  Σ = 1 − 0.95ⁿ⁺¹; коллайдер — дочерний, растёт так же
        const grow = ex.exp ? 1 - Math.pow(0.95, Math.floor(t / 0.035) + 1) : 0;
        if (last < win) this.hitBox(x, y, ex.exp ? (ex.coll / 2) * (sc + grow) * U : half, dmg, hits, onHit);
        last = t;
        if (ex.exp) img.setScale((vs + grow) * PX);
      } });
      return;
    }
    // Explosion_Animation: кадр 1 (коллайдер) 0.06 с, дальше по 0.06 с; холст 380×380 → scale = (Area·Base + Plus)·PX
    this.hitBox(x, y, half, dmg, hits, onHit);   // окно коллайдера 0.06 с — урон разово в 1-й кадр
    W.fx.anim(x, y, ex.frames, 0.06, 0.06, sc * PX);
  }

  private hitBox(x: number, y: number, half: number, dmg: number, hits: Set<number>, onHit: ((e: Enemy) => void) | null) {
    if (!onHit) { boxDamage(x, y, 0, half, half, dmg, this.def.id, hits); return; }
    W.enemies.grid.query(x, y, half * 1.5, (e) => {
      if (hits.has(e.id) || Math.abs(e.x - x) > half + e.r || Math.abs(e.y - y) > half + e.r) return;
      hits.add(e.id);
      W.enemies.damage(e, dmg, 0, 0, this.def.id);
      onHit(e);
    });
  }

  /** Unit_Damage: FreezeTime × FreezeResistance; сопротивление одно на врага (C_Battle_EnemyUnit.c:10003), ×0.67 делает Enemies */
  private freezeHit = (e: Enemy) => {
    W.enemies.freeze(e, this.freezeT);
  };

  /** 508 (ID 50): маг + (±1.8, ±1.9) ед.; 3 взрыва подряд: scale 0.665·0.9, урон ×0.9ⁿ⁺¹, кадр 0.054 − 0.004n, коллайдер кадры 4–6 */
  private fire() {
    const x = W.player.x + rnd(-1.8, 1.8) * U, y = W.player.y - rnd(-1.9, 1.9) * U;
    const sc = 0.665 * 0.9, half = (2.25 / 2) * sc * U, base = this.dmg;
    const im = this.img(EX50F[0], DEPTH.fx, false).setPosition(x, y).setScale(PX * sc);
    let n = 0, t0 = 0, hits = new Set<number>(), dmg = base * 0.9;
    this.addVis(im, (v) => {
      const d = 0.054 - 0.004 * n, f = Math.floor((v.t - t0) / d) + 1;   // номер кадра 1..15
      if (f > 15) {
        n++; if (n > 2) return false;
        t0 = v.t; hits = new Set(); dmg *= 0.9;
        return true;
      }
      if (f >= 4 && f < 6) boxDamage(x, y, 0, half, half, dmg, this.def.id, hits);
      // кадры Explosion50_01..14, 15-е ожидание — пустое; масштаб и цвет по коду постоянные
      im.setVisible(f <= 14); if (f <= 14) im.setTexture(EX50F[f - 1]);
      return true;
    });
  }

  /** 12 (ID 29): маг + (±2.5, ±2.8) ед.; взрыв scale Area·0.4 + 0.2, коллайдер 3.2, кадры 11 × 0.04 с (коллайдер 3–8); SV01 = 2 → ещё 2 взрыва ×0.9 */
  private ether() {
    const x = W.player.x + rnd(-2.5, 2.5) * U, y = W.player.y - rnd(-2.8, 2.8) * U;
    this.etherBoom(x, y, this.dmg, this.area, 2);
  }

  private etherBoom(x: number, y: number, dmg: number, area: number, sv: number) {
    const sc = area * 0.4 + 0.2, half = (3.2 / 2) * sc * U, hits = new Set<number>();
    const im = this.img(EX29F[0], DEPTH.fx, false).setPosition(x, y).setScale(PX * sc);
    // Explosion29_Animation: цвет R,G = 0.3 / 0.4 / 0.5 (SV01 0 / 1 / 2), B = 1; кадр 1 белый, 2: +0.2, 3: +0.1, 4–11: сам цвет
    const c = sv === 0 ? 0.3 : sv === 1 ? 0.4 : 0.5;
    const tint = (d: number) => { const g = Math.round(Math.min(1, c + d) * 255); return (g << 16) | (g << 8) | 255; };
    this.addVis(im, (v) => {
      const f = Math.floor(v.t / 0.04) + 1;
      // 12-е ожидание — пустой кадр (Sprite_Trans), цепочка стартует после него (0.48 с)
      if (f === 12) { im.setVisible(false); return true; }
      if (f > 12) {
        if (sv - 1 > 0) for (let j = 0; j < 2; j++) this.etherBoom(x + rnd(-2.8, 2.8) * U, y - rnd(-3.2, 3.2) * U, dmg * 0.9, area * 0.9, sv - 1);
        return false;
      }
      if (f >= 3 && f < 8) boxDamage(x, y, 0, half, half, dmg, this.def.id, hits);
      im.setTexture(EX29F[f - 1]);
      if (f === 1) im.clearTint(); else im.setTint(tint(f === 2 ? 0.2 : f === 3 ? 0.1 : 0));
      return true;
    });
  }
}
export const BLIZZARD = defFromData(SPELL_BY_ID[17], (def) => new Blizzard(def, SPELL_BY_ID[17]));
