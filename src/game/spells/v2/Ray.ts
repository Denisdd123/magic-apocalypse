import Phaser from 'phaser';
import { DEPTH, unityWait } from '../../../config';
import { SPELL_BY_ID } from '../../../data/spells_data';
import { W } from '../../World';
import { DataSpell, defFromData } from '../DataSpell';
import { Co, OrigBullets, PX, U, type OBullet, TICK } from './_orig';

const DEG = Math.PI / 180;
/** ASpeed — пауза между лучами одного каста */
const ASPEED = 0.2;
/** слияние 30, BulletAttack 90: Bullet_ColorR/G/B по SpecialVar01 (константы 0x636bf0, 0x636a00, 0x637190, 0x6367c0, 0x637158) */
const C30: Record<number, [number, number, number]> = { 1: [0.85, 0.5, 1], 2: [0.5, 0.6, 1], 3: [0.5, 0.9, 0.3], 4: [0.9, 0.8, 0.3], 5: [1, 0.35, 0.3] };
/** кружок у мага: (0.35, 0, 0) вдоль выстрела */
const RING_OFF = 0.35;
const prio = (uid: number) => (uid >= 41 && uid <= 46 ? 0.5 : 1);

// ——— кадры оригинала (PNG из Resources/spritedata/sprite_bullet, PPU 100, pivot 0.5; холсты: кружок 88², луч 1000×128, 36_03 950×80) ———
const R = (n: string) => 'ry_' + n;
const FILES = ['Incinerate13_01', 'Incinerate13_02', 'Incinerate13_03', 'Incinerate13_04', 'Incinerate36_03', 'Incinerate36_02',
  'Incinerate14_01', 'Incinerate14_02', 'Incinerate14_03', 'Incinerate14_04', 'Incinerate14_05', 'Incinerate14_06',
  // комбо 4 (ID 23): Incinerate23_01..07; комбо 38 (ID 94): Incinerate31_01..12 + стартовый луч Incinerate36_04
  ...Array.from({ length: 7 }, (_, i) => `Incinerate23_${String(i + 1).padStart(2, '0')}`),
  ...Array.from({ length: 12 }, (_, i) => `Incinerate31_${String(i + 1).padStart(2, '0')}`), 'Incinerate36_04',
  // комбо 16 (ID 10016): Incinerate25_01..03 — кружок, 04..06 — луч (две сплетённые зелёные молнии)
  ...Array.from({ length: 6 }, (_, i) => `Incinerate25_${String(i + 1).padStart(2, '0')}`),
  // ульта 38 (ID 127, BulletAttack :5165): Bullet00..12 = SpriteList_Incinerate00..12[47] → Incinerate47_00..05 кружок, 06..12 луч; старт — SpriteList_Incinerate05[36]
  ...Array.from({ length: 13 }, (_, i) => `Incinerate47_${String(i).padStart(2, '0')}`), 'Incinerate36_05'];
const N2 = (n: number) => String(n).padStart(2, '0');
export const RAY_LOAD: [string, string][] = FILES.map((f) => [R(f), `vfx/ray/orig/${f}.webp`]);
/** ширина холста луча, px */
const BEAM_W: Record<string, number> = { Incinerate36_03: 950, Incinerate36_05: 950, ...Object.fromEntries([6, 7, 8, 9, 10, 11, 12].map((i) => [`Incinerate47_${String(i).padStart(2, '0')}`, 950])) };
/** луч Apply_ArcaneRay стоит в локальной (4.95, 0) от точки мага, кружок — в (0.35, 0) */
const BEAM_CX = 4.95;

/** центр луча — BEAM_CX ед. от мага; объект привязан к кружку (RING_OFF), поэтому origin.x сдвинут */
function setBeam(img: Phaser.GameObjects.Image, file: string) {
  const w = (BEAM_W[file] ?? 1000) * PX;
  img.setTexture(R(file)).setOrigin(0.5 - (BEAM_CX - RING_OFF) * U / w, 0.5);
}

type Mode = 'a' | 'mirror' | 'hyper' | 'em' | 'c4' | 'c16' | 'c30' | 'c38' | 'u38' | 'c58';
/** ульта 38: шаг ArcaneRayHU_Animation — Wait(0.06) = 4 кадра Unity */
const HU_STEP = unityWait(0.06);

/**
 * #18 Таинственный луч — 1:1 по коду оригинала (docs/orig/spells/ray.md, карточка tasks/ray.md):
 * Play_ArcaneRay: wait(PSpeed); цикл: цель — 1-й, 2-й… ближайший ((|dx|+|dy|)·приоритет, БЕЗ проверки дальности; врагов нет — wait 0.1),
 * лучи по одному через ASpeed 0.2 с, затем wait(PSpeed 3.5 с).
 * Луч (ID 4): дочерний объект у мага (едет с ним), не летит; коллайдер 9.8 × 0.1 со scale (1, Size·0.7) — 557 px от кружка
 * на 20 px от мага; живёт Time 0.8 с, затем 4 тика затухания без коллайдера; каждый враг на линии — раз за луч.
 * Цвет (0.85+0.015n, 0.3+0.03n, 1) по шагам 0.06 с, первые 0.06 с — спрайт 36_03.
 * Свойства: 515 Отражение (на каждый луч — второй под 180°, жёлтые), 516 Разрушительный луч (лучей = Num, как у базы — цикл Play_ArcaneRay, BulletID 67; группа вращается +2° за тик против часовой),
 * 517 Электромагнитное излучение (Random(1, Num) лучей в случайные стороны, мерцание 0.125 с, повторный урон раз в 0.5 с, коллайдер 10.5 × 0.25).
 * Слияния (числа карточки; полностью — партия 6): 4, 16, 30, 38, 58.
 */
class Ray extends DataSpell {
  private co: Co | null = null;
  private beams = new OrigBullets();
  private dots: Phaser.GameObjects.Image[] = [];
  /** 516 / C16: поворот группы Transform_ObjArcaneRayMid (рад, экран) */
  private rot = 0;
  private rotAcc = 0;
  /** 16: постоянные лучи (Start_ArcaneRay_Com01 создаёт их один раз, дальше они только вращаются) */
  private c16: OBullet[] = [];
  /** 58: отрезки-след ArcaneRayJ_Effect (BulletAttack 111, SpecialVar02 = 1; пул Manager+0x150 — 120 штук) */
  private trail: { img: Phaser.GameObjects.Image; t: number; sv: number; ang: number; sy: number; on: boolean }[] = [];
  /** 58: подложка Sprite_EffectGround_ArcaneRay (UI_WhiteGround × 2 — весь экран, чёрная, цвет (0,0,0,a)) */
  private ground: Phaser.GameObjects.Rectangle | null = null;
  private gA = 0;
  /** ульта 38: Play_Ultimate38_Effect — земля (0, 0.05, 0.02), α 0.4 0.8 с, затем 5 шагов по 0.05 с (−0.08); −1 = выкл. */
  private g38: Phaser.GameObjects.Rectangle | null = null;
  private g38T = -1;

  /** ульта: Z.List_ApplyUltimateON.Contains(n) */
  private ult(n: number): boolean { return W.book.ultOn === n && this.hasCombo(n); }
  /** слияние 16: число лучей по PSpeed (StartInformation_B @0x11dafa4): <=1 → 7, <=2 → 6, <=3 → 5, иначе 4 */
  private c16n(): number { const ps = this.pSpeed; return ps <= 1 ? 7 : ps <= 2 ? 6 : ps <= 3 ? 5 : 4; }
  private get size(): number { return this.sizeFactor() * 0.5; }
  private get pSpeed(): number { return Math.max(0.05, this.cdOrig(this.data.base.cd ?? 3.5) * this.cdGlobal); }
  /** ASpeed × (100 + interval%) — 515 даёт −50 % из данных */
  private get aSpeed(): number { return ASPEED * Math.max(0.05, 1 + this.pctOf('interval') / 100); }

  onChange() {
    super.onChange();
    if (!this.co) this.co = new Co(this.loop());
  }

  destroy() {
    this.beams.destroy();
    // лучи 16 жили в пуле beams: без сброса после перезапуска (learnUlt/applyCombo) список держал удалённые лучи → новые не создавались (ульта 16 «без лазеров», отзыв 2026-12-16)
    this.c16 = [];
    for (const d of this.dots) d.destroy();
    this.dots = []; this.co = null;
    for (const t of this.trail) t.img.destroy();
    this.trail = []; this.ground?.destroy(); this.ground = null;
    this.g38?.destroy(); this.g38 = null; this.g38T = -1;
  }

  update(dt: number) {
    if (!this.co) this.onChange();
    this.co!.update(dt);
    // Play_ArcaneRayMid_Rotation: +2° за 0.03 с против часовой (на экране угол уменьшается)
    if (this.hasProp(516) || this.hasCombo(16)) {
      this.rotAcc += dt;
      // ульта 16: ArcaneRayCom01_Angle = [2.85, 3.0, 3.15, 3.3][n-4] вместо 2.0 (ray.md §10.1, таблица 0x654a4c)
      const stepDeg = this.ult(16) ? [2.85, 3.0, 3.15, 3.3][this.c16n() - 4] : 2;
      while (this.rotAcc >= TICK) { this.rotAcc -= TICK; this.rot -= stepDeg * DEG; }
    }
    this.gA = 0;
    if (this.g38T >= 0) {
      this.g38T += dt;
      const t = this.g38T, i = t < 0.8 ? 0 : Math.floor((t - 0.8) / 0.05 + 1e-6) + 1;
      if (i > 5) { this.g38T = -1; this.g38?.setVisible(false); }
      else {
        if (!this.g38) this.g38 = W.scene.add.rectangle(0, 0, 1, 1, 0x000d05).setOrigin(0).setDepth(DEPTH.zone);
        const v = W.scene.cameras.main.worldView;
        this.g38.setVisible(true).setPosition(v.x, v.y).setSize(v.width, v.height).setFillStyle(0x000d05, 0.4 - 0.08 * i);
      }
    }
    this.beams.update(dt);
    this.updTrail(dt);
  }

  /** ArcaneRayJ_Effect (C_Battle_AllyArcaneRay.c:4274): отрезок живёт 10 шагов по 0.03 с; шаг 0 — (1, 1, 1, 1 − 0.05·SV), шаги i = 1..9 —
   *  (1 − 0.0035·SV − 0.035·i, 1 − 0.0025·SV − 0.025·i, 1, 0.45 − 0.005·SV − 0.05·i); i = 10 — SetActive(false). SV = SpecialVar01. */
  private spawnTrail(ang: number, sv: number, sy: number, t0: number) {
    let s = this.trail.find((x) => !x.on);
    if (!s) {
      if (this.trail.length >= 120) return;   // пул оригинала — 120
      s = { img: W.scene.add.image(0, 0, R('Incinerate36_02')).setDepth(DEPTH.projectile), t: 0, sv, ang, sy, on: false };
      this.trail.push(s);
    }
    s.on = true; s.t = t0; s.sv = sv; s.ang = ang; s.sy = sy;
    setBeam(s.img, 'Incinerate36_02');
    s.img.setBlendMode(Phaser.BlendModes.NORMAL).setScale(PX, PX * sy).setRotation(ang).setVisible(true);
  }

  private updTrail(dt: number) {
    const P = W.player, k = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (const s of this.trail) {
      if (!s.on) continue;
      s.t += dt;
      const i = Math.floor(s.t / TICK + 1e-6);
      if (i >= 10) { s.on = false; s.img.setVisible(false); continue; }
      let r = 1, g = 1, a: number;
      if (i === 0) a = 1 - 0.05 * s.sv;
      else { r = 1 - 0.0035 * s.sv - 0.035 * i; g = 1 - 0.0025 * s.sv - 0.025 * i; a = 0.45 - 0.005 * s.sv - 0.05 * i; }
      s.img.setPosition(P.x + Math.cos(s.ang) * RING_OFF * U, P.y + Math.sin(s.ang) * RING_OFF * U)
        .setTint((k(r) << 16) | (k(g) << 8) | 255).setAlpha(Math.max(0, Math.min(1, a)));
    }
    // подложка: рисуем после всех лучей кадра (gA — максимум по живым лучам 58)
    if (this.gA > 0.0001) {
      if (!this.ground) this.ground = W.scene.add.rectangle(0, 0, 1, 1, 0x000000).setOrigin(0).setDepth(DEPTH.zone);
      const v = W.scene.cameras.main.worldView;
      this.ground.setVisible(true).setPosition(v.x, v.y).setSize(v.width, v.height).setFillStyle(0x000000, this.gA);
    } else this.ground?.setVisible(false);
  }

  // ———— корутины ————
  private *loop(): Generator<number, void, unknown> {
    if (this.hasCombo(38) && this.ult(38)) { yield* this.ult38(); return; }
    if (this.hasCombo(38)) yield this.pSpeed + 0.1; else if (!this.hasCombo(16)) yield this.pSpeed;
    for (;;) {
      const n = this.count;
      if (this.hasProp(517) || this.hasCombo(4)) {
        // Play_ArcaneRay_Electromagnetic: Random(1, Num+1) лучей в случайные стороны
        const k = 1 + Math.floor(Math.random() * n);
        // MoveNext @0x11648f8: после последнего луча сразу Wait(PSpeed) (без лишнего ASpeed)
        for (let i = 0; i < k; i++) { this.ray(this.hasCombo(4) ? 'c4' : 'em', Math.random() * Math.PI * 2); if (i < k - 1) yield this.aSpeed; }
        yield this.pSpeed * this.fifth();
        continue;
      }
      // Play_ArcaneRay_Com03 (C_Battle_AllyUnit.c:707): 5 повторов подряд; каждый Bullet_Create case 0x5a (:40924) — цикл i < ArcaneRayNum (+0xd70), т.е. Num лучей в случайные стороны (Random(1,361)°) с одним SV01; (SV01 = 5…1, радуга — BulletAttack 90), между ними ASpeed = 0.22 (StartInformation_B @0x11dc4a4)
      // отступление (Денис 2026-12-12): в каждом залпе цвета чередуются 1…5 по лучам (в оригинале один цвет на залп)
      if (this.hasCombo(30)) { for (let i = 0; i < 5; i++) { for (let j = 0; j < n; j++) this.ray('c30', Math.random() * Math.PI * 2, 1 + ((i + j) % 5)); if (i < 4) yield 0.22; } yield this.pSpeed * this.fifth(); continue; }
      if (this.hasCombo(38)) { for (let i = 0; i < n; i++) this.ray('c38', Math.random() * Math.PI * 2); yield (this.pSpeed + 0.1) * this.fifth(); continue; }
      // Play_ArcaneRay_Com05 (C_Battle_AllyUnit.c:1073): луч в случайную сторону, wait 0.2, затем wait PSpeed + 0.1 (с синергией)
      if (this.hasCombo(58)) { this.ray('c58', Math.random() * Math.PI * 2); yield 0.2; yield (this.pSpeed + 0.1) * this.fifth(); continue; }
      if (this.hasCombo(16)) {
        // постоянные лучи по кругу: 7/6/5/4 по PSpeed; пересоздаём только если изменилось их число (StartInformation_B)
        const m = this.c16n();
        if (this.c16.length !== m || this.c16.some((b) => !b.alive)) {
          for (const b of this.c16) this.beams.end(b);
          this.c16 = [];
          for (let i = 0; i < m; i++) this.c16.push(this.ray('c16', (i / m) * Math.PI * 2 - this.rot));
        }
        yield 0.5;
        continue;
      }
      const P = W.player;
      const list = W.enemies.list.filter((e) => e.alive)
        .map((e) => ({ e, d: ((Math.abs(e.x - P.x) + Math.abs(e.y - P.y)) / U) * prio(e.type.uid) }))
        .sort((a, b) => a.d - b.d);
      if (!list.length) { yield 0.1; continue; }
      const hyper = this.hasProp(516);
      // Play_ArcaneRay: цикл i < Num (0xd70), Bullet_Create(BulletID 0xfd0) — у 516 тоже Num лучей
      for (let i = 0; i < n; i++) {
        const e = list[i % list.length].e;
        const a = Math.atan2(e.y - W.player.y, e.x - W.player.x);
        if (hyper) this.ray('hyper', a - this.rot);
        else if (this.hasProp(515)) { this.ray('mirror', a); this.ray('mirror', a + Math.PI); }
        else this.ray('a', a);
        yield this.aSpeed;
      }
      yield this.pSpeed * this.fifth();
    }
  }

  /**
   * StartInformation_B, слияния 16 (@0x11dafb4) и 58 (@0x11df66c): размер (у 16 — и длительность) идут в % урона;
   * затем ×(Num + 1) у 16 и ×4·Num у 58. «×2» той же формулы — это мод свойства 516.
   */
  private rayDmg(mode: Mode): number {
    // комбо 4 (StartInformation_B @0x11d9e68): урон ×= floor(ArcaneRayTime + 4) — «1 с длительности = +1»; карточный «×4» — это база при Time = 0
    if (mode === 'c4') return this.dmg / 4 * Math.floor(this.durSec + 4 + 1e-6);
    if (mode === 'u38') return this.dmg38u;
    if (mode !== 'c16' && mode !== 'c58') return this.dmg;
    const base = this.data.base.dmgPct ?? 100;
    const size = this.sizeUD()[0] + W.stats.sizeU * 100;
    if (mode === 'c58') return this.dmgOf(base, size) * 4 * this.count;
    const time = this.pctOf('duration') + (W.stats.durMul - 1) * 100;
    // ульта 16: Damage *= n (4..7) поверх (Num+1) (ray.md §10.1, StartInformation_B 0x11dafa4..0x11db35c)
    return this.dmgOf(base, size + time) * (this.count + 1) * (this.ult(16) ? this.c16n() : 1);
  }

  /**
   * Play_Ultimate38 (@0x1189910, levelup.md:869): wait(PSpeed + 0.2); залп — ArcaneRayNum лучей ID 127 сразу, каждый в случайную сторону;
   * шанс мгновенного повтора PSpeedResetRan (у нас 0 %, как у слияния) → wait ASpeed; иначе wait (PSpeed + 0.2) с синергией.
   * Перед каждым следующим залпом — Play_Ultimate38_Effect (земля). Корутина слияния Com04 при ульте выключена (ДОПУЩЕНИЕ, как у 3/7/55).
   */
  private *ult38(): Generator<number, void, unknown> {
    yield this.pSpeed + 0.2;
    for (let first = true; ; first = false) {
      if (!first) this.g38T = 0;
      const n = this.count;
      for (let i = 0; i < n; i++) this.ray('u38', Math.random() * Math.PI * 2);
      yield (this.pSpeed + 0.2) * this.fifth();
    }
  }

  /** ульта 38 (StartInformation_B): ArcaneRayDamage = Base × (100 + MTimeU)% × clamp(100 − MTimeD)% × Attack × 226 — «длительность в урон»;
   *  dmgOf уже несёт ×20 слияния (mods) — заменяем его на ×226 */
  private get dmg38u(): number {
    let up = (W.stats.durMul - 1) * 100, down = 0;
    for (const m of this.mods()) if (m.stat === 'duration' && m.op === 'pct') { if (m.v >= 0) up += m.v; else down -= m.v; }
    return this.dmgOf(this.data.base.dmgPct ?? 100, up) / 20 * 226 * Math.max(0.01, 1 - down / 100);
  }

  /** Bullet_Create 4 / 51 / 67 / 40 / 23 / 10016 / 90 / 94 / 111 */
  private ray(mode: Mode, ang: number, sv = 0): OBullet {
    // тонкие косые лучи при NEAREST (pixelArt из-за zoom 1/dpr) рвутся и мерцают при смене кадров 13_03/13_04 — сглаживаем
    // (раньше флаг ставился один раз до загрузки кадров — и все лучи оставались NEAREST: ступеньки на краях, проверка ульт №2, ульта 16)
    // кадры грузятся лениво и могут выгружаться (lazyTex), поэтому проверяем режим самой текстуры при каждом выстреле
    const TX = W.scene.textures, LIN = Phaser.Textures.FilterMode.LINEAR;
    for (const f of FILES) { const t = TX.exists(R(f)) ? TX.get(R(f)) : null; if (t && t.source[0].scaleMode !== LIN) t.setFilter(LIN); }
    const S = this.size;
    let len = 9.8, thick = 0.1, sy = S * 0.7, life = this.durSec;
    switch (mode) {
      case 'em': len = 10.5; thick = 0.25; sy = S * 0.5 + 0.35; break;
      // BulletAttack 23 (C_Battle_AllyArcaneRay.c:4671): только size коллайдера (10.5 × 0.25); scale.y = BulletSize·0.7 — из общей части (:4533)
      case 'c4': len = 10.5; thick = 0.25; break;
      // BulletAttack 10016 (C_Battle_AllyArcaneRay.c:5096): localScale луча и кружка (1, 1, 1), коллайдер (10.5, 0.3)
      case 'c16': len = 10.5; thick = 0.3; sy = 1; life = 1e9; break;
      case 'c30': len = 10.5; thick = 0.08; break;
      case 'c38': len = 10.5; thick = 1.2; sy = ((S - 0.5) * 0.85 + 0.5) * 1.15 + 0.75;   /* коллайдер ArcaneRayH_Animation (C_Battle_AllyArcaneRay.c:3267) size.y = 1.2 на ТОМ ЖЕ объекте, что Transform_ObjBulletSprite (scale.y по :4905) → толщина 1.2·scale.y (при Size 0.5 = 1.59) */ life = Math.max(0.3, life); break;
      // ульта 38, BulletAttack 127 (C_Battle_AllyArcaneRay.c:5225): луч scale.y = ((Size − 0.5)·0.5 + 0.5)·0.4 + 0.5; коллайдер (10.5, 1.5) на том же объекте —
      // толстеет вместе с лучом (сцена: BoxCollider_ObjArcaneRaySprite и Transform_ObjBulletSprite — один GameObject); ArcaneRayTime = 0.8 (HU_Duration: min 0.1)
      case 'u38': len = 10.5; thick = 1.5; sy = ((S - 0.5) * 0.5 + 0.5) * 0.4 + 0.5; life = 0.8; break;
      // ArcaneRayJ_Duration: 6 тиков по 0.03 с поворота, затем wait Time·0.2 + 0.24 и ApplyTimeON = false
      case 'c58': {
        // BulletAttack 111 (asm 0x10e4378): scale.y = BulletSize·0.3 + 0.1, кружок BulletSize·0.5 + 0.3. Коллайдер J_Duration: 10.5 × 1.5
        // (дальше меняется в beamStep по J_Animation: 5 → 8 → 2); живёт до SetActive(false) в состоянии 6 (C_Battle_AllyArcaneRay.c:4060, 3652)
        len = 10.5; thick = 1.5; sy = S * 0.3 + 0.1;
        const J = Math.ceil((Math.max(0.1, this.durSec) * 0.2 + 0.24) / TICK - 1e-6);
        life = 0.18 + J * TICK + 0.42 - 4 * TICK; break;
      }
    }
    // ВИД (механику хитбокса не трогаем: hw считается по sy выше).
    // c38: BulletAttack 94 (:4905): луч scale.y = ((Size − 0.5)·0.85 + 0.5)·1.15 + 0.75, кружок ((Size − 0.5)·0.85 + 0.5).
    let vsy = sy, dotK = ((S - 0.5) * 0.8 + 0.5) * 0.7;
    if (mode === 'c58') dotK = S * 0.5 + 0.3;
    if (mode === 'c16') { vsy = 1; dotK = 1; }
    // ульта 16: BulletAttack 10016 (C_Battle_AllyArcaneRay.c:5097): Transform_ObjBulletSprite.localScale.y = 1.5 при n<7, 1.7 при n>=7.
    // Коллайдер BoxCollider_ObjArcaneRaySprite (10.5 × 0.3, center x 0.85) висит на ТОМ ЖЕ объекте (GO 2003 = Obj_BulletSprite, сцена C_BattleField.unity:
    // Transform 2589 и BoxCollider 2821 → m_GameObject 2003), поэтому толщина хитбокса растёт вместе со спрайтом: 0.3 × 1.5 / 1.7.
    if (mode === 'c16' && this.ult(16)) { vsy = this.c16n() < 7 ? 1.5 : 1.7; sy = vsy; }
    if (mode === 'c38') { vsy = ((S - 0.5) * 0.85 + 0.5) * 1.15 + 0.75; dotK = (S - 0.5) * 0.85 + 0.5; }
    if (mode === 'u38') dotK = (S - 0.5) * 0.5 + 0.5;
    const rotating = mode === 'hyper' || mode === 'c16';
    const dot = this.dots.find((d) => !d.visible) ?? (() => { const d = W.scene.add.image(0, 0, R('Incinerate13_01')); this.dots.push(d); return d; })();
    const dotSc = dotK;
    dot.setVisible(true).setDepth(DEPTH.projectile).setBlendMode(Phaser.BlendModes.NORMAL).setScale(PX * dotSc).setAlpha(1).clearTint().setTexture(R('Incinerate13_01'));
    const hl = (len / 2) * U, hw = (thick * sy / 2) * U;
    // c4: жизнь картинки — до конца цикла ArcaneRayE_Animation (0.58 с; ApplyTimeON проверяется раз за цикл); c38: хвост H 0.06+0.05+0.04+0.03 с
    let vlife = life + 4 * TICK;
    if (mode === 'c4') vlife = Math.ceil(life / 0.58 - 1e-9) * 0.58;
    if (mode === 'c38') vlife = 0.05 + 0.06 * Math.ceil((life - 0.05) / 0.06 - 1e-9) + 0.18;
    if (mode === 'u38') vlife = 0.05 + HU_STEP * Math.ceil((life - 0.05) / HU_STEP - 1e-9) + HU_STEP + 3 * 0.05;
    const b58 = mode === 'c58';
    const J58 = b58 ? Math.ceil((Math.max(0.1, this.durSec) * 0.2 + 0.24) / TICK - 1e-6) : 0;
    if (b58) vlife = life + 4 * TICK;
    const bb = this.beams.fire({
      x: W.player.x + Math.cos(ang) * RING_OFF * U, y: W.player.y + Math.sin(ang) * RING_OFF * U, ang: rotating ? ang + this.rot : ang, sp: 0, life: vlife,
      tex: R(b58 ? 'Incinerate36_02' : 'Incinerate36_03'), scaleX: 1, scaleY: vsy, normal: true,
      hl, hw, cx: b58 ? (2.9 - RING_OFF) * U : hl, pierce: 1e9, dmg: this.rayDmg(mode), src: this.def.id,
      data: { rh: 0, sv, hl0: hl, base: ang, n: 0, acc: 0, cyc: -1, k: 0, dot, life, sy: vsy, flick: 0, cyc4: 0, cyc4pic: -1, vlife, way: Math.random() < 0.5 ? 1 : -1, plus: 0, rz: 0, k58: 0, J58, S },
      step: (b) => this.beamStep(b, mode, rotating),
      onEnd: (b) => b.data.dot.setVisible(false),
    });
    return bb;
  }

  /** ArcaneRayA/B_Animation: шаги 0.06 с (цвет, смена спрайтов), мерцание 517, затухание */
  private beamStep(b: OBullet, mode: Mode, rotating: boolean) {
    const d = b.data, P = W.player;
    // c4: в конце каждого цикла ArcaneRayE_Animation корень луча получает случайный поворот (хитбокс едет вместе с ним)
    if (mode === 'c4') { const cy = Math.floor(b.t / 0.58 + 1e-9); if (cy !== d.cyc4) { d.cyc4 = cy; b.ang = Math.random() * 2 * Math.PI; } }
    // 516/C16: луч — дочерний объект вращающейся группы: поворачиваем и картинку, а не только хитбокс
    if (rotating) { b.ang = d.base + this.rot; b.img.setRotation(b.ang); }
    if (mode === 'c58') {
      // ArcaneRayJ_Duration / J_Animation (C_Battle_AllyArcaneRay.c:3652, 4060): Plus = ±0.33 (Way ±1).
      // 1) 6 тиков по 0.03 с: RotZ += max(Plus + Way, −2.31), Plus += Way·0.33; коллайдер 10.5 × 1.5, центр (−2.05, 0);
      // 2) J тиков (пока ApplyTimeON, до Time·0.2 + 0.24 с): до 9 раз за тик RotZ += Plus (пул 120 лучей не кончается); коллайдер 1-й тик 10.5 × 5, центр y = Way·(−2),
      //    со 2-го 10.5 × 8, центр y = Way·(−3.3); 3) 8 тиков: Plus += −0.005·Way, RotZ += Plus; на 2-м тике коллайдер 10.5 × 2, центр 0;
      // 4) +0.09 с: RotZ += 1.2·Way; через 3 тика SetActive(false). Список попаданий не сбрасывается. Коллайдер сдвинут по local y (× scale.y спрайта).
      if (!d.k58) d.plus = 0.33 * d.way;
      const J = d.J58 as number, Tj = 0.18 + J * TICK, len = 6 + J + 8;
      const evT = (i: number) => i < 6 ? (i + 1) * TICK : i < 6 + J ? 0.18 + (i - 5) * TICK : i < len ? Tj + (i - 5 - J) * TICK : i === len ? Tj + 0.33 : Infinity;
      if (!d.h58) { d.h58 = 1.5; d.cy58 = 0; }
      const csy = (d.S as number) * 0.5 + 0.75;   // BulletAttack 111, SpecialVar02 ≠ 0: scale.y отрезка = BulletSize·0.5 + 0.75
      while (evT(d.k58) <= b.t + 1e-9) {
        const i = d.k58++, te = b.t - evT(i);
        if (i < 6) {
          d.rz += Math.max(d.plus + d.way, -2.31); d.plus += d.way * 0.33;
          this.spawnTrail(d.base - d.rz * DEG, 0, csy, te);   // J_Duration: по отрезку за тик, SV01 = 0
        } else if (i < 6 + J) {
          // J_Animation: до 9 отрезков за тик (RotZ += Plus перед каждым), SV01 = 8 − номер в тике
          for (let m = 0; m < 9; m++) { d.rz += d.plus; this.spawnTrail(d.base - d.rz * DEG, 8 - m, csy, te); }
          if (i === 6) { d.h58 = 5; d.cy58 = -2 * d.way; } else { d.h58 = 8; d.cy58 = -3.3 * d.way; }
        } else if (i < len) {
          d.plus += d.way * -0.005; d.rz += d.plus;
          this.spawnTrail(d.base - d.rz * DEG, 0, csy, te);   // состояние 2: по отрезку за тик, SV01 = 0
          if (i - 6 - J === 1) { d.h58 = 2; d.cy58 = 0; }
        } else d.rz += d.way * 1.2;
      }
      b.ang = d.base - d.rz * DEG; b.img.setRotation(b.ang);   // Unity против часовой → экран (y вниз) угол уменьшается
      b.hw = (d.h58 * d.sy / 2) * U;
      b.cy = -(d.cy58 * d.sy) * U;   // local y Unity → экранная нормаль (−sin, cos) со знаком минус
    }
    const c = Math.cos(b.ang), s = Math.sin(b.ang);
    // луч начинается у кружка (0.35 ед. от мага): изображение с началом в левом крае
    const ox = P.x + c * RING_OFF * U, oy = P.y + s * RING_OFF * U;
    // ульта 38: кружок на localPosition x = 0.45 (BulletAttack 127)
    const dk = mode === 'u38' ? 0.45 : RING_OFF;
    d.dot.setPosition(P.x + c * dk * U, P.y + s * dk * U);
    const em = mode === 'em';
    while (d.acc + 0.06 <= b.t) { d.acc += 0.06; d.n++; }
    if (mode === 'c38') this.visH(b);
    else if (mode === 'u38') this.visHU(b);
    else if (mode === 'c4') this.visE(b);
    else if (mode === 'c58') this.visJ(b);
    else if (mode === 'c16') {
      // ArcaneRayF_Animation (C_Battle_AllyArcaneRay.c, d__81): луч 25_04 / кружок 25_01 → 25_05 / 25_02 → 25_06 / 25_03, по 0.06 с; цвет (0, 1, 0.4)
      const k = d.n % 3;
      setBeam(b.img, `Incinerate25_0${4 + k}`); d.dot.setTexture(R(`Incinerate25_0${1 + k}`));
      // ульта 16: n<7 — бирюзовый (0.145, 1, 0.929), n>=7 — розовый (1, 0.42, 0.89) (там же :5097)
      const uc = this.ult(16) ? (this.c16n() < 7 ? 0x25ffed : 0xff6be3) : 0x00ff66;
      b.img.setTint(uc); d.dot.setTint(uc);
    }
    else if (!em) {
      // 0–0.06 с: 36_03 + кружок 13_01; дальше шаги 0.06 с: n нечётный — 13_03/13_01, чётный — 13_04/13_02
      const n = d.n;
      setBeam(b.img, n === 0 ? 'Incinerate36_03' : n % 2 ? 'Incinerate13_03' : 'Incinerate13_04');
      d.dot.setTexture(R(n === 0 || n % 2 ? 'Incinerate13_01' : 'Incinerate13_02'));
      if (n === 0) { b.img.clearTint(); d.dot.clearTint(); }
      else {
        let tint: number[];
        if (mode === 'mirror') tint = [0.9, 0.804, 0.2 + 0.02 * n];
        else if (mode === 'hyper') tint = [1, 0.02 * n, 0];
        // ArcaneRayG_Animation (C_Battle_AllyArcaneRay.c:2349): цвет = база по SV01 (BulletAttack 90, :4819) + 0.15 − 0.01·n; радуга 5 → 1
        else if (mode === 'c30') { const c = C30[d.sv as number] ?? C30[1], q = 0.15 - 0.01 * n; tint = [c[0] + q, c[1] + q, c[2] + q]; }
        else tint = [0.85 + 0.015 * n, 0.3 + 0.03 * n, 1];
        const k = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
        const col = (k(tint[0]) << 16) | (k(tint[1]) << 8) | k(tint[2]);
        b.img.setTint(col); d.dot.setTint(col);
      }
    } else {
      // 517: цикл 0.125 с — k ∈ {1,2,3} (не равен прошлому), кадр 0.095 с (луч 14_0(3+k), кружок 14_0k), затем 0.03 с пусто; каждые 4 цикла — повторный урон
      const cyc = Math.floor(b.t / 0.125);
      if (cyc !== d.cyc) {
        d.cyc = cyc;
        let k = 1 + Math.floor(Math.random() * 3);
        while (k === d.k) k = 1 + Math.floor(Math.random() * 3);
        d.k = k;
        setBeam(b.img, `Incinerate14_0${3 + k}`);
        d.dot.setTexture(R(`Incinerate14_0${k}`));
        b.img.clearTint(); d.dot.clearTint();
        if (cyc % 4 === 0) b.hits.clear();
      }
      const vis = b.t % 0.125 < 0.095;
      b.img.setVisible(vis); d.dot.setVisible(vis);
    }
    // c4: ArcaneRayE_Animation список попаданий не чистит (OnCollisionEnter) — каждый враг получает урон раз за луч; коллайдер включён 0.43 с каждого цикла 0.58 с
    // (включается в начале цикла, i > 6 → выкл), циклы идут, пока ApplyTimeON (проверка в начале цикла: 0.58·k < Time)
    if (mode === 'c4') { const cy = Math.floor(b.t / 0.58 + 1e-9); b.hl = (cy * 0.58 < d.life && b.t - cy * 0.58 < 0.43) ? d.hl0 : 0; }
    if (mode === 'c16') { const k = Math.floor(b.t / 0.25); if (k !== d.flick) { d.flick = k; b.hits.clear(); } }
    // затухание: коллайдер OFF, 4 шага alpha 1 − 0.2·i (у c4 / c38 хвост рисуют visE / visH по кадрам оригинала)
    if (b.t >= d.life) {
      if (mode !== 'c4' && mode !== 'c58' && mode !== 'u38') b.hl = 0;   // u38: коллайдер в хвосте 1.0 → 0.5 → 0 (visHU)
      if (mode !== 'c4' && mode !== 'c38' && mode !== 'u38' && mode !== 'c58') {
        const i = Math.floor((b.t - d.life) / TICK) + 1;
        b.img.setAlpha(Math.max(0, 1 - 0.2 * i)); d.dot.setAlpha(Math.max(0, 1 - 0.2 * i));
      }
    }
    // корень объекта — у кружка; коллайдер сдвинут на половину длины вперёд
    b.x = ox; b.y = oy;
  }
  /**
   * ArcaneRayH_Animation (комбо 38, ID 94; decomp C_Battle_AllyArcaneRay.c:3230). Без цвета — спрайты Incinerate31 сами светло-жёлтые (≈ 254, 251, 205).
   * 0–0.05 с: луч Incinerate36_04 (SpriteList_Incinerate04[36]), кружок 31_02, scale.y = ApplySizeY + 0.3; затем ApplySizeY.
   * Далее шаги 0.06 с попеременно: луч 31_07 / кружок 31_01 и луч 31_08 / кружок 31_02, пока жив луч.
   * Хвост (после конца жизни, по границе шага): 31_09/31_03 0.06 с, 31_10/31_04 0.05, 31_11/31_05 0.04, 31_12/31_06 0.03; альфы нет.
   */
  private visH(b: OBullet) {
    const d = b.data, t = b.t, sy = d.sy as number;
    let beam: string, dot: string, k = sy;
    const tailAt = 0.05 + 0.06 * Math.ceil((d.life - 0.05) / 0.06 - 1e-9);
    if (t < 0.05) { beam = 'Incinerate36_04'; dot = 'Incinerate31_02'; k = sy + 0.3; }
    else if (t < tailAt) { const n = Math.floor((t - 0.05) / 0.06 + 1e-9) % 2; beam = n ? 'Incinerate31_08' : 'Incinerate31_07'; dot = n ? 'Incinerate31_02' : 'Incinerate31_01'; }
    else {
      const u = t - tailAt, i = u < 0.06 ? 0 : u < 0.11 ? 1 : u < 0.15 ? 2 : 3;
      beam = `Incinerate31_${N2(9 + i)}`; dot = `Incinerate31_${N2(3 + i)}`;
    }
    setBeam(b.img, beam); b.img.setScale(PX, PX * k).clearTint().setAlpha(1);
    d.dot.setTexture(R(dot)).clearTint().setAlpha(1);
  }

  /**
   * ArcaneRayHU_Animation (ульта 38, ID 127; C_Battle_AllyArcaneRay.c:2697) + ArcaneRayHU_Attack (:3012).
   * 0–0.05 с: луч Incinerate36_05, кружок 47_00, scale.y = SizeY + 0.25. Дальше шаги Wait(0.06) пока жив луч: кадры (47_06, 47_00) → (07, 01) → (08, 02) по кругу,
   * CulVar ×= 0.965 (старт 0.0925), SizeY += CulVar — луч и коллайдер толстеют. Конец: (47_09, 47_03) коллайдер 1.0 на шаг, (10, 04) 0.5 на 0.05 с,
   * (11, 05) без коллайдера 0.05 с, (12, пусто) 0.05 с, выкл. Урон: каждые 0.3 с, пока жив, список попаданий сбрасывается — один враг бьётся раз в 0.3 с.
   */
  private visHU(b: OBullet) {
    const d = b.data, t = b.t, y0 = d.sy as number;
    const K = Math.ceil((d.life - 0.05) / HU_STEP - 1e-9), tailAt = 0.05 + K * HU_STEP;
    while (t >= 0.3 * (d.rh + 1) && 0.3 * (d.rh + 1) < d.life) { d.rh++; b.hits.clear(); }
    let beam: string, dot: string | null, y: number, col: number;
    const grow = (k: number) => { let c = 0.0925, s = y0; for (let j = 0; j < k; j++) { c *= 0.965; s += c; } return s; };
    if (t < 0.05) { beam = 'Incinerate36_05'; dot = 'Incinerate47_00'; y = y0 + 0.25; col = 1.5; }
    else if (t < tailAt) {
      const k = Math.floor((t - 0.05) / HU_STEP + 1e-9), m = k % 3;
      beam = `Incinerate47_${N2(6 + m)}`; dot = `Incinerate47_${N2(m)}`; y = grow(k + 1); col = 1.5;
    } else {
      const u = t - tailAt, i = u < HU_STEP ? 0 : u < HU_STEP + 0.05 ? 1 : u < HU_STEP + 0.1 ? 2 : 3;
      beam = `Incinerate47_${N2(9 + i)}`; dot = i < 3 ? `Incinerate47_${N2(3 + i)}` : null; y = grow(K); col = [1, 0.5, 0, 0][i];
    }
    setBeam(b.img, beam); b.img.setScale(PX, PX * y).clearTint().setAlpha(1);
    if (dot) d.dot.setTexture(R(dot)).clearTint().setAlpha(1).setVisible(true); else d.dot.setVisible(false);
    b.hw = (col * y / 2) * U;
  }

  /**
   * Вид главного луча 58 (BulletAttack 111, SpecialVar02 = 0; C_Battle_AllyArcaneRay.c:4991, 3652, 4060): луч SpriteList_Incinerate02[36] = Incinerate36_02,
   * кружок SpriteList_Incinerate03[31] = Incinerate31_03; цвет луча (1, 1, 1, 1) (ArcaneRayJ_Duration) — без тонировки и без затухания альфы.
   * Хвост (Animation, состояния 3–5): после RotZ += 1.2·Way луч 31_10 (SpriteList_Incinerate10[31]), +0.03 с — 31_11, +0.06 с — 31_12, +0.09 с — SetActive(false).
   * Подложка (Sprite_EffectGround_ArcaneRay): цвет (0, 0, 0, a): Duration — a = 0.05·i (i = 0..5, шаг 0.03 с); когда ApplyTimeON сброшен —
   * a = 0.25 − 0.04·k (k = 0..7, шаг 0.03 с), затем выключена.
   */
  private visJ(b: OBullet) {
    const d = b.data, t = b.t, Tj = 0.18 + (d.J58 as number) * TICK, tailAt = Tj + 0.33;
    const beam = t < tailAt ? 'Incinerate36_02' : t < tailAt + TICK ? 'Incinerate31_10' : t < tailAt + 2 * TICK ? 'Incinerate31_11' : 'Incinerate31_12';
    setBeam(b.img, beam);
    b.img.setScale(PX, PX * (d.sy as number)).clearTint().setAlpha(1);
    d.dot.setTexture(R('Incinerate31_03')).clearTint().setAlpha(1);
    let a: number;
    if (t < Tj) a = 0.05 * Math.min(5, Math.floor(t / TICK + 1e-6));
    else { const k = Math.floor((t - Tj) / TICK + 1e-6); a = k >= 8 ? 0 : Math.max(0, 0.25 - 0.04 * k); }
    this.gA = Math.max(this.gA, a);
  }

  /**
   * ArcaneRayE_Animation (комбо 4, ID 23; :1569, docs ray.md §12): цикл 0.58 с. Начало цикла — луч/кружок цвета (0.8, 0.9, 1), кадр k ∈ 1..4 (не равен прошлому:
   * 1 — 23_04/23_01, 2 — 23_05/23_02, 3 — 23_06/23_03, 4 — 23_07/23_01), 0.08 с; затем 10 шагов по 0.05 с цветом (0.35, 0.85, 1), альфа 2.7 − 0.3·i (до 1 → 0).
   * В конце цикла Transform_ObjBullet (корень луча, вместе с хитбоксом) получает случайный поворот 0..360° — луч каждый цикл в новую сторону.
   */
  private visE(b: OBullet) {
    const d = b.data, cyc = Math.floor(b.t / 0.58 + 1e-9), u = b.t - cyc * 0.58;
    if (cyc !== d.cyc4pic) {
      d.cyc4pic = cyc;
      let k = 1 + Math.floor(Math.random() * 4); while (k === d.k) k = 1 + Math.floor(Math.random() * 4);
      d.k = k;
    }
    b.img.setRotation(b.ang);
    const k = d.k as number;
    setBeam(b.img, `Incinerate23_${N2(3 + k)}`);
    d.dot.setTexture(R(`Incinerate23_${N2(k === 4 ? 1 : k)}`));
    b.img.setScale(PX, PX * (d.sy as number));
    let col: number, a: number;
    if (u < 0.08) { col = (204 << 16) | (230 << 8) | 255; a = 1; }
    else { const i = Math.min(9, Math.floor((u - 0.08) / 0.05 + 1e-9)); col = (89 << 16) | (217 << 8) | 255; a = Math.max(0, Math.min(1, 2.7 - 0.3 * i)); }
    b.img.setTint(col).setAlpha(a); d.dot.setTint(col).setAlpha(a);
  }
}

export const RAY = defFromData(SPELL_BY_ID[18], (def) => new Ray(def, SPELL_BY_ID[18]));
