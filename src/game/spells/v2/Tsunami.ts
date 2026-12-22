import Phaser from 'phaser';
import { DEPTH } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import type { Enemy } from '../../Enemies';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { boxDamage, Co, OrigBullets, type OBullet, type OBulletInit, PX, TICK, U } from './_orig';

const DEG = Math.PI / 180;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** 434 Полюс: точки появления d[k] (ед., y вверх), k = 1..7; курс = −d[k] (tsunami.md §6.1) */
const POLE_D: [number, number][] = [[6.259, 7.272], [9.588, -0.359], [5.697, -7.721], [-2.484, -9.268], [-8.795, -3.836], [-8.483, 4.484], [-1.782, 9.428]];
/** 23 Потоп: пять параллельных волн, локальный y (x = −2) */
const FLOOD_Y = [-4.2, -2.1, 0, 2.1, 4.2];
/** 48 Феникс: веер относительно джойстика, без повторов до опустошения */
const PHOENIX_FAN = [-40, -20, 0, 20, 40];
/** ульта 23 «Мега-цунами» (ID 115, BulletAttack case 0x73): localPosition по SpecialVar02 = 1..9 — клин остриём к центру */
// оригинал ульты 23: клин MEGA_POS [[-6,-8],[-5,-6],[-4,-4],[-3,-2],[-2,0],[-3,2],[-4,4],[-5,6],[-6,8]], порядок ID {5,4,6,3,7,2,8,1,9} — заменён «черепицей» (Тип Б)
/** порядок ID в List_ApplyMotionID (Play_Tsunami 0x73, C_Battle_AllyUnit.c:29587) — от центра клина наружу */
/** ульта 23, Тип Б «черепица»: пауза между рядами, с; сдвиг ряда поперёк, доля шага */
const MEGA_ROW = 0.2, MEGA_TILE = 0.35;
/** шахматка: сдвиг волны вдоль хода Random(0.25, 0.75) ед. (знак через одну), вбок до ±0.15 шага */
const MEGA_JIT: [number, number] = [0.25, 0.75], MEGA_JL = 0.15;
/** поправка урона волны к «черепице» (стенд 2026-12-18): ×1.1 → элиты ~500k, толпа ~890k (чистая страница; после тестового забега стенд завышает) — как клин оригинала (511k / 914k) */
const MEGA_DMG = 1.1;

// ——— кадры оригинала (холсты spritedata: Incinerate4/8/29 800×300, 9 1280×300, 33 1120×620, 44 600×225; PPU 100, pivot центр → масштаб = localScale × PX) ———
type Kind = 'water' | 'ice' | 'lava' | 'flood' | 'phoenix' | 'glacium' | 'mega';
/** номер Incinerate и число кадров (у 33 Феникса — 4, у остальных 3) */
const REAL: Record<Kind, [number, number]> = { water: [4, 3], ice: [9, 3], lava: [8, 3], flood: [29, 3], phoenix: [33, 4], glacium: [44, 3], mega: [38, 3] };
const texKey = (k: Kind, f: number) => `tsu_Incinerate${REAL[k][0]}_0${f + 1}`;
/** Explosion102_Animation (C_Battle_AllyExplosion.c:2925): SpriteList_Explosion01..15[50] = Explosion50_01..14 (380×380; индекс списка = номер спрайта, как у 105 → Explosion105; 15-го кадра нет), кадры 0.03, 0.03, затем Delay_ExplosionAni 0.04; BaseExplosionScale 0.7 */
/** Bullet_Create, кейсы 14, 37, 49, 63, 102, 115, 123: z 50.01 — волны идут по земле, под магом (z 10), мобами и предметами */
const UNDER = DEPTH.zone + 0.6;
const EXPL = Array.from({ length: 14 }, (_, i) => `tsu_Explosion50_${String(i + 1).padStart(2, '0')}`);
/** список загрузки (GameScene.preload): [ключ, путь от public] */
export const TSUNAMI_LOAD: [string, string][] = [
  ...Object.values(REAL).flatMap(([n, c]) =>
    Array.from({ length: c }, (_, i): [string, string] => [`tsu_Incinerate${n}_0${i + 1}`, `vfx/tsunami/orig/Incinerate${n}_0${i + 1}.webp`])),
  ...EXPL.map((k): [string, string] => [k, `vfx/tsunami/orig/${k.slice(4)}.webp`]),
];

/** кадр по циклу 01 → 02 → 03 → 02 */
const CYCLE = [0, 1, 2, 1];
/** AnimationC (C_Battle_AllyBullet.c:17004): счётчик кадров 0→1→2→3, на 3-м ставится 02 и счётчик сбрасывается в 1 → 01, 02, 03, затем 02, 02, 03 по кругу (01 больше не возвращается); n — номер показа с 0 */
const seqC = (n: number) => (n < 3 ? n : [1, 1, 2][(n - 3) % 3]);

interface WaveData { kind: Kind; fd: number; i: number; nextT: number; phase: number; freeze: boolean; gone?: boolean; boom?: number }

/**
 * #9 Цунами — 1:1 по коду оригинала (docs/orig/spells/tsunami.md, карточка tasks/tsunami.md):
 * Play_Tsunami: wait(PSpeed); цикл: Base = позиция мага в момент каста, wait 0.5 (предупреждение),
 * Num волн (ID 14): старт Base + (−4.9, +8.25) + (r, r), r = Random(±1.66), курс всегда −59.3° (сверху-слева вниз-вправо),
 * между волнами 0.123 + Random(−0.03, 0.06); затем wait(PSpeed + 0.5). Волна: Random(0.295, 0.315) ед. за тик 0.03 с,
 * AnimationA: 18 кадров по Random(0.07, 0.09) с, alpha 1 − 0.055·i, коллайдер 3.4×2.8 (центр +1.1) × (Size·0.5 + 0.4)
 * выключается после 15-го; каждому врагу — один удар за волну, пробой 999.
 * Свойства: 434 Полюс (ID 49: 7 точек d[k]·Random(0.5,1.5), курс −d[k] (к магу) ±2 ед., 0.03–0.05 с, заморозка 1 с × сопротивление ×0.67),
 * 435 Песнь сирены (ID 63: от мага по джойстику ±12°, 3 ед. назад, медленнее, AnimationC — проявление),
 * 436 Великое извержение (ID 37: ±2.66, 0.065–0.125 с, лава).
 * Слияния (числа §9/§9.1; полностью — партия 6): 23 Потоп (ID 86: N × 5 параллельных волн, 0.2 с, MovingD),
 * 48 Феникс (ID 102: веер ±40° по джойстику, 0.18 с, 4 взрыва ×0.25 вокруг волны), 61 Глейсиум (ID 123: кольцо из N, MovingE, AnimationE).
 */
class Tsunami extends DataSpell {
  private bullets = new OrigBullets();
  private co: Co | null = null;
  private fan: number[] = [];
  /** артефакт 146: накопленный множитель урона, перезарядки и число накоплений */
  private sumDmg = 1;
  private sumCool = 1;
  private sumN = 0;
  /** взрывы ID 102 (Феникс): t < 0 — ждут UnitApply_SpecialVar01 × 0.2 (Explosion102_Animation, case 0) */
  private booms: { x: number; y: number; t: number; shown: boolean; hits: Set<number>; dmg: number }[] = [];
  /** Obj_EffectGround_Tsunami (сцена: z 70.01, scale 2 — на весь экран, белый спрайт, красится кодом) */
  private ground: Phaser.GameObjects.Rectangle | null = null;

  /** TsunamiSize = (100 + AreaU)% */
  private get size(): number { return this.sizeFactor(); }
  private get flow(): number { return this.speedMul; }
  // 48 Феникс: StartInformation_B @0x11de8a8 — TsunamiPSpeed += −0.3 с (константа 0x635f70) поверх эффекта 259 (−30 %)
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 8.5) * this.cdGlobal + (this.hasCombo(48) ? -0.3 : 0)); }
  /** ApplyFreezeTime = (100 + эффект 75)% × 1 с; общая длительность (эффект 10) сюда не входит. Эффект 75 даёт только 398 «Абсолютный ноль» */
  private get freezeT(): number { return (W.book.spells.get('frostnova') as DataSpell | undefined)?.hasProp(398) ? 1.25 : 1; }

  onChange() {
    super.onChange();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() { this.bullets.destroy(); this.co = null; this.booms = []; this.ground?.destroy(); this.ground = null; }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    this.bullets.update(dt);
    if (this.ground?.visible) {
      const v = W.scene.cameras.main.worldView;
      this.ground.setPosition(v.x, v.y).setSize(v.width, v.height);
    }
    // Explosion102_Animation: кадр 1 — 0.03, кадр 2 — 0.03, далее Delay_ExplosionAni 0.04; коллайдер ON на 4-м кадре (0.10 с), OFF на 6-м (0.18 с)
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.t += dt;
      if (b.t < 0) continue;
      if (!b.shown) {
        b.shown = true;
        W.fx.anim(b.x, b.y, EXPL, 0.06, 0.04, 0.7 * PX, 0.7 * PX, {
          hook: (img, t) => img.setTexture(EXPL[Math.min(EXPL.length - 1, t < 0.03 ? 0 : t < 0.06 ? 1 : 2 + Math.floor((t - 0.06) / 0.04))]),
        });
      }
      const half = 2.5 * 0.7 / 2 * U;
      if (b.t >= 0.10 && b.t < 0.18) boxDamage(b.x, b.y, 0, half, half, b.dmg, this.def.id, b.hits);
      else if (b.t >= 0.18) { this.booms[i] = this.booms[this.booms.length - 1]; this.booms.pop(); }
    }
  }

  /** подложка 48 (Play_Tsunami, BulletID 0x66): цвет (0.5, 0, 0), альфа α; null — выключить */
  private setGround(a: number | null, color = 0x800000) {
    if (!this.ground) this.ground = W.scene.add.rectangle(0, 0, 1, 1, 0x800000).setOrigin(0).setDepth(DEPTH.zone).setVisible(false);
    if (a === null) { this.ground.setVisible(false); return; }
    const v = W.scene.cameras.main.worldView;
    this.ground.setVisible(true).setPosition(v.x, v.y).setSize(v.width, v.height).setFillStyle(color, a);
  }

  /** джойстик (экран, y вниз): текущее направление или последнее */
  private joy(): number { return Math.atan2(W.player.faceY, W.player.faceX); }

  // ———— Play_Tsunami ————
  private *loop(): Generator<number, void, unknown> {
    // Ящик Пандоры, ветка 3 (Play_Pandora, C_Battle_AllyUnit.c:18310): wait 0.5, затем тот же залп, что у Play_Tsunami
    // (звук + wait 0.5, ветки по BulletID_Tsunami); Волшебной флейты в Play_Pandora нет
    yield this.once ? 0.5 : this.pSpeed;
    for (;;) {
      const P = W.player, bx = P.x, by = P.y;
      yield 0.5;
      const n = this.count;
      // 146 Волшебная флейта (эффект 265 = 12 %): 3 накопления (+12 % урона, КД ×0.88), 4-й запуск — сброс
      const flute = (W.stats.artFx[265] ?? 0) / 100;
      if (this.once || flute <= 0 || this.sumN > 2) { this.sumDmg = 1; this.sumCool = 1; this.sumN = 0; }
      else { this.sumDmg += flute; this.sumCool *= 1 - flute; this.sumN++; }
      if (this.hasCombo(61)) {
        // ID 123: кольцо, все в одном кадре
        const a0 = rnd(0, 90);
        for (let x = 0; x < n; x++) this.glacium(bx, by, -(a0 + (360 / n) * x) * DEG);
      } else if (this.hasCombo(23) && this.ult(23)) {
        // ульта 23 (Play_Tsunami case 0x73, C_Battle_AllyUnit.c:29566): ApplyTsunamiNum = Num·5; подложка (0, 0.09, 0.095) — проявление 5 × 0.05 с;
        // точка каста — маг на итерации 0, курс — джойстик; ID волны — первый из списка {5,4,6,3,7,2,8,1,9} (удаляется);
        // пустой список пересобирается и из него удаляется последний выданный ID; пауза 0.2 с только после волны с ID 9
        for (let i = 0; i < 6; i++) { this.setGround(0.05 * i, 0x001718); yield 0.05; }
        // Тип Б (решение Дениса 2026-12-18, отзыв 3): «черепица» рядов. Всего волн N = Num·5 (как в оригинале). Ряд — k волн бок о бок
        // поперёк курса, k = сколько нужно, чтобы плотно (шаг 0.8 видимой высоты волны 2.83·sy) закрыть экран поперёк курса; рядов
        // round(N / k), по одному раз в MEGA_ROW с; каждый следующий ряд сдвинут поперёк на +/−MEGA_TILE шага (как черепица).
        // Ряд стартует за краем экрана позади мага и проходит весь экран. Клин/ID оригинала здесь не используются.
        const ang = this.joy(), fx = P.x, fy = P.y, ca = Math.cos(ang), sa = Math.sin(ang);
        const v = W.scene.cameras.main.worldView;
        const S = this.size, sx = S * 0.5 + 0.65, sy = S * 0.5 + 0.35;
        const gap = 2.83 * sy * 0.8 * U;
        const across = v.width * Math.abs(sa) + v.height * Math.abs(ca), along = v.width * Math.abs(ca) + v.height * Math.abs(sa);
        const k = Math.ceil(across / gap) + 1, rows = Math.max(1, Math.round((n * 5) / k));
        const back = along / 2 + 3.4 * sx * U;
        for (let r = 0; r < rows; r++) {
          const sh = (r === 0 ? 0 : r % 2 ? MEGA_TILE : -MEGA_TILE) * gap;
          for (let j = 0; j < k; j++) {
            // шахматка (отзыв 4): соседние волны по очереди чуть впереди/позади (знак меняется и от ряда к ряду),
            // величина каждый раз своя — MEGA_JIT вдоль хода и до ±MEGA_JL шага вбок, чтобы вода «бушевала», а не стояла ровно
            const dz = ((j + r) % 2 ? 1 : -1) * rnd(MEGA_JIT[0], MEGA_JIT[1]) * U;
            const lat = (j - (k - 1) / 2) * gap + sh + rnd(-MEGA_JL, MEGA_JL) * gap;
            const bk = back - dz;
            this.mega(fx - ca * bk - sa * lat, fy - sa * bk + ca * lat, ang);
          }
          if (r < rows - 1) yield MEGA_ROW;
        }
        for (let i = 0; i <= 10; i++) { this.setGround(0.25 - 0.025 * i, 0x001718); yield 0.05; }
        this.setGround(null);
      } else if (this.hasCombo(23)) {
        // Play_Tsunami case 0x56 (C_Battle_AllyUnit.c:29415): на итерации 0 Tsunami_PosX/Y = ТЕКУЩАЯ позиция мага (после wait 0.5, не Base),
        // курс = джойстик в этот миг; все итерации стартуют из этой точки, между итерациями Wait(0.2) (по 5 волн ID 86 за раз)
        const ang = this.joy(), fx = P.x, fy = P.y;
        for (let x = 0; x < n; x++) { for (const ly of FLOOD_Y) this.flood(fx, fy, ang, ly); yield 0.2; }
      } else if (this.hasCombo(48)) {
        // подложка: проявление 6 × 0.05 с (α 0.05·i, i = 0..5) до волн, затухание 11 × 0.05 с (0.25 − 0.025·i) после — C_Battle_AllyUnit.c:29129, 29953
        for (let i = 0; i < 6; i++) { this.setGround(0.05 * i); yield 0.05; }
        // итерация 0 (C_Battle_AllyUnit.c:29472): Tsunami_PosX/Y = ТЕКУЩАЯ позиция мага (после проявления подложки, не Base), курс = джойстик (или последнее направление);
        // Bullet_Create case 0x66 (c:41495) ставит волну в Tsunami_Pos, BulletAttack берёт курс = (маг + джойстик) − Tsunami_Pos + веер. Врага не выбирает, за спиной не создаётся.
        const ang = this.joy(), fx = P.x, fy = P.y;
        for (let x = 0; x < n; x++) {
          if (!this.fan.length) this.fan = PHOENIX_FAN.slice();
          const a = this.fan.splice((Math.random() * this.fan.length) | 0, 1)[0];
          this.phoenix(fx, fy, ang - a * DEG);
          yield 0.18;
        }
        for (let i = 0; i <= 10; i++) { this.setGround(0.25 - 0.025 * i); yield 0.05; }
        this.setGround(null);
      } else if (this.hasProp(434)) {
        for (let x = 0; x < n; x++) {
          const [dx, dy] = POLE_D[(Math.random() * 7) | 0], r = rnd(0.5, 1.5);
          // Bullet_Create case 49: E = P + e[k] + (±2, ±2), e[k] = −d[k] (fadd v0.2s @0x1043be8: дорожки (y, x) × (e.y, e.x)) →
          // волна идёт к точке мага в момент каста и пролетает дальше (ед., y вверх → экран: y со знаком минус)
          const ex = -dx + rnd(-2, 2), ey = -dy + rnd(-2, 2);
          this.wave('ice', bx + dx * r * U, by - dy * r * U, Math.atan2(-ey, ex), true);
          yield 0.04 + rnd(-0.01, 0.01);
        }
      } else if (this.hasProp(435)) {
        for (let x = 0; x < n; x++) { this.siren(); yield 0.123 + rnd(-0.03, 0.06); }
      } else {
        const lava = this.hasProp(436), R = lava ? 2.66 : 1.66;
        const ang = Math.atan2(8.25, 4.9);   // экран: (+4.9, +8.25) → 59.3° вниз-вправо
        for (let x = 0; x < n; x++) {
          const r = rnd(-R, R);
          this.wave(lava ? 'lava' : 'water', bx + (-4.9 + r) * U, by - (8.25 + r) * U, ang, false);
          yield lava ? 0.095 + rnd(-0.03, 0.03) : 0.123 + rnd(-0.03, 0.06);
        }
      }
      if (this.once) { this.castDone = true; return; }
      yield (this.pSpeed * this.sumCool + 0.5) * this.fifth();
    }
  }

  private fireUnder(o: OBulletInit) { const b = this.bullets.fire(o); b.img.setDepth(UNDER); return b; }

  // ———— волны ————
  /** общий коллайдер префаба Tusnami: (3.4, 2.8), центр (1.1, 0) × scale */
  private baseWave(kind: Kind, x: number, y: number, ang: number, step: number, sc: number, life: number, o: Partial<OBulletInit> = {}): OBullet {
    const b = this.fireUnder({
      x, y, ang, sp: (step * this.flow / TICK) * U, life,
      tex: texKey(kind, 0), scaleX: sc,
      hl: 1.7 * sc * U, hw: 1.4 * sc * U, cx: 1.1 * sc * U,
      pierce: 999, dmg: this.dmg * this.sumDmg, src: this.def.id, ...o,
    });
    if (kind !== 'water' && kind !== 'ice') b.img.setBlendMode(Phaser.BlendModes.NORMAL);
    return b;
  }

  /** ID 14 / 37 / 49: MovingA/B + AnimationA (18 кадров, коллайдер OFF после 15-го) */
  private wave(kind: Kind, x: number, y: number, ang: number, freeze: boolean) {
    const sc = this.size * rnd(0.9, 1.1) * 0.5 + 0.4, fd = rnd(0.07, 0.09);
    const hl = 1.7 * sc * U;
    this.baseWave(kind, x, y, ang, rnd(0.295, 0.315), sc, 18 * fd + 1e-4, {
      data: { kind, fd, i: 0, nextT: 0, phase: 0, freeze } as WaveData,
      step: (b) => this.animA(b, hl),
      onHit: freeze ? (b, e) => { this.hitFreeze(b, e); return true; } : undefined,
    });
  }

  private animA(b: OBullet, hl: number) {
    const d = b.data as WaveData;
    while (b.t >= d.nextT && d.i < 18) {
      d.i++; d.nextT += d.fd;
      b.img.setTexture(texKey(d.kind, CYCLE[d.i % 4])).setAlpha(1 - 0.055 * d.i);
      b.hl = d.i > 15 ? 0 : hl;
    }
    b.alpha = () => 1 - 0.055 * d.i;
  }

  private hitFreeze(b: OBullet, e: Enemy) {
    W.enemies.damage(e, b.dmg, 0, 0, b.src);
    W.enemies.freeze(e, this.freezeT);   // сопротивление одно на врага (C_Battle_EnemyUnit.c:10003), ×0.67 делает Enemies
  }

  /** AnimationC (435, 86): проявление 4 кадра alpha 0.25·i (Tsunami_AnimationC @0128b4b0: коллайдер ON ПОСЛЕ паузы 2-го кадра, т.е. вместе с 3-м; список ударов очищается), затем 12 кадров 1 − 0.078·i, OFF вместе с 10-м */
  private animC(b: OBullet, hl: number) {
    const d = b.data as WaveData;
    while (b.t >= d.nextT && d.i < 16) {
      d.i++; d.nextT += d.fd;
      const f = d.i <= 4 ? d.i : d.i - 4;
      const a = d.i <= 4 ? 0.25 * f : 1 - 0.078 * f;
      b.img.setTexture(texKey(d.kind, seqC(d.i - 1)));
      b.alpha = () => a;
      if (d.i === 3) { b.hits.clear(); b.hl = hl; }
      if (d.i > 4 && f >= 10) b.hl = 0;
    }
  }

  /** ID 63: из мага по джойстику (Aim 60 → ±12°), MovingC: Random(0.2, 0.3), сдвиг (r, r) и 3 ед. назад */
  private siren() {
    const P = W.player, ang = this.joy() + rnd(-12, 12) * DEG;
    const sc = this.size * rnd(0.9, 1.1) * 0.5 + 0.4, fd = rnd(0.07, 0.09), r = rnd(-1.5, 1.5);
    const hl = 1.7 * sc * U;
    const x = P.x + Math.cos(ang) * U + (r - Math.cos(ang) * 3.0) * U;
    const y = P.y + Math.sin(ang) * U + (-r - Math.sin(ang) * 3.0) * U;
    const b = this.baseWave('water', x, y, ang, rnd(0.2, 0.3), sc, 16 * fd + 1e-4, {
      data: { kind: 'water', fd, i: 0, nextT: 0, phase: 0, freeze: false } as WaveData,
      step: (bb) => this.animC(bb, hl),
    });
    b.hl = 0; b.img.setAlpha(0); b.alpha = () => 0;
  }

  /** ID 86 (Потоп): локально (−2, y) от точки каста, MovingD Random(0.25, 0.35), сдвиг (r, r) и 3.5 ед. назад, AnimationC */
  private flood(bx: number, by: number, ang: number, ly: number) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const sc = this.size * 0.5 + 0.4, fd = rnd(0.07, 0.09), r = rnd(-1.5, 1.5), hl = 1.7 * sc * U;
    // локальный (lx, ly) Unity → экран: поворот на ang, y локальный со знаком минус
    const lx = -2 - 3.5, lyS = -ly;
    const x = bx + (lx * c - lyS * s + r) * U, y = by + (lx * s + lyS * c - r) * U;
    const b = this.baseWave('flood', x, y, ang, rnd(0.25, 0.35), sc, 16 * fd + 1e-4, {
      data: { kind: 'flood', fd, i: 0, nextT: 0, phase: 0, freeze: false } as WaveData,
      step: (bb) => this.animC(bb, hl),
    });
    b.hl = 0; b.img.setAlpha(0); b.alpha = () => 0;
  }

  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }

  /**
   * ID 115 — ульта 23 «Мега-цунами» (§9/§9.1): TsunamiDamage ×9 (поверх ×8 слияния); scale (S·0.5 + 0.65, S·0.5 + 0.35);
   * старт — точка ряда «черепицы» (в оригинале клин MEGA_POS от точки каста, сдвиг (r, r) и 5.25 ед. назад); MovingDU — шаг FlowSpeed·0.3, сдвиг (r, r), r = Random(±0.7), и 5.25 ед. назад;
   * AnimationDU — кадр Random(0.078, 0.082) с, проявление 4 кадра (α 0.25·i, на 2-м коллайдер ВКЛ), затем 24 кадра α 1 − 0.042·i,
   * коллайдер ВЫКЛ с 21-го; коллайдер префаба 3.4 × 2.8 (центр +1.1) × scale.
   */
  private mega(x: number, y: number, ang: number) {
    const S = this.size;
    const sx = S * 0.5 + 0.65, sy = S * 0.5 + 0.35, fd = rnd(0.078, 0.082);
    const hl = 1.7 * sx * U;
    const b = this.baseWave('mega', x, y, ang, 0.3, sx, 28 * fd + 1e-4, {
      scaleX: sx, scaleY: sy, hw: 1.4 * sy * U, cx: 1.1 * sx * U, dmg: this.dmg * this.sumDmg * 9 * MEGA_DMG,
      data: { kind: 'mega', fd, i: 0, nextT: 0, phase: 0, freeze: false } as WaveData,
      step: (bb) => {
        const d = bb.data as WaveData;
        while (bb.t >= d.nextT && d.i < 28) {
          d.i++; d.nextT += d.fd;
          const f = d.i <= 4 ? d.i : d.i - 4;
          const a = d.i <= 4 ? 0.25 * f : 1 - 0.042 * f;
          bb.img.setTexture(texKey('mega', seqC(d.i - 1)));
          bb.alpha = () => a;
          if (d.i === 2) { bb.hits.clear(); bb.hl = hl; }
          if (d.i > 4 && f >= 21) bb.hl = 0;
        }
      },
    });
    b.hl = 0; b.img.setAlpha(0); b.alpha = () => 0;
  }

  /** ID 102 (Феникс): scale (S·0.15 + 0.75, S·0.1 + 0.55), коллайдер 7.5×6.5, 35 тиков × 0.48 ед., затем 8 тиков alpha 0.8 − 0.1·i; 4 взрыва ×0.25 */
  private phoenix(bx: number, by: number, ang: number) {
    const S = this.size, sx = S * 0.15 + 0.75, sy = S * 0.1 + 0.55;
    const b = this.fireUnder({
      x: bx, y: by, ang, sp: (0.48 / TICK) * U, life: 43 * TICK,
      tex: texKey('phoenix', 0), scaleX: sx, scaleY: sy,
      hl: 3.75 * sx * U, hw: 3.25 * sy * U, pierce: 999, dmg: this.dmg * this.sumDmg, src: this.def.id,   // 146: Bullet_Create case 0x66: Attack × Power01a (C_Battle_AllyUnit.c:41495)
      data: { kind: 'phoenix', fd: 0.05, i: 0, nextT: 0.05, phase: 0, freeze: false, boom: 0 } as WaveData,
      alpha: (bb) => (bb.t < 35 * TICK ? 0.85 : 0.8 - 0.1 * Math.floor((bb.t - 35 * TICK) / TICK)),
      step: (bb) => {
        const d = bb.data as WaveData;
        if (bb.t >= 35 * TICK) bb.sp = 0;
        // Tsunami102_Animation (C_Battle_AllyBullet.c:16387): кадры 2/3/4 по 0.05 с → 1, 1, 2 взрыва ID 102;
        // SpecialVar01 = 1/2/3 → взрыв ждёт 0.2/0.4/0.6 с; радиус по x и y — разные Random(1, R); ApplyExplosionArea = 1
        while (bb.t >= d.nextT && d.i < 3) {
          d.i++; d.nextT += 0.05;
          bb.img.setTexture(texKey('phoenix', d.i));
          const k = d.i === 3 ? 2 : 1, rr = [3.3, 3.6, 3.9][d.i - 1];
          for (let j = 0; j < k; j++) {
            const a = Math.random() * Math.PI * 2;
            const ex = bb.x + Math.cos(a) * rnd(1, rr) * U, ey = bb.y + Math.sin(a) * rnd(1, rr) * U;
            this.booms.push({ x: ex, y: ey, t: -0.2 * d.i, shown: false, hits: new Set(), dmg: this.dmg * this.sumDmg * 0.25 });
          }
        }
      },
    });
    b.img.setBlendMode(Phaser.BlendModes.NORMAL);
  }

  /**
   * ID 123 (Глейсиум): scale (S·0.6 + 0.6, S·0.5 + 0.5), коллайдер (3, 2.8) центр (1.5, 0), MovingE 0.28, AnimationE.
   * Tsunami_AnimationE (C_Battle_AllyBullet.c:17430): пауза Random(0.03, 0.09), коллайдер ON, i = 1; затем шаг ApplyDuration = Random(0.06, 0.08) — ОДИН раз на волну;
   * на шаге i < 21: i++, иначе коллайдер OFF, i++ и при i > 25 — уничтожение; кадр — счётчик 0→1→2→3 (на 3-м ставится 02 и счётчик = 1): 01, 02, 03, 02, 02, 03, 02, 02, 03… (01 больше не возвращается —
   * тот же seqC, что у AnimationC), alpha = 1.5 − 0.06·i.
   */
  private glacium(bx: number, by: number, ang: number) {
    const S = this.size, sx = S * 0.6 + 0.6, sy = S * 0.5 + 0.5, wait0 = rnd(0.03, 0.09), dur = rnd(0.06, 0.08);
    const hl = 1.5 * sx * U, sp0 = (0.28 * this.flow / TICK) * U;
    const b = this.fireUnder({
      x: bx, y: by, ang, sp: sp0, life: 99,
      tex: texKey('glacium', 0), scaleX: sx, scaleY: sy,
      hl: 0, hw: 1.4 * sy * U, cx: 1.5 * sx * U, pierce: 999, dmg: this.dmg * this.sumDmg, src: this.def.id,   // 146: case 0x7b: Attack × Power01a (C_Battle_AllyUnit.c:42277)
      data: { kind: 'glacium', fd: 0, i: 0, nextT: wait0, phase: 0, freeze: false } as WaveData,
      step: (bb) => {
        const d = bb.data as WaveData;
        // Tsunami_MovingE (C_Battle_AllyBullet.c:18293): шаг FlowSpeed·0.28, со 2-го тика ×0.985 за тик (0x6363cc) — волна тормозит
        bb.sp = sp0 * Math.pow(0.985, Math.floor(bb.t / TICK));
        while (bb.t >= d.nextT) {
          if (d.i === 0) { d.i = 1; bb.hl = hl; }
          else if (d.i < 21) d.i++;
          else { bb.hl = 0; d.i++; if (d.i > 25) { this.bullets.end(bb); return; } }
          d.nextT += dur;
          const a = Math.min(1, 1.5 - 0.06 * d.i);
          bb.img.setTexture(texKey('glacium', seqC(d.i - 1)));
          bb.alpha = () => a;
        }
      },
    });
    b.alpha = () => 1;
    b.img.setBlendMode(Phaser.BlendModes.NORMAL);
  }
}

export const TSUNAMI = defFromData(SPELL_BY_ID[9], (def) => new Tsunami(def, SPELL_BY_ID[9]));
