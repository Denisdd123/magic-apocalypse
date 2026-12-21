import Phaser from 'phaser';
import { DEPTH, unityWait } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import type { Enemy } from '../../Enemies';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { Co, PX, U } from './_orig';

/** Снежное цветение: цель — только если взвешенная дистанция ≤ 28 ед. */
const BLOSSOM_RANGE = 28;
/** Землетрясение: ApplyStunTime */
const STUN = 0.2;
const T = { white: 'fn_white' };
const seq = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `${pre}_${String(i + 1).padStart(2, '0')}`);
/** кадры оригинала (холсты Unity: Explosion12/30/35 500², Explosion48 720²) */
const EX12 = seq('Explosion12', 8), EX30 = seq('Explosion30', 7), EX35 = seq('Explosion35', 8), EX48 = seq('Explosion48', 14);
/** Снежное цветение (87): 8 кадров 446…305 px; Большой разлом (91): два слоя 701² (основа, Explosion91_01) и 713² (_Sub, Explosion91_02) */
const EX87 = seq('Explosion87', 8);
/** Для GameScene.preload: [ключ, путь от public] */
export const FROSTNOVA_LOAD: [string, string][] = [
  ...[...seq('Explosion12', 8), ...seq('Explosion30', 8), ...seq('Explosion35', 8), ...seq('Explosion48', 14), ...EX87, 'Explosion91_01', 'Explosion91_02']
    .map((k): [string, string] => [k, `vfx/frostnova/orig/${k}.webp`]),
];

function textures() {
  const tx = W.scene.textures;
  if (tx.exists(T.white)) return;
  // подложка Большого разлома: белый прямоугольник (UI_WhiteGround 720×1280), красится кодом оригинала
  const g = W.scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 4, 4); g.generateTexture(T.white, 4, 4); g.destroy();
}

/** Explosion91_Animation: основной слой, _Sub и подложка EffectGround_IceNovaA (все материал EffectSprite = обычная альфа) */
interface Rift { t: number; main: Phaser.GameObjects.Image; sub: Phaser.GameObjects.Image; gr: Phaser.GameObjects.Image }
/** пик альфы подложки ульты 24 (было 0.25) */
const GROUND_A = 0.12;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const rgbTint = (r: number, g: number, b: number) =>
  (Math.round(clamp01(r) * 255) << 16) | (Math.round(clamp01(g) * 255) << 8) | Math.round(clamp01(b) * 255);

interface Hit { x: number; y: number; t: number; half: number; dmg: number; hits: Set<number>; kind: 'abs' | 'quake'; done: boolean; rift?: boolean }

/**
 * #5 Ледяные иглы (IceNova) — 1:1 по коду оригинала (docs/orig/spells/frostnova.md, карточка tasks/frostnova.md):
 * Play_IceNova: wait(PSpeed) ДО первого каста, затем цикл «взрыв у мага → wait(PSpeed 5.5 с)».
 * Взрыв 12: BaseScale 1.33, коллайдер 3.3 ед. → квадрат ±125 px × Area у мага; урон и заморозка (1.0 с) только в 1-й кадр (0.06 с);
 * картинка 500 px × 1.33 = 378 px, 8 кадров по 0.06 с. Следа на земле нет — враги залиты синим.
 * Свойства: 398 Абсолютный ноль (ID 30: 2-е окно 0.03 с, коллайдер ×1.25, только заморозка;
 *   замедления после заморозки НЕТ: сила = Z.IceNovaFreezeSlowRatioNum·0.02 (StartInformation_B 0x11c9180), её пишет только
 *   эффект 383 (AbilityStatApply case 0x17f), а 383 не выдаёт ни одна строка таблиц → 0, Play_IceNovaFreezeSlow не стартует),
 * 399 Ледниковый период (ID 35: 3 взрыва в точке каста через 0.33 с, k = 1 / 1.5 / 2 на урон и размер; КД ×2 — в данных),
 * 400 Землетрясение (ID 48: урон ×2, оглушение 0.2 с × сопротивление (×0.67 за раз), коллайдер 5×0.875, окно 0.12 с).
 * Слияния: 24 Снежное цветение (до 24 взрывов через 0.04 с в разных врагах, k = 1/(1+0.05n)), 31 Большой разлом (ID 91, отталкивание).
 */
class Frostnova extends DataSpell {
  private co: Co | null = null;
  private hits: Hit[] = [];
  private rifts: Rift[] = [];
  /** StunResistance врагов (по id): 1 → ×0.67 после каждого оглушения */
  private stunRes = new Map<number, number>();
  private ground: Phaser.GameObjects.Rectangle | null = null;

  /** Area = (100 + AreaU − AreaD + MSizeU)% */
  private get area(): number { return Math.round(100 + this.pctOf('size') + W.stats.size * 100) / 100; }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 5.5) * this.cdGlobal); }
  /** FreezeTime 1.0 с × (100 + эффект 75)% */
  private get freezeT(): number { return this.stat('duration', 1) * W.stats.durMul; }
  /** ульта: Z.List_ApplyUltimateON.Contains(n) */
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }
  private get bulletId(): number {
    if (this.hasCombo(24)) return this.ult(24) ? 117 : 87;   // ульта 24: BulletID_IceNova = 117 (@0x11dbd70, levelup.md §7b)
    if (this.hasCombo(31)) return 91;
    if (this.hasProp(398)) return 30;
    if (this.hasProp(399)) return 35;
    if (this.hasProp(400)) return 48;
    return 12;
  }

  onChange() {
    super.onChange();
    textures();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    this.co = null; this.hits.length = 0; this.stunRes.clear(); this.ground?.destroy(); this.ground = null;
    for (const r of this.rifts) { r.main.destroy(); r.sub.destroy(); r.gr.destroy(); }
    this.rifts.length = 0;
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    this.updateHits(dt);
    this.updateRifts(dt);
    this.ground?.setPosition(W.player.x, W.player.y); // подложка — ребёнок мага в оригинале: идёт за ним каждый кадр
  }

  // ———— Play_IceNova ————
  private *loop(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const P = W.player, id = this.bulletId;
      if (id === 35) {
        // Ледниковый период: 3 взрыва в точке каста, пауза 0.33 с
        const x = P.x, y = P.y;
        for (let n = 0; n < 3; n++) {
          const k = 1 + 0.5 * n;
          this.nova(x, y, this.dmg * k, this.area * k, 1.33, 3.3, false, 0, true);
          if (n < 2) yield 0.33;
        }
      } else if (id === 87 || id === 117) {
        yield* this.blossom(id === 117);
      } else if (id === 48) {
        this.quake(P.x, P.y, 0.875, 5);
      } else if (id === 91) {
        this.quake(P.x, P.y, 0.5 * this.area + 0.25, 7.5, true);
      } else {
        this.nova(P.x, P.y, this.dmg, this.area, 1.33, 3.3, id === 30);
      }
      yield this.pSpeed * this.fifth();
    }
  }

  /** Взрыв 12/30/35/87: урон + заморозка по квадрату в первом окне */
  private nova(x: number, y: number, dmg: number, area: number, base: number, coll: number, abs = false, rot = 0, frames35 = false) {
    const half = (coll * base * area / 2) * U;
    const hitSet = new Set<number>();
    this.boxHit(x, y, rot, half, hitSet, (e) => {
      W.enemies.damage(e, dmg, 0, 0, this.def.id);
      W.enemies.freeze(e, this.freezeT);
    });
    // Абсолютный ноль: ещё 0.03 с коллайдер ×1.25 без урона — только заморозка (список задетых тот же)
    if (abs) this.hits.push({ x, y, t: 0, half: half * 1.25, dmg: 0, hits: hitSet, kind: 'abs', done: false });
    const sc = base * area * PX;
    if (base === 1.2) {
      // Explosion117_Animation (frostnova.md «7-й круг»): как 87 — 8 кадров по 0.03 с, z = Random(0, 361)°.
      // Цвета по состояниям MoveNext d__137 (C_Battle_AllyExplosion.c:5449+): кадр 1 (1,1,1,0.85); 2–6 (0.94,0.98,1,0.85); 7 α0.7; 8 α0.5.
      // Спрайтов Explosion117_01..08 в ресурсах оригинала нет (find по research/ и Assets/) — берём кадры Explosion87.
      W.fx.anim(x, y, EX87, 0.03, 0.03, sc, sc, {
        hook: (img, _t, f) => { img.setRotation(rot).setTint(f === 0 ? 0xffffff : 0xf0faff).setAlpha(f === 7 ? 0.5 : f === 6 ? 0.7 : 0.85); },
      });
    } else if (base === 1.45) {
      // Explosion87_Animation: 8 кадров по 0.03 с (01 — окно коллайдера), поворот z = Random(0, 361)°, масштаб area (с k) × 1.45;
      // цвет кадра 01 (0.905, 0.98, 1, 0.9), кадры 02..08 (0.737, 0.941, 1, 0.9)
      W.fx.anim(x, y, EX87, 0.03, 0.03, sc, sc, {
        hook: (img, _t, f) => { img.setRotation(rot).setTint(f === 0 ? 0xe7faff : 0xbcf0ff).setAlpha(0.9); },
      });
    } else if (abs) {
      // Explosion30_Animation: кадр 01 держится оба окна (0.03 + 0.03), далее 02..07 по 0.06 с, 08 не показывается
      W.fx.anim(x, y, EX30, 0.06, 0.06, sc);
    } else {
      // Explosion_Animation: 8 кадров по 0.06 с (12 — основа, 35 — Ледниковый период)
      W.fx.anim(x, y, frames35 ? EX35 : EX12, 0.06, 0.06, sc);
    }
  }

  /** Землетрясение (48) / Большой разлом (91): оглушение вместо заморозки, коллайдер включён 0.12 с */
  private quake(x: number, y: number, scale: number, coll: number, rift = false) {
    const half = (coll * scale * (rift ? 1 : this.area) / 2) * U;
    // урон ×2 Землетрясения и ×10 Разлома — уже в модах данных (эффекты 1071)
    const h: Hit = { x, y, t: 0, half, dmg: this.dmg, hits: new Set(), kind: 'quake', done: false, rift };
    this.quakeHit(h);
    this.hits.push(h);
    // картинка: Explosion48 720 px × 0.875 × Area; Explosion91 — два слоя + подложка (Explosion91_Animation)
    if (rift) this.addRift(x, y, scale);
    else W.fx.anim(x, y, EX48, 0.06, 0.06, scale * this.area * PX);   // Explosion48_Animation: 14 кадров по 0.06 с
  }

  /** Explosion91_Animation: scale = 0.25 + 0.5·Area (localScale корня); дети: основа (z 0), _Sub (z +0.1, позади), подложка ×4 (z +70) */
  private addRift(x: number, y: number, scale: number) {
    const s = scale * PX;
    const mk = (key: string, ox: number, oy: number, depth: number) =>
      W.scene.add.image(x, y, key).setOrigin(ox, 1 - oy).setScale(s).setDepth(depth).setBlendMode(Phaser.BlendModes.NORMAL);
    const main = mk('Explosion91_01', 0.51493543, 0.51003087, DEPTH.fx);
    const sub = mk('Explosion91_02', 0.513, 0.509, DEPTH.fx - 0.1);
    const gr = W.scene.add.image(x, y, T.white).setDisplaySize(720 * 4 * s, 1280 * 4 * s).setDepth(0.5);
    const r: Rift = { t: 0, main, sub, gr };
    this.rifts.push(r);
    this.paintRift(r);
  }

  /** цвета по кадрам корутины: 3 окна по 0.06 с, затем 20 тиков затухания (alpha −0.05·i, подложка 0.45 − 0.0225·i) */
  private paintRift(r: Rift) {
    const w = unityWait(0.06), k = Math.floor(r.t / w);
    let m: number[], sb: number[], ga = 0.45;
    if (k === 0) { m = [1, 0.9, 0.3, 1]; sb = [0.4, 0.3, 0.25, 1]; }
    else if (k === 1) { m = [1, 0.7, 0.22, 1]; sb = [0.35, 0.1, 0.05, 1]; }
    else if (k === 2) { m = [1, 0.53, 0.08, 1]; sb = [0.3, 0.08, 0.03, 1]; }
    else {
      const i = k - 2;
      m = [1 - 0.04 * i, 0.53 - 0.035 * i, 0.08 - 0.001 * i, 1 - 0.05 * i];
      sb = [0.3, 0.08, 0.03, 1 - 0.05 * i];
      ga = 0.45 - 0.0225 * i;
    }
    r.main.setTint(rgbTint(m[0], m[1], m[2])).setAlpha(clamp01(m[3]));
    r.sub.setTint(rgbTint(sb[0], sb[1], sb[2])).setAlpha(clamp01(sb[3]));
    r.gr.setTint(rgbTint(0.0095, 0.005, 0)).setAlpha(clamp01(ga));
  }

  private updateRifts(dt: number) {
    const life = 23 * unityWait(0.06);
    for (let i = this.rifts.length - 1; i >= 0; i--) {
      const r = this.rifts[i];
      r.t += dt;
      if (r.t >= life) {
        r.main.destroy(); r.sub.destroy(); r.gr.destroy();
        this.rifts[i] = this.rifts[this.rifts.length - 1]; this.rifts.pop();
      } else this.paintRift(r);
    }
  }

  private quakeHit(h: Hit) {
    const rift = !!h.rift;
    this.boxHit(h.x, h.y, 0, h.half, h.hits, (e) => {
      if (rift) {
        // отталкивание от мага: 0.45·KR/dist ед., clamp ±1.25 ед. (KnockbackResistance = 1)
        const dx = e.x - W.player.x, dy = e.y - W.player.y, d = Math.max(0.01, Math.hypot(dx, dy) / U);
        const m = Math.min(1.25, 0.45 / d) * U;
        e.x += (dx / (d * U)) * m; e.y += (dy / (d * U)) * m;
      }
      W.enemies.damage(e, h.dmg, 0, 0, this.def.id);
      const r = this.stunRes.get(e.id) ?? 1;
      if (r > 0) { W.enemies.stun(e, STUN * r); this.stunRes.set(e.id, r * 0.67); }
      if (this.stunRes.size > 2000) this.stunRes.clear();
    });
  }

  /**
   * Снежное цветение (87): до 24 взрывов через 0.04 с, каждый в новом ближайшем враге (≤ 28 ед.).
   * Ульта 24 (BulletID 117; Play_IceNova @0x1073898, frostnova.md «третий круг»): до 45 взрывов через 0.035 с, k = 1/(1 + 0.0235·n),
   * BaseScale 1.2 + Area_Plus 0.15, коллайдер 2.65; Damage ×2 (levelup.md §7b-числа, строка 24); подложка EffectGround
   * (0.94, 0.98, 1, 0.25) на серию, потом alpha 0.25 − 0.025·i, i = 1..9, шаг 0.04 с.
   */
  private *blossom(ult = false): Generator<number, void, unknown> {
    const used = new Set<number>();
    const N = ult ? 45 : 24, wait = ult ? 0.035 : 0.04;
    let ground: Phaser.GameObjects.Rectangle | null = null;   // чистится в destroy() через this.ground
    if (ult) {
      // Sprite_EffectGround_IceNova (C_BattleField.unity): ребёнок юнита мага (Field_AllyUnit/1000), pos 0, scale 2,
      // спрайт UI_WhiteGround 720×1280 px / 100 ppu, сплошной белый → 14.4 × 25.6 ед. по центру мага (экран 14.5 ед. в высоту — края не видны).
      // Было: прямоугольник по кадру камеры в момент каста, стоял на месте → при беге видны края (отзыв 2026-12-16).
      ground = W.scene.add.rectangle(W.player.x, W.player.y, 14.4 * U, 25.6 * U, 0xf0faff, 1).setAlpha(0).setDepth(0.5); // альфа — у объекта, иначе затухание ниже умножалось на 0.25
      this.ground = ground;
      // Тип Б (2026-12-22): свет вокруг мага был слишком ярким — пик 0.25 → GROUND_A (≈ вдвое темнее), цвет прежний; плавный вход 0.15 с
      const g0 = ground;
      W.scene.tweens.add({ targets: g0, alpha: GROUND_A, duration: 150, ease: 'Sine.easeOut' });
    }
    for (let n = 0; n < N; n++) {
      const P = W.player;
      let best: Enemy | null = null, bd = Infinity;
      for (const e of W.enemies.list) {
        if (!e.alive || used.has(e.id)) continue;
        const d = ((Math.abs(e.x - P.x) + Math.abs(e.y - P.y)) / U) * (e.type.uid >= 41 && e.type.uid <= 46 ? 0.5 : 1);
        if (d < bd) { bd = d; best = e; }
      }
      if (!best || bd > BLOSSOM_RANGE) break;
      used.add(best.id);
      if (ult) {
        const k = 1 / (1 + 0.0235 * (n + 1));
        // Area = IceNovaArea·k; scale = BaseScale·Area + Area_Plus → пересчитываем в «area» для nova(base 1.2)
        const area = (1.2 * this.area * k + 0.15) / 1.2;
        this.nova(best.x, best.y, this.dmg * 2 * k, area, 1.2, 2.65, false, Math.random() * Math.PI * 2);
      } else {
        const k = 1 / (1 + 0.05 * (n + 1));
        this.nova(best.x, best.y, this.dmg * k, this.area * k, 1.45, 3, false, Math.random() * Math.PI * 2);
      }
      if (n < N - 1) yield wait;
    }
    if (ground) {
      W.scene.tweens.killTweensOf(ground);
      const a0 = ground.alpha;   // плавный выход: те же 9 × 0.04 с, но 18 мелких шагов от текущей альфы до 0
      for (let i = 1; i <= 18; i++) { ground.setAlpha(a0 * (1 - i / 18)); yield 0.02; }
      ground.destroy(); this.ground = null;
    }
  }

  private updateHits(dt: number) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      h.t += dt;
      if (h.kind === 'abs' && !h.done && h.t >= 0.03) {
        h.done = true;
        this.boxHit(h.x, h.y, 0, h.half, h.hits, (e) => W.enemies.freeze(e, this.freezeT));
      }
      if (h.kind === 'quake' && !h.done && h.t >= 0.06) {
        // коллайдер включён ещё 0.06 с: новые враги в зоне тоже получают удар
        h.done = true;
        this.quakeHit(h);
      }
      if (h.done) { this.hits[i] = this.hits[this.hits.length - 1]; this.hits.pop(); }
    }
  }

  /** квадрат ±half (повёрнут на rot) против круга врага; каждый враг — раз */
  private boxHit(x: number, y: number, rot: number, half: number, hit: Set<number>, cb: (e: Enemy) => void) {
    const c = Math.cos(rot), s = Math.sin(rot);
    W.enemies.grid.query(x, y, half * Math.SQRT2, (e) => {
      if (hit.has(e.id)) return;
      const dx = e.x - x, dy = e.y - y;
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      const qx = Math.max(-half, Math.min(half, lx)), qy = Math.max(-half, Math.min(half, ly));
      if ((lx - qx) ** 2 + (ly - qy) ** 2 > e.r * e.r) return;
      hit.add(e.id);
      cb(e);
    });
  }
}

export const FROSTNOVA = defFromData(SPELL_BY_ID[5], (def) => new Frostnova(def, SPELL_BY_ID[5]));
