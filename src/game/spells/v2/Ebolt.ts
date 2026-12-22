import { SPELL_BY_ID } from '../../../data/spells_data';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, OrigBullets, PX, U, type OBullet, TICK } from './_orig';

const DEG = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** UnitApply_ShootingRange */
const RANGE = 23;
/** AccuracyAim из Bullet_Create (кейсы 16/36/66: 220, VA 0x1039558) → угол ±220·0.2 = ±44° */
const AIM = 220 * 0.2;
/** DSpeed — пауза между пулями залпа */
const DSPEED = 0.07;
/** слияние 3: StartInformation_B @0x11d9ce4 кладёт UnitApply_EnergyBulletDSpeed = 0x3ea8f5c3 = 0.33 с (пауза между 4 залпами Com01) */
const DSPEED_C3 = 0.33;
/** слияние 29: UnitApply_EnergyBulletTime = 0x3f4ccccd (StartInformation_B @0x11dc334) */
const C29_TIME = 0.8;
/** тик MovingA */
const TK = TICK;
/** дочерний Sprite_EnergyBullet scale 0.6 */
const CHILD = 0.6;
const prio = (uid: number) => (uid >= 41 && uid <= 46 ? 0.5 : 1);

type Mode = 'a' | 'back' | 'spark' | 'flare' | 'c3' | 'u3' | 'c9' | 'c29' | 'u29';

// ——— кадры оригинала (холсты Unity: Incinerate2/17 256², Incinerate7 460², Incinerate6 256², Explosion33 300²; PPU 100) ———
const O = 'vfx/ebolt/orig/';
const seq = (pre: string, n: number, k = 'eb_') => Array.from({ length: n }, (_, i) => `${k}${pre}_${String(i + 1).padStart(2, '0')}`);
const ORB = seq('Incinerate2', 3), BACK = seq('Incinerate17', 3), SPARK = seq('Incinerate7', 4), FLARE = seq('Incinerate6', 3), BOOM = seq('Explosion33', 9);
const BOOM28 = seq('Explosion28', 7), BOOM89 = seq('Explosion89', 9);
/** комбо 3 (ID 20): BulletAttack case 0x14 берёт SpriteList_Incinerate01..03[21] — зелёные сгустки Incinerate21_01..03 (256²) */
const C3F = seq('Incinerate21', 3);
/** ульта 3 «Темпестер» (ID 126): BulletAttack case 0x7e (C_Battle_AllyBullet.c:23277) — SpriteList_Incinerate01..03[46] = Incinerate46_01..03 (256²),
 *  localScale = Size·0.225 + 0.45, коллайдер 1.5 × 1.5; пара A + сдвиг ±0.5 (как ID 20), ApplySpeedRatio_Val 0.985 */
const U3F = seq('Incinerate46', 3);
/** комбо 29 (ID 89): BulletAttack 0x103097c — SpriteList_Incinerate01..04[30] = белые шарики Incinerate30_01..04 (256²) */
const C29F = seq('Incinerate30', 4);
/** ульта 29 «Блиц» (ID 120): BulletAttack 0x1032090 — SpriteList_Incinerate01..04[39] = Incinerate39_01..04 (256²);
 *  взрыв 120 (Explosion120_Animation, C_Battle_AllyExplosion.c:6333): кадры 01, 02, 04, 06, 07 по 0.03 с, коллайдер — первые 2 кадра */
const U29F = seq('Incinerate39', 4), BOOM120 = seq('Explosion120', 8);
const BOOM120_SHOW = [0, 1, 3, 5, 6].map((i) => BOOM120[i]);
/** комбо 9 (ID 28): BulletAttack case 0x1c берёт SpriteList_Incinerate02..04[24] — белые электрические искры Incinerate24_01..03 (холст 512², PPU 100) */
const C9F = seq('Incinerate24', 3);
/** список загрузки (GameScene.preload): [ключ, путь от public] */
export const EBOLT_LOAD: [string, string][] = [
  ...[ORB, BACK, SPARK, FLARE, BOOM, BOOM28, BOOM89, C3F, U3F, C9F, C29F, U29F, BOOM120].flat().map((k): [string, string] => [k, `${O}${k.slice(3)}.webp`]),
];
/** кадры пули по режиму (спрайт Sprite_Bullet01..03 / 01..04) */
const FRAMES: Record<Mode, string[]> = { a: ORB, back: BACK, spark: SPARK, flare: FLARE, c3: C3F, u3: U3F, c9: C9F, c29: C29F, u29: U29F };

/**
 * #16 Энергетическая пуля — 1:1 по коду оригинала (docs/orig/spells/ebolt.md, карточка tasks/ebolt.md):
 * Play_EnergyBullet: цель — ближайший (|dx|+|dy|)·приоритет ≤ 23 ед. (иначе wait 0.1); залп FireNum пуль на ОДНУ цель веером ±44° (AccuracyAim 220)
 * через 0.07 с, затем wait(PSpeed 3.3 с).
 * Пуля (ID 16): старт 9.17 ед/с (521 px/с), за тик 0.03 шаг Speed·ratio·0.025, ratio ×0.905; первые 3 тика без коллайдера;
 * летит Time·Random(0.8, 1.1), затем 4 тика затухания; хитбокс 1.45 × Size·0.575·0.6 ≈ 28 px, спрайт ≈ 50 px; пробой 999, каждого врага раз.
 * Свойства: 497 Заряженная частица (разворот ОДИН раз на точку мага, ratio растёт +0.05·0.9ⁿ, список попаданий очищен),
 * 498 Искра (Time ×2.5, мигание, повторный урон тем же врагам каждые 0.27/0.30 с), 499 Вспышка (все сразу в случайные стороны,
 * Size·k, Speed·Random(0.75, 1.35), в конце взрыв 1.35·k ед. урона ×2).
 * Слияния (числа карточки; полностью — партия 6): 3 Световая стрельба, 9 Противодействие, 29 Отправной взрыв.
 */
class Ebolt extends DataSpell {
  private co: Co | null = null;
  /** ульта 3: Play_Ultimate03 — вторая корутина рядом с Com01 */
  private co3: Co | null = null;
  private bullets = new OrigBullets();
  /** взрывы 89: коллайдер держится 0.195 с, каждому врагу — 1 раз */
  private booms: { x: number; y: number; t: number; half: number; dmg: number; hits: Set<number>; win?: number }[] = [];

  private get size(): number { return this.sizeFactor(); }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 3.3) * this.cdGlobal); }
  /** MSpeed = 110·0.1 (× (100 + speed%)) ед. за «шаг 0.025» */
  private get mSpeed(): number { return 11 * Math.max(0, 1 + this.pctOf('speed') / 100); }
  /** EnergyBulletTime */
  private get time(): number { return this.durSec; }

  onChange() {
    super.onChange();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    this.bullets.destroy();
    this.co = null; this.co3 = null;
  }

  update(dt: number) {
    if (!this.proxy) {
      if (!this.co) this.onChange();
      this.co!.update(dt);
      if (this.hasCombo(3) && this.ult(3)) { if (!this.co3) this.co3 = new Co(this.ult03()); this.co3.update(dt); }
      else this.co3 = null;
    }
    this.bullets.update(dt);
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const e = this.booms[i];
      e.t += dt;
      if (e.t < (e.win ?? 0.195)) boxDamage(e.x, e.y, 0, e.half, e.half, e.dmg, this.def.id, e.hits);
      else this.booms.splice(i, 1);
    }
  }

  // ———— корутины ————
  private *loop(): Generator<number, void, unknown> {
    for (;;) {
      const n = this.count;
      if (this.hasCombo(3)) {
        // Com01 (C_Battle_AllyUnit.c:6026): wait PSpeed; 4 залпа по do-while (k = FireNum·0.25 → ceil(k) пуль, минимум 1) без цели, между залпами DSpeed = 0.33 с (@0x11d9ce4)
        // ульта 3: Com01 молчит — стреляет Play_Ultimate03 («интервал создания = перезарядке»); ДОПУЩЕНИЕ: место запуска в asm не найдено,
        // решено по тексту ульты и уроном (обе корутины вместе давали ×50)
        if (this.ult(3)) { yield 0.1; continue; }
        const u = false;
        yield (u ? this.pU3 : this.pSpeed) * this.fifth();
        const k = Math.max(1, Math.ceil(n * 0.25 - 1e-9));
        for (let j = 0; j < 4; j++) { for (let i = 0; i < k; i++) this.fire(u ? 'u3' : 'c3', Math.random() * Math.PI * 2); if (j < 3) yield u ? this.pU3 : DSPEED_C3; }
        continue;
      }
      if (this.hasCombo(29)) {
        // ульта 29 (Play_EnergyBullet_Com02 при Contains(29), ebolt.md §8): BulletID 120, пауза PSpeed + 0.35 (у слияния + 0.1)
        const u = this.ult(29);
        for (let i = 0; i < n; i++) this.fire(u ? 'u29' : 'c29', Math.random() * Math.PI * 2);
        yield (this.pSpeed + (u ? 0.35 : 0.1)) * this.fifth(0.7);   // Com02: ×0.7
        continue;
      }
      if (this.hasProp(499)) {
        // Play_Flare: все пули сразу, без цели, AccuracyAim 900 (±180°)
        for (let i = 0; i < n; i++) this.fire('flare', Math.random() * Math.PI * 2);
        yield this.pSpeed * this.fifth();
        continue;
      }
      const mode: Mode = this.hasCombo(9) ? 'c9' : this.hasProp(498) ? 'spark' : this.hasProp(497) ? 'back' : 'a';
      // Play_EnergyBullet (C_Battle_AllyUnit.c:5760): ближайший враг ищется заново перед КАЖДОЙ пулей;
      // нет цели или дальше ShootingRange — wait 0.1 вместо пули (счётчик r всё равно растёт)
      for (let i = 0; i < n; i++) {
        const P = W.player;
        let tgt = null as null | { x: number; y: number }, bd = Infinity;
        for (const e of W.enemies.list) {
          if (!e.alive) continue;
          const d = ((Math.abs(e.x - P.x) + Math.abs(e.y - P.y)) / U) * prio(e.type.uid);
          if (d < bd) { bd = d; tgt = e; }
        }
        if (!tgt || bd > RANGE) { yield 0.1; continue; }
        const a = Math.atan2(tgt.y - P.y, tgt.x - P.x) + (mode === 'c9' ? rnd(-100, 100) : rnd(-AIM, AIM)) * DEG;
        this.fire(mode, a);
        if (i < n - 1) yield DSPEED;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  /**
   * Bullet_Create(маг, BulletID_EnergyBullet, цель) из Unit_DistanceAttack (Фокусник): одна пуля текущего вида,
   * курс на цель с разбросом AccuracyAim (как в обычном залпе); Вспышка / слияния 3, 29 — без цели (Aim 900).
   */
  bulletCreate(tx: number, ty: number) {
    const P = W.player;
    if (this.hasCombo(3)) { this.fire('c3', Math.random() * Math.PI * 2); return; }
    if (this.hasCombo(29)) { this.fire(this.ult(29) ? 'u29' : 'c29', Math.random() * Math.PI * 2); return; }
    if (this.hasProp(499)) { this.fire('flare', Math.random() * Math.PI * 2); return; }
    const mode: Mode = this.hasCombo(9) ? 'c9' : this.hasProp(498) ? 'spark' : this.hasProp(497) ? 'back' : 'a';
    this.fire(mode, Math.atan2(ty - P.y, tx - P.x) + (mode === 'c9' ? rnd(-100, 100) : rnd(-AIM, AIM)) * DEG);
  }

  /** Bullet_Create + BulletAttack (кейсы 16 / 66 / 36 / 33 / 20 / 28 / 89) */
  /** ульта 3: PSpeed = DSpeed = (PSpeed / BasePSpeed)·0.35 */
  private get pU3(): number { return Math.max(0.05, this.pSpeed / (this.data.base.cd ?? 3.3) * 0.35); }

  /** Play_Ultimate03 (@0x1188fd8): 4 залпа по ⌊FireNum·0.25⌋ пуль ID 126 без цели, между залпами и после — PSpeed + 0.35 */
  private *ult03(): Generator<number, void, unknown> {
    for (;;) {
      const k = Math.floor(this.count * 0.25 + 1e-9), cool = this.pU3 + 0.35;
      for (let x = 0; x < 4; x++) {
        for (let i = 0; i < k; i++) this.fire('u3', Math.random() * Math.PI * 2);
        if (x < 3) yield cool;
      }
      yield cool * this.fifth();
    }
  }

  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  private fire(mode: Mode, ang: number, child?: { x: number; y: number; size: number; speed: number; dmg?: number; area?: number }) {
    const P = W.player, S = this.size;
    let size = S, speed = this.mSpeed, root = 0.575, coll = 1.45, val = 0.905, tint = 0xffffff;
    let time = this.time * rnd(0.8, 1.1), area = 1, x = P.x, y = P.y, wait = 0;
    switch (mode) {
      case 'back': time = this.time * rnd(0.7, 1.0); break;
      case 'spark': root = 0.522; coll = 1.6; break;
      case 'flare': { const k = rnd(0.5, 1.0); size = S * k; area = k; speed *= rnd(0.75, 1.35); break; }
      case 'c3': {
        size = S * rnd(0.45, 0.85); speed *= rnd(0.65, 0.7); val = 0.985;
        // BulletAttack 20 (:19296): позиция += get_right · Random(−0.5, 0.5) — вдоль курса пули (right дочернего объекта повёрнут вместе с корнем)
        const off = rnd(-0.5, 0.5) * U; x += Math.cos(ang) * off; y += Math.sin(ang) * off; break;
      }
      case 'u3': {
        size = S * rnd(0.45, 0.85); speed *= rnd(0.65, 0.7); val = 0.985;
        const off = rnd(-0.5, 0.5) * U; x += Math.cos(ang) * off; y += Math.sin(ang) * off; break;
      }
      case 'c9': root = 0.85 / CHILD; coll = 1.2; val = 0.96; area = rnd(0.7, 1.0); break;
      case 'c29': {
        // DurationD: EnergyBullet_Time·Random(0.5, 1.5); у слияния 29 StartInformation_B (asm 0x11dc32c–0x11dc334, сразу после «урон ×12»)
        // жёстко пишет UnitApply_EnergyBulletTime = 0.8 — длительность идёт только в FireNum/урон, а не во время жизни.
        // Раньше брали durSec (0.6) → пуля часто взрывалась, едва появившись. MovingD: цвет белый (1, 1, 1, 1)
        size = S * rnd(0.5, 1.0); time = C29_TIME * rnd(0.5, 1.5);
        const off = rnd(0.25, 4.5) * U; x += Math.cos(ang) * off; y += Math.sin(ang) * off; wait = rnd(0.03, 0.4); break;
      }
      case 'u29': {
        // BulletAttack 120 + DurationF/MovingF (ebolt.md §11 F): Size·Random(0.5, 1.0), время EnergyBullet_Time·Random(0.5, 1.25);
        // корневая пуля (SV01 = 2): ждёт Random(0.05, 0.25), сдвиг по курсу Random(0.1, 4.5) ед.
        size = S * rnd(0.5, 1.0); time = C29_TIME * rnd(0.5, 1.25);
        const off = rnd(0.1, 4.5) * U; x += Math.cos(ang) * off; y += Math.sin(ang) * off; wait = rnd(0.05, 0.25); break;
      }
    }
    // 131 Хекстековый модуль (эффект 499 = 22 %): время ×0.6, в конце — две дочерние пули ±40° (Size, Speed ×0.8); 499 «Вспышка» не делится
    let split = false;
    if (child) { size = child.size; speed = child.speed; x = child.x; y = child.y; wait = 0; area = child.area ?? area; }
    else if (mode === 'u29') split = true;   // корень ульты 29 делится всегда (SplitON = true при SV01 = 2), дочерние — нет
    else if (mode !== 'flare' && (W.stats.artFx[499] ?? 0) >= 1 + Math.floor(Math.random() * 100)) { split = true; time *= 0.6; }
    const sc = size * root * CHILD;        // мировой масштаб сгустка
    // хитбокс (механику не трогаем); ульта 3 — коллайдер 1.5 × localScale (Size·0.225 + 0.45)
    // c3: BoxCollider.size = 1.55 (C_Battle_AllyBullet.c:19258) на объекте с localScale = Size·0.225 + 0.35
    const half = mode === 'u3' ? (1.5 * (size * 0.225 + 0.45) * CHILD / 2) * U : mode === 'c3' ? (1.55 * (size * 0.225 + 0.35) * CHILD / 2) * U : (coll * sc / 2) * U;
    // ВИД комбо 3: BulletAttack 20 (C_Battle_AllyBullet.c:19232) — localScale = BulletSize·0.225 + 0.35 (у базы — BulletSize·0.575), коллайдер в оригинале 1.55
    // ВИД комбо 29: BulletAttack 89 (0x103097c) — localScale = Size·0.3 + 0.3 (× дочерний 0.6)
    const vsc = mode === 'c3' ? (size * 0.225 + 0.35) * CHILD : mode === 'u3' ? (size * 0.225 + 0.45) * CHILD : mode === 'c29' || mode === 'u29' ? (size * 0.3 + 0.3) * CHILD : sc;
    // ульта 29: EnergyBulletDamage ×2.25 (поверх ×12 слияния); корень с шансом SplitRan % — Attack ×1.25; дочерние — Attack ×0.7
    let dmg = this.dmg * (mode === 'u29' ? 2.25 : mode === 'u3' ? 6.5 : 1);   // ульта 3: EnergyBulletDamage ×6.5
    if (mode === 'u29') dmg = child ? (child.dmg ?? dmg) : dmg * ((W.stats.artFx[499] ?? 0) >= 1 + Math.floor(Math.random() * 100) ? 1.25 : 1);
    const fadeN = mode === 'spark' ? 3 : 4, fadeA = mode === 'spark' ? 0.25 : 0.2;
    const nb = this.bullets.fire({
      // c29: DurationD идёт с рождения параллельно MovingD → взрыв на max(wait, time), затухания нет (MovingD @0127c4b8)
      x, y, ang, sp: 0, life: mode === 'c29' || mode === 'u29' ? Math.max(wait, time) + TK : 99, // остальные гаснут сами (фаза 2)
      // Sprite_Bullet03 стоит до начала цикла кадров; холст в px оригинала → масштаб = мировой scale
      tex: mode === 'c29' || mode === 'u29' ? FRAMES[mode][0] : FRAMES[mode][FRAMES[mode].length - 1], scaleX: vsc, tint, normal: true,
      hl: 0, hw: half, pierce: 999, dmg, src: this.def.id,
      data: { acc: 0, n: 0, fn: 0, ratio: 1, up: 0.05, phase: 0, m: 0, half, turnT: 0, speed, val, time, wait, boomT: 0, boomN: 0, area },
      step: (b) => this.move(b, mode, fadeN, fadeA),
      onEnd: (b) => {
        if (mode === 'u29') {
          // ExplosionAttack 120 (Damage = FirstAttack·2, SV01 = 2 у корня / 1 у дочерних); дочерние ±40°: Attack ×0.7, Area ×0.7, Size ×0.7
          this.explode(120, b.x, b.y, b.dmg * 2, b.data.area, 0, child ? 1 : 2);
          if (split) for (const s of [40, -40]) this.fire(mode, b.ang + s * DEG, { x: b.x, y: b.y, size: size * 0.7, speed, dmg: b.dmg * 0.7, area: b.data.area * 0.7 });
          return;
        }
        if (mode === 'flare' || mode === 'c29') this.explode(mode === 'c29' ? 89 : 33, b.x, b.y, b.dmg * 2, b.data.area);
        if (split) for (const s of [40, -40]) this.fire(mode, b.ang + s * DEG, { x: b.x, y: b.y, size: size * 0.8, speed: speed * 0.8 });
      },
    });
    if (mode === 'c29' || mode === 'u29') nb.img.setAlpha(0);   // до конца ожидания MovingD спрайт пустой
  }

  /** MovingA / MovingB / MovingC / MovingD / MovingE — тик 0.03 */
  private move(b: OBullet, mode: Mode, fadeN: number, fadeA: number) {
    const d = b.data;
    // c29: BulletAttack 89 ставит пустой спрайт (Database+0x18), Sprite_Bullet01 и белый цвет — только после WaitForSeconds(0.03–0.4) в MovingD.
    // Раньше до первого тика (≈0.03 с) все пули залпа были видны сразу белыми кадрами 01 — «как будто уже взорвались».
    if ((mode === 'c29' || mode === 'u29') && d.acc < d.wait) b.img.setAlpha(0);
    while (d.acc + TK <= b.t) {
      d.acc += TK; d.n++;
      const t = d.acc;
      if (mode === 'c29' || mode === 'u29') {
        const fr = FRAMES[mode];
        // MovingD (@0127c4b8): ждёт Random(0.03, 0.4) (спрайт пустой), сдвиг по курсу; затем пока ApplyTimeON — шаг right·ratio·5.0·0.025,
        // ratio ×= ApplySpeedRatio_Val 0.95 (путь ≤ 2.5 ед.); кадры по старому ApplyTimeNum: 2 → 02, 4 → 03, 6 → 04 и сброс в 1. Коллайдер выкл.
        if (t < d.wait) { b.img.setAlpha(0); continue; }
        b.img.setAlpha(1);
        if (t >= d.time) continue;
        b.x += Math.cos(b.ang) * d.ratio * 0.125 * U; b.y += Math.sin(b.ang) * d.ratio * 0.125 * U;
        d.ratio *= 0.95;
        const k = d.fn; d.fn = k === 6 ? 1 : k + 1;
        if (k === 2) b.img.setTexture(fr[1]); else if (k === 4) b.img.setTexture(fr[2]); else if (k === 6) b.img.setTexture(fr[3]);
        continue;
      }
      // фаза вперёд
      if (d.phase === 0) {
        b.x += Math.cos(b.ang) * d.speed * d.ratio * 0.025 * U;
        b.y += Math.sin(b.ang) * d.speed * d.ratio * 0.025 * U;
        d.ratio *= d.val;
        if (d.n === 3) b.hl = d.half;                      // первые 3 тика без коллайдера
        if (t >= d.time + 3 * TK) {
          if (mode === 'back') {
            // 497: разворот ОДИН раз на точку мага, список попаданий очищен
            d.phase = 1; d.turnT = t; b.hits.clear();
            b.ang = Math.atan2(W.player.y - b.y, W.player.x - b.x);
          } else d.phase = 2;
        }
      } else if (d.phase === 1) {
        b.x += Math.cos(b.ang) * d.speed * d.ratio * 0.025 * U;
        b.y += Math.sin(b.ang) * d.speed * d.ratio * 0.025 * U;
        d.ratio += d.up; d.up = Math.max(d.up * 0.9, 0.01);
        if (t >= d.turnT + Math.min(this.time, 1.0)) d.phase = 2;
      }
      if (d.phase === 2) {
        // затухание fadeN тиков
        d.m = (d.m || 0) + 1;
        b.img.setAlpha(Math.max(0, 1 - fadeA * d.m));
        if (d.m >= fadeN) { b.life = 0; return; }
      }
      // смена кадров по ApplyTimeNum (:102): 0→01, 2→02, 4→03 и сброс (период 5 тиков); фазы «вперёд» и «разворот», со 4-го тика
      if (mode === 'c9' && d.phase < 2 && d.n > 3) b.img.setTexture(C9F[Math.floor((t - 3 * TK) / 0.05) % 3]); // MovingE: тик 0.05 с, кадры 01→02→03 по ApplyTimeNum
      else if (mode !== 'spark' && d.phase < 2 && d.n > 3) {
        const fr = FRAMES[mode], k = d.fn;
        if (k === 0) b.img.setTexture(fr[0]); else if (k === 2) b.img.setTexture(fr[1]); else if (k === 4) b.img.setTexture(fr[2]);
        d.fn = k === 4 ? 0 : k + 1;
      }
      // 498 Искра: цикл 19 тиков (мигание), сброс списка попаданий на n=8 и n=18
      if (mode === 'spark' && d.phase === 0) {
        // MovingC @0127bafc: 3 стартовых тика — спрайт Bullet03, без коллайдера; цикл ApplyTimeNum k=0..18 начинается на 3-м тике (там же включается коллайдер)
        const c = (d.n - 3) % 19;
        if (d.n < 3) { b.img.setTexture(SPARK[2]); b.img.setVisible(true); }
        else {
          b.img.setTexture(c < 5 ? SPARK[0] : c < 10 ? SPARK[1] : c < 15 ? SPARK[2] : SPARK[3]);
          b.img.setVisible(!(c >= 3 && c < 5) && !(c >= 8 && c < 10) && !(c >= 13 && c < 15) && c !== 18);
          if (c === 8 || c === 18) b.hits.clear();
        }
      }
      // 9 Противодействие (MovingE): взрыв каждые 0.5 с, урон ×(1 + 0.2n)
      if (mode === 'c9' && d.phase === 0) {
        d.boomT += TK;
        if (d.boomT >= 0.5) { d.boomT -= 0.5; d.boomN++; this.explode(28, b.x, b.y, b.dmg * (1 + 0.2 * d.boomN), d.area, 0.15 * d.boomN); }
      }
    }
  }

  /** взрывы по ExplosionAttack (коллайдер стоит на объекте спрайта → растёт вместе с ним); Area ×(1 + общий размер).
   *  33: масштаб A, коробка 1.35, 9 кадров по 0.06 с. 89: масштаб 0.4 + 0.2·A, коробка 4, 9 кадров (0.03 + 0.033), урон 0.195 с.
   *  28: масштаб 0.3 + SV02 + 0.4·A (SV02 = 0.15·n), коробка 3.5, 7 кадров по 0.03 с. Урон 33 и 28 — в 1-й кадр. */
  private explode(id: 33 | 89 | 28 | 120, x: number, y: number, dmg: number, area: number, sv02 = 0, sv01 = 0) {
    const a = area * W.stats.sizeMul;
    if (id === 120) {
      // ExplosionAttack 0x78: BaseScale 0.185, Expand = SV01·0.065 + 0.25, коробка 4 × 4 на объекте спрайта, Delay 0.03 / 0.03
      const sc = 0.25 + 0.065 * sv01 + 0.185 * a, half = (4 * sc / 2) * U;
      this.booms.push({ x, y, t: 0, half, dmg, hits: new Set(), win: 2 * TK });
      W.fx.anim(x, y, BOOM120_SHOW, 0.03, 0.03, sc * PX);
      return;
    }
    const sc = id === 33 ? a : id === 89 ? 0.4 + 0.2 * a : 0.3 + sv02 + 0.4 * a;
    const half = ((id === 33 ? 1.35 : id === 89 ? 4 : 3.5) * sc / 2) * U;
    if (id === 89) this.booms.push({ x, y, t: 0, half, dmg, hits: new Set() });
    else boxDamage(x, y, 0, half, half, dmg, this.def.id);
    const [keys, dt0, dt] = id === 33 ? [BOOM, 0.06, 0.06] : id === 89 ? [BOOM89, 0.03, 0.033] : [BOOM28, 0.03, 0.03];
    W.fx.anim(x, y, keys as string[], dt0 as number, dt as number, sc * PX);
  }
}

export const EBOLT = defFromData(SPELL_BY_ID[16], (def) => new Ebolt(def, SPELL_BY_ID[16]));
