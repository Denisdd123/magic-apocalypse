import Phaser from 'phaser';
import { DEPTH, unityWait } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import { W } from '../../World';
import { classDmgMul } from '../../classState';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, OrigBullets, PX, U, TICK } from './_orig';

const DEG = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** UnitApply_ShootingRange (как у Огн. шара / Пули) */
const RANGE = 23;
/** тик анимации базы (AnimationA) и корутин 462/463 */
const TA = TICK, TC = TICK;
/** UnitApply_TornadoDelay — пауза между вихрями Пустот */
const VOID_DELAY = 0.35;
/** приоритет цели: боссы/эпики ×0.5 */
const prio = (uid: number) => (uid >= 41 && uid <= 46 ? 0.5 : 1);

// ——— заглушки по меркам спрайтов (рисуем с Денисом позже): [ключ, px спрайта оригинала, ширина текстуры] ———
const T = { a: 'cy_a', c: 'cy_c', b: 'cy_b', l: 'cy_l' };
const PXS: Record<string, [number, number]> = { cy_a: [400, 100], cy_c: [400, 100], cy_b: [409, 100], cy_l: [180, 90] };
function textures() {
  const tx = W.scene.textures;
  const make = (key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) => {
    if (tx.exists(key)) return;
    const g = W.scene.make.graphics({ x: 0, y: 0 }, false);
    draw(g); g.generateTexture(key, w, h); g.destroy();
  };
  // TornadoA 400 (видимо ≈250 = 62 %): белые закрученные дуги
  make(T.a, 100, 100, (g) => {
    for (let i = 0; i < 5; i++) {
      g.lineStyle(2.5 - i * 0.3, 0xffffff, 0.9 - i * 0.12);
      g.beginPath(); g.arc(50, 50, 9 + i * 5.5, i * 1.3, i * 1.3 + 3.6); g.strokePath();
    }
    g.fillStyle(0xffffff, 0.18); g.fillCircle(50, 50, 30);
  });
  // TornadoC (электрическая сфера, видимо ≈360–430 из 400): мягкий бело-голубой шар
  make(T.c, 100, 100, (g) => {
    for (let i = 0; i < 6; i++) { g.fillStyle(0xbfe6ff, 0.08 + i * 0.05); g.fillCircle(50, 50, 46 - i * 6); }
    g.fillStyle(0xffffff, 1); g.fillCircle(50, 50, 12);
  });
  // TornadoB (пустота) 409: тёмно-фиолетовый вихрь
  make(T.b, 100, 100, (g) => {
    g.fillStyle(0x2a1040, 0.45); g.fillCircle(50, 50, 48);
    for (let i = 0; i < 4; i++) { g.lineStyle(2, 0xb070ff, 0.7); g.beginPath(); g.arc(50, 50, 14 + i * 8, i * 1.6, i * 1.6 + 3.4); g.strokePath(); }
    g.fillStyle(0x000000, 0.8); g.fillCircle(50, 50, 10);
  });
  // Incinerate15 (молния сферы) ≤179 px: ломаная вдоль оси x
  make(T.l, 90, 12, (g) => {
    g.lineStyle(3, 0x9fdcff, 0.5); g.beginPath(); g.moveTo(2, 6); for (let x = 10; x <= 88; x += 9) g.lineTo(x, x % 2 ? 2 : 10); g.strokePath();
    g.lineStyle(1.2, 0xffffff, 1); g.beginPath(); g.moveTo(2, 6); for (let x = 10; x <= 88; x += 9) g.lineTo(x, x % 2 ? 2 : 10); g.strokePath();
  });
}

/** кадры оригинала (полные холсты Unity: TornadoA 400², C 600², B0 428² / B1..3 600², H 720², D/F 328², E 648², G 720², Incinerate15 220×148) */
const DIR = 'vfx/cyclone/orig/';
const FA = [1, 2, 3, 4].map((i) => `cy_TornadoA${i}`);
const FC = [1, 2, 3, 4].map((i) => `cy_TornadoC${i}`);
const FB = [0, 1, 2, 3].map((i) => `cy_TornadoB${i}`);
const FH = [1, 2, 3].map((i) => `cy_TornadoH${i}`);
const FL = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `cy_Incinerate15_0${i}`);
/** слияния 10 / 14 / 25 / 39 */
const FD = [0, 1, 2, 3].map((i) => `cy_TornadoD${i}`);
const FE = [1, 2, 3, 4].map((i) => `cy_TornadoE${i}`);
const FF = [1, 2, 3, 4].map((i) => `cy_TornadoF${i}`);
const FG = [1, 2, 3].map((i) => `cy_TornadoG${i}`);
/** ульта 14 «Омега»: SpriteList_TornadoI[1..4] = Resources.Load("SpriteData/Sprite_UI/TornadoI"+i) (Z_Database.c:2507). Файл I1 в оригинале назван «Tornadoi1» — Resources.Load без учёта регистра его находит; пуст только слот 04 → шар пропадает на 1 тик из 7 (было: считали пустыми 01 и 04 — 3 из 7, слепило, отзыв 2026-12-17); взрыв 118 — Explosion83_01..12 */
const FI = ['cy_TornadoI1', 'cy_TornadoI2', 'cy_TornadoI3', ''];
/** Омега: видимый диаметр кадров I1/I2/I3 (356/340/348 px) → множитель, чтобы шар не прыгал по размеру между кадрами */
const OMEGA_VIS: Record<string, number> = { cy_TornadoI1: 1, cy_TornadoI2: 356 / 340, cy_TornadoI3: 356 / 348 };
const OMEGA_GLOW = 'cy_omegaGlow';
const F83 = Array.from({ length: 12 }, (_, i) => `cy_Explosion83_${String(i + 1).padStart(2, '0')}`);
/** Explosion118_Animation_A (C_Battle_AllyExplosion.c:5760+): паузы кадров 1..12 и цвет (G, B) */
const F83_DT = [0.04, 0.05, 0.05, 0.05, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.06, 0.07];
const F83_GB: [number, number][] = [[1, 1], [1, 1], [0.95, 1], [0.95, 1], [0.9, 0.95], [0.8, 0.9], [0.6, 0.8], [0.35, 0.65], [0.35, 0.65], [0.35, 0.65], [0.35, 0.65], [0.35, 0.65]];
/** AnimationD: белый TornadoD0 0.09 с, далее шаг 0.04 с */
const D0 = unityWait(0.09), TD = unityWait(0.04);
export const CYCLONE_LOAD: [string, string][] = [...FA, ...FC, ...FB, ...FH, ...FD, ...FE, ...FF, ...FG, ...FL, ...FI.filter(Boolean), ...F83]
  .map((k): [string, string] => [k, `${DIR}${k.slice(3)}.webp`]);
/** ElectricD_Animation: [кадр (-1 пусто), длительность, сдвиг +0.2 ед. на этом шаге] */
const ELEC: [number, number, number][] = [[0, 0.03, 0], [1, 0.03, 1], [-1, 0.03, 0], [2, 0.06, 1], [3, 0.06, 1],
  [-1, 0.03, 0], [4, 0.06, 1], [5, 0.05, 1], [6, 0.04, 1], [7, 0.03, 1]];
const ELEC_T = ELEC.map((_, i) => ELEC.slice(0, i).reduce((s, e) => s + unityWait(e[1]), 0));

/** ульта 14: Explosion118_Animation_A (C_Battle_AllyExplosion.c:5767): [время от начала, сторона коллайдера] — 4.5 → 7.3, на кадре 9 (0.49 с) размер 7.5 и сразу выкл. */
// паузы WaitForSeconds 0.04, 0.05 × 3, 0.06 × 4 — каждая до целого кадра
const BOOM: [number, number][] = [4.5, 5, 5.5, 6.2, 6.5, 6.7, 6.9, 7.1, 7.3].map((size, i) =>
  [[0.04, 0.05, 0.05, 0.05, 0.06, 0.06, 0.06, 0.06].slice(0, i).reduce((t, w) => t + unityWait(w), 0), size]);

type Kind ='a' | 'c' | 'b' | 'orbit' | 'neutron' | 'typhoon' | 'super' | 'hole';

interface Wind {
  kind: Kind; x: number; y: number;
  /** курс при создании и текущий (рад, экран) */
  h0: number; h: number;
  t: number; life: number; fade: number; fadeA: number;
  /** localScale объекта и коллайдер (ед. до умножения на scale) */
  sc: number; coll: number; grow: number; expand: number;
  /** скорость, ед. ориг./с */
  v: number;
  dmg: number; hitT: number; hitK: number;
  /** 25: враги, задетые в текущем окне коллайдера (0.15 с) */
  hits?: Set<number>;
  acc: number; n: number;
  /** 104: ApplyCulVar (альфа) и UnitApply_StunTime (тают каждый тик) */
  cul: number; stun: number;
  ox: number; oy: number;
  /** ульта 14 «Омега»: вихрь Омега (взрыв в конце); a0 — альфа ульты 10 «Тьма» (0.8 вместо 0.7) */
  ult?: boolean; a0?: number;
  /** цвет слияния 10 / ульты 10 (Tornado_ColorR/G/B) */
  col?: number;
  /** ульта 10: враг → время, когда эта сфера снова может его ударить (Тип Б, HOLES 2026-12-17) */
  cd?: Map<number, number>;
  /** ульта 14: красное свечение под шаром (Тип Б, 2026-12-17) */
  aura?: Phaser.GameObjects.Image;
  img: Phaser.GameObjects.Image;
  tex: string;
}

/**
 * #12 Вихрь — 1:1 по коду оригинала (docs/orig/spells/cyclone.md, карточка tasks/cyclone.md):
 * Play_Tornado: wait(PSpeed) один раз; залп — Num вихрей в один кадр у мага, k-й в k-го ближайшего (≤ 23 ед.,
 * врагов меньше — лишние не создаются), затем wait(PSpeed 3.5 с).
 * Вихрь (ID 13): курс один раз при создании, каждые 4 кадра (0.13 с) rotation = курс·Random(0.3, 1.2) (умножение, как в коде);
 * 2.36 ед/с (134 px/с), scale Size·0.375 + Size·0.375·0.0075 за тик 0.033; коллайдер квадрат 2.5 × scale;
 * урон: wait 0.3, затем каждые 0.33 с (коллайдер 0.03 с + пауза 0.3), каждый враг раз за тик, без отброса.
 * Свойства: 461 — только числа; 462 Электрическая сфера (ID 60: 2.2 ед/с без виляния, ×0.9933 за тик, 2 молнии раз в 28 тиков);
 * 463 Космические пустоты (ID 39: по одному через 0.35 с в точке маг ± (3.8, 5.5) ед., рост +0.03·0.998ⁿ за тик, ×9 из данных не действует).
 * Слияния (числа карточки; полностью — партия 6): 10, 14, 25, 39, 50.
 */
class Cyclone extends DataSpell {
  private co: Co | null = null;
  private winds: Wind[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  private bolts = new OrigBullets();
  /** слияния 39/50: КД после окончания вихря */
  private alive = 0;
  /** артефакт 141: счётчик вихрей до усиленного */
  private powerN = 0;
  /** ульта 10 «Тьма»: Apply_TornadoCastNumB (Play_Void) — каждый второй каст силён */
  private voidAlt = false;
  /** взрывы ульты 14 (Explosion118_Animation_A): коллайдер растёт по кадрам */
  private booms: { x: number; y: number; sc: number; dmg: number; t: number; i: number; hits: Set<number>; img?: Phaser.GameObjects.Image; f?: number; ft?: number; gr?: Phaser.GameObjects.Image }[] = [];

  private get size(): number { return this.sizeFactor(); }
  private get pSpeed(): number { return Math.max(0.2, this.cdOrig(this.data.base.cd ?? 3.5) * this.cdGlobal); }
  private get num(): number { return this.count; }

  onChange() {
    super.onChange();
    textures();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    for (const w of this.winds) { w.img.destroy(); w.aura?.destroy(); }
    for (const i of this.pool) i.destroy();
    this.winds = []; this.pool = []; this.co = null; for (const b of this.booms) { b.img?.destroy(); b.gr?.destroy(); } this.booms = [];
    this.bolts.destroy();
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    this.bolts.update(dt);
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.t += dt;
      while (b.i < BOOM.length && b.t >= BOOM[b.i][0] - 1e-6) {
        const h = (BOOM[b.i][1] / 2) * b.sc * U;
        boxDamage(b.x, b.y, 0, h, h, b.dmg, this.def.id, b.hits);
        b.i++;
      }
      // вид: Explosion83 по паузам _A, масштаб +0.015 за 0.03 с (_B); подложка EffectGround_TornadoA (Explosion118_Animation_B, C_Battle_AllyExplosion.c:6192):
      // UI_WhiteGround 720×1280 ×2, цвет (0.8, 0.2, 0.5), α = 0.25 − 0.0125·i, i = 0..20 по unityWait(0.03), затем выкл.
      if (b.gr) {
        // плавно: вход 0.08 с, дальше линейный спад 0.25 → 0 за 21 шаг по unityWait(0.03) (в оригинале ступени), пик тот же
        const k = b.t / unityWait(0.03);
        if (k > 20) { b.gr.destroy(); b.gr = undefined; }
        else {
          const cam = W.scene.cameras.main, v = cam.worldView;
          // оригинал: ребёнок слоя Field_AllyUnit (C_BattleField.unity, Sprite_EffectGround_TornadoA ×2); у нас — всегда на весь вид камеры, с запасом
          b.gr.setPosition(v.centerX, v.centerY).setDisplaySize(v.width * 1.5 + 200, v.height * 1.5 + 200)
            .setAlpha(Math.max(0, 0.25 - 0.0125 * k) * Math.min(1, b.t / 0.08));
        }
      }
      if (b.img) {
        while (b.f! < F83.length && b.t >= b.ft! + F83_DT[b.f!]) { b.ft! += F83_DT[b.f!]; b.f!++; }
        if (b.f! >= F83.length) { b.img.destroy(); b.img = undefined; }
        else {
          const [g, bl] = F83_GB[b.f!];
          b.img.setTexture(F83[b.f!]).setScale(PX * (b.sc + 0.015 * Math.floor(b.t / 0.03))).setTint(Phaser.Display.Color.GetColor(255, Math.round(g * 255), Math.round(bl * 255)));
        }
      }
      if (b.i >= BOOM.length && !b.img && !b.gr) { this.booms[i] = this.booms[this.booms.length - 1]; this.booms.pop(); }
    }
    for (let i = this.winds.length - 1; i >= 0; i--) {
      const w = this.winds[i];
      if (!this.step(w, dt)) {
        w.img.setVisible(false); this.pool.push(w.img); w.aura?.destroy();
        this.winds[i] = this.winds[this.winds.length - 1]; this.winds.pop();
      }
    }
    this.alive = this.winds.length;
  }

  // ———— корутины каста ————
  private *loop(): Generator<number, void, unknown> {
    if (this.once) { yield* this.pandora(); this.castDone = true; return; }
    if (this.hasCombo(50)) { yield* this.blackHole(); return; }
    if (this.hasCombo(39)) { yield* this.superTyphoon(); return; }
    if (!this.once) yield this.pSpeed * (this.ult(10) ? 0.85 : 1);   // ульта 10: TornadoPSpeed ×0.85 (StartInformation_B)
    for (;;) {
      if (this.hasCombo(50)) { yield* this.blackHole(); return; }
      if (this.hasCombo(39)) { yield* this.superTyphoon(); return; }
      if (this.hasProp(463)) {
        // Play_Void: по одному через 0.35 с, Num штук, затем КД. Слияние 10 (StartInformation_B @0x11da834) — та же Play_Void
        // (+ Play_TornadoMid_Rotation01), только ApplyID 76; ветка «+461» (Num−2, время ×0.5, КД ×2) недостижима: 461 и 463 взаимоисключающие
        // Ульта 10 «Тьма» (Play_Void, C_Battle_AllyUnit.c:32580-32610): в начале серии первый каст — обычный (SpecialVar01 = 0),
        // каждый второй — SpecialVar01 = 1, серия из ОДНОГО вихря (ApplyTornadoNum = 0): урон ×4, коллайдер 2.5, scale Size·0.225 + 0.65, α 0.8
        const u10 = this.ult(10), strong = u10 && this.voidAlt;
        if (u10) this.voidAlt = !this.voidAlt;
        const cnt = strong ? 1 : this.num;
        for (let i = 0; i < cnt; i++) {
          this.make(this.hasCombo(10) ? 'orbit' : 'b', this.hasCombo(10) ? rnd(0, 24) * DEG : 0, undefined, strong);
          if (i < cnt - 1) yield VOID_DELAY;
        }
        yield this.pSpeed * (u10 ? 0.85 : 1) * this.fifth();
        continue;
      }
      const P = W.player;
      const list = W.enemies.list.filter((e) => e.alive)
        .map((e) => ({ e, d: ((Math.abs(e.x - P.x) + Math.abs(e.y - P.y)) / U) * prio(e.type.uid) }))
        .sort((a, b) => a.d - b.d);
      if (!list.length) { yield 0.1; continue; }
      if (this.hasCombo(25)) {
        // Повелитель тайфуна: 3 залпа ×Num через 0.25 с, направления AimPlus = i
        const a0 = Math.atan2(list[0].e.y - P.y, list[0].e.x - P.x);
        const pw = this.power('typhoon');   // Com03: счётчик Опахала раз на серию из 3 залпов, Power общий
        for (let x = 0; x < 3; x++) {
          for (let i = 0; i < this.num; i++) this.make('typhoon', a0 + (i / this.num) * Math.PI * 2 + rnd(-25, 25) * DEG, pw);
          if (x < 2) yield 0.25;
        }
        yield (this.pSpeed + 0.03) * this.fifth();
        continue;
      }
      const n = this.hasCombo(14) ? 1 : this.num;
      const kind: Kind = this.hasCombo(14) ? 'neutron' : this.hasProp(462) ? 'c' : 'a';
      // Play_Tornado (C_Battle_AllyUnit.c:27973): счётчик Опахала только на первом вихре каста (i == 0), Power общий на весь каст
      let pw: [number, number] | undefined;
      for (let i = 0; i < n; i++) {
        const t = list[i];
        if (!t || t.d > RANGE) break;
        const a = Math.atan2(t.e.y - P.y, t.e.x - P.x);
        pw ??= this.power(kind);
        this.make(kind, a, pw);
      }
      if (this.once) return;
      yield this.pSpeed * this.fifth();
    }
  }

  /**
   * Ящик Пандоры, ветка 1 (Play_Pandora, C_Battle_AllyUnit.c:18635): wait 0.5; TornadoNum вихрей текущего ApplyID_Tornado
   * по одному через TornadoDelay (0.35 с), без нацеливания: цель E = маг + сдвиг у края квадрата —
   * сторона Random(1,4): x ∈ ±[1.2, 2.625] при y ∈ [−2.625, 2.625] или наоборот (ед., y вверх). PowerVar = (1, 1).
   */
  private *pandora(): Generator<number, void, unknown> {
    yield 0.5;
    const kind: Kind = this.hasCombo(50) ? 'hole' : this.hasCombo(39) ? 'super' : this.hasCombo(10) ? 'orbit'
      : this.hasCombo(14) ? 'neutron' : this.hasCombo(25) ? 'typhoon' : this.hasProp(463) ? 'b' : this.hasProp(462) ? 'c' : 'a';
    const n = kind === 'hole' || kind === 'super' || kind === 'neutron' ? 1 : this.num;   // 14/39/50 ставят TornadoNum = 1
    for (let i = 0; i < n; i++) {
      const side = 1 + ((Math.random() * 4) | 0), band = rnd(1.2, 2.625) * (side % 2 ? -1 : 1), free = rnd(-2.625, 2.625);
      const ox = side <= 2 ? band : free, oy = side <= 2 ? free : band;
      this.make(kind, Math.atan2(-oy, ox));
      yield VOID_DELAY;
    }
  }

  /**
   * 39 Супертайфун — Play_Tornado_Com04 (C_Battle_AllyUnit.c:28367): wait PSpeed + 0.5; серия Num вихрей (ID 95)
   * через TornadoDelay 0.35 с; после последнего — wait PSpeed + TornadoTime + 0.5 (допкаст AddCastRan — база 0). Конца вихрей не ждёт.
   */
  private *superTyphoon(): Generator<number, void, unknown> {
    yield this.pSpeed + 0.5;
    for (;;) {
      this.make('super', 0); // вихри объединены: ветка 39 ставит TornadoNum = 1 (@0x11ddd58)
      yield (this.pSpeed + this.durSec + 0.5) * this.fifth();
    }
  }

  /**
   * 50 Чёрная дыра — Play_Tornado_Com05 (C_Battle_AllyUnit.c:28568): wait PSpeed + 1.0; одна дыра (ID 104, в точке мага):
   * StartInformation_B @0x11deafc: урон ×(TornadoNum·3 + 8), затем TornadoNum = 1 (у нас «×8» из данных → ×(3·Num+8)/8); после последней — wait PSpeed + TornadoTime + 1.8
   * (допкаст AddCastRan у нас не реализован ни у кого — база 0). Расписание жёсткое, конца дыр не ждёт.
   */
  private *blackHole(): Generator<number, void, unknown> {
    yield this.pSpeed + 1.0;
    for (;;) {
      this.make('hole', 0); // вихри объединены: ветка 50 ставит TornadoNum = 1 (@0x11deb04)
      yield (this.pSpeed + this.durSec + 1.8) * this.fifth();
    }
  }

  /** 141 Опахало (эффект 410): каждый (N+1)-й каст (Play_Tornado, Com03) / вихрь (Play_Void: b, orbit — по одному) — урон ×2 (PowerVar01), размер ×PowerVar02 (множит размер S до формул; Bullet_Create asm).
   *  PowerVar02: Play_Tornado (a/c/neutron 80) 1.75; Play_Void (b, orbit 76) 1.5; Com03 (typhoon 88) 1.65 (0x636ae0);
   *  Com04 (super 95) 1.6; Com05 (hole 104) 1.75 (asm 0x1086c08) */
  private power(kind: Kind): [number, number] {
    const n = W.stats.artFx[410] ?? 0;
    if (this.once || n < 1) return [1, 1];
    if (this.powerN < n) { this.powerN++; return [1, 1]; }
    this.powerN = 0;
    const PS: Record<Kind, number> = { a: 1.75, c: 1.75, neutron: 1.75, b: 1.5, orbit: 1.5, typhoon: 1.65, super: 1.6, hole: 1.75 };
    return [2, PS[kind]];
  }

  /** 50: StartInformation_B @0x11dea90 — урон% = 100 + %урона + 3·(%длительности: MTimeU 0xdec + общий), × (TornadoNum·3 + 8) вместо ×8 из данных */
  private holeDmg(): number {
    const time = this.pctOf('duration') + (W.stats.durMul - 1) * 100;
    return this.dmgOf(this.data.base.dmgPct ?? 100, 3 * time) * (3 * this.num + 8) / 8;
  }

  /**
   * Ульта 14 «Омега» (levelup.md §7b-числа): TornadoDamage = BaseDamage × (100 + MTimeU)% × clamp × Attack × 50 — длительность превращается в урон,
   * бонус урона слияния ×10 заменяется (процент урона заклинания в формуле не участвует). MTimeU — как в holeDmg: % длительности + общий.
   * clamp (100 − MTimeD)%: отрицательные 'duration'-моды (как у dmg38u в Ray.ts) идут в MTimeD, положительные — в MTimeU. % урона заклинания/магии в формуле отсутствует (по библии).
   */
  private omegaDmg(): number {
    let time = (W.stats.durMul - 1) * 100, down = 0;
    for (const m of this.mods()) if (m.stat === 'duration' && m.op === 'pct') { if (m.v >= 0) time += m.v; else down -= m.v; }
    const pct = (this.data.base.dmgPct ?? 100) * (1 + time / 100) * Math.max(0.01, 1 - down / 100) * 50 * this.dmgMul * this.castDmg * classDmgMul(this.data.key);
    return W.stats.spellDamage(pct, 1 + W.stats.comboDmg, true);
  }

  /** Конец Омеги (Tornado_AnimationE_U @0x11bf3a4): ExplosionAttack ID 118, урон = FirstAttack × 3, Area = scale вихря, взрыв scale = Area·0.5 + 0.5 (C_Battle_AllyExplosion.c:26654, case 0x76) */
  private omegaBoom(w: Wind) {
    // Stun/Freeze взрыва 118 = UnitApply_StunTime/FreezeTime вихря; для ApplyID 80 Bullet_Create case 0x50 кладёт в стек 0/0 (asm 0x103e7e0 [sp+0x50],[sp+0x48] = wzr) — оглушения/заморозки нет
    const img = this.hasOrig() ? W.scene.add.image(w.x, w.y, F83[0]).setDepth(DEPTH.zone + 1).setScale(PX * (w.sc * 0.5 + 0.5)) : undefined;
    let gr: Phaser.GameObjects.Image | undefined;
    if (this.hasOrig()) {
      if (!W.scene.textures.exists('cy_white')) {
        const g = W.scene.make.graphics({ x: 0, y: 0 }, false);
        g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 4, 4); g.generateTexture('cy_white', 4, 4); g.destroy();
      }
      gr = W.scene.add.image(w.x, w.y, 'cy_white').setDisplaySize(720 * 2 * PX, 1280 * 2 * PX).setDepth(DEPTH.ground + 0.5)
        .setTint(0xcc3380).setAlpha(0.25).setBlendMode(Phaser.BlendModes.NORMAL);
    }
    this.booms.push({ x: w.x, y: w.y, sc: w.sc * 0.5 + 0.5, dmg: w.dmg * 3, t: 0, i: 0, hits: new Set(), img, f: 0, ft: 0, gr });
  }

  // ———— создание (TornadoAttack) ————
  private make(kind: Kind, ang: number, pw?: [number, number], strong = false) {
    const P = W.player;
    const [pd, ps] = pw ?? this.power(kind);   // typhoon: общий pw на серию из 3 залпов
    // 39: размер +20 % за каждый объединённый вихрь, урон ×4 (StartInformation_B @0x11ddb38); ×ps — PowerVar02 множит размер S
    const S = (this.size + (kind === 'super' ? 0.2 * (this.num - 1) : 0)) * ps;
    let x = P.x, y = P.y, tex = T.a, sc = S * 0.375, coll = 2.5, v = 3.0 * 0.026 / TA, grow = S * 0.375 * 0.0075, expand = 0;
    let life = this.durSec, fade = 3, fadeA = 0.1875, tint = 0xffffff;
    const u14 = kind === 'neutron' && this.ult(14), u10 = kind === 'orbit' && this.ult(10);
    switch (kind) {
      case 'c': tex = T.c; v = 3.0 * 0.022 / TC; grow = 0; break;
      case 'b': case 'hole':
        tex = T.b; v = 0; grow = 0;
        // 39 (Пустота): точка маг ± (3.8, 5.5); 104 (Чёрная дыра): Bullet_Create case 0x68 — позиция мага
        if (kind === 'b') { x += rnd(-3.8, 3.8) * U; y += rnd(-5.5, 5.5) * U; sc = S * 0.25; coll = 3.75; expand = 0.03; fade = 8; fadeA = 0.09375; }
        else { sc = S * 0.1 + 0.1; coll = 6; expand = 0.055; life += 1.0; fade = 20; tint = this.hasOrig() ? 0xffffff : 0x8040c0; }
        break;
      // fade — только картинка: AnimationD гаснет 5 шагов по 0.04, G — 10 тиков (урона при угасании нет)
      // 76: Expand = −0.00125 (0xbaa3d70a в TornadoAttack @0x12bc8f0) — «сужение», AnimationD прибавляет раз в 5 шагов по 0.04 с
      case 'orbit': tex = T.b; sc = S * 0.25 + 0.15; coll = 2.35; v = 0; grow = sc; expand = -0.00125; tint = 0xff42ff; fade = (5 * TD) / TC;
        // ульта 10, сильный каст (TornadoAttack @0x11bc104, C_Battle_AllyTornado.c:3894): коллайдер 2.5, scale Size·0.225 + 0.65, α 0.8
        // цвет (TornadoAttack c:3884–3908, числа из libil2cpp): слияние (1, 0.26, 1, 0.7) @0x637390; ульта 10 — обычный (1, 0.2, 0.5, 0.7) @0x6368d0,
        // сильный (1, 0.05, 0.3, 0.8) @0x636d98
        if (u10) tint = strong ? 0xff0d4d : 0xff3380;
        if (strong) { sc = S * 0.225 + 0.65; coll = 2.5; grow = sc; }
        break;
      // 14 (ID 80): Expand = Size·7.5·SizeExpand, ×0.705 после каждой прибавки; 2.5 ед/с, на угасании 2.0 (AnimationE)
      // 14: StartInformation_B @0x11dabe4 — TornadoSize = база·(100 + бонусы + 25·(Num − 1))% → S + 0.25·(Num − 1), затем масштаб S·0.12 + 0.3
      // шаг за тик = TornadoSpeed(3.0)·0.025 ед. (AnimationE @012beb98); v — ед/с при нашем тике TA (0.0333), а не 2.5 (то было при 0.03)
      case 'neutron': {
        const Sn = S + 0.25 * (this.num - 1) * ps; sc = Sn * 0.12 + 0.3; coll = 5; v = 3.0 * 0.025 / TA; grow = 0; expand = Sn * 0.05625;
        // Ульта 14 «Омега» (TornadoAttack @0x11bc798, C_Battle_AllyTornado.c:3975-3998): коллайдер 3.5, scale Size·0.2 + 0.45, Expand = Size·6.5·SizeExpand,
        // TornadoTime = Random(2.2, 3.0), AnimationE_U: скорость 3.0·0.0225, без угасания — в конце взрыв ID 118 (omegaBoom)
        if (u14) { sc = Sn * 0.2 + 0.45; coll = 3.5; expand = Sn * 6.5 * 0.0075; v = 3.0 * 0.0225 / TA; life = rnd(2.2, 3.0); fade = 0; }
      } tint = this.hasOrig() ? 0xffffff : 0xffe0a0; break;
      // 25 (ID 88): Expand 0.01 (×0.998), скорость Speed·CulVar·0.06 за тик, CulVar ×0.99 (AnimationF); угасание 4 тика
      case 'typhoon': sc = S * 0.1 + 0.35; coll = 3.5; grow = 0; expand = 0.01; v = 3.0 * 0.06 / TC; fade = 4; tint = this.hasOrig() ? 0xffffff : 0xd0f0ff; break;
      // 39 (ID 95): Expand 0.008; DurationG стартует на 13-м тике появления (AnimationG)
      case 'super': sc = S * 0.18 + 0.25; coll = 7; v = 0; grow = 0; expand = 0.008; life += 13 * TC; fade = 10; break;
    }
    const img = (this.pool.pop() ?? W.scene.add.image(0, 0, tex)).setTexture(tex).setVisible(true)
      .setDepth(DEPTH.zone + (strong ? 0.01 : 0)).setBlendMode(kind === 'a' || kind === 'c' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL)
      .setTint(tint).setAlpha(0.75).setRotation(ang);
    // слияние 10 (Bullet_Create case 0x4c, C_Battle_AllyUnit.c:40384): угол Random(0,1)·2π, радиус по X и по Y отдельно Random(0.95, 4.65) ед.
    // (константы 0.95 / 4.65 из кода; замер кадров оригинала research/orig_videos/combos/10_vortex: кружки на 0.8–4.2 ед. от мага, медиана 2.0 — Random(1, 2) этого не даёт); дочерний к Obj_UnitTornadoMid мага
    // радиус = Random(0.95 + SV02, 4.65 + SV03) по каждой оси (asm 0x103e2a8/0x103e2ac). Play_Void при ульте 10 (c:32580+): обычная серия SV02/03 = (0, 0.5) @0x636528,
    // сильный вихрь (2.0, 1.5) @0x636e10 → кольцо дальше от мага. Без ульты — (0, 0).
    const [r0, r1] = u10 ? (strong ? [2.95, 6.15] : [0.95, 5.15]) : [0.95, 4.65];
    const oa = Math.random() * Math.PI * 2, orad = () => rnd(r0, r1) * U;
    const orbit = kind === 'orbit';
    const w: Wind = {
      kind, x, y, h0: ang, h: ang, t: 0, life, fade, fadeA, sc, coll, grow, expand, v,
      // ульта 10 (@0x11da834+): TornadoDamage ×5 у всех вихрей, сильный каст ещё ×4; ульта 14: см. omegaDmg
      dmg: (u14 ? this.omegaDmg() : (kind === 'hole' ? this.holeDmg() : this.dmg) * (u10 ? (strong ? 20 : 5) : 1)) * pd * (kind === 'super' ? 4 : 1), hitT: kind === 'typhoon' ? 0.15 : 0.3, hitK: 1, acc: 0, n: 0, cul: kind === 'hole' ? 1.1 : kind === 'typhoon' ? 1 : 0.75, stun: 0.35, ult: u14, a0: strong ? 0.8 : undefined, cd: u10 ? new Map() : undefined, col: kind === 'orbit' ? tint : undefined, ox: orbit ? Math.cos(oa) * orad() : x - P.x, oy: orbit ? Math.sin(oa) * orad() : y - P.y, img, tex,
    };
    this.winds.push(w);
    this.draw(w, 0.75);
  }

  /** кадр объекта; false — уничтожить */
  private step(w: Wind, dt: number): boolean {
    w.t += dt;
    const P = W.player;
    const tick = w.kind === 'a' || w.kind === 'typhoon' || w.kind === 'neutron' ? TA : TC;
    while (w.acc + tick <= w.t) {
      w.acc += tick; w.n++;
      switch (w.kind) {
        case 'a':
          // каждые 4 кадра: rotation = TornadoAngle · Random(0.3, 1.2)
          if (w.n % 4 === 0) w.h = w.h0 * rnd(0.3, 1.2);
          w.sc += w.grow;
          break;
        case 'typhoon': {
          // Tornado_AnimationF: кадр 4 — rotation = TornadoAngle · Random(0.9, 1.1); position += right·Speed·CulVar·(0.06 | 0.03)
          if (w.n % 4 === 0) w.h = w.h0 * rnd(0.9, 1.1);
          const on = w.acc <= w.life;
          w.v = (3.0 * (on ? 0.06 : 0.03) * w.cul) / TC;
          w.cul *= on ? 0.99 : 0.98;
          w.sc += w.expand; w.expand *= 0.998;
          break;
        }
        case 'c':
          w.sc *= 0.9933;
          if (w.n === 21) { this.ballLightning(w); w.n = -6; }
          break;
        case 'b':
          if (w.t >= 0.09) { w.sc += w.expand; w.expand *= 0.998; }
          break;
        case 'hole':
          // Tornado_AnimationH: пока жив — CulVar ×0.9935, StunTime ×0.92, Expand ×0.99; scale += Expand всегда
          w.sc += w.expand;
          if (w.t <= w.life) { w.cul *= 0.9935; w.stun *= 0.92; w.expand *= 0.99; }
          break;
        case 'orbit': {
          // центр вращается −1.95° за тик 0.03
          const a = 1.95 * DEG, c = Math.cos(a), s = Math.sin(a);   // Unity −1.95° (по часовой) = на экране (y вниз) угол растёт
          const ox = w.ox * c - w.oy * s; w.oy = w.ox * s + w.oy * c; w.ox = ox;
          // AnimationD: после D0 (0.09) шаги по 0.04, на шаге 4 из 0..4 scale += Expand (и при угасании тоже); grow = исходный scale
          const k = w.t >= D0 + 4 * TD ? Math.floor((w.t - D0 - 4 * TD) / (5 * TD)) + 1 : 0;
          w.sc = Math.max(0, w.grow + w.expand * k);
          break;
        }
        case 'neutron': {
          // Tornado_AnimationE: раз в 7 тиков scale += Expand, Expand ×0.705 (на угасании прибавка ×0.7); скорость 0.025 → 0.02
          const on = w.acc <= w.life;
          // Омега (AnimationE_U): Expand ×0.85, скорость 0.0225, без угасания
          if (w.n % 7 === 0) { w.sc += w.expand * (on ? 1 : 0.7); w.expand *= w.ult ? 0.85 : 0.705; }
          w.v = w.ult ? 3.0 * 0.0225 / TA : 3.0 * (on ? 0.025 : 0.02) / TA;
          break;
        }
        case 'super': {
          // Tornado_AnimationG: появление 12 тиков (Expand без затухания), далее Expand ×0.9925 и множитель урона +0.1 за тик
          w.sc += w.expand;
          if (w.n > 12 && w.acc <= w.life) { w.expand *= 0.9925; w.hitK += 0.1; }
          break;
        }
      }
      if (w.v) { w.x += Math.cos(w.h) * w.v * tick * U; w.y += Math.sin(w.h) * w.v * tick * U; }
    }
    if (w.kind === 'super') { w.x = P.x; w.y = P.y; }
    if (w.kind === 'orbit') { w.x = P.x + w.ox; w.y = P.y + w.oy; }
    // урон: Tornado_Attack — wait 0.3, далее раз в 0.33 с, каждый враг раз за тик
    // Tornado_Attack бьёт только пока ApplyTimeON (C_Battle_AllyTornado.c:2526), на угасании коллайдер выключен
    if (w.t >= w.hitT && w.t <= w.life) {
      const h = (w.coll * w.sc / 2) * U;
      let d = w.dmg;
      if (w.kind === 'super') d *= w.hitK;                  // Damage = Attack × RetainDamageRatio (растёт в AnimationG)
      if (w.kind === 'typhoon') {
        // Tornado_AttackF: коллайдер включён 0.15 с (каждый враг раз за окно), затем пауза 0.3
        if (!w.hits) w.hits = new Set();
        boxDamage(w.x, w.y, w.h, h, h, d, this.def.id, w.hits);
        if (w.t >= w.hitT + 0.15) { w.hitT += 0.45; w.hits = undefined; }
      } else if (w.cd) {
        // ульта 10 (Тип Б, решение Дениса 2026-12-17): в оригинале коллайдер вспыхивает на 0.03 с раз в 0.33 с — быстрая сфера
        // проскакивает врага между вспышками. У нас касание проверяется каждый кадр, каждого врага эта сфера бьёт не чаще раза в 0.33 с.
        const skip = new Set<number>();
        for (const [id, t] of w.cd) { if (w.t < t) skip.add(id); else w.cd.delete(id); }
        const before = skip.size ? new Set(skip) : null;
        if (boxDamage(w.x, w.y, w.h, h, h, d, this.def.id, skip) > 0) for (const id of skip) if (!before?.has(id)) w.cd.set(id, w.t + 0.33);
      } else {
        w.hitT += 0.33;
        boxDamage(w.x, w.y, w.h, h, h, d, this.def.id, new Set());
      }
      if (w.kind === 'hole' && w.stun > 0.001) {
        const st = w.stun;
        W.enemies.grid.query(w.x, w.y, h * 1.42, (e) => {
          if (Math.abs(e.x - w.x) <= h + e.r && Math.abs(e.y - w.y) <= h + e.r) W.enemies.stun(e, st);
        });
      }
    }
    // жизнь + затухание
    const over = w.t - w.life;
    if (w.ult && over >= 0) { this.omegaBoom(w); return false; }
    if (over >= w.fade * TC) return false;
    if (w.kind === 'hole') this.draw(w, Math.min(1, w.cul) * (over < 0 ? 1 : 1 - 0.05 * (Math.floor(over / TC) + 1)));
    else this.draw(w, over < 0 ? 0.75 : 0.75 - w.fadeA * (Math.floor(over / TC) + 1));
    return true;
  }

  /** ульта слияния N выбрана (Z.List_ApplyUltimateON.Contains(N)) */
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  private hasOrig() { return W.scene.textures.exists(FA[0]); }

  /** кадры слияний 10/14/25/39: Tornado_AnimationD/E/F/G (кадр, альфа, поворот — по коду) */
  private drawFusion(w: Wind) {
    const over = w.t - w.life;
    let f: string, a = w.ult ? 0.9 : 0.85, rot = w.h;   // Омега α 0.9
    if (w.kind === 'orbit') {
      // D0 белый непрозрачный 0.09 с; затем период 5 шагов: D1 D1 D2 D2 D3; цвет (1, 0.26, 1, 0.7), угасание −0.15 за шаг
      const first = w.t < D0;
      f = first ? FD[0] : FD[[1, 1, 2, 2, 3][Math.floor((w.t - D0) / TD) % 5]];
      const b0 = w.a0 ?? 0.7;   // ульта 10, сильный вихрь: α 0.8
      a = first ? 1 : over < 0 ? b0 : b0 - 0.15 * (Math.floor(over / TD) + 1);
      w.img.setTint(first ? 0xffffff : w.col ?? 0xff42ff);
      rot += w.n * 1.95 * DEG;                       // дочерний к вращающемуся центру
    } else if (w.kind === 'super') {
      // появление +0.05 за тик до 0.6; поворот +30° на каждом 3-м тике (Unity против часовой)
      f = FG[w.n % 3];
      a = over < 0 ? Math.min(0.6, 0.05 * (w.n + 1)) : 0.6 - 0.06 * (Math.floor(over / TC) + 1);
      rot = -Math.floor((w.n + 1) / 3) * 30 * DEG;
    } else {
      // E: период 7 тиков E1 E1 E2 E2 E3 E3 E4; F: по тику F1..F4; угасание 0.85 − 0.2125·i
      const k7 = [0, 0, 1, 1, 2, 2, 3][w.n % 7];
      f = w.kind === 'neutron' ? (w.ult ? FI[k7] : FE[k7]) : FF[w.n % 4];
      // Омега (Тип Б, решение Дениса 2026-12-17): в оригинале 4-й слот кадров пуст — шар пропадает 1 тик из 7 (мигание ~4 Гц).
      // Убрано: на пустом слоте держим I3. Кадры I1–I3 разного размера (356/340/348 px) — выравниваем, чтобы шар не «пульсировал».
      if (w.ult && !f) f = FI[2];
      if (over >= 0) a = 0.85 - 0.2125 * (Math.floor(over / TC) + 1);
    }
    // 14: оригинал шагает раз в 0.03 с вместе со всей игрой (Unity на Android без targetFrameRate = 30 кадр/с — маг и камера тоже по 30);
    // у нас маг/камера 60+ кадр/с, а вихрь шагом 30 Гц → дёргается при беге рядом. Картинку ведём между шагами каждый кадр (урон — по шагам).
    let px = w.x, py = w.y;
    if (w.kind === 'neutron' && w.v) {
      const d = Math.min(Math.max(0, w.t - w.acc), TA) * w.v * U;
      px += Math.cos(w.h) * d; py += Math.sin(w.h) * d;
    }
    let sc = w.sc;
    if (w.ult) {
      // плавный рост: картинка между шагами «scale += Expand раз в 7 тиков» (хитбокс — по шагам, как в коде)
      const fr = Math.min(1, ((w.n % 7) + Math.max(0, w.t - w.acc) / TA) / 7);
      sc = (w.sc + w.expand * fr) * (OMEGA_VIS[f] ?? 1);
      this.omegaAura(w, px, py, w.sc + w.expand * fr);
    }
    w.img.setTexture(f).setPosition(px, py).setScale(PX * sc).setRotation(rot).setAlpha(Math.max(0, a));
  }

  /** Омега: красная аура (ADD) под шаром, растёт и разгорается к взрыву. Не из оригинала — Тип Б (REPORT_ULT2) */
  private omegaAura(w: Wind, x: number, y: number, sc: number) {
    const tx = W.scene.textures;
    if (!tx.exists(OMEGA_GLOW)) {
      const c = tx.createCanvas(OMEGA_GLOW, 256, 256)!, g = c.getContext();
      const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
      gr.addColorStop(0.7, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256); c.refresh();
    }
    w.aura ??= W.scene.add.image(x, y, OMEGA_GLOW).setBlendMode(Phaser.BlendModes.ADD).setTint(0xff1a3c).setDepth(DEPTH.zone - 0.005);
    const p = Math.min(1, w.t / Math.max(0.1, w.life));
    // видимый шар ≈ 356 px оригинала × scale; аура 1.6 → 2.3 его диаметра, α 0.3 → 0.75 (плавно, без вспышек)
    w.aura.setPosition(x, y).setScale((356 * PX * sc * (1.6 + 0.7 * p)) / 256).setAlpha(0.3 + 0.45 * p * p).setVisible(true);
  }

  private draw(w: Wind, a: number) {
    if (this.hasOrig() && (w.kind === 'orbit' || w.kind === 'neutron' || w.kind === 'typhoon' || w.kind === 'super')) {
      this.drawFusion(w);
      return;
    }
    // кадры оригинала (если загружены): масштаб = localScale × PX на px холста
    if (this.hasOrig() && (w.kind === 'a' || w.kind === 'c' || w.kind === 'b' || w.kind === 'hole')) {
      let f: string;
      if (w.kind === 'a') f = FA[((w.n % 4) + 4) % 4];                           // AnimationA: 01..04 по тику
      else if (w.kind === 'c') {                                                 // AnimationC: 0→01, 7→02, 14→03, 21(и −6..−1)→04
        const c = ((w.n % 28) + 28) % 28;
        f = FC[c >= 21 ? 3 : c >= 14 ? 2 : c >= 7 ? 1 : 0];
      } else if (w.kind === 'b') {                                               // AnimationB: 00 на 0.09 с, затем период 5 тиков: 01 01 02 01 03
        f = w.t < 0.09 ? FB[0] : FB[[1, 1, 2, 1, 3][Math.floor((w.t - 0.09) / TC) % 5]];
      } else f = FH[[0, 0, 1, 1, 2][Math.floor(w.t / TC) % 5]];                  // AnimationH: 0→01, 2→02, 4→03, период 5 тиков
      w.img.setTexture(f).setPosition(w.x, w.y).setScale(PX * w.sc).setRotation(w.h).setAlpha(Math.max(0, a));
      return;
    }
    const [px, tw] = PXS[w.tex];
    let k = 1;
    if (w.kind === 'c') { const f = ((w.n % 28) + 28) % 28; k = f >= 21 || f < 0 ? 1.22 : 1; }
    // кадры A1..4 по 1 тику — поворот рисунка на 90° на кадр
    const spin = w.kind === 'a' || w.kind === 'typhoon' || w.kind === 'super' ? (w.n % 4) * Math.PI / 2 : w.t * -3;
    w.img.setPosition(w.x, w.y).setScale(px * PX * w.sc * k / tw).setRotation(w.h + spin).setAlpha(Math.max(0, a));
  }

  /** 462 BallLightningAttack: ровно 2 молнии в случайных направлениях, дочерние к сфере, полный урон, пробой 999 */
  private ballLightning(w: Wind) {
    for (let j = 0; j < 2; j++) {
      const a = Math.random() * Math.PI * 2;
      const L = 2.35 * this.size * w.sc; // ед.
      const orig = this.hasOrig(), flip = Math.random() < 0.5 ? -1 : 1;
      this.bolts.fire({
        x: w.x, y: w.y, ang: a, sp: 0, life: 0.42, tex: orig ? FL[0] : T.l,
        // оригинал: корень scale = L (Size·2.35·масштаб сферы), спрайт 220 px на локальной позиции 0.9, случайный flipY
        scaleX: orig ? L : (L * 100) / PXS[T.l][1] / 1, scaleY: orig ? L * flip : (L * 100 * 0.12) / 12,
        hl: (L / 2) * U, hw: (L * 0.06) * U, cx: 0, pierce: 999, dmg: w.dmg, src: this.def.id,
        tint: orig ? undefined : 0xcfeaff, data: { off: 0 },
        step: (b) => {
          // ElectricD: 10 шагов по 0.042 с, сдвиг +0.2 ед. на шаг; коллайдер ≈0.35 с; следует за сферой
          b.data.off = Math.min(10, Math.floor(b.t / 0.042)) * 0.2 * U;
          const cc = b.data.off + (L / 2) * U;   // центр зоны урона (механика не менялась)
          if (orig) {
            // картинка: ElectricD_Animation — шаги/пустые кадры, +0.1 при создании и +0.2 ед. на шаг, центр спрайта 0.9·L от корня
            let s = 0;
            while (s < ELEC.length - 1 && b.t >= ELEC_T[s + 1]) s++;
            let shift = 0.1;
            for (let i = 0; i <= s; i++) shift += ELEC[i][2] * 0.2;
            const vc = (shift + 0.9 * L) * U;
            const fr = ELEC[s][0];
            b.img.setVisible(fr >= 0);
            if (fr >= 0) b.img.setTexture(FL[fr]);
            b.x = w.x + Math.cos(b.ang) * vc; b.y = w.y + Math.sin(b.ang) * vc;
            b.cx = cc - vc;                      // коллайдер остаётся там же, где был
          } else {
            b.x = w.x + Math.cos(b.ang) * cc; b.y = w.y + Math.sin(b.ang) * cc;
          }
          if (b.t > 0.35) b.hl = 0;
        },
        alpha: orig ? undefined : (b) => 1 - Math.max(0, b.t - 0.3) / 0.12,
      });
    }
  }
}

export const CYCLONE = defFromData(SPELL_BY_ID[12], (def) => new Cyclone(def, SPELL_BY_ID[12]));
