import Phaser from 'phaser';
import { DEPTH, VIEW_W, ORIG_U } from '../config';

/** Кадры оригинала sprite_ui/Item1/2/3/15 (тип предмета = номер спрайта) */
export const ORBS_LOAD: [string, string][] = [
  ['orbItem1', 'art/orbs/Item1.webp'], ['orbItem2', 'art/orbs/Item2.webp'],
  ['orbItem3', 'art/orbs/Item3.webp'], ['orbItem15', 'art/orbs/Item15.webp'],
  // клетки (валюта вне забега, золото): Item21 голубая / Item22 розовая / Item23 чёрная
  ['orbItem21', 'art/orbs/Item21.webp'], ['orbItem22', 'art/orbs/Item22.webp'], ['orbItem23', 'art/orbs/Item23.webp'],
];

/** Опыт со сферы, как в оригинале: от «стоимости» текущего уровня, с уровнем чуть падает */
export function orbXp(kind: OrbKind): number {
  const P = W.player, mc = P.xpNeed;
  const mul = Math.min(1, Math.max(0.01, (100 - 0.75 * P.level) / 100));
  const base = kind === 's' ? 0.008 * mc + 8 : kind === 'm' ? 0.01 * mc + 10 : 0.03 * mc + 50;
  return base * mul;
}
import { W } from './World';
import { cellGold } from './Meta';

export type OrbKind = 's' | 'm' | 'l' | 'life' | 'c1' | 'c2' | 'c3';

export interface Orb {
  /** value — сколько сфер слилось в одну (при переполнении) */
  x: number; y: number; kind: OrbKind; value: number;
  alive: boolean; magnet: boolean; v: number;
  /** кристалл «плитки поля» (tile=true): исчезает, когда его плитка уходит из окна 3×3 вокруг мага */
  tile: boolean; tx: number; ty: number;
  /** номер выпадения (проверка слота пула) и остаток жизни, с (0 — не истекает) */
  serial: number; ttl: number;
  img: Phaser.GameObjects.Image;
}

const TEX: Record<OrbKind, string> = { s: 'orbItem1', m: 'orbItem2', l: 'orbItem3', life: 'orbItem15', c1: 'orbItem21', c2: 'orbItem22', c3: 'orbItem23' };
/** Obj_Item localScale 0.8 (C_BattleField.unity), PPU 100: полный холст спрайта × 0.8 × ORIG_U/100 */
const PXO = ORIG_U / 100 * 0.8;
const CANVAS: Record<OrbKind, number> = { s: 48, m: 48, l: 128, life: 80, c1: 80, c2: 80, c3: 80 };
/** 1 ед. мира оригинала в наших единицах (камера оригинала — 6.69 ед. по ширине) */
const U = VIEW_W / 6.69;
/**
 * Кристаллы на поле — как в оригинале (C_LandChange + C_Battle_Item.CreateItem_Field):
 * земля — сетка 3×3 плиток 20×20 ед., «едет» за магом; у каждой плитки 20 мест под предмет.
 * При появлении плитки каждое место с шансом 100·86/195 % (≈44%, × «Удача») получает кристалл в случайной
 * точке плитки (±10 ед.); вид: Random(1..188) = 1 → большой, 2..18 → средний, иначе малый.
 * Когда плитка уходит из окна, её несобранные кристаллы исчезают, у новой — генерируются заново.
 * (Число «мест под ману» из 20 в префабе не снято — считаем все 20; руны/особые предметы мест типа 3 — не здесь.)
 */
/** CreateItem_Field: на тайл 20×20 ед. — 17 слотов сфер (непуст с шансом Ran·86/195 %) и 3 слота «руна / сердце» (Ran·21/195 %) */
const FIELD = { tile: 20 * U, slots: 17, chance: 86 / 195, slots3: 3, chance3: 21 / 195, spread: 10 * U };
/**
 * Стартовые кристаллы (C_Battle_Manager.CreateItem_StartItem): floor(50 × (1 + «Поддержка»)) штук,
 * x = cos a · U(2.8, 11) ед., y = sin a · U(2.8, 11) ед. от мага; 80% малые, 20% средние.
 */
const START = { num: 50, rMin: 2.8 * U, rMax: 11 * U, smallPct: 80 };
/**
 * Пулы выпавших предметов (C_Battle_Manager$$Start @0x10ab59c): List_Item_Drop — 300 объектов, List_ItemSpecial_Drop — 15.
 * Пул круговой (CreateItem_Position: берётся самый старый, даже если лежит), поэтому сфера пропадает после 300 следующих выпадений.
 * Сферы маны по времени не исчезают (Start_ItemType: тип 1 — ItemDuration 0), особые (сердце) живут 90 с.
 * Предметы плиток поля в пулы не входят.
 */
const POOL = { mana: 300, life: 15, lifeTime: 90 };
/** Половина размера на экране: полный холст × 0.8 × PX (коллайдер предмета BoxCollider 0.25 × 0.8 = 0.2 ед.) */
const SIZE = Object.fromEntries(Object.entries(CANVAS).map(([k, v]) => [k, v * PXO / 2])) as Record<OrbKind, number>;

/** Сферы эссенции (опыт) и сферы жизни */
export class Orbs {
  private list: Orb[] = [];
  private free: Orb[] = [];
  private ring = { mana: [] as { o: Orb; serial: number }[], life: [] as { o: Orb; serial: number }[] };
  private head = { mana: 0, life: 0 };
  private serial = 0;
  constructor(private scene: Phaser.Scene) {}

  drop(x: number, y: number, kind: OrbKind, value = 1, tile = false): Orb | null {
    const pool = kind === 'life' ? 'life' : 'mana';
    if (!tile) {
      const old = this.ring[pool][this.head[pool]];
      if (old && old.o.alive && old.o.serial === old.serial) this.remove(old.o);
    }
    let o = this.free.pop();
    if (!o) {
      o = { x, y, kind, value, alive: true, magnet: false, v: 0, tile: false, tx: 0, ty: 0, serial: 0, ttl: 0, img: this.scene.add.image(x, y, TEX[kind]).setDepth(DEPTH.orb) };
      this.list.push(o);
    }
    o.x = x; o.y = y; o.kind = kind; o.value = value; o.alive = true; o.magnet = false; o.v = 0; o.tile = tile;
    o.serial = ++this.serial; o.ttl = !tile && kind === 'life' ? POOL.lifeTime : 0;
    o.img.setTexture(TEX[kind]).setPosition(x, y).setVisible(true).setDisplaySize(SIZE[kind] * 2, SIZE[kind] * 2);
    if (!tile) {
      this.ring[pool][this.head[pool]] = { o, serial: o.serial };
      this.head[pool] = (this.head[pool] + 1) % POOL[pool];
    }
    return o;
  }

  /** Притянуть все сферы (руна Жадности и т.п.) */
  magnetAll() { for (const o of this.list) if (o.alive && (o.kind === 's' || o.kind === 'm' || o.kind === 'l')) o.magnet = true; }

  /** Старт забега: кристаллы вокруг мага + заполнение плиток поля 3×3 (вызывать после создания мага) */
  startField() {
    // CreateItem_StartItem (C_Battle_Manager.c:27840): N = (+0xbfc + 100) × 0.5; зона 14: N += 50 и радиус до 26 вместо 11;
    // зона 13: перед кристаллами CreateItem_Character(3, 11) — 11 больших сфер маны (тип 3), угол R(0,1)·2π, радиус по x и по y R(2, 5.5) ед.
    const P = W.player, zone = W.waves.zone;
    let n = Math.floor(START.num * (1 + W.stats.startOrbs));
    let rMax = START.rMax;
    if (zone === 14) { n += 50; rMax = 26 * U; }
    else if (zone === 13) {
      for (let i = 0; i < 11; i++) {
        const a = Math.random() * Math.PI * 2;
        const rx = (2 + Math.random() * 3.5) * U, ry = (2 + Math.random() * 3.5) * U;
        this.drop(P.x + Math.cos(a) * rx, P.y + Math.sin(a) * ry, 'l', 1);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const rx = START.rMin + Math.random() * (rMax - START.rMin), ry = START.rMin + Math.random() * (rMax - START.rMin);
      this.drop(P.x + Math.cos(a) * rx, P.y + Math.sin(a) * ry, 1 + ((Math.random() * 100) | 0) <= START.smallPct ? 's' : 'm', 1);
    }
    this.tileX = this.tileY = NaN;
    this.updateTiles();
  }

  private tileX = NaN; private tileY = NaN;

  /** Плитки поля едут за магом: ушедшие из окна 3×3 теряют кристаллы, пришедшие — получают новые */
  private updateTiles() {
    const P = W.player, T = FIELD.tile;
    const tx = Math.round(P.x / T), ty = Math.round(P.y / T);
    if (tx === this.tileX && ty === this.tileY) return;
    const ox = this.tileX, oy = this.tileY, first = Number.isNaN(ox);
    this.tileX = tx; this.tileY = ty;
    if (!first) {
      for (const o of this.list) {
        if (!o.alive || !o.tile || o.magnet) continue;
        if (Math.abs(o.tx - tx) > 1 || Math.abs(o.ty - ty) > 1) this.remove(o);
      }
      W.pickups.dropTiles(tx, ty);
    }
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const cx = tx + i, cy = ty + j;
      if (first || Math.abs(cx - ox) > 1 || Math.abs(cy - oy) > 1) this.fillTile(cx, cy);
    }
  }

  private fillTile(cx: number, cy: number) {
    // CreateItem_Field: при OnlyBossON + ApplyObeliskON ≠ 0 предметы поля не создаются
    if (W.waves?.onlyBoss || W.pickups?.obeliskOn) return;
    const T = FIELD.tile, ch = FIELD.chance * (1 + W.stats.fieldItemRate);
    for (let i = 0; i < FIELD.slots; i++) {
      if (Math.random() >= ch) continue;
      const r = 1 + ((Math.random() * 188) | 0);
      // Специфика (116, AllManaBall_S_GradeNum = 1): CreateItem_Field @0x10cbbb0 — малая сразу рождается средней (только сферы поля)
      const kind: OrbKind = r === 1 ? 'l' : r <= 18 || W.stats.artFx[63] ? 'm' : 's';
      const o = this.drop(cx * T + (Math.random() * 2 - 1) * FIELD.spread, cy * T + (Math.random() * 2 - 1) * FIELD.spread, kind, 1, true);
      if (o) { o.tx = cx; o.ty = cy; }
    }
    // слот типа 3: Random(1, 3001) — клетки 21–23 (золото, Meta.cellGold), руны 31–34, сердце 15
    const ch3 = FIELD.chance3 * (1 + W.stats.fieldItemRate);
    for (let i = 0; i < FIELD.slots3; i++) {
      if (Math.random() >= ch3) continue;
      const r = 1 + ((Math.random() * 3000) | 0);
      const x = cx * T + (Math.random() * 2 - 1) * FIELD.spread, y = cy * T + (Math.random() * 2 - 1) * FIELD.spread;
      // после 50:00 всё, кроме сердца, остаётся лишь в 3 случаях из 10 (Random(1,11) ≥ 4 → убрать)
      if (r < 1101 && W.time > 3000 && Math.random() < 0.7) continue;
      if (r < 751) { const o = this.drop(x, y, r === 1 ? 'c3' : r < 21 ? 'c2' : 'c1', 0, true); if (o) { o.tx = cx; o.ty = cy; } continue; }
      if (r < 1101) { W.pickups.rune(r < 851 ? 'fury' : r < 951 ? 'invuln' : r < 1001 ? 'greed' : 'cleanse', x, y, { x: cx, y: cy }); continue; }
      if (r < 2601) { const o = this.drop(x, y, 'life', 0, true); if (o) { o.tx = cx; o.ty = cy; } }
    }
  }

  /** Убрать без сбора */
  private remove(o: Orb) {
    o.alive = false;
    o.img.setVisible(false);
    this.free.push(o);
  }

  update(dt: number) {
    this.updateTiles();
    const P = W.player;
    // Obj_ItemObtainArea «1002»: BoxCollider 0.5×0.6 × (ItemObtainArea + 7 с руной притяжения); предмет: Box 0.24 × Transform 0.8 (C_Battle_Item.c:1170)
    const pk = W.stats.pickupK, px = (0.25 * pk + 0.096) * ORIG_U, py = (0.3 * pk + 0.096) * ORIG_U;
    for (const o of this.list) {
      if (!o.alive) continue;
      if (o.ttl > 0 && !o.magnet && (o.ttl -= dt) <= 0) { this.remove(o); continue; }
      const dx = P.x - o.x, dy = P.y - o.y;
      const d = Math.hypot(dx, dy);
      if (!o.magnet && Math.abs(dx) < px && Math.abs(dy) < py) o.magnet = true;
      if (o.magnet) {
        o.v = Math.min(o.v + 900 * dt, 520);
        const step = Math.min(d, o.v * dt);
        o.x += (dx / (d || 1)) * step; o.y += (dy / (d || 1)) * step;
        o.img.setPosition(o.x, o.y);
        if (d < P.r + 4) this.collect(o);
      }
    }
  }

  private collect(o: Orb) {
    o.alive = false;
    o.img.setVisible(false);
    this.free.push(o);
    const A = W.artifacts, s = W.stats;
    if (o.kind === 'c1' || o.kind === 'c2' || o.kind === 'c3') {
      W.player.goldText(cellGold(o.kind === 'c3' ? 3 : o.kind === 'c2' ? 2 : 1)); // Obtain_Item 21–23 → ItemCellObtain → Start_TextEffect «+N»
    } else if (o.kind === 'life') {
      // сердце (тип 15): HpMax × (100 + HpRecoveryU − D) × 15 × 0.0001 = 15 %
      const v = s.maxHp * 0.15 * (1 + s.lifeOrbHeal);
      if (A.orbFx) A.onLifeOrb(v); // Жизненный щит, Глаз смотрящего
      W.player.heal(v);
    } else {
      // Фонарь/Ртуть (artFx[45]): опыт от сфер +N%
      const kind = o.kind;
      // мана-валюта (торговец): малая/средняя +1, большая +5; опыт — по формуле оригинала
      // Obtain_Item: MoneyNum += (1 + ManaBallObtainRatio·0.01) × {1, 1, 5} — у всех трёх сфер (C_Battle_Item.c:2253/2299/2342)
      W.mana += (kind === 'l' ? 5 : 1) * o.value * (1 + (s.artFx[45] ?? 0) / 100);
      W.player.manaGain(orbXp(kind) * o.value * W.player.orbManaMul());
      if (A.orbFx) A.onManaOrb(o.value); // Схема маны, Колокол смерти
    }
  }
}
