import Phaser from 'phaser';
import { DEPTH } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import type { Enemy } from '../../Enemies';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { Co, PX, U, TICK } from './_orig';
/** кадры лужи MeteorLand4A/B/C (полный холст 512 px, PPU 100); грузятся в GameScene.preload */
export const LAVA_LOAD: [string, string][] = [
  ['lv_a', 'vfx/lava/orig/MeteorLand4A.webp'],
  ['lv_b', 'vfx/lava/orig/MeteorLand4B.webp'],
  ['lv_c', 'vfx/lava/orig/MeteorLand4C.webp'],
  // слияние 21 (ID 5): MeteorLand05A/B/C, холст 720 px (spritedata/sprite_ui, Start_MeteorLand case 5 → sprite +0x408)
  ['lv5_a', 'vfx/lava/orig/MeteorLand5A.webp'],
  ['lv5_b', 'vfx/lava/orig/MeteorLand5B.webp'],
  ['lv5_c', 'vfx/lava/orig/MeteorLand5C.webp'],
  // слияние 56 (ID 8): MeteorLand06A/B/C, холст 512 px (AnimationG: sprite +0x420/0x428/0x430)
  ['lv6_a', 'vfx/lava/orig/MeteorLand6A.webp'],
  ['lv6_b', 'vfx/lava/orig/MeteorLand6B.webp'],
  ['lv6_c', 'vfx/lava/orig/MeteorLand6C.webp'],
  // ульта 56 (AnimationH, C_Battle_AllyMeteorLand.c:760): sprite +0x438/0x440/0x448 = MeteorLand7A/B/C
  ['lv7_a', 'vfx/lava/orig/MeteorLand7A.webp'],
  ['lv7_b', 'vfx/lava/orig/MeteorLand7B.webp'],
  ['lv7_c', 'vfx/lava/orig/MeteorLand7C.webp'],
];
const TEX7: [string, string, string] = ['lv7_a', 'lv7_b', 'lv7_c'];

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** радиус круга точек и шаг 30° (Play_LavaField) */
const RING = 4.0, STEP = 0.5236;
/** пауза между лужами */
const GAP = 0.3;
/** 533: SV02 = HitDamageRatioNum (эффект 592 = 5 → 0.05), не больше 6 стопок */
const MELT = 0.05, MELT_MAX = 6;
/** 148 Сера (эффект 593): LavaFieldSizeExpandRatioNum = 0.03 (StartInformation_B @0x11cac70). У свойства 535 роста нет: его эффект 591 — это КД +50 % */
const SULFUR_EXPAND = 0.03;

// ——— вид: MeteorLand4A/B/C, холст 512 px: в игре localScale × PX на px холста ———
type Kind = 'base' | 'furnace' | 'sun';
const TEX: Record<Kind, [string, string, string]> = {
  base: ['lv_a', 'lv_b', 'lv_c'],
  furnace: ['lv5_a', 'lv5_b', 'lv5_c'],
  sun: ['lv6_a', 'lv6_b', 'lv6_c'],
};

interface Pool {
  kind: Kind; x: number; y: number; t: number;
  sc: number; coll: number; expand: number; expT: number;
  dmg: number; dmgExpand: number;
  life: number; hits: Set<number>;
  /** C56: курс, скорость (ед./тик), время последнего тика, номер тика, номер цикла кадров (для сброса списка ударов) */
  ang: number; v: number; acc: number; n: number; cyc: number;
  /** ульта 56: AnimationH — кадры MeteorLand7, скорость растёт +0.0005 за цикл вместо −0.0005 */
  h: boolean;
  img: Phaser.GameObjects.Image;
}

/**
 * #20 Лавовая область — 1:1 по коду оригинала (docs/orig/spells/lava.md, карточка tasks/lava.md):
 * Play_LavaField: wait(PSpeed); цикл: 12 точек на круге 4 ед. (227 px) вокруг мага, шаг 30°; Num луж в случайные точки
 * без повторов, ± Random(−2, 2) ед. по осям, по одной через 0.3 с; затем wait(PSpeed + Time) — КД после окончания.
 * Лужа (MeteorLand ID 4): scale Size·0.5 + 0.35, коллайдер КВАДРАТ 2.5 × scale (121 px); появление 11 × 0.06 с без урона,
 * Time 6 с — кадры A/B/C по 0.15 с, импульс в окне кадра A (раз в 0.45 с, каждый враг раз за импульс), угасание 11 × 0.06 с.
 * Свойства: 533 Плавление (каждое попадание лужи: стопка +5 % получаемого врагом урона, до 6; не спадает),
 * 534 Кратер (только числа), 535 Излияние магмы (одна лужа: Size +30 п.п. за каждую; роста со временем нет).
 * Слияния (числа карточки; полностью — партия 6): 21 Доменная печь (под магом, рост урона и размера), 56 Эра Солнца (катятся от мага).
 */
class Lava extends DataSpell {
  private co: Co | null = null;
  private pools: Pool[] = [];
  private spare: Phaser.GameObjects.Image[] = [];
  /** 533: id врага → [стопки, базовый hitRatio] */
  private melt = new Map<number, [number, number]>();
  /** Obj_EffectGround_LavaField (Play_LavaField_Com02): оранжевая подложка на весь экран, цвет (1, 0.2, 0), t с начала каста, −1 — выкл */
  private glow: Phaser.GameObjects.Rectangle | null = null;
  private glowT = -1;
  /** ульта 56: подложка горит постоянно (1, 0.35, 0, 0.2) */
  private glowUlt = false;
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  /** Num до пересчёта 535 (534 — ×2 из данных) */
  private get numRaw(): number { return this.count; }
  private get num(): number { return this.hasProp(535) ? 1 : this.numRaw; }
  /** Size = (100 + SizeU + MSizeU + 535: Num·30)% */
  private get size(): number {
    const bonus = this.hasProp(535) ? this.numRaw * 30 : 0;
    return Math.round(100 + this.pctOf('size') + W.stats.size * 100 + bonus) / 100;
  }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 5) * this.cdGlobal); }
  private get time(): number { return this.durSec; }

  onChange() {
    super.onChange();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    for (const p of this.pools) p.img.destroy();
    for (const i of this.spare) i.destroy();
    this.pools = []; this.spare = []; this.co = null;
    this.melt.clear();
    this.glow?.destroy(); this.glow = null;
  }

  /** подложка Com02 (C_Battle_AllyUnit.c:14816): 11 × 0.03 с α 0.01·i → 0.1; держится 3 с; затем 11 × 0.03 с α 0.1 − 0.01·i и выкл */
  private updateGlow(dt: number) {
    if (this.glowUlt && !this.ult(56)) this.glowUlt = false;
    if (this.glowUlt) {
      if (!this.glow) this.glow = W.scene.add.rectangle(0, 0, 1, 1, 0xff5900).setOrigin(0).setDepth(DEPTH.zone - 0.1);
      const v = W.scene.cameras.main.worldView;
      this.glow.setVisible(true).setPosition(v.x, v.y).setSize(v.width, v.height).setFillStyle(0xff5900, 0.2);
      return;
    }
    if (this.glowT < 0) { this.glow?.setVisible(false); return; }
    this.glowT += dt;
    const t = this.glowT, RAMP = 11 * 0.03, HOLD = 3.0;
    let a: number;
    if (t < RAMP) a = 0.01 * Math.min(10, Math.floor(t / 0.03));
    else if (t < RAMP + HOLD) a = 0.1;
    else {
      const i = Math.floor((t - RAMP - HOLD) / 0.03);
      if (i > 10) { this.glowT = -1; this.glow?.setVisible(false); return; }
      a = 0.1 - 0.01 * i;
    }
    if (!this.glow) this.glow = W.scene.add.rectangle(0, 0, 1, 1, 0xff3300).setOrigin(0).setDepth(DEPTH.zone - 0.1);
    const v = W.scene.cameras.main.worldView;
    this.glow.setVisible(true).setPosition(v.x, v.y).setSize(v.width, v.height).setFillStyle(0xff3300, a);
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    this.updateGlow(dt);
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      if (!this.step(p, dt)) {
        p.img.setVisible(false); this.spare.push(p.img);
        this.pools[i] = this.pools[this.pools.length - 1]; this.pools.pop();
      }
    }
  }

  // ———— Play_LavaField ————
  private *loop(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const n = this.num;
      if (this.hasCombo(21)) {
        // Com01: лужа прямо под магом, паузы 0.5 с; wait PSpeed + Time + 0.6
        for (let i = 0; i < n; i++) { this.make('furnace', W.player.x, W.player.y, 0); if (i + 1 < n) yield 0.5; }
        yield (this.pSpeed + this.time + 0.6) * this.fifth();
        continue;
      }
      if (this.hasCombo(56) && this.ult(56)) {
        // Com02, ветка ульты 56 (C_Battle_AllyUnit.c:14816, List_ApplyUltimateON.Contains(0x38)): подложка сразу (1, 0.35, 0, 0.2) и больше не гаснет;
        // Num луж сразу: start Random(−50, 50)°, шаг 360/Num, ± Random(−5, 5)°; Wait(1.75); затем Wait(PSpeed) (синергия ×0.5)
        const start = rnd(-50, 50), step = 360 / n;
        this.glowUlt = true; this.glowT = -1;
        for (let k = 1; k <= n; k++) this.make('sun', W.player.x, W.player.y, -(start + k * step + rnd(-5, 5)) * Math.PI / 180);
        yield 1.75;
        yield this.pSpeed * this.fifth();
        continue;
      }
      if (this.hasCombo(56)) {
        // Com02 (C_Battle_AllyUnit.c:14816, ветка без ультимейта): подложка растёт 11 × 0.03 с, и только потом
        // Num лужей: start Random(−50, 50)°, шаг 360/Num, ± Random(−5, 5)°; держится Wait(3.0), гаснет 11 × 0.03 с, затем Wait(PSpeed)
        const start = rnd(-50, 50), step = 360 / n;
        this.glowT = 0;
        yield 11 * 0.03;
        for (let k = 1; k <= n; k++) this.make('sun', W.player.x, W.player.y, -(start + k * step + rnd(-5, 5)) * Math.PI / 180);
        yield 3.0 + 11 * 0.03;
        yield this.pSpeed * this.fifth();
        continue;
      }
      const P = W.player;
      let avail: { x: number; y: number }[] = [];
      for (let i = 0; i < n; i++) {
        if (!avail.length) for (let k = 0; k < 12; k++) avail.push({ x: P.x + Math.cos(k * STEP) * RING * U, y: P.y + Math.sin(k * STEP) * RING * U });
        const p = avail.splice((Math.random() * avail.length) | 0, 1)[0];
        this.make('base', p.x + rnd(-2, 2) * U, p.y + rnd(-2, 2) * U, 0);
        yield GAP;
      }
      yield (this.pSpeed + this.time) * this.fifth();
    }
  }

  private make(kind: Kind, x: number, y: number, ang: number) {
    // Bullet_Create case 0x6e (C_Battle_AllyUnit.c:41825): у «солнца» Size × Random(0.9, 1.1) на каждую лужу
    const S = this.size * (kind === 'sun' ? rnd(0.9, 1.1) : 1);
    const h = kind === 'sun' && this.ult(56);
    const sulfur = (W.stats.artFx[593] ?? 0) > 0 ? SULFUR_EXPAND : 0;
    let sc = S * 0.5 + 0.35, coll = 2.5, expand = sulfur * 0.33, dmgExpand = 0, v = 0;
    if (kind === 'furnace') { sc = S * 0.35 + 0.025; coll = 5; expand = (sulfur + 0.08) * 0.33; dmgExpand = 0.25 * 0.33; }
    if (kind === 'sun') { sc = S * 0.15 + 0.35; coll = 3.65; v = 0.04; }
    // AnimationG (C_Battle_AllyMeteorLand.c:471): первый толчок на 1.5 ед. по курсу, затем тот же тик 0 со скоростью 0.04
    if (kind === 'sun') { x += Math.cos(ang) * (1.5 + v) * U; y += Math.sin(ang) * (1.5 + v) * U; }
    const img = (this.spare.pop() ?? W.scene.add.image(0, 0, TEX[kind][0])).setTexture((h ? TEX7 : TEX[kind])[0]).setVisible(true)
      .setDepth(DEPTH.zone).setPosition(x, y).setAlpha(0).setTint(0x000000).setRotation(kind === 'sun' ? ang : 0);
    const p: Pool = {
      kind, x, y, t: 0, sc, coll, expand, expT: -0.33, dmg: this.dmg * (h ? 2.5 : 1), dmgExpand, h, life: this.time,
      hits: new Set(), ang, v, acc: 0, n: 0, cyc: -1, img,
    };
    this.pools.push(p);
  }

  /** MeteorLand_DurationC + AnimationC (+ Expand, + качение C56); false — в пул */
  private step(p: Pool, dt: number): boolean {
    p.t += dt;
    const APPEAR = 11 * 0.06, end = APPEAR + p.life, FADE = 11 * 0.06;
    if (p.t >= end + FADE) return false;
    // C56 (AnimationG): тик 0.03 с — сдвиг на v; раз в 6 тиков (цикл кадров A/B/C) v = max(0.01, v − 0.0005) перед сдвигом
    if (p.kind === 'sun') {
      while (p.acc + TICK <= p.t) {
        p.acc += TICK; p.n++;
        // ульта 56 (AnimationH): тот же цикл, но v + 0.0005 — солнце разгоняется
        if (p.n % 6 === 0) p.v = Math.max(0.01, p.v + (p.h ? 0.0005 : -0.0005));
        p.x += Math.cos(p.ang) * p.v * U; p.y += Math.sin(p.ang) * p.v * U;
      }
    }
    // Expand: каждые 0.33 с
    if (p.expand > 0 || p.dmgExpand > 0) {
      while (p.expT + 0.33 <= p.t) {
        p.expT += 0.33;
        p.sc += p.expand; p.expand = Math.min(1, Math.max(0.008, p.expand * 0.98));
        if (p.dmgExpand > 0) { p.dmg += this.dmg * p.dmgExpand; p.dmgExpand *= 0.98; }
      }
    }
    // ОТСТУПЛЕНИЕ (Тип Б, отчёт Дениса 2026-12-20): солнца ульты 56 растут в полёте — плавно, с убывающим приростом;
    // к концу размер F(L) = 3 − 2^(2 − L): 2 с → ×2, 3 с → ×2.5, 4 с → ×2.75 (L — время жизни, с); хитбокс растёт вместе
    const g = p.h ? this.grow56(p.t / (APPEAR + p.life), p.life) : 1;
    // вид: появление (0.1·i), кадры A/B/C по 0.15 с, угасание
    let a = 1, c = 1;
    if (p.t < APPEAR) { const i = Math.min(10, Math.floor(p.t / 0.06)); a = c = 0.1 * i; }
    else if (p.t >= end) { const i = Math.min(10, Math.floor((p.t - end) / 0.06)); c = Math.max(0, (5 - i) * 0.2); a = (10 - i) * 0.1; }
    const ph = p.t % 0.45, frame = ph < 0.15 ? 0 : ph < 0.3 ? 1 : 2;
    // кадры: у луж 4/5 — A/B/C по 0.15 с (AnimationC/D); у «солнца» 56 — по 2 тика × 0.03 с = 0.06 с, цикл 0.18 с (AnimationG, 6 тиков)
    const vf = p.kind === 'sun' ? Math.floor((p.t % 0.18) / 0.06) : frame;
    const k = Math.round(Math.min(1, c) * 255);
    p.img.setTexture((p.h ? TEX7 : TEX[p.kind])[Math.min(2, vf)]).setPosition(p.x, p.y)
      .setScale(PX * p.sc * g).setAlpha(Math.max(0, Math.min(1, a))).setTint((k << 16) | (k << 8) | k);
    // урон: коллайдер ON в окне кадра A, пока AttackON; список очищается в начале цикла
    // «солнце» (AnimationG): коллайдер включается в начале цикла из 6 тиков (если AttackON) на 2 тика; список сбрасывается раз в 3 цикла (0.54 с)
    let on: boolean;
    if (p.kind === 'sun') {
      const m = Math.floor(p.t / 0.18 + 1e-9), tc = m * 0.18;
      if (m !== p.cyc) { p.cyc = m; if (m % 3 === 0) p.hits.clear(); }
      on = p.t - tc < 0.06 && tc >= APPEAR - 1e-6 && tc < end;
    } else {
      if (ph < dt) p.hits.clear();
      on = frame === 0 && p.t >= APPEAR && p.t < end;
    }
    if (on) {
      const h = (p.coll * p.sc * g / 2) * U;
      W.enemies.grid.query(p.x, p.y, h * 1.42, (e) => {
        if (p.hits.has(e.id)) return;
        if (Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) > h + e.r) return;
        p.hits.add(e.id);
        W.enemies.damage(e, p.dmg, 0, 0, this.def.id);
        if (this.hasProp(533)) this.meltHit(e);
      });
    }
    return true;
  }

  /** рост солнца ульты 56: u — доля пути (0…1), L — время жизни; кривая 1 − e^(−2.5u), нормированная к 1 */
  private grow56(u: number, L: number): number {
    const F = Math.max(1, 3 - Math.pow(2, 2 - L));
    const K = 2.5, q = (1 - Math.exp(-K * Math.min(1, Math.max(0, u)))) / (1 - Math.exp(-K));
    return 1 + (F - 1) * q;
  }

  /** 533 Unit_Damage: Melt_DebuffCount ≤ 5 → ++, HitDamageRatio = (1 + n·0.05)·база */
  private meltHit(e: Enemy) {
    if (!e.alive) return;
    let m = this.melt.get(e.id);
    if (!m) { m = [0, e.hitRatio]; this.melt.set(e.id, m); }
    if (m[0] >= MELT_MAX) return;
    m[0]++;
    e.hitRatio = (1 + m[0] * MELT) * m[1];
    if (this.melt.size > 800) for (const [id] of this.melt) if (!W.enemies.list.some((x) => x.alive && x.id === id)) this.melt.delete(id);
  }
}

export const LAVA = defFromData(SPELL_BY_ID[20], (def) => new Lava(def, SPELL_BY_ID[20]));
