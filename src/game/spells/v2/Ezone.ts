import Phaser from 'phaser';
import { DEPTH } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import type { Enemy } from '../../Enemies';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { Co, PX, U } from './_orig';

const DEG = Math.PI / 180;

// ——— кадры оригинала (холст 720×720, PPU 100) + заглушки слияний 20 / 36 ———
const T = { zone: ['ez_1a', 'ez_1b', 'ez_1c'], zone3: ['ez_3a', 'ez_3b', 'ez_3c'], zone4: ['ez_4a', 'ez_4b', 'ez_4c'] };
const FIRE = Array.from({ length: 14 }, (_, i) => `ez_fr${i + 1}`);
const ZONE_PX = 720;
/** 20: Incinerate27_01..08 (509×309 … 352×543), pivot (x, y от низа) — кадр сам «смотрит» в свою сторону, спрайт не вращается */
const INC = Array.from({ length: 8 }, (_, i) => `Incinerate27_0${i + 1}`);
const INC_PIV: [number, number][] = [[0.436, 0.003], [0.588, 0.129], [0.814, 0.434], [0.85, 0.607], [0.567, 0.799], [0.445, 0.873], [0.239, 0.568], [0.116, 0.449]];
/** 36: FireRing21..34; 21 и 22 меньше 100 px — сглажены ×4 (smooth_small.py, ключ _s, масштаб /4) */
const RING = Array.from({ length: 14 }, (_, i) => `FireRing${21 + i}${i < 2 ? '_s' : ''}`);
const RING_PIV: [number, number][] = [[-1.634, 2.613], [-0.785, 1.646], [-0.427, 1.244], [-0.109, 0.916], [0.18, 0.597], [0.287, 0.493], [0.321, 0.429], [0.352, 0.36], [0.38, 0.332], [0.386, 0.288], [0.401, 0.207], [0.41, 0.197], [0.411, 0.146], [0.412, 0.145]];
/** 6 SpecialSprite шестиугольника (SpecialGround): позиция (ед.) и поворот z (°, по кватернионам сцены: 0, −60, −120, 180, 120, 60 — Unity против часовой, т.е. по часовой на экране) */
const HEX: [number, number, number][] = [[-1.6035, 1.601, 0], [0.5863, 2.1908, -60], [2.189, 0.5873, -120], [1.6024, -1.6022, 180], [-0.5865, -2.19, 120], [-2.1903, -0.5874, 60]];
const D = 'vfx/ezone/orig/';
/** ключи → пути (от public) для GameScene.preload */
export const EZONE_LOAD: [string, string][] = [
  ...['A', 'B', 'C'].map((l, i): [string, string] => [T.zone[i], `${D}ElectricZone1${l}.webp`]),
  ...['A', 'B', 'C'].map((l, i): [string, string] => [T.zone3[i], `${D}ElectricZone3${l}.webp`]),
  ...['A', 'B', 'C'].map((l, i): [string, string] => [T.zone4[i], `${D}ElectricZone4${l}.webp`]),   // 57: ApplyID_ElectricZone = 4
  ...FIRE.map((k, i): [string, string] => [k, `${D}FireRing${i + 1}.webp`]),
  ...INC.map((k): [string, string] => [k, `${D}${k}.webp`]),
  ...RING.map((k): [string, string] => [k, `${D}${k}.webp`]),
];

/** Ширина «спицы» слияния 20 (Unity: Add01 — тег 2; Add02, Add03 — теги 3, 4, scale 0.6) */
const SPOKE_PHASE = [1, 3.8, 3.0, 5.8];
const SPOKE_ANG = [25, 70, 115, 160, 205, 250, 295, 340];
/** 427: размер коллайдера по кадрам FireRing1..14 (по 0.05 с) */
const FIRE_COLL = [1.1, 1.5, 1.9, 2.6, 3.8, 3.9, 4.0, 4.2, 4.3, 4.35, 4.38, 4.4, 0, 0];
/** 36: размер коллайдера и паузы по кадрам FireRing21..34; урон до кадра 31 включительно */
const ICE_COLL = [1.25, 1.75, 2.3, 3.0, 4.3, 4.85, 5.15, 5.35, 5.6, 5.8, 6.0, 6.0, 6.0, 6.0];
const ICE_WAIT = [0.03, 0.03, 0.03, 0.03, 0.04, 0.04, 0.04, 0.04, 0.04, 0.05, 0.04, 0.03, 0.03, 0.03];

/** коллайдер: центр, угол, половины сторон; список задетых за импульс */
interface Coll { follow?: () => void; on: boolean; x: number; y: number; a: number; hl: number; hw: number; hits: Set<number>; dmg: number; img: Phaser.GameObjects.Image | null }

/**
 * #8 Область электротока — 1:1 по коду оригинала (docs/orig/spells/ezone.md, карточка tasks/ezone.md).
 * Зона включается сразу (КД нет). Масштаб Cul = 0.4·Area + 0.2 (Area ≥ 0.2); кольцо ElectricZone1A 676 px × Cul (230 px на ур.1);
 * хитбокс — КВАДРАТ 5.5·Cul по осям мира (187 px). Play_ElectricZone_Attack: список задетых очищается, коллайдер ON 0.03 с,
 * OFF, wait ADelay (0.25 с, ≥ 0.088) → период ≈ 0.28 с, каждый враг раз за импульс, отброса нет. Анимация: 3 кадра по 0.09 с.
 * 426 ЭМИ: у врага счётчик, 4-й удар — стан 0.2 с × StunRes, StunRes ×0.67. 427 Огненная аура: Cul ×1.33, цикл
 * «14 кадров по 0.05 с с ростом коллайдера 1.1 → 4.4, затем wait ADelay (×3)», раз на врага за цикл.
 * Слияния (по библии §8): 20 Отладка молний (4 «спицы», ADelay 0.05), 36 Ледяное сердце (кольцо штампуется у мага, n = 1..4,
 * заморозка 0.2 с), 37 Мейснер (квадрат 5.8, 4-й удар ×10 и сдвиг от центра зоны — решение Дениса, в оригинале баг),
 * 57 Разрушитель (квадрат 6, 3 с работы, затем 0.4 + 5 с пауза).
 */
class Ezone extends DataSpell {
  private co: Co[] = [];
  private mode = -1;
  private colls: Coll[] = [];
  /** счётчик ЭМИ и сопротивления стану/заморозке по врагам (id → значение) */
  private emp = new Map<number, number>();
  private stunRes = new Map<number, number>();
  private frzRes = new Map<number, number>();
  private aniT = 0;
  private aniF = 0;
  /** вид зоны: видна ли, кадр, масштаб */
  private zoneOn = true;
  private zoneTex = T.zone[0];
  /** 36: зона стоит в точке залпа */
  private park: { x: number; y: number } | null = null;
  /** 36: шесть дуг SpecialSprite01..06 */
  private ring: Phaser.GameObjects.Image[] = [];

  // ———— числа (StartInformation_B) ————
  private get area(): number { return Math.max(0.2, Math.round(100 + this.pctOf('size') + W.stats.size * 100) / 100); }
  /** масштаб зоны (localScale корня) */
  private get cul(): number {
    const A = this.area;
    if (this.hasCombo(20)) return (0.4 * A + 0.2) * 1.35;
    // 36 (StartInformation_B @0x11dd59c–0x11dd5d0): CulElectricZoneArea (static +0x16c, = 0.4·A + 0.2) → Cul·0.5 + 0.5
    if (this.hasCombo(36)) return (0.4 * A + 0.2) * 0.5 + 0.5;
    // 37 (StartInformation_B @0x11dd6f0–0x11dd758): localScale = текущий localScale (= Cul = 0.4·A + 0.2) · 0.55 + 0.55, а не Area
    if (this.hasCombo(37)) return (0.4 * A + 0.2) * 0.55 + 0.55;
    // 57 (@0x11df470–0x11df4a4): get_localScale (= Cul, задан @0x11cf1e4) · 0.7 + 0.3
    if (this.hasCombo(57)) return (0.4 * A + 0.2) * 0.7 + 0.3;
    if (this.hasProp(427)) return (0.4 * A + 0.2) * 1.33;
    return 0.4 * A + 0.2;
  }
  /** сторона квадрата коллайдера в локальных ед. */
  private get box(): number { return this.hasCombo(37) ? 5.8 : this.hasCombo(57) ? 6 : 5.5; }
  /** ElectricZone_ADelay: 0.25 × множители (слияние 20: 0.02 × множители + 0.03) */
  private get aDelay(): number {
    const base = this.data.base.tick ?? 0.25;
    const k = this.tickSec / base;
    const bat = 1 - (W.stats.artFx[296] ?? 0) / 100;   // 130 Батарея: интервал −15 %
    if (this.hasCombo(20)) return 0.02 * k * bat + 0.03;
    return Math.max(0.088, base * k * bat);
  }
  private get kind(): number {
    for (const c of [20, 36, 57]) if (this.hasCombo(c)) return c;
    return this.hasProp(427) ? 427 : 0;
  }

  onChange() {
    super.onChange();
    const k = this.kind;
    if (k === this.mode && this.co.length) return;
    this.mode = k;
    this.clearColls();
    this.park = null;
    this.zoneOn = true;
    if (k === 20) this.co = [0, 1, 2, 3].map((i) => new Co(this.spoke(i)));
    else if (k === 36) this.co = [new Co(this.heart())];
    else if (k === 57) this.co = [new Co(this.attack()), new Co(this.destroyer())];
    else if (k === 427) this.co = [new Co(this.fireRing())];
    else this.co = [new Co(this.attack())];
  }

  destroy() { this.clearColls(); this.co = []; }

  private clearColls() {
    for (const c of this.colls) c.img?.destroy();
    this.colls = [];
    for (const im of this.ring) im.destroy();
    this.ring = [];
  }

  private coll(withImg = true): Coll {
    const img = withImg ? W.scene.add.image(0, 0, T.zone[0]).setDepth(DEPTH.zone + 0.2).setBlendMode(Phaser.BlendModes.NORMAL) : null;   // материал EffectSprite_Mat — обычная альфа (не ADD)
    const c: Coll = { on: false, x: 0, y: 0, a: 0, hl: 0, hw: 0, hits: new Set(), dmg: 0, img };
    this.colls.push(c);
    return c;
  }

  update(dt: number) {
    if (!this.co.length) this.onChange();
    if (this.emp.size > 2000) { this.emp.clear(); this.stunRes.clear(); this.frzRes.clear(); }
    for (const c of this.co) c.update(dt);
    // Play_ElectricZone_Animation: кадры A/B/C по AniDelay 0.09 с (независимо от ударов)
    this.aniT += dt;
    while (this.aniT >= 0.09) { this.aniT -= 0.09; this.aniF = (this.aniF + 1) % 3; }
    for (const c of this.colls) { c.follow?.(); this.collide(c); }
  }

  /** урон по квадрату/спице коллайдера: каждый враг — раз за импульс (List_EnemyUnitID_Damage) */
  private collide(c: Coll) {
    if (!c.on || c.hl <= 0) return;
    const cs = Math.cos(c.a), sn = Math.sin(c.a);
    W.enemies.grid.query(c.x, c.y, Math.hypot(c.hl, c.hw), (e) => {
      if (c.hits.has(e.id)) return;
      const dx = e.x - c.x, dy = e.y - c.y;
      const lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
      const qx = Math.max(-c.hl, Math.min(c.hl, lx)), qy = Math.max(-c.hw, Math.min(c.hw, ly));
      if ((lx - qx) ** 2 + (ly - qy) ** 2 > e.r * e.r) return;
      c.hits.add(e.id);
      this.hit(e, c.dmg);
    });
  }

  private hit(e: Enemy, dmg: number) {
    if (this.hasProp(426)) {
      // Unit_Damage, SV01 = 426: удары 1–3 копят счётчик, 4-й — стан 0.2 с × StunRes, StunRes ×0.67
      const n = this.emp.get(e.id) ?? 0;
      if (n <= 2) this.emp.set(e.id, n + 1);
      else {
        this.emp.set(e.id, 0);
        const r = this.stunRes.get(e.id) ?? 1;
        if (r > 0) W.enemies.stun(e, 0.2 * r);
        this.stunRes.set(e.id, r * 0.67);
        if (this.hasCombo(37)) { dmg *= 10; this.meissner(e); }
      }
    }
    W.enemies.damage(e, dmg, 0, 0, this.def.id);
    if (this.mode === 36) {
      const r = this.frzRes.get(e.id) ?? 1;
      if (r > 0) W.enemies.freeze(e, 0.2 * r);
      this.frzRes.set(e.id, r * 0.67);
    }
  }

  /**
   * 37 Мейснер: в оригинале сдвиг считается от точки (10037, 0) — баг (почти ноль). По решению Дениса (2026-11-26)
   * — «как задумано»: от центра зоны, формулой той же ветки: k = clamp(0.3 / Δ, ±1.2) ед. по каждой оси (Δ = 0 → 3 → 1.2),
   * один мгновенный сдвиг; сопротивление отбросу врага = 1.
   */
  private meissner(e: Enemy) {
    const P = W.player;
    const dx = (P.x - e.x) / U, dy = (P.y - e.y) / U;
    const k = (d: number) => Math.max(-1.2, Math.min(1.2, d === 0 ? 3 : 0.3 / d));
    e.x -= k(dx) * U; e.y -= k(dy) * U;
  }

  /** зона следует за магом: квадрат 5.5·Cul по осям мира */
  private placeZone(c: Coll, side: number, tex: string, texPx: number, scale: number, tint = 0xffffff) {
    const P = W.player, x = this.park ? this.park.x : P.x, y = this.park ? this.park.y : P.y;
    c.x = x; c.y = y; c.a = 0; c.hl = c.hw = side / 2 * U;
    c.img?.setTexture(tex).setPosition(x, y).setVisible(this.zoneOn).setTint(tint)
      .setDisplaySize(texPx * PX * scale, texPx * PX * scale);
  }

  // ———— Play_ElectricZone_Attack (база, 425, 426, 37, 57) ————
  private *attack(): Generator<number, void, unknown> {
    const c = this.coll();
    c.follow = () => this.zoneFrame(c);
    for (;;) {
      if (!this.zoneOn) { c.on = false; yield 0.03; continue; }
      c.hits.clear(); c.dmg = this.dmg; c.on = true;
      yield 0.03;
      c.on = false;
      yield this.aDelay;
    }
  }

  private zoneFrame(c: Coll) {
    const cul = this.cul;
    // 37 (@0x11dd6e8): SpriteRenderer.color = (1,1,1,1) перекрывает бирюзовый тинт 426; материал EffectSprite (обычная альфа), не ADD
    const tint = this.hasCombo(37) ? 0xffffff : this.hasProp(426) ? 0x00ffc7 : this.hasCombo(57) ? 0xadf7ff : 0xffffff;
    this.placeZone(c, this.box * cul, (this.hasCombo(37) ? T.zone3 : this.hasCombo(57) ? T.zone4 : T.zone)[this.aniF], ZONE_PX, cul, tint);
  }

  // ———— Play_ElectricZone_Com04_Active (57 Разрушитель): N·(2·3 кадра по 0.075 + 0.03) работы, затем 0.4 + 5 с ————
  private *destroyer(): Generator<number, void, unknown> {
    for (;;) {
      const N = Math.floor(3 * W.stats.durMul * 4.25 * 0.5);
      this.zoneOn = true;
      yield N * (6 * 0.075 + 0.03);
      this.zoneOn = false;
      yield 0.4;
      yield 5 * this.cdGlobal;
    }
  }

  // ———— Play_FireRing_Animation (427) ————
  private *fireRing(): Generator<number, void, unknown> {
    const c = this.coll();
    c.follow = () => { c.x = W.player.x; c.y = W.player.y; c.img?.setPosition(c.x, c.y); };
    for (;;) {
      c.hits.clear(); c.dmg = this.dmg; c.on = true;
      for (let f = 0; f < 14; f++) {
        const cul = this.cul, P = W.player;
        c.x = P.x; c.y = P.y; c.a = 0; c.hl = c.hw = FIRE_COLL[f] * cul / 2 * U;
        c.img?.setTexture(FIRE[f]).setVisible(true).setPosition(P.x, P.y).setAlpha(1).clearTint()
          .setDisplaySize(ZONE_PX * PX * cul, ZONE_PX * PX * cul);
        yield 0.05;
      }
      c.on = false; c.hl = 0; c.img?.setVisible(false);
      yield this.aDelay;
    }
  }

  // ———— Play_ElectricZone_Com01_Animation (20 Отладка молний): 4 «спицы» ————
  private *spoke(i: number): Generator<number, void, unknown> {
    const c = this.coll();
    // Add01..03 без спрайта до первого кадра; материал EffectSprite = обычная альфа
    c.img?.setBlendMode(Phaser.BlendModes.NORMAL).setVisible(false);
    const dir = i < 2 ? 1 : -1, sub = i >= 2 ? 0.6 : 1;
    let th = 0, r = 0;
    // коллайдер — центр (0, 2.45) в повёрнутом кадре; картинка — у мага (pivot кадра в центре зоны)
    c.follow = () => { c.x = W.player.x - Math.sin(th) * r; c.y = W.player.y - Math.cos(th) * r; c.img?.setPosition(W.player.x, W.player.y); };
    yield 0.1 + this.aDelay * SPOKE_PHASE[i];
    for (;;) {
      c.hits.clear(); c.dmg = this.dmg; c.on = true;
      for (let k = 0; k < SPOKE_ANG.length; k++) {
        const S = this.cul * sub;
        th = dir * SPOKE_ANG[k] * DEG;
        // BoxCollider (2.2, 0.35·Cul), центр (0, 2.45) в повёрнутом кадре; экран: y вниз
        r = 2.45 * S * U;
        c.follow!(); c.a = -th;
        c.hl = 2.2 * S / 2 * U; c.hw = 0.35 * this.cul * S / 2 * U;
        // Add02/Add03 — flipX (зеркало вокруг pivot = отрицательный scaleX), α 0.925
        c.img?.setTexture(INC[k]).setOrigin(INC_PIV[k][0], 1 - INC_PIV[k][1]).setVisible(true).setRotation(0).setAlpha(0.925)
          .setScale(S * PX * -dir, S * PX);
        yield this.aDelay;
      }
    }
  }

  // ———— Play_FrozenHeart_Animation (36 Ледяное сердце) ————
  private *heart(): Generator<number, void, unknown> {
    const c = this.coll(false);
    // 6 SpecialSprite (SpecialGround): Obj_ElectricZone стоит в точке залпа, масштаб корня — на детей; материал — обычная альфа
    const sp = HEX.map(() => W.scene.add.image(0, 0, RING[12]).setDepth(DEPTH.zone + 0.2).setBlendMode(Phaser.BlendModes.NORMAL));
    this.ring = sp;
    // кадр на всех шести дугах; последний (FireRing34) остаётся до следующего залпа — в оригинале спрайты не гасятся
    const show = (f: number, sc: number, px: number, py: number) => {
      const k = RING[f].endsWith('_s') ? 0.25 : 1;
      HEX.forEach(([hx, hy, rot], j) => {
        sp[j].setTexture(RING[f]).setOrigin(RING_PIV[f][0], 1 - RING_PIV[f][1]).setPosition(px + hx * sc * U, py - hy * sc * U)
          .setRotation(-rot * DEG).setScale(sc * PX * k).setVisible(true).setAlpha(1);
      });
    };
    // отступление по просьбе Дениса: в оригинале последний кадр (FireRing34) держится до следующего залпа, не гаснет;
    // здесь след после круга плавно гаснет сам за FADE мс (новый залп рисует новый круг поверх)
    const FADE = 2500;
    let fade: Phaser.Tweens.Tween | null = null;
    let n = 0;
    // до первого залпа в сцене стоит FireRing33; корень Start_FrozenHeart: localScale = Cul − 0.2
    this.park = { x: W.player.x, y: W.player.y };
    show(12, this.cul - 0.2, this.park.x, this.park.y);
    for (;;) {
      yield this.aDelay + 0.25;
      c.hits.clear(); c.on = true;
      this.park = { x: W.player.x, y: W.player.y };
      fade?.stop(); fade = null;
      if (n > 3) n = 0;
      n++;
      c.dmg = this.dmg * n;
      const sc = this.cul + n * 0.225 - 0.1;
      for (let f = 0; f < 14; f++) {
        if (f === 11) c.on = false;
        c.x = this.park.x; c.y = this.park.y; c.a = 0; c.hl = c.hw = ICE_COLL[f] * sc / 2 * U;
        show(f, sc, c.x, c.y);
        yield ICE_WAIT[f];
      }
      c.on = false; c.hl = 0;
      fade = W.scene.tweens.add({ targets: sp, alpha: 0, duration: FADE, ease: 'Sine.easeIn', onComplete: () => sp.forEach((im) => im.setVisible(false)) });
    }
  }
}

export const EZONE = defFromData(SPELL_BY_ID[8], (def) => new Ezone(def, SPELL_BY_ID[8]));
