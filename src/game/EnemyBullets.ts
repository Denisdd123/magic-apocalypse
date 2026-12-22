import Phaser from 'phaser';
import { DEPTH, ORIG_U } from '../config';
import type { Enemy } from './Enemies';
import { Co } from './spells/v2/_orig';
import { W } from './World';

/**
 * Пули врагов (Ж9) — 1:1 по коду оригинала:
 * - кто стреляет: C_Battle_EnemyUnit.Start_Unit пишет пару (ApplyBulletAttack, ApplyBulletCooltime) одной 8-байтной записью
 *   (asm @0x1096714, 0x1096fb4, 0x1097248, 0x10973d8, 0x1097548, 0x1098890; константы в .rodata);
 * - залп: C_Battle_EnemyUnit.<Unit_BulletAttack>d__246 (@0x10c7444): сперва пауза Cooltime, потом залп, и так по кругу, пока HP > 0;
 * - пуля: C_Battle_EnemyBullet.BulletAttack (@0x1092200) + Bullet_Animation01/02/04: шаги вдоль transform.right раз в 0.03 с,
 *   кадры Bullet2Hit_01..06 (SpriteList_BulletHit01..06[2]), BoxCollider включается после разгона;
 * - попадание: C_Battle_AllyUnit.OnCollisionStay (тело «1000») → Bullet_Hit: в Призраке (IsGhostProgress) — ничего,
 *   иначе Unit_Damage(UnitApply_Attack) и пуля исчезает; щит — Unit_AttackShield → Shield_Damage, пуля исчезает.
 */

const U = ORIG_U;
/** спрайт 480×120 px при 100 px/ед. */
const PX = U / 100;
const DEG = Math.PI / 180;
/** тело мага «1000»: BoxCollider 0.21 × 0.5 ед. (то же, что BODY в Enemies.ts) */
const BODY_HX = 0.105 * U, BODY_HY = 0.25 * U;
const F = (i: number) => `Bullet2Hit_0${i}`;
export const ENEMY_BULLET_LOAD: [string, string][] = [1, 2, 3, 4, 5, 6].map((i) => [F(i), `vfx/enemy/${F(i)}.webp`]);

/** ApplyBulletID → вид пули в BulletAttack (46 стреляет пулей 5, Unit_BulletAttack case 5/6) */
export interface Gun { id: number; atk: number; cd: number; co: Co }

/**
 * Start_Unit: [ApplyBulletID, ApplyBulletAttack, ApplyBulletCooltime]
 * 24 Трупер — с AreaChangeNum ≥ 5 (3, 9 с); элитка со способностью 25 (35–38, 40) — (7.5, 3 с);
 * 42 — (15, 4), 43 — (15, 4), 44 — (20, 6), 45 — (20, 4), 46 — (20, 7). У 41 пуль нет.
 */
export function gunSpec(uid: number, cat: number, abilities: readonly number[], areaChangeNum: number): [number, number, number] | null {
  let g: [number, number, number] | null = null;
  switch (uid) {
    case 24: if (areaChangeNum >= 5) g = [1, 3, 9]; break;
    case 42: g = [2, 15, 4]; break;
    case 43: g = [3, 15, 4]; break;
    case 44: g = [4, 20, 6]; break;
    case 45: g = [5, 20, 4]; break;
    case 46: g = [6, 20, 7]; break;
  }
  if ((cat === 1 || cat === 2) && abilities.includes(25)) g = [1, 7.5, 3];
  return g;
}

interface EB {
  img: Phaser.GameObjects.Image;
  x: number; y: number;
  /** направление (наши экранные оси, y вниз) */
  dx: number; dy: number;
  /** коллайдер вдоль направления: центр (смещение от точки пули), полудлина, полуширина — px */
  cOff: number; hl: number; hw: number;
  hit: boolean;
  atk: number;
  alive: boolean;
  co: Co;
}

const R = (a: number, b: number) => a + Math.random() * (b - a);

export class EnemyBullets {
  private list: EB[] = [];
  private free: EB[] = [];
  constructor(private scene: Phaser.Scene) {}

  /** Start_Unit: оружие моба (или null) */
  gunFor(e: Enemy, atkU: number, areaChangeNum: number): Gun | null {
    const s = gunSpec(e.type.uid, e.cat, e.type.stat.abilities, areaChangeNum);
    if (!s) return null;
    // ApplyBulletAttack = clamp(atk·(AttackRatioU + 100)·0.01·clamp((100 − AttackRatioD)·0.01), 0, 100)
    const atk = Math.max(0, Math.min(100, s[1] * (atkU + 100) * 0.01));
    const gun: Gun = { id: s[0], atk, cd: s[2], co: null! };
    gun.co = new Co(this.gunLoop(e, gun));
    return gun;
  }

  /** Залп заново (после заморозки/оглушения) */
  restart(e: Enemy) { if (e.gun) e.gun.co = new Co(this.gunLoop(e, e.gun)); }

  /** <Unit_BulletAttack>d__246: пауза Cooltime → залп → … (пока моб жив) */
  private *gunLoop(e: Enemy, g: Gun): Generator<number, void, unknown> {
    const id = e.id;
    for (;;) {
      yield g.cd;
      if (!e.alive || e.id !== id) return;
      const P = W.player;
      // Unity: угол против часовой при y вверх; у нас y вниз
      const toMage = Math.atan2(-(P.y - e.y), P.x - e.x) / DEG;
      switch (g.id) {
        case 1: this.shoot(e.x, e.y, 1, toMage + R(-90, 90) * 0.2, g.atk); break;
        case 2: { // 6 пуль кольцом: ApplyBulletVar01 = Random.Range(0, 361), AimPlus = Var01 + 60·k, разброс ±30·0.2°
          const v = Math.floor(Math.random() * 361);
          for (let k = 1; k <= 6; k++) this.shoot(e.x, e.y, 2, v + 60 * k + R(-30, 30) * 0.2, g.atk);
          break;
        }
        case 3: // 12 пуль через 0.08 с; цель (0,0) → угол 0 ± 900·0.2° = в любую сторону
          for (let k = 0; k < 12; k++) {
            yield 0.08;
            if (!e.alive || e.id !== id) return;
            this.shoot(e.x, e.y, 3, R(-900, 900) * 0.2, g.atk);
          }
          break;
        case 4: this.shoot(e.x, e.y, 4, toMage + R(-60, 60) * 0.2, g.atk); break;
        case 5: case 6: this.shoot(e.x, e.y, 5, toMage + R(-60, 60) * 0.2, g.atk); break;
      }
    }
  }

  /** C_Battle_EnemyBullet.BulletAttack: угол (°, Unity), вид 1–5 */
  private shoot(x: number, y: number, kind: number, angDeg: number, atk: number) {
    let b = this.free.pop();
    if (!b) {
      b = { img: this.scene.add.image(0, 0, F(1)).setDepth(DEPTH.enemy + 0.3), x: 0, y: 0, dx: 1, dy: 0, cOff: 0, hl: 0, hw: 0,
        hit: false, atk: 0, alive: false, co: null! };
      this.list.push(b);
    }
    const a = angDeg * DEG;
    b.x = x; b.y = y; b.dx = Math.cos(a); b.dy = -Math.sin(a);
    b.atk = atk; b.alive = true; b.hit = false;
    // localScale по виду: 1 — (1.25, 1.45); 2/3 — (0.75, 1.45); 4 — (1.25, 2.4); 5/6 — (1, 2)
    const [sx, sy] = kind === 1 ? [1.25, 1.45] : kind <= 3 ? [0.75, 1.45] : kind === 4 ? [1.25, 2.4] : [1, 2];
    // BoxCollider (локально, × localScale): 1 — центр x −1.2, размер 1.2 × 0.06; 2/3 — 2.4 × 0.06; 4/5 — 3 × 0.06
    const [cx, len] = kind === 1 ? [-1.2, 1.2] : kind <= 3 ? [0, 2.4] : [0, 3];
    b.cOff = cx * sx * U; b.hl = len * 0.5 * sx * U; b.hw = 0.06 * 0.5 * sy * U;
    b.img.setTexture(F(1)).setScale(sx * PX, sy * PX).setRotation(-a).setAlpha(0).setVisible(true).setPosition(x, y);
    b.co = new Co(kind === 1 ? this.anim01(b) : this.anim24(b, kind >= 4 ? 0.5 : 0.3));
  }

  private step(b: EB, d: number) { b.x += b.dx * d * U; b.y += b.dy * d * U; }

  /** Bullet_Animation01: рывок 3 ед.; 0.06 с; кадр 4 + коллайдер; 0.06 с; 52 шага по 0.35 ед. через 0.03 с, альфа 5 − 0.1·i */
  private *anim01(b: EB): Generator<number, void, unknown> {
    b.img.setTexture(F(1)).setAlpha(1); this.step(b, 3);
    yield 0.06;
    b.img.setTexture(F(4)); b.hit = true;
    yield 0.06;
    this.step(b, 0.35);
    yield 0.03;
    for (let i = 0; ; i++) {
      b.img.setAlpha(Math.min(1, 5 - 0.1 * i));
      if (i + 1 > 50) { this.kill(b); return; }
      this.step(b, 0.35);
      yield 0.03;
    }
  }

  /**
   * Bullet_Animation02 (виды 2, 3; шаг 0.3) и Bullet_Animation04 (виды 4, 5; шаг 0.5):
   * рывок 2 ед., кадр 1 — 0.09 с, кадр 2 — 0.06 с, коллайдер + кадр 3 — 0.03 с, два шага по 0.25,
   * затем 16 циклов по 4 шага (кадры 5/6 мигают), альфа 5 − 0.33·x.
   */
  private *anim24(b: EB, st: number): Generator<number, void, unknown> {
    b.img.setTexture(F(1)).setAlpha(1); this.step(b, 2);
    yield 0.09;
    b.img.setTexture(F(2));
    yield 0.06;
    b.hit = true; b.img.setTexture(F(3));
    yield 0.03;
    this.step(b, 0.25); yield 0.03;
    this.step(b, 0.25); yield 0.03;
    for (let x = 0; ; ) {
      this.step(b, st); yield 0.03;
      b.img.setTexture(F(6)); this.step(b, st); yield 0.03;
      this.step(b, st); yield 0.03;
      b.img.setAlpha(Math.min(1, 5 - 0.33 * x));
      x++;
      if (x > 15) { this.kill(b); return; }
      b.img.setTexture(F(5)); this.step(b, st); yield 0.03;
    }
  }

  private kill(b: EB) {
    if (!b.alive) return;
    b.alive = false; b.hit = false; b.img.setVisible(false);
    this.free.push(b);
  }

  /** коллайдер пули (повёрнутый прямоугольник) против тела мага (прямоугольник по осям) — SAT */
  private touches(b: EB, px: number, py: number): boolean {
    const cx = b.x + b.dx * b.cOff - px, cy = b.y + b.dy * b.cOff - py;
    const ax = Math.abs(b.dx), ay = Math.abs(b.dy);
    // оси мира
    if (Math.abs(cx) > BODY_HX + b.hl * ax + b.hw * ay) return false;
    if (Math.abs(cy) > BODY_HY + b.hl * ay + b.hw * ax) return false;
    // оси пули
    if (Math.abs(cx * b.dx + cy * b.dy) > b.hl + BODY_HX * ax + BODY_HY * ay) return false;
    if (Math.abs(-cx * b.dy + cy * b.dx) > b.hw + BODY_HX * ay + BODY_HY * ax) return false;
    return true;
  }

  update(dt: number) {
    const P = W.player;
    for (const b of this.list) {
      if (!b.alive) continue;
      b.co.update(dt);
      if (!b.alive) continue;
      b.img.setPosition(b.x, b.y);
      // Bullet_Hit / Unit_AttackShield: в Призраке пуля летит дальше
      if (b.hit && !P.dead && !P.ghost && this.touches(b, P.x, P.y)) {
        P.bulletHit = true;
        P.hurt(b.atk);
        P.bulletHit = false;
        this.kill(b);
      }
    }
  }
}
