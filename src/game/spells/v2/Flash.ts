import Phaser from 'phaser';
import { DEPTH } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, PX, U } from './_orig';

const DEG = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** пауза между вспышками одного каста */
const GAP = 0.128;
/** FlashShock_AnimationA: кадры 1–7 — центр хитбокса по оси и ширина (лок. ед. дочернего спрайта) */
const RUN: [number, number][] = [[-2.9, 1.0], [-2.28, 2.2], [-1.17, 4.5], [0, 6.1], [0.3, 5.5], [0.8, 4.5], [1.55, 3.0]];
/** FlashShock_Com03_Animation (слияние 49): узкая коробка [центр, длина] и высота по кадрам, 7-й кадр — без урона */
const RUN49: [number, number][] = [[-1.55, 3.3], [0.08, 6.45], [0.15, 6.5], [0.08, 6.45], [0.08, 6.45], [0.08, 6.45]];
/** 59 (FlashShock_Com04_Animation, ID 7): кадр 1 — центр −1.55, ширина 3.3 (0.03 с); 2 — 0.08/6.45; 3 — 0.15/6.5; 4–7 — 0.08/6.45 (коллайдер держится до кадра 8) */
const RUN59: [number, number][] = [[-1.55, 3.3], [0.08, 6.45], [0.15, 6.5], [0.08, 6.45], [0.08, 6.45], [0.08, 6.45], [0.08, 6.45]];
const H49 = [0.4, 0.6, 0.4, 0.3, 0.2, 0.1];
/** белая вспышка земли: alpha по шагам 0.035 с */
const GROUND = [0.02, 0.03, 0.04, 0.05, 0.04, 0.03, 0.02];

// ——— кадры оригинала: Incinerate12 (ID 1: Int01 = 12) и Incinerate20 (ID 2 Рагнарок и ID 3 Когти дьявола: Int01 = 20, BulletAttack 0x1030300), холст 848×400, PPU 100 ———
const seq = (pre: string) => Array.from({ length: 10 }, (_, i) => `${pre}_${String(i + 1).padStart(2, '0')}`);
const F12 = seq('Incinerate12'), F20 = seq('Incinerate20');
/** 49 Брандиш (BulletAttack ID 6, Int01 = 0x22): Incinerate34_01..08, без цвета; 59 Эксидиум (ID 7): Incinerate37_01..08 + тёплый градиент (FlashShock_Com04_Animation) */
const seq8 = (pre: string) => Array.from({ length: 8 }, (_, i) => `${pre}_0${i + 1}`);
const F34 = seq8('Incinerate34'), F37 = seq8('Incinerate37');
/** 59: цвет кадров 1–7 (кадр 8 держит цвет 7-го), угасание — (1, 0.6, 0.1, 1 − 0.33·i) */
const COL59 = [0xfffff0, 0xffffde, 0xffffcc, 0xffffb3, 0xffe699, 0xffcc66, 0xffb333, 0xffb333];
/** список загрузки (ключ, путь от public) — подключает GameScene.preload */
export const FLASH_LOAD: [string, string][] = [...F12, ...F20, ...F34, ...F37].map((k): [string, string] => [k, `vfx/flash/orig/${k}.webp`]);
/** набор кадров по режиму (слияния в бете выключены: 7/44 — набор 20 по таблице §12.1, 49/59 — пока 12 вместо 34/37) */
const framesOf = (m: Mode) => (m === 'rag' || m === 'devil' || m === 'c7' || m === 'c44' ? F20 : m === 'c49' ? F34 : m === 'c59' ? F37 : F12);
function textures() {
  const tx = W.scene.textures;
  void tx; // фильтр по умолчанию (LINEAR): гладкие края по STYLE_GUIDE
}

const C7_END = [0.03, 0.06, 0.09, 0.12, 0.15, 0.19, 0.24, 0.30, 0.37, 0.45];
type Mode = 'a' | 'rag' | 'devil' | 'c7' | 'c44' | 'c49' | 'c59';

interface Fl {
  mode: Mode; x: number; y: number; ang: number; t: number;
  /** множители локальных ед. по длине и по ширине (дочерний 1.2 × корень) */
  kx: number; ky: number;
  /** пауза кадра; высота основного коллайдера; есть ли центр-полоса ×10 */
  d: number; h: number; center: boolean;
  dmg: number; hits: Set<number>; hitsC: Set<number>; live: boolean;
  img: Phaser.GameObjects.Image;
  frames: string[];
}

/**
 * #21 Световая вспышка — 1:1 по коду оригинала (docs/orig/spells/flash.md, карточка tasks/flash.md):
 * Play_FlashShock: wait(PSpeed 10 с); цикл: Num вспышек через 0.128 с по направлению ДВИЖЕНИЯ мага, затем wait(PSpeed).
 * Вспышка (ID 1): стоит на месте у мага; корень (Size·2.3), дочерний спрайт ×1.2: 848×400 px → ≈1330 px по длине при Size 1;
 * 10 кадров × 0.055 с; на кадрах 1–7 хитбокс (высота 1.7) пробегает от заднего края к переднему (центр −2.9 → 1.55, ширина 1 → 6.1 → 3),
 * кадр 8 — выкл.; каждый враг раз; первая вспышка каста — белая вспышка земли 0.245 с.
 * Свойства: 542 Уничтожение (центр-полоса высотой 0.6 бьёт ×10), 543 Рагнарок (ID 2: ±0.5 ед., сдвиг k ∈ 0..4 вбок 0/±0.75/±1.5, высота 1.2, тёплая),
 * 544 Когти дьявола (ID 3: серии 1→4 через 0.22 с, маг ± 3.9 ед., угол случайный, красная, кадр 0.04, высота 0.35).
 * Слияния (числа карточки; полностью — партия 6): 7, 44, 49, 59.
 */
class Flash extends DataSpell {
  private co: Co | null = null;
  private list: Fl[] = [];
  private spare: Phaser.GameObjects.Image[] = [];
  private ground: Phaser.GameObjects.Rectangle | null = null;
  private groundT = -1;
  private series = 0;
  private dark: Phaser.GameObjects.Rectangle | null = null;
  private darkT = 0;

  private get size(): number { return Math.round(100 + this.pctOf('size') + W.stats.size * 100) / 100; }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 10) * this.cdGlobal); }
  private get num(): number { return this.count; }

  onChange() {
    super.onChange();
    textures();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    for (const f of this.list) f.img.destroy();
    for (const i of this.spare) i.destroy();
    this.ground?.destroy(); this.dark?.destroy(); this.dark = null;
    this.list = []; this.spare = []; this.ground = null; this.co = null;
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      if (!this.step(f, dt)) {
        f.img.setVisible(false); this.spare.push(f.img);
        this.list[i] = this.list[this.list.length - 1]; this.list.pop();
      }
    }
    // 59: Play_FlashShock_Com04 — тёмная земля на время серии
    if (this.darkT > 0 || this.dark?.visible) {
      this.darkT -= dt;
      if (!this.dark) this.dark = W.scene.add.rectangle(0, 0, 4000, 4000, 0x000000).setScrollFactor(0).setDepth(DEPTH.projectile - 0.5);
      this.dark.setVisible(this.darkT > 0).setAlpha(0.25);
    }
    // Play_FlashShockEffect
    if (this.groundT >= 0) {
      this.groundT += dt;
      const i = Math.floor(this.groundT / 0.035);
      if (!this.ground) this.ground = W.scene.add.rectangle(0, 0, 4000, 4000, 0xffffff).setScrollFactor(0).setDepth(DEPTH.projectile + 1);
      this.ground.setVisible(i < GROUND.length).setAlpha(GROUND[i] ?? 0);
      if (i >= GROUND.length) this.groundT = -1;
    }
  }

  private moveAng() { return Math.atan2(W.player.faceY, W.player.faceX); }

  // ———— корутины ————
  private *loop(): Generator<number, void, unknown> {
    yield this.pSpeed;
    for (;;) {
      const n = this.num;
      if (this.hasProp(544) && !this.hasCombo(7)) {   // слияние 7 требует свойство 544, но играет Com01, а не Devil
        // Play_FlashShock_Devil: серии 1, 2, 3, 4, 1, … (Num не используется)
        this.series = (this.series % 4) + 1;
        for (let i = 0; i < this.series; i++) { this.make('devil', i === 0); if (i + 1 < this.series) yield 0.22; }
        yield this.pSpeed * this.fifth();
        continue;
      }
      if (this.hasCombo(7)) {
        // Play_FlashShock_Com01: серия Cul+3 … Cul+7, затем сброс; Cul = FlashShockCulNum = ⌊clamp(2·(5 − PSpeed), 0, 10)⌋
        // (StartInformation_B @0x11da2f8, ветка 10007; R — коэффициент бега — у нас не учитывается)
        const cul = Math.floor(Math.max(0, Math.min(10, (5 - this.pSpeed) * 2)));
        this.series = this.series < cul + 3 || this.series >= cul + 7 ? cul + 3 : this.series + 1;
        const m = this.series;
        for (let i = 0; i < m; i++) { this.make('c7', i === 0); if (i + 1 < m) yield 0.125; }
        yield this.pSpeed * this.fifth();
        continue;
      }
      if (this.hasCombo(44)) {
        const slots = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5);
        for (let i = 0; i < n; i++) { this.make('c44', i === 0, slots[i % 5]); if (i + 1 < n) yield 0.075; }
        yield Math.min(999, Math.max(0.5, this.pSpeed - 1)) * this.fifth();
        continue;
      }
      if (this.hasCombo(49)) {
        // StartInformation_B @0x11de920: Num += ⌊clamp((5 − КД)·2, 0, 10)⌋
        const m = n + Math.floor(Math.max(0, Math.min(10, (5 - this.pSpeed) * 2)));
        for (let i = 0; i < m; i++) { this.make('c49', false);   // Play_FlashShock_Com03 землю не показывает
           if (i + 1 < m) yield 0.08; }
        yield this.pSpeed * this.fifth();
        continue;
      }
      if (this.hasCombo(59)) {
        // Эксидиум: 7 тиков по 0.04 с × 2 = 14 вспышек; боевая только центральная
        // M = позиция мага на старте серии (один раз); центр — в M, кольцо — M + 1.25·(cos a, sin a); все смотрят по dir
        const angs = Array.from({ length: 18 }, (_, k) => k * 20).sort(() => Math.random() - 0.5);
        const M = { x: W.player.x, y: W.player.y };
        this.darkT = 7 * 0.04;   // земля (0, 0, 0, 0.25) на время серии
        for (let k = 0; k < 7; k++) {
          for (let j = 0; j < 2; j++) this.make('c59', false, k === 0 && j === 0 ? -1 : angs[(k * 2 + j) % 18], M);
          yield 0.04;
        }
        yield this.pSpeed * this.fifth();
        continue;
      }
      const rag = this.hasProp(543);
      for (let i = 0; i < n; i++) {
        this.make(rag ? 'rag' : 'a', rag ? i % 2 === 0 : i === 0);
        if (i + 1 < n) yield GAP;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  /** Bullet_Create 69 (ID 1/2/3) и слияния */
  private make(mode: Mode, groundFx: boolean, slot = 0, at?: { x: number; y: number }) {
    const P = W.player, S = this.size;
    let ang = this.moveAng(), x = at?.x ?? P.x, y = at?.y ?? P.y;
    let rx = S * 2.3, ry = S * 2.3, d = 0.055, h = 1.7, tint = 0xffffff, center = this.hasProp(542);
    let dmg = this.dmg;
    switch (mode) {
      case 'rag': {
        // ID 2: (маг + dir) ± 0.5 ед.; k = 0..4 → Location0k вбок (±0.75 / ±1.5 лок. × корень)
        ang += rnd(-30, 30) * 0.2 * DEG;
        x += Math.cos(ang) * U + rnd(-0.5, 0.5) * U; y += Math.sin(ang) * U + rnd(-0.5, 0.5) * U;
        const k = (Math.random() * 5) | 0, off = [0, 0.75, -0.75, 1.5, -1.5][k] * ry;
        x += -Math.sin(ang) * off * U; y += Math.cos(ang) * off * U;
        h = 1.2; tint = 0xfffad9;
        break;
      }
      case 'devil':
        x += Math.cos(ang) * U + rnd(-3.9, 3.9) * U; y += Math.sin(ang) * U + rnd(-3.9, 3.9) * U;
        ang = rnd(-360, 361) * DEG; rx = S * 2.5; d = 0.04; h = 0.35; center = false; tint = 0xff1f26;
        break;
      case 'c7':
        // Bullet_Create ID 4: место = (маг + _moveVector) ± 3.9 ед., угол Random(−360, 361) — один раз на тройку
        x += Math.cos(ang) * U + rnd(-3.9, 3.9) * U; y += Math.sin(ang) * U + rnd(-3.9, 3.9) * U;
        ang = rnd(-360, 361) * DEG; rx = S * 2.5 + 0.1; ry = S * 2.2 + 0.1; d = 0.04; h = 0.32; center = false; tint = 0xff3366; break;
      case 'c44': {
        const off = [0, 0.75, -0.75, 1.5, -1.5][slot] * 2.35;
        x += -Math.sin(ang) * off * U; y += Math.cos(ang) * off * U;
        rx = 4.5 / 1.2; ry = 2.35 / 1.2; d = 0.05; h = 0.52; tint = 0x99ffcc;
        break;
      }
      case 'c49': ang = Math.random() * Math.PI * 2; rx = 3.3 / 1.2; ry = (S * 0.5 + 1) / 1.2; d = 0.082; h = 0.6; tint = 0xffffff; center = false; dmg *= 10; break; // урон ×10 — ветка 49 (@0x11de9ac)
      case 'c59': {
        rx = 3.5 / 1.2; ry = (S * 0.6 + 2) / 1.2; d = 0.06; h = 1.4; center = false; tint = 0xffffff;
        if (slot >= 0) { x += Math.cos(slot * DEG) * 1.25 * U; y -= Math.sin(slot * DEG) * 1.25 * U; }
        break;
      }
    }
    const kx = 1.2 * rx, ky = 1.2 * ry;
    // devil / c7: три параллельные полосы (k = 0, 1, 2 → сдвиг поперёк оси 0, +0.75, −0.75 лок. ед. × корень), у каждой свои hits
    const offs = mode === 'devil' || mode === 'c7' ? [0, 0.75 * ry, -0.75 * ry] : [0];
    for (const off of offs) {
      const bx = x - Math.sin(ang) * off * U, by = y + Math.cos(ang) * off * U;
      const img = (this.spare.pop() ?? W.scene.add.image(0, 0, framesOf(mode)[0])).setTexture(framesOf(mode)[0]).setVisible(true)
        .setDepth(DEPTH.projectile).setBlendMode(Phaser.BlendModes.NORMAL).setPosition(bx, by).setRotation(ang)
        .setScale(PX * kx, PX * ky).setTint(tint).setAlpha(1);
      this.list.push({ mode, x: bx, y: by, ang, t: 0, kx, ky, d, h, center, dmg, hits: new Set(), hitsC: new Set(), live: mode !== 'c59' || slot < 0, img, frames: framesOf(mode) });
    }
    if (groundFx) this.groundT = 0;
  }

  /** FlashShock_AnimationA/B: кадры по d; хитбокс бежит на кадрах 1–7; false — уничтожить */
  private step(f: Fl, dt: number): boolean {
    f.t += dt;
    // 59: первый кадр 0.03 с, остальные по d
    let fr: number;
    if (f.mode === 'c49') {
      // FlashShock_Com03_Animation: кадр 1 — 0.06 с, кадры 2–8 — по BulletSpeed (0.082), затем Bullet_Destroy; цвета нет
      fr = f.t < 0.06 ? 0 : 1 + Math.floor((f.t - 0.06) / f.d);
      if (fr >= 8) return false;
      f.img.setTexture(f.frames[fr]);
    } else if (f.mode === 'c59') {
      // FlashShock_Com04_Animation: кадр 1 — 0.03 с, кадры 2–7 по d (цвета — тёплый градиент), кадр 8 (коллайдеры выкл.) — d,
      // затем 5 шагов угасания: цвет (1, 0.6, 0.1), альфа 1 − 0.33·i, по d, затем Bullet_Destroy
      fr = f.t < 0.03 ? 0 : 1 + Math.floor((f.t - 0.03) / f.d);
      if (fr >= 13) return false;
      if (fr <= 7) f.img.setTexture(f.frames[fr]).setTint(COL59[fr]).setAlpha(1);
      else f.img.setTexture(f.frames[7]).setTint(0xff991a).setAlpha(Math.max(0, 1 - 0.33 * (fr - 7)));
    } else if (f.mode === 'c7') {
      // FlashShock_Com01_Animation: кадры 0.03×5, 0.04, 0.05, 0.06, 0.07, 0.08; цвет (1, 0.07, 0.3) с 4-го кадра
      fr = 0; while (fr < 10 && f.t >= C7_END[fr]) fr++;
      if (fr >= 10) return false;
      f.img.setTexture(f.frames[fr]).setTint(fr >= 3 ? 0xff124d : 0xff3366);
    } else {
      fr = Math.floor(f.t / f.d);          // 0..9
      if (fr >= 10) return false;
      f.img.setTexture(f.frames[fr]);   // кадры 8–10 уже нарисованы затухающими
    }
    if (fr < (f.mode === 'c49' ? 6 : 7) && f.live) {
      const c49 = f.mode === 'c49';
      const [cx, w] = (c49 ? RUN49 : f.mode === 'c59' ? RUN59 : RUN)[fr];
      const c = Math.cos(f.ang), s = Math.sin(f.ang);
      const ox = f.x + c * cx * f.kx * U, oy = f.y + s * cx * f.kx * U;
      boxDamage(ox, oy, f.ang, (w / 2) * f.kx * U, ((c49 ? H49[fr] : f.h) / 2) * f.ky * U, f.dmg, this.def.id, f.hits);
      // 542: центр-полоса (высота 0.6) — урон ×10 (эффект 611 = 1000 %)
      if (f.center) boxDamage(ox, oy, f.ang, (w / 2) * f.kx * U, 0.3 * f.ky * U, f.dmg * 10, this.def.id, f.hitsC);
    }
    return true;
  }
}

export const FLASH = defFromData(SPELL_BY_ID[21], (def) => new Flash(def, SPELL_BY_ID[21]));
