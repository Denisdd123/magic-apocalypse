import Phaser from 'phaser';
import { DEPTH, ORIG_U, unityWait } from '../config';

interface Fx {
  img: Phaser.GameObjects.Image;
  t: number; life: number;
  s0: number; s1: number; a0: number; a1: number;
  vx: number; vy: number; spin: number;
  follow?: { x: number; y: number };
  ox: number; oy: number;
  /** покадровый эффект: ключи кадров, первый кадр fdt0 с, остальные fdt с (без затухания и роста) */
  frames?: string[]; fdt0?: number; fdt?: number;
  /** вызывается каждый кадр покадрового эффекта (рост, смена цвета) */
  hook?: (img: Phaser.GameObjects.Image, t: number, frame: number) => void;
}

/** Лёгкие визуальные эффекты (кольца взрывов, искры) с собственным пулом — без tween-ов. */
export class Effects {
  private list: Fx[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  /** ступенчатые эффекты оригинала (корутина: шаг dt, i = i0..n, альфа a0 − da·i) */
  private steps: { obj: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Image; full: boolean; t: number; dt: number; i0: number; n: number; a0: number; da: number; sc0?: number; sc?: number; follow?: () => { x: number; y: number } }[] = [];
  constructor(private scene: Phaser.Scene) {}

  /**
   * Заливка на весь экран (Img_Fade_White / Sprite_EffectGround_Cross): цвет color, альфа a0 − da·i, i = i0..n по шагу dt (с Unity-округлением).
   * Play_Arise: белая, 0.5 − 0.025·i, i 0..19 по 0.03 с. Play_Rune_Clear_Effect: (0.7, 0.95, 1), 0.5 − 0.05·i, i 1..10 по 0.08 с.
   */
  screenFlash(color: number, a0: number, da: number, i0: number, n: number, dt: number) {
    const r = this.scene.add.rectangle(0, 0, 1, 1, color, 1).setOrigin(0).setDepth(DEPTH.top).setAlpha(0);
    this.steps.push({ obj: r, full: true, t: 0, dt: unityWait(dt), i0, n, a0, da });
  }

  /**
   * Подложка-прямоугольник (EffectGround_*: зелье, Колокол, Пружина, Гадхэнд): уже созданный r затухает как в оригинале (альфа a0 − da·i, i = i0..n по шагу dt),
   * но с плавным входом и выходом (см. updateSteps). follow — подложка идёт за точкой каждый кадр.
   */
  fadeRect(r: Phaser.GameObjects.Rectangle, a0: number, da: number, i0: number, n: number, dt: number, follow?: () => { x: number; y: number }) {
    r.setAlpha(0);
    this.steps.push({ obj: r, full: false, t: 0, dt: unityWait(dt), i0, n, a0, da, follow });
  }

  /**
   * Круг на земле (Sprite_EffectGround_Transition, Explosion89_01): картинка tex у точки (x, y), масштаб sc0 + sc·i (в единицах оригинала),
   * альфа a0 − da·i, i = 0..n по шагу dt. Размер картинки в единицах оригинала — units.
   */
  groundDisc(x: number, y: number, tex: string, units: number, color: number, a0: number, da: number, sc0: number, sc: number, n: number, dt: number) {
    const img = this.scene.add.image(x, y, tex).setTint(color).setDepth(DEPTH.ground + 0.5);
    img.setData('k', (units * ORIG_U) / img.width);
    this.steps.push({ obj: img, full: false, t: 0, dt: unityWait(dt), i0: 0, n, a0, da, sc0, sc });
  }

  private updateSteps(dt: number) {
    const v = this.scene.cameras.main.worldView;
    for (let i = this.steps.length - 1; i >= 0; i--) {
      const f = this.steps[i];
      f.t += dt;
      const k = f.i0 + Math.floor(f.t / f.dt);
      if (k > f.n) { f.obj.destroy(); this.steps.splice(i, 1); continue; }
      // плавный вход/выход: пик альфы прежний, общая длительность прежняя; вход ≤ 0.12 с, выход ≤ 0.2 с (не более трети всего времени)
      const T = (f.n - f.i0 + 1) * f.dt, fin = Math.min(0.12, T * 0.3), fout = Math.min(0.2, T * 0.35);
      const env = Math.max(0, Math.min(1, f.t / fin, (T - f.t) / fout));
      const a = Math.max(0, f.a0 - f.da * k) * env;
      if (f.follow) { const p = f.follow(); f.obj.setPosition(p.x, p.y); }
      if (f.full) (f.obj as Phaser.GameObjects.Rectangle).setPosition(v.x, v.y).setSize(v.width, v.height).setAlpha(a);
      else if (f.sc0 === undefined) f.obj.setAlpha(a);
      else f.obj.setAlpha(a).setScale((f.obj.getData('k') as number) * (f.sc0 + f.sc! * k));
    }
  }

  clearSteps() { for (const f of this.steps) f.obj.destroy(); this.steps = []; }

  private get(tex: string) {
    let img = this.pool.pop();
    if (!img) img = this.scene.add.image(0, 0, tex).setDepth(DEPTH.fx);
    img.setTexture(tex).setDepth(DEPTH.fx).setOrigin(0.5).setVisible(true).setAlpha(1).setRotation(0).clearTint().setBlendMode(Phaser.BlendModes.ADD);
    return img;
  }

  /** Расширяющееся кольцо/вспышка радиусом r (в игровых единицах) */
  burst(x: number, y: number, r: number, tint = 0xffffff, life = 0.35, tex = 'blast', follow?: { x: number; y: number }) {
    const img = this.get(tex).setPosition(x, y).setTint(tint);
    const base = img.width / 2;
    this.list.push({ img, t: 0, life, s0: (r * 0.35) / base, s1: r / base, a0: 0.9, a1: 0, vx: 0, vy: 0, spin: 0, follow, ox: follow ? x - follow.x : 0, oy: follow ? y - follow.y : 0 });
  }

  /** Неподвижная картинка заданного размера (по большей стороне), гаснет за life с; rot — поворот */
  puff(x: number, y: number, size: number, tint = 0xffffff, life = 0.15, tex = 'dot', rot = 0, a0 = 1) {
    const img = this.get(tex).setPosition(x, y).setTint(tint).setRotation(rot);
    const k = size / Math.max(img.width, img.height);
    this.list.push({ img, t: 0, life, s0: k, s1: k, a0, a1: 0, vx: 0, vy: 0, spin: 0, ox: 0, oy: 0 });
  }

  /** Покадровый эффект оригинала (Explosion_Animation): кадры по очереди, обычная альфа, масштаб sx/sy к текстуре */
  anim(x: number, y: number, frames: string[], fdt0: number, fdt: number, sx: number, sy = sx,
    o: { last?: number; hook?: Fx['hook']; depth?: number } = {}) {
    fdt0 = unityWait(fdt0); fdt = unityWait(fdt);
    const img = this.get(frames[0]).setPosition(x, y).setScale(sx, sy).setBlendMode(Phaser.BlendModes.NORMAL).setDepth(o.depth ?? DEPTH.fx);
    const life = fdt0 + (frames.length - 2) * fdt + (o.last === undefined ? fdt : unityWait(o.last));   // last — пауза последнего кадра
    this.list.push({ img, t: 0, life, s0: sx, s1: sx, a0: 1, a1: 1, vx: 0, vy: 0, spin: 0, ox: 0, oy: 0, frames, fdt0, fdt, hook: o.hook });
    o.hook?.(img, 0, 0);
  }

  sparks(x: number, y: number, n: number, tint = 0xffffff, speed = 90) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random());
      const img = this.get('spark').setPosition(x, y).setTint(tint);
      this.list.push({ img, t: 0, life: 0.25 + Math.random() * 0.2, s0: 0.35, s1: 0.05, a0: 1, a1: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, spin: 6, ox: 0, oy: 0 });
    }
  }

  update(dt: number) {
    this.updateSteps(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      const e = 1 - (1 - k) * (1 - k);
      if (f.follow) f.img.setPosition(f.follow.x + f.ox, f.follow.y + f.oy);
      else if (f.vx || f.vy) f.img.setPosition(f.img.x + f.vx * dt, f.img.y + f.vy * dt);
      if (f.frames) {
        const n = f.t < f.fdt0! ? 0 : 1 + Math.floor((f.t - f.fdt0!) / f.fdt!);
        if (n < f.frames.length) f.img.setTexture(f.frames[n]);
        f.hook?.(f.img, f.t, Math.min(n, f.frames.length - 1));
      } else f.img.setScale(f.s0 + (f.s1 - f.s0) * e).setAlpha(f.a0 + (f.a1 - f.a0) * k);
      if (f.spin) f.img.rotation += f.spin * dt;
      if (k >= 1) {
        f.img.setVisible(false);
        this.pool.push(f.img);
        this.list[i] = this.list[this.list.length - 1];
        this.list.pop();
      }
    }
  }
}
