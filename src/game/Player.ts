import Phaser from 'phaser';
import { DEPTH, LEVEL_MAX, ORIG_U, PLAYER, roundEven, unityWait } from '../config';
import { MANA_COST } from '../data/orig';
import { W } from './World';
import { meta } from './Meta';
import { boxDamage } from './spells/v2/_orig';

/** 1 px спрайта (PPU 100) в наших px: 1 ед. оригинала = ORIG_U */
const PX = ORIG_U / 100;
/** Скин мага = выбранный подопытный (Z_Database.Game_ApplyExperimentID 0x930; кадры бега берёт V_JoyStickController.FixedUpdate @0x1133a08):
 *  AUnit{N}Motion1..21. Отзыв Дениса 2026-12-20: «выбрал шамана — играю шаманом». Номер берётся при входе в забег. */
let MAGE_CLASS = 1;
const MAGE_DIR = 'art/mage/';
/** AUnit<N>Motion1..21 (sprite_unit, холст 128 px, гладкие ×4: №1 — smooth_mage.py, 2–25 — smooth_mage_all.py) + тень UnitAllyShadow01 */
const LVUP_FRAMES = Array.from({ length: 8 }, (_, i) => `lvup_ex71_${i + 1}`);
export function mageLoad(): [string, string][] {
  MAGE_CLASS = Math.max(1, Math.min(25, meta.sel | 0));
  return [
  ...Array.from({ length: 21 }, (_, i): [string, string] => [`mage_u${MAGE_CLASS}_${i + 1}`, `${MAGE_DIR}AUnit${MAGE_CLASS}Motion${i + 1}_x4.webp`]),
  ['mage_shadow', `${MAGE_DIR}UnitAllyShadow01.webp`],
  // «Пробуждение»: кадры Explosion71_01..08 (Explosion18_Animation берёт спрайты по Apply_ExplosionID = 71) + белая подложка
  ...LVUP_FRAMES.map((k, i): [string, string] => [k, `vfx/levelup/Explosion71_0${i + 1}.webp`]),
  ['lvup_white', 'vfx/cloak/orig/UI_WhiteGround.webp'],
  ['hit_ground', 'vfx/hit/HitEffectGround.webp'],
  ...[2, 4, 6, 8].map((n): [string, string] => [`mage_death_${n}`, `vfx/death/Explosion0_0${n}.webp`]),
  ];
}
/** Play_Unit_Death (C_Battle_AllyUnit): Motion_DeathA–D = Explosion0_02/04/06/08, до какой секунды держится кадр */
const DEATH = [[2, 0.08], [4, 0.16], [6, 0.24], [8, 0.27]];
/** Sprite_UnitAlly: локальный y +0.1 ед. (сцена C_BattleField); тень: y −0.27, масштаб 0.65, цвет (0,0,0,0.196) */
const SPRITE_DY = 0.1 * ORIG_U;
const SHADOW_DY = 0.27 * ORIG_U;
/** 1 px опорного Canvas 720×1280 в наших px (камера 14.5 ед. по высоте) */
const UIPX = (14.5 * ORIG_U) / 1280;
/** Obj_HpBar: pos (0, −38.2), 30×5 (ui.md §1); Back (.078,.078,.157); Front = (1 − f, f, 0) */
const HPBAR = { y: 38.2 * UIPX, w: 30 * UIPX, h: 5 * UIPX, back: 0x141428 };

export class Player {
  x = 0; y = 0; r = PLAYER.radius;
  /** Толчок от мобов, накопленный за кадр (Enemies.update); применяется в move() с ограничением */
  pushX = 0; pushY = 0;
  hp = PLAYER.hp;
  /** AllyUnitGlobal_Level; xp = ManaStock (мана копится, остаток переносится) */
  level = 1; xp = 0;
  /** экраны левел-апа в очереди (порог маны + ApplyLevelUpNum) */
  pendingLevels = 0;
  /** ApplySpecialMagicNum: очередь экранов особых пассивок («Единорог») */
  pendingSpecial = 0;
  /** ApplyRandomMagicNum (эффект 103: «Карты таро», «Магия ИИ»): экраны «Выбор заклинания» по одной карточке */
  pendingRandom = 0;
  hurtT = 0;
  invulnT = 0;            // неуязвимость (Фаза, руны)
  speedBuff = 0;
  /** Маскировка (IsGhostProgress): коллайдер тела в z 8 — мобы и снаряды проходят сквозь, маг α 0.3 */
  ghost = false;
  faceX = 0; faceY = -1;  // направление последнего движения
  /** Точка, за которой следит камера (без покачивания — иначе мир «дёргается») */
  follow = { x: 0, y: 0 };
  /** камера держится в точке (слияние 40: Play_GhostEffect_Com01 переводит Obj_MainCamera на Transform_ObjTeleportMid) */
  camAt: { x: number; y: number } | null = null;
  /** V_JoyStickController: MotionDelayNum, UnitMotionNumA (prev = поле 0x64), UnitMotionUpDown, UnitMotionProgress */
  private motDelay = 0; private motPrev = 0; private motUpDown = 1; private motProgress = 0;
  moving = false;
  dead = false;
  /** Фаза может перехватить удар: вернуть true, если урон отменён */
  onBeforeHurt: (() => boolean) | null = null;
  /** враг, чьё касание сейчас обрабатывает hurt() (null — урон не от касания) */
  hitBy: import('./Enemies').Enemy | null = null;
  /** удар идёт от пули врага (щит её поглощает: Unit_AttackShield) */
  bulletHit = false;

  img: Phaser.GameObjects.Image;
  /** Sprite_UnitBack (ребёнок Sprite_UnitAlly, scale 1.15×1.1, z+1 — за магом; в сцене alpha 0):
   *  V_JoyStickController.FixedUpdate кладёт ему тот же кадр и flipX, StartInformation_B — шейдер GUI/Text (плоская заливка)
   *  и цвет: слияние 26 (@0x11c38e8) — (0.7, 0.02, 0.1, 1), слияние 60 (@0x11c40d4, позже — перекрывает) — (1, 1, 1, 0.35) */
  private back: Phaser.GameObjects.Image | null = null;
  private hpBg: Phaser.GameObjects.Rectangle;
  private shadow: Phaser.GameObjects.Image;
  private animT = 0;
  /** время с начала анимации смерти; < 0 — не умирает */
  private deathT = -1;
  private hpBar: Phaser.GameObjects.Rectangle;

  constructor(scene: Phaser.Scene) {
    this.shadow = scene.add.image(0, 0, 'mage_shadow').setDepth(DEPTH.orb).setScale(0.65 * PX).setTint(0x000000).setAlpha(0.196);
    this.img = scene.add.image(0, 0, `mage_u${MAGE_CLASS}_1`).setDepth(DEPTH.player).setScale(PX / 4); // _x4: сглаженный край (research/tools/smooth_mage.py)
    this.hpBg = scene.add.rectangle(0, 0, HPBAR.w, HPBAR.h, HPBAR.back).setDepth(DEPTH.player);
    this.hpBar = scene.add.rectangle(0, 0, HPBAR.w, HPBAR.h, 0x00ff00).setDepth(DEPTH.player).setOrigin(0, 0.5);
  }

  /** ManaCost = Dictionary_AllStat[clamp(Level, 1, 100)]["마나 요구량"] */
  get levelMax() { return LEVEL_MAX + W.stats.levelMaxPlus; }
  /** AllyUnitGlobal_LevelAdd — уровни сверх максимума («+N») */
  levelAdd = 0;
  /** ApplyLevelAddMax = Ability[1]["기술 개수"] (= 50, ResetInformation @0x114c4f0) + эффект 43 (синергия 30 «Гений» +10) */
  get levelAddMax() { return 50 + Math.round(W.stats.artFx[43] ?? 0); }
  /** ManaCost (хвост AbilityStatApply @0x1110100): обычный уровень — AllStat[Level] без потолка 100 (при макс. уровне > 100,
   *  эффект 106, берутся строки 101+); сверх максимума — AllStat[100 + clamp(round(LevelAdd·0.5), 0, 10)] */
  get xpNeed() {
    if (this.level < this.levelMax) return MANA_COST[Math.max(1, Math.min(MANA_COST.length - 1, this.level))];
    const h = this.levelAdd * 0.5; let r = Math.round(h); if (h % 1 === 0.5 && r % 2) r--; // C# Math.Round — к чётному
    return MANA_COST[100 + Math.max(0, Math.min(10, r))];
  }

  /** кадр анимации смерти; true — доиграла, мага не видно (Sprite_Trans) */
  playDeath(dt: number) {
    if (this.deathT < 0) {
      this.deathT = 0;
      this.shadow.setVisible(false); this.hpBg.setVisible(false); this.hpBar.setVisible(false); this.back?.setVisible(false);
      // кадры 200 px, PPU 100, pivot (0.536, 0.51) — из Explosion0_02.asset
      this.img.setScale(PX).setOrigin(0.536, 0.49).setFlipX(false).setAlpha(1).clearTint();
    } else this.deathT += dt;
    const f = DEATH.find(([, end]) => this.deathT < end);
    this.img.setVisible(!!f);
    if (f) this.img.setTexture(`mage_death_${f[0]}`);
    return !f;
  }

  /** UnitApply_UnitSize: Transform_ObjUnit.localScale = (k, k, 1) — растут и спрайт, и коллайдер (visual.md §2). Эффект 32. */
  unitSize = 1;
  setUnitSize(k: number) {
    this.unitSize = Math.max(0.1, k);
    this.r = PLAYER.radius * this.unitSize;
    this.shadow.setScale(0.65 * PX * this.unitSize);
    if (this.deathT < 0) this.img.setScale(PX / 4 * this.unitSize);
  }

  /** Воскрешение: вернуть мага после анимации смерти */
  endDeath() {
    if (this.deathT < 0) return;
    this.deathT = -1; this.motPrev = 0;
    this.shadow.setVisible(true); this.hpBg.setVisible(true); this.hpBar.setVisible(true);
    this.img.setVisible(true).setScale(PX / 4 * this.unitSize).setOrigin(0.5, 0.5).setTexture(`mage_u${MAGE_CLASS}_1`);
  }

  move(dx: number, dy: number, dt: number) {
    // толчки толпы: мобы и маг одной массы (оригинал: Rigidbody mass 1), поэтому маг, влезая в толпу,
    // упирается и замедляется. Толчок за кадр не больше скорости мага — толпа не «выстреливает» им.
    // Призрак (110, эффект 42 PassON): StartInformation_B @0x11cd478 — Rigidbody mass 0 и заморозка позиции → толпа мага не толкает
    if (W.artifacts.hasNum(110)) this.pushX = this.pushY = 0;
    if (this.pushX || this.pushY) {
      const pl = Math.hypot(this.pushX, this.pushY), lim = W.stats.moveSpeed * 1.1 * dt;
      const k = pl > lim ? lim / pl : 1;
      this.x += this.pushX * k; this.y += this.pushY * k;
      this.pushX = this.pushY = 0;
    }
    const len = Math.hypot(dx, dy);
    this.moving = len > 0.05;
    if (this.moving) {
      const k = 1; // оригинал (V_JoyStickController): нормализованный вектор, градации силы стика нет
      const sp = W.stats.moveSpeed * (1 + this.speedBuff);
      this.x += (dx / len) * sp * k * dt;
      this.y += (dy / len) * sp * k * dt;
      this.faceX = dx / len; this.faceY = dy / len;
    }
    W.zone.arenaClamp(this, dt);
  }

  /**
   * ItemCellObtain (C_Battle_Manager.c:26630): Obj_TextEffect из пула, localPosition (0, 55) холста над магом, Start_TextEffect(«+» + N, цвет (1, 0.882, 0.333), шрифт 19).
   * Play_TextEffect (C_Battle_TextEffect.c:21): шаг i = 0…25 по 0.03 с: позиция += up·1.33, цвет += max(0, 0.3 − 0.04·i) (сначала светлее),
   * α = 2 − 0.08·i (полная до i ≈ 12, к i = 25 — ноль); после 26-го шага — в пул. Шрифт оригинала JejuHallasan — у нас общий шрифт игры (Kurale).
   * ДОПУЩЕНИЕ: префикс-строка не прочитана (символ, не буквы) — пишем «+»; холст Overlay → 1.33 считаем пикселями опорного холста 720×1280.
   */
  goldText(n: number) {
    if (!(n > 0)) return;
    const sc = this.img.scene, k = 4;
    const t = sc.add.text(0, 0, '+' + n, { fontFamily: 'Kurale, "Noto Sans Display", serif', fontSize: `${19 * k}px`, color: '#ffffff', stroke: '#2a1e05', strokeThickness: 2 * k })
      .setOrigin(0.5).setScale(UIPX / k).setDepth(DEPTH.player + 5);
    const st = { i: 0, acc: 0 };
    const place = () => {
      const c = Math.max(0, Math.min(1, 0.3 - 0.04 * st.i));
      t.setPosition(this.x, this.y - (55 + 1.33 * st.i) * UIPX)
        .setTint(Phaser.Display.Color.GetColor(255, Math.min(255, (0.882 + c) * 255) | 0, Math.min(255, (0.333 + c) * 255) | 0))
        .setAlpha(Math.max(0, Math.min(1, 2 - 0.08 * st.i)));
    };
    place();
    const ev = (_t: number, dms: number) => {
      st.acc += dms / 1000;
      while (st.acc >= 0.03) { st.acc -= 0.03; st.i++; }
      if (st.i > 25 || !t.active) { sc.events.off('update', ev); t.destroy(); return; }
      place();
    };
    sc.events.on('update', ev);
  }

  update(dt: number) {
    this.updateLevelUpFx(dt);
    if (this.hurtT > 0) this.hurtT -= dt;
    if (this.invulnT > 0) this.invulnT -= dt;
    const s = W.stats;
    if (s.regen > 0) {
      const r = s.maxHp * s.regen * dt, A = W.artifacts;
      // Play_Regen (тик 1 с) @0x117d444: HP = min(HP + реген, макс); Хилинг-Фактор (41) + Жизненный щит (106):
      // доп. здоровье += Synergy41_Var (= ApplyHpRegenNum) + HP − макс. У нас то же, размазано по кадрам: R — реген за секунду.
      // Слагаемые HP «зелье» и «щит» (ApplyHpPotionRegenPlus, ApplyShieldHpRegenPlus) в оригинале всегда 0: первое никто не пишет,
      // второе берётся из эффекта 237, которого нет ни в одной таблице
      if (A.synNum(41) && A.hasNum(106)) { const R = Math.round(s.maxHp * s.regen), over = R + Math.min(s.maxHp, this.hp + R) - s.maxHp; if (over > 0) A.extraHp = Math.min(s.maxHp, A.extraHp + over * dt); }
      this.heal(r);
    } else if (s.regen < 0) {
      // Play_Regen (C_Battle_AllyUnit.c:20213): HP + ApplyHpRegenNum без проверки знака, clamp 0…макс, тик 1 с; 0 → смерть.
      // ApplyHpRegenNum = Math.Round(макс. HP × %) — к чётному: при 200 HP и −0.25 % это 0, с ~201 HP уже −1/с
      if ((this.regenT += dt) >= 1) {
        this.regenT -= 1;
        const v = +(-s.maxHp * s.regen).toFixed(4), f = Math.floor(v), n = v - f === 0.5 ? f + (f % 2) : Math.round(v);
        this.hp -= n;
        if (this.hp <= 0) this.fatal();
      }
    }
    // V_JoyStickController.FixedUpdate: направление по MoveVector (y вверх, наш y вниз) -> UnitMotionNumA.
    // Сверено по asm @0x11337a0…0x1133ae0: пороги 0.95 / 0.25 / −0.25 / −0.95; вбок ceil(x) == 1 → вправо, floor(x) == −1 → влево, то есть просто знак x
    const mx = this.moving ? this.faceX : 0, my = this.moving ? -this.faceY : 0;
    let numA: number, flip = false;
    if (my > 0.95) { numA = 10; this.motUpDown = 4; }
    else if (my > 0.25) { numA = 13; this.motUpDown = 4; flip = mx <= 0; }
    else if (my < -0.95) { numA = 7; this.motUpDown = 1; }
    else if (my < -0.25) { numA = 16; this.motUpDown = 1; flip = mx <= 0; }
    else if (mx > 0) { numA = 19; this.motUpDown = 1; }
    else if (mx < 0) { numA = 19; this.motUpDown = 1; flip = true; }
    else numA = this.motUpDown; // стоит: 1 (лицом вниз) или 4 (вверх)
    this.motDelay += dt;
    if (this.motDelay >= 0.1 || this.motPrev !== numA) {
      this.motDelay = 0;
      if (this.motPrev === numA && this.motProgress < 2) this.motProgress++;
      else { this.motPrev = numA; this.motProgress = 0; }
      this.img.setTexture(`mage_u${MAGE_CLASS}_${numA + this.motProgress}`);
    }
    this.img.setFlipX(flip);
    this.animT += dt * 10;
    this.img.setPosition(this.x, this.y - SPRITE_DY);
    this.shadow.setPosition(this.x, this.y + SHADOW_DY);
    this.updateBack();
    this.follow.x = this.camAt?.x ?? this.x; this.follow.y = this.camAt?.y ?? this.y;
    // руна неуязвимости: маг становится белым (как в оригинале); иначе мигание при неуязвимости
    const white = W.pickups?.active.has('invuln');
    this.img.setAlpha(this.ghost ? 0.3 : this.invulnT > 0 && !white ? 0.45 + 0.25 * Math.sin(this.animT * 8) : 1);
    if (this.hurtT > 0) this.img.setTintFill(0xffffff); // удар — белая вспышка, как в оригинале
    else if (white) this.img.setTintFill(0xffffff);
    else this.img.clearTint();
    const f = Math.max(0, Math.min(1, this.hp / s.maxHp));
    this.hpBg.setPosition(this.x, this.y + HPBAR.y);
    this.hpBar.setPosition(this.x - HPBAR.w / 2, this.y + HPBAR.y).setSize(HPBAR.w * f, HPBAR.h)
      .setFillStyle((Math.round((1 - f) * 255) << 16) | (Math.round(f * 255) << 8));
  }

  private updateBack() {
    const g = W.book?.globalCombos, c60 = !!g?.has(60);
    if (!c60 && !g?.has(26)) { this.back?.setVisible(false); return; }
    const im = this.img;
    this.back ??= im.scene.add.image(0, 0, im.texture.key).setDepth(DEPTH.player - 0.01);
    this.back.setTexture(im.texture.key).setVisible(true).setPosition(im.x, im.y).setFlipX(im.flipX)
      .setScale(im.scaleX * 1.15, im.scaleY * 1.1).setTintFill(c60 ? 0xffffff : 0xb3051a).setAlpha(c60 ? 0.35 : 1);
  }

  /** raw — урон мимо брони (Unit_Damage, тип 3: край арены) */
  hurt(amount: number, raw = false) {
    // общей неуязвимости после удара в оригинале нет (C_Battle_AllyUnit.Unit_Damage): откат 0.15 с — у каждого моба свой
    if (this.dead || this.ghost || this.invulnT > 0) return;
    if (this.onBeforeHurt && this.onBeforeHurt()) return;
    if (Math.floor(Math.random() * 101) < Math.round(W.stats.evasion * 100)) { W.pickups.evadeText(); return; }   // Random(0, 101) < шанс → надпись «Уклонение»
    // Unit_Damage (C_Battle_AllyUnit.c:42639): Math.Round, не меньше 3
    let d = Math.max(3, roundEven(raw ? amount : amount * (1 - W.stats.dmgTaken)));
    const A = W.artifacts;
    // артефакты: Силовое поле, Барьер, доп. здоровье Жизненного щита
    if (A.hurtFx) { d = A.onHurt(d); if (d <= 0) return; }
    this.hp -= d;
    if (this.hp <= 0) this.fatal();
    this.hurtT = 0.08; // белая вспышка мага: C_Battle_AllyUnit.Unit_HitEffect — шейдер GUI/Text на 0.08 с
    this.hitGroundT = 0; // + Unit_HitEffectGround: красная заливка экрана (новый удар перезапускает)
  }

  /** HP кончилось (Unit_StatBar → Unit_Death): удар или отрицательный реген */
  private fatal() {
    this.hp = 0;
    const A = W.artifacts;
    if (A.hurtFx && A.saveFromDeath()) return; // Гомункул
    if (W.test) { this.hp = W.stats.maxHp; return; } // режим проверки: урон идёт (щиты, барьеры), но смерти нет
    this.dead = true;
  }
  private regenT = 0;

  heal(v: number) { this.hp = Math.min(W.stats.maxHp, this.hp + v); }

  /**
   * V_Ability_Manager.ManaGain: мана копится; при ManaStock ≥ ManaCost — минус стоимость (остаток переносится),
   * лечение LevelHpNum % (эффект 60), экран левел-апа. Один вызов — не больше одного экрана; уровень растёт при выборе карточки.
   */
  manaGain(v: number) {
    if (this.dead || (this.level >= this.levelMax && this.levelAdd >= this.levelAddMax)) return;
    this.xp += v;
    if (this.xp >= this.xpNeed && this.pendingLevels === 0) {
      this.xp -= this.xpNeed;
      const lh = W.stats.artFx[60] ?? 0;
      if (lh) this.heal(Math.round(W.stats.maxHp * lh * 0.01));
      this.pendingLevels = 1;
    }
  }

  /** Выбрана карточка (заклинание, свойство, слияние, ульта, очарование; не «Вернуть ману»): IsLevelUpON = 1 →
   *  StartInformation_B «Пробуждение», если ApplyLevelUpNum ≤ 1 (@0x11e0828; счётчик читается до уменьшения очереди,
   *  а pendingLevels у нас = он + текущий экран). Звать после применения карточки (уровень уже вырос), до pendingLevels--. */
  cardPicked() { if (this.pendingLevels <= 2) this.levelUpExplosion(); }

  /**
   * Исследование «Пробуждение» (эффект 86 = AllyUnitVar_LvUpExplosionRatio): взрыв 71 вокруг мага при левел-апе.
   * StartInformation_B @0x11c5c0c: урон = (100 + R·Level)·0.01·10000 (0x635e2c), размер = (100 + R·0.15·Level)·0.01 (поля +0xb18/+0xb1c);
   * вызов Bullet_Create(…, 0x47, …) @0x11e086c: множитель на стеке [sp+0x10] = 1.0 (@0x11e0864) → урон ×1; только если ApplyLevelUpNum ≤ 1 (@0x11e0828).
   * ExplosionAttack case 0x47 (C_Battle_AllyExplosion.c:25992): BaseExplosionScale 1.8, BoxCollider 3.2×3.2 → квадрат 5.76 ед. × размер;
   * Explosion18_Animation (спрайты Explosion71_01..08, 8 × 0.06 с, коллайдер включён кадры 1–7, каждый враг — раз)
   * + LevelUpExplosion_Animation: белая подложка на весь экран, альфа 0.25 − 0.025·i, 11 шагов по 0.03 с (DAT_00736208 = −0.025).
   */
  private lvBooms: { x: number; y: number; t: number; half: number; dmg: number; hits: Set<number> }[] = [];
  /**
   * Unit_HitEffectGround (C_Battle_AllyUnit.c:33862): UI-картинка Img_HitEffectGround (спрайт HitEffectGround 720×1280 —
   * красная (255,0,0,α 124) с царапинами) на Canvas (720×1280, Expand), цвет (1,1,1,α): α 0, 0.1…0.5, затем 0.5…0 — шаги по 0.03 с.
   */
  private hitGround: Phaser.GameObjects.Image | null = null;
  private hitGroundT = -1;
  private updHitGround(dt: number) {
    if (this.hitGroundT < 0) return;
    this.hitGroundT += dt;
    const i = Math.floor(this.hitGroundT / unityWait(0.03));
    if (i > 11) { this.hitGroundT = -1; this.hitGround?.setVisible(false); return; }
    if (!this.hitGround) this.hitGround = W.scene.add.image(0, 0, 'hit_ground').setDepth(DEPTH.top + 1);
    // в оригинале (Canvas Expand) на вытянутом экране сверху/снизу полосы без красного — Денис решил залить весь экран (Тип Б, 2026-12-22)
    const v = W.scene.cameras.main.worldView, k = Math.max(v.width / 720, v.height / 1280);
    this.hitGround.setVisible(true).setPosition(v.centerX, v.centerY).setDisplaySize(720 * k, 1280 * k).setAlpha(i < 6 ? 0.1 * i : 0.1 * (11 - i));
  }

  private lvFlash: Phaser.GameObjects.Image | null = null;
  private lvFlashT = -1;

  private levelUpExplosion() {
    const R = W.stats.artFx[86] ?? 0;
    if (!(R > 0)) return;
    const dmg = (100 + R * this.level) * 0.01 * 10000;
    const area = (100 + R * 0.15 * this.level) * 0.01;
    this.lvBooms.push({ x: this.x, y: this.y, t: 0, half: 3.2 * 1.8 * area * ORIG_U / 2, dmg, hits: new Set() });
    const sc = 1.8 * area * PX;
    W.fx.anim(this.x, this.y, LVUP_FRAMES, 0.06, 0.06, sc, sc);
    this.lvFlashT = 0;
  }

  private updateLevelUpFx(dt: number) {
    for (let i = this.lvBooms.length - 1; i >= 0; i--) {
      const b = this.lvBooms[i];
      b.t += dt;
      if (b.t < 7 * 0.06) boxDamage(b.x, b.y, 0, b.half, b.half, b.dmg, 'Пробуждение', b.hits);
      else { this.lvBooms[i] = this.lvBooms[this.lvBooms.length - 1]; this.lvBooms.pop(); }
    }
    this.updHitGround(dt);
    if (this.lvFlashT < 0) { this.lvFlash?.setVisible(false); return; }
    this.lvFlashT += dt;
    const i = Math.floor(this.lvFlashT / unityWait(0.03));
    if (i > 10) { this.lvFlashT = -1; this.lvFlash?.setVisible(false); return; }
    if (!this.lvFlash) this.lvFlash = W.scene.add.image(0, 0, 'lvup_white').setOrigin(0).setDepth(DEPTH.zone);
    const v = W.scene.cameras.main.worldView;
    this.lvFlash.setVisible(true).setPosition(v.x, v.y).setDisplaySize(v.width, v.height).setAlpha(0.25 - 0.025 * i);
  }

  /** Мана за убийство (Play_Unit_Death @0x10c6210): 마나량 моба × (1 + получение маны) × (1 + EnemyManaObtainRatio %, эффект 44 —
   *  «Экзорцизм» 172), потолок ManaObtainLimit = 0.0035 × ManaCost (0x6366b0). Time_EnemyManaObtainRatio всегда 0 (пишет только автосейв). */
  killMana(m: number) {
    const v = m * (1 + W.stats.xpGain + W.stats.ghostMana) * (1 + (W.stats.artFx[44] ?? 0) / 100);
    this.manaGain(Math.max(0, Math.min(v, 0.0035 * this.xpNeed)));
  }

  /** Множитель маны со сфер (Obtain_Item @0x10ccd30, Play_Obtain_WorldTreeOrb): (1 + получение маны) × (1 + ManaBallObtainRatio %, эффект 45).
   *  ApplyPeaceManaBallRatio = 0: эффект 124 (Start_Peace) нет ни у одного свойства в таблице. */
  orbManaMul() { return (1 + W.stats.xpGain) * (1 + (W.stats.artFx[45] ?? 0) / 100); }
}
