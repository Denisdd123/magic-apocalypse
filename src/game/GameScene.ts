import { ultGuideReset } from '../ui/ultbook';
import { readSave, refundGold, resetSave, restoreRun, saveCtl, saveRun, takeRefund, type RunSave } from './AutoSave';
import { showGoldRefund, showRestore } from '../ui/autosave';
import { showAreaName, hideAreaName } from '../ui/areaName';
import Phaser from 'phaser';
import { DEPTH, VIEW_H, VIEW_W } from '../config';
import { makeTextures } from '../textures';
import { registerLazy, initLazy, ensureGroup, preloadSpell, releasePreloaded } from './lazyTex';
import { Ground, LOCATION_LOAD } from './Ground';
import { Stats } from './Stats';
import { Player, mageLoad } from './Player';
import { Enemies, EX24 } from './Enemies';
import { Orbs, ORBS_LOAD } from './Orbs';
import { Projectiles } from './Projectiles';
import { Effects } from './Effects';
import { SpellBook, SPELLS } from './SpellBook';
import { ART } from '../data/art';
import { ICON_ORIG } from '../data/icons_orig';
import { BOLT_LOAD } from './spells/v2/Bolt';
import { ENEMY_BULLET_LOAD } from './EnemyBullets';
import { MOB_LOAD } from './mobLook';
import { SPIRIT_LOAD } from './spells/v2/Spirit';
import { MCIRCLE_LOAD } from './spells/v2/Mcircle';
import { SHIELD_LOAD } from './spells/v2/Shield';
import { SATELLITE_LOAD } from './spells/v2/Satellite';
import { CLOAK_LOAD } from './spells/v2/Cloak';
import { INCINERATE_LOAD } from './spells/v2/Incinerate';
import { RAY_LOAD } from './spells/v2/Ray';
import { FLASH_LOAD } from './spells/v2/Flash';
import { EBOLT_LOAD } from './spells/v2/Ebolt';
import { ESHOCK_LOAD } from './spells/v2/Eshock';
import { THUNDER_LOAD } from './spells/v2/Thunder';
import { METEOR_LOAD } from './spells/v2/Meteor';
import { FROSTNOVA_LOAD } from './spells/v2/Frostnova';
import { BLIZZARD_LOAD } from './spells/v2/Blizzard';
import { LAVA_LOAD } from './spells/v2/Lava';
import { EZONE_LOAD } from './spells/v2/Ezone';
import { CYCLONE_LOAD } from './spells/v2/Cyclone';
import { TSUNAMI_LOAD } from './spells/v2/Tsunami';
import { ARMAGEDDON_LOAD } from './spells/v2/Armageddon';

/** картинки, без которых нельзя начинать бой */
const CRITICAL = /^v2\/(spell_fx|world|spell_icons|passives)\//;
import { W } from './World';
import { Hud, Joystick, clearModals, initUi, showAttrPick, showLevelUp, showMenu, showUltimate } from '../ui/ui';
import { COMBOS } from '../data/spells_data';
import { showClassSelect } from '../ui/classes';
import { showZoneFee, showZoneSelect, zoneAreaLevel } from '../ui/zoneSelect';
import { showDeath, showPause, showRevive } from '../ui/screens';
import { showChest, toast } from '../ui/chest';
import { ALL_SPELLS } from './spells/registry';
import { showEnhance, showShop, showZoneClear, type ShopItem } from '../ui/zone';
import { Zone } from './Zone';
import { applyClass } from './Classes';
import { runClass } from './classState';
import { ZONE_FEE, payZoneEntry, applyMetaStart, obeliskOffer, obeliskDecide } from './Meta';
import { ArtifactSet, LONGINUS_LOAD, artifactIdByNum } from './Artifacts';
import { Pickups, RUNES, PICKUPS_LOAD } from './Pickups';
import { Waves, getAreaLevel, setAreaLevel } from './Waves';
import type { ChestType } from './ArtifactDeck';
import { ORIG_U } from '../config';
import { startTestItem, testBar, testCrowd, testTick, TEST_SEC, type TestBar } from './TestMode';
import { setTestHook, showBestiary } from '../ui/bestiary';

const SPELL_LOADS: [string, string][][] = [BOLT_LOAD.map(([k, p]) => [k, `vfx/bolt/orig/${p.split('/').pop()}`] as [string, string]), SPIRIT_LOAD, MCIRCLE_LOAD, SHIELD_LOAD, SATELLITE_LOAD, CLOAK_LOAD, INCINERATE_LOAD, RAY_LOAD, FLASH_LOAD, EBOLT_LOAD,
  ESHOCK_LOAD, THUNDER_LOAD, METEOR_LOAD, FROSTNOVA_LOAD, BLIZZARD_LOAD, LAVA_LOAD, EZONE_LOAD, CYCLONE_LOAD, TSUNAMI_LOAD, ARMAGEDDON_LOAD];

/** id заклинаний в порядке SPELL_LOADS (для preloadSpell) */
const SPELL_LOAD_NAMES = ['bolt', 'spirit', 'mcircle', 'shield', 'satellite', 'cloak', 'incinerate', 'ray', 'flash', 'ebolt',
  'eshock', 'thunder', 'meteor', 'frostnova', 'blizzard', 'lava', 'ezone', 'cyclone', 'tsunami', 'armageddon'];

export class GameScene extends Phaser.Scene {
  private land!: Ground;
  /** красный пол босс-волны карты 2 (Ground.floorRush) */
  floorRush(on: boolean) { this.land.floorRush(on); }
  private hud: Hud | null = null;
  private joy: Joystick | null = null;
  private paused = true;
  private inModal = false;
  /** смерть уже записана в автосохранение (Game_ProgressNum = 1) */
  private deathSaved = false;
  private hudT = 0;
  private running = false;
  /** подобранные сундуки, ждущие окна */
  private chestQ: ChestType[] = [];
  /** Окна хода зоны, ждущие своей очереди (после выбора уровня/сундука) */
  private zoneQ: ('shop' | 'clear' | 'bond')[] = [];
  // пол по оригиналу не перекрашивается в зоне 1 (stageTint убран: красный пол — только зона 2)
  /** зум камеры без зачистки (fitCamera) */
  private baseZoom = 1;
  /** Режим проверки «30 с» (бестиарий): очередь ключей, текущий, остаток времени, полоска */
  private testQ: string[] = [];
  private testI = 0;
  private testT = 0;
  private tbar: TestBar | null = null;

  constructor() { super('game'); }

  preload() {
    // картинка ещё не догрузилась (lazyTex) → пусто, а не зелёный квадрат Phaser
    this.textures.remove('__MISSING'); this.textures.createCanvas('__MISSING', 32, 32);
    // картинки заклинаний — лениво (lazyTex.ts): всё сразу ~1080 МБ текстур, iPhone падал
    SPELL_LOADS.forEach((L, i) => registerLazy(L, SPELL_LOAD_NAMES[i]));
    // новая графика 2.0 (art-raw → public/v2, scripts/import_art.py): до меню — только нужное для боя
    for (const [k, p] of Object.entries(ART)) if (CRITICAL.test(p)) this.load.image(k, ICON_ORIG[k] ?? p);
    this.load.image('aura001', 'art/fx/aura001.webp'); // ореол Экскалибура (Aura001)
    // огненный шар «гладкий» (выбран Денисом 2026-11-26, docs/STYLE_GUIDE.md): 3 кадра Bullet6
    for (const i of [1, 2, 3]) this.load.image(`fb_ball_${i}`, `vfx/fireball/v3/smooth_0${i}.webp`);
    // кадры оригинала, уже гладкие (полный холст Unity): взрыв шара, пуля и взрыв Пандемониума
    const o = 'vfx/fireball/orig/', p2 = (i: number) => String(i).padStart(2, '0');
    for (let i = 1; i <= 9; i++) this.load.image(`Explosion6_${p2(i)}`, `${o}Explosion6_${p2(i)}.webp`);
    for (let i = 1; i <= 8; i++) this.load.image(`Explosion27_${p2(i)}`, `${o}Explosion27_${p2(i)}.webp`);
    for (let i = 1; i <= 3; i++) this.load.image(`Bullet27_${p2(i)}`, `${o}Bullet27_${p2(i)}.webp`);
    // Уравнение демона (слияние 6): пуля Bullet26 и взрыв Explosion26
    for (let i = 1; i <= 3; i++) this.load.image(`Bullet26_${p2(i)}`, `${o}Bullet26_${p2(i)}.webp`);
    for (let i = 1; i <= 11; i++) this.load.image(`Explosion26_${p2(i)}`, `${o}Explosion26_${p2(i)}.webp`);
    // ульта 6 «Немезис»: пуля Bullet121, дымок BulletSmoke2, взрыв Explosion121
    for (let i = 1; i <= 3; i++) this.load.image(`Bullet121_${p2(i)}`, `${o}Bullet121_${p2(i)}.webp`);
    for (let i = 1; i <= 3; i++) this.load.image(`BulletSmoke2_${p2(i)}`, `${o}BulletSmoke2_${p2(i)}.webp`);
    for (let i = 1; i <= 11; i++) this.load.image(`Explosion121_${p2(i)}`, `${o}Explosion121_${p2(i)}.webp`);
    // Ядовитый газ и Созвездие: взрывы 52 / 75–77 как есть, мелкие снаряды и дымки — сглаженные ×4 (_s)
    for (let i = 1; i <= 14; i++) this.load.image(`Explosion52_${p2(i)}`, `${o}Explosion52_${p2(i)}.webp`);
    for (const n of [75, 76, 77]) for (let i = 1; i <= 8; i++) this.load.image(`Explosion${n}_${p2(i)}`, `${o}Explosion${n}_${p2(i)}.webp`);
    for (const k of ['Bullet52_01', 'BulletSmoke52_01', 'BulletSmoke52_02', 'BulletSmoke52_03', 'Bullet75_01', 'Bullet75_02', 'Bullet75_03',
      'BulletSmoke75_01', 'BulletSmoke75_02', 'BulletSmoke75_03']) this.load.image(k + '_s', `${o}${k}_s.webp`);
    // Магическая пуля: кадры оригинала (vfx/bolt/orig, мелкие сглажены ×4 — _s)
    for (const [k, p] of ENEMY_BULLET_LOAD) this.load.image(k, p);   // пули врагов (Ж9): Bullet2Hit_01..06
    for (const [k, p] of LONGINUS_LOAD) this.load.image(k, p);
    for (const k of EX24) this.load.image(k, `vfx/class/${k}.webp`);   // Тёмный маг: взрыв 24 (DetonateDead)
    for (const [k, p] of mageLoad()) this.load.image(k, p);    // Маг = выбранный подопытный AUnit{N} + тень (art/mage)
    for (const [k, p] of ORBS_LOAD) this.load.image(k, p);    // Сферы маны и сердце (art/orbs)
    for (const [k, p] of PICKUPS_LOAD) this.load.image(k, p); // Сундуки, руны, Древо, указатели (art/pickups)
    for (const [k, p] of MOB_LOAD) this.load.image(k, p);     // Мобы, боссы, смерти (art/mobs)
    this.load.image('Explosion68', 'vfx/Explosion68.webp');
    this.load.image('Bullet11Hit', 'vfx/Bullet11Hit.webp');      // Коса жнеца (артефакт 98)      // Сфера тяжести (артефакт 72)
    for (const [k, p] of LOCATION_LOAD) this.load.image(k, p);
  }

  /** Остальное (артефакты, синергии, слияния, классы…) — фоном, пока игрок в меню/в бою */
  private loadRest() {
    for (const [k, p] of Object.entries(ART)) if (!CRITICAL.test(p) && !this.textures.exists(k)) this.load.image(k, ICON_ORIG[k] ?? p);
    this.load.start();
  }

  /** Game_BattleClassID: выбранный класс (1–24) */
  private classId = 1;
  /** Главное меню → выбор класса → забег */
  /** выбранная зона (Game_AreaID); тест-режим — всегда 1 */
  private zoneId = 1;
  /** Game_BattleLoopON: «Бесконечный режим» из лобби (Button_AreaStart_Loop) — победы нет, бой идёт дальше */
  private loopMode = false;
  private menu = (): void => { this.lobby(); this.checkSave(); };
  /** MainMenuInformation @0x1111b30: сейв жив → «Восстановление», маг погиб без экрана результата → «Возврат золота» */
  private checkSave() {
    const s = readSave();
    if (!s) { resetSave(); return; }
    if (!s.dead) { showRestore(() => this.resume(s), resetSave); return; }
    const g = refundGold(s);
    if (!g) { resetSave(); return; }
    showGoldRefund(g, () => { takeRefund(g); this.menu(); });
  }
  /** Button_AutoSave_IN: тот же забег с последнего сохранения (плата за зону уже внесена) */
  private resume(s: RunSave) {
    clearModals();
    this.zoneId = s.zone; this.loopMode = s.loop; this.classId = s.classId;
    setAreaLevel(s.areaLevel === 1 ? 1 : 0);
    this.land.prepare(s.zone);
    try { this.startRun(null, s); } catch (e) {
      // сейв не разобрался — золото не теряем
      console.error('Автосохранение не восстановилось', e);
      this.running = true; this.cleanupRun(); this.cameras.main.centerOn(0, 0);
      const g = refundGold(s);
      resetSave(); this.menu();
      if (g) showGoldRefund(g, () => { takeRefund(g); this.menu(); });
    }
  }
  private lobby = (): void => showMenu(() => showZoneSelect((z, loop) => {
    this.zoneId = z; this.loopMode = loop; this.land.prepare(z);
    setAreaLevel(z === 14 ? zoneAreaLevel() : 0); // Game_AreaLevel: кнопки Button_AreaLevel0/1 — только у зоны 14
    showClassSelect((id) => { this.classId = id; payZoneEntry(this.zoneId); this.startRun(); }, this.menu);
  }, this.menu));

  create() {
    initLazy(this);
    makeTextures(this);
    initUi(this.textures);
    this.land = new Ground(this);
    this.scale.on('resize', this.fitCamera, this);
    this.fitCamera();
    this.menu();
    this.loadRest();
    setTestHook((keys, i) => { if (this.running && !W.test && !window.confirm('Идёт забег — он закончится без награды. Начать проверку?')) return; this.testQ = keys; this.testI = i; this.runTest(); });
  }

  /**
   * Камера как в оригинале: фиксирована ВЫСОТА обзора (orthographicSize 7.25 → 14.5 ед. = VIEW_H),
   * ширина зависит от экрана (на iPhone 19.5:9 — 6.69 ед. = VIEW_W). На широких экранах (ПК, альбомная)
   * ширину ограничиваем 8.2 ед. (как у портретного 16:9), чтобы спавн за краем не был виден.
   */
  private fitCamera() {
    const cam = this.cameras.main, w = this.scale.width, h = this.scale.height;
    let zoom = h / VIEW_H;
    const maxW = VIEW_W * (8.2 / 6.69);
    if (w / zoom > maxW) zoom = w / maxW;
    this.baseZoom = zoom;
    cam.setZoom(zoom / ((100 + (W.waves?.camZoom ?? 0) + (W.waves?.camSet ? (W.stats?.artFx[34] ?? 0) : 0)) / 100));
  }

  private startRun(test: string | null = null, saved: RunSave | null = null) {
    this.cleanupRun();
    if (!test && !saved) resetSave();
    W.test = test;
    W.scene = this;
    W.time = 0; W.kills = 0; W.mana = 0; W.dmgBy = new Map();
    saveCtl.first = saved?.first ?? false; saveCtl.freeRevive = saved?.freeRevive ?? true; saveCtl.classId = this.classId;
    this.deathSaved = false;
    W.stats = new Stats();
    const areaTest = test?.startsWith('area:') ? test.split(':').map(Number) : null;   // «area:зона:уровень» — быстрый вход в 12–14 (бестиарий)
    W.waves = new Waves(areaTest ? areaTest[1] : test ? 1 : this.zoneId, areaTest ? areaTest[2] ?? 0 : getAreaLevel());
    W.waves.loopOn = !test && this.loopMode;
    W.fx = new Effects(this);
    W.orbs = new Orbs(this);
    W.projectiles = new Projectiles(this);
    W.enemies = new Enemies(this);
    W.player = new Player(this);
    W.artifacts = new ArtifactSet();
    W.book = new SpellBook();
    ultGuideReset();
    W.pickups = new Pickups(this);
    runClass.id = 0; runClass.mods = {};   // класс прошлого забега не должен протекать в «Проверку»
    if (!test && !saved) applyClass(this.classId); // класс: стартовые заклинания, мастерство (Start_Ability → AbilityStatApply 90000+класс)
    W.zone = new Zone();
    if (saved) restoreRun(saved);   // First_Fade_IN при Game_IsLoadAutoSave: класс, исследование и стартовые артефакты уже внутри сейва
    if (!test && !saved) applyMetaStart(); // подопытные (бонусы всех купленных + артефакт выбранного) и исследование — Start_Ability
    if (!test && !saved && W.waves.zone === 6) W.player.pendingLevels += 10; // «Начальный уровень +10»: C_Battle_Manager$$Start, case 6 — ApplyLevelUpNum += 10
    // Start_Ability @0x1201160 (V_Ability_Manager.c:4352–4430): зона 13/14 → в List_ArtifactObtain +95 «Пространственно-временной контур», зона 14 → ещё +152 «Ясновидение» (лобби: «<имя> +1»)
    if (!test && !saved && (W.waves.zone === 13 || W.waves.zone === 14)) {
      for (const num of W.waves.zone === 14 ? [95, 152] : [95]) { const id = artifactIdByNum(num); if (id) W.artifacts.add(id); }
    }
    // круг зачистки Obj_EnemyClearGround_Destroy: Box 7.2×12.8 ед. × масштаб шага (spawn.md §2 «Конец зачистки»)
    W.waves.onClearCircle = (s) => {
      W.enemies.clearCircle(3.6 * s * ORIG_U, 6.4 * s * ORIG_U);
      // Sprite_ClearGround_Destroy в сцене имеет α 0 (UI_WhiteGround, цвет (1,1,1,0)), код цвет не меняет — круг невидимый, только коллайдер; белое кольцо убрано (Ж5г)
    };
    this.zoneQ = []; this.land.newRun(W.waves.zone);
    if (saved) {
      this.land.prefetch(saved.land.type); this.land.setLand(saved.land.type, saved.land.rotate);
      if (W.waves.areas.hasMaps) this.land.setWeather(saved.land.weather);
    }
    W.waves.areas.onChanged = () => { if (!W.player.dead) saveRun(); };
    W.artifacts.onBond = () => { this.zoneQ.push('bond'); };
    W.waves.onClearEnd = () => { W.pickups.obelisk(); if (!W.player.dead) saveRun(); };   // Play_BossWaveEffect_End c:7842
    // зона 14: StartRest = 1 → CreateItem_StartItem: обелиск 9 у мага (C_Battle_Manager.c:28020); его подбор — первая смена карты (AreaChangeID = Area_SpecialVal02)
    if (W.waves.zone === 14 && !test && !saved) W.pickups.obelisk(9);
    // победа (Game_ClearON: 12:00 / 15:00 / 18:00 по зоне) → экран результата; в бесконечном режиме (Game_BattleLoopON) победы нет; обелиск ставит onClearEnd
    W.waves.onVictory = () => { this.zoneQ.push('clear'); };
    // текст при подборе проклятой руны убран (отзыв Дениса Ж5а; в оригинале текста нет — только Play_TransitionEffect)
    W.zone.onMerchant = () => { if (!this.zoneQ.includes('shop')) this.zoneQ.push('shop'); };
    this.chestQ = [];
    W.pickups.onChest = (t) => { this.chestQ.push(t); };
    // Синергия: в оригинале эффекта вокруг мага нет (X_Select_SynergyShow — только UI в окне выбора); кольцо Aura001 убрано (отзыв Дениса)
    // стартовые кристаллы вокруг мага и кристаллы на плитках поля — как в оригинале (Orbs.startField)
    W.orbs.startField();
    // ApplyObeliskON: забег стоит, пока обелиск не взят, — ставим его заново; Battle_ClearWaveON: зачистка с начала
    if (saved && W.waves.areaWait) W.pickups.obelisk((saved.obelisk || undefined) as 9 | 10 | 11 | undefined);
    else if (saved && saved.clearing > 0) W.waves.restoreClear(saved.clearing, saved.bosses);
    this.cameras.main.startFollow(W.player.follow, false, 1, 1);
    this.hud = new Hud(() => this.openPause());
    this.joy = new Joystick(document.getElementById('game')!);
    this.paused = false; this.inModal = false; this.running = true;
    if (!saved) showAreaName(W.waves.areas.mapKey);   // Play_AreaOpen_NameEffect после первого осветления (c:5163)
    if (import.meta.env.DEV) { (window as any).W = W; (window as any).SPELLS = SPELLS; } // для отладки
  }

  /** Полная очистка объектов прошлого забега (каждый забег — с нуля) */
  private cleanupRun() {
    if (!this.running) return;
    this.running = false;
    hideAreaName();
    W.book?.destroy();
    W.test = null;
    this.tbar?.destroy(); this.tbar = null;
    this.hud?.destroy(); this.hud = null;
    this.joy?.destroy(); this.joy = null;
    clearModals();
    this.cameras.main.stopFollow();
    this.children.list.slice().forEach((o) => { if (!this.land.owns(o)) o.destroy(); });
  }

  /** Пункт проверки: забег с нуля + выдать пункт + полоска «имя · N/M · сек» */
  private runTest() {
    const key = this.testQ[this.testI];
    if (!key) { this.exitTest(); return; }
    clearModals(); // меню/пауза под игрой не остаются
    this.startRun(key);
    const name = startTestItem(key);
    this.testT = TEST_SEC;
    this.tbar = testBar(name, `${this.testI + 1}/${this.testQ.length}`, {
      again: () => this.runTest(),
      next: () => { this.testI++; this.runTest(); },
      note: () => {
        if (this.inModal) return;
        this.inModal = true; this.paused = true; this.joy?.release();
        showBestiary(() => { this.inModal = false; this.paused = false; }, key);
      },
      exit: () => this.exitTest(),
      crowd: () => testCrowd(),
    });
    this.tbar.set(this.testT);
  }

  private exitTest() {
    this.testQ = [];
    this.cleanupRun(); this.cameras.main.centerOn(0, 0); this.menu();
    showBestiary();
  }

  private openPause() {
    if (this.inModal || !this.running) return;
    this.inModal = true; this.paused = true; this.joy?.release();
    showPause(() => { this.inModal = false; this.paused = false; }, () => this.die());
  }

  private openLevelUp() {
    const P = W.player;
    this.inModal = true; this.paused = true; this.joy?.release();
    // очередь V_Ability_Manager (levelup.md §6a): уровни → «Выбор заклинания» (эффект 103) → особые пассивки
    const random = P.pendingLevels <= 0 && P.pendingRandom > 0;
    const special = P.pendingLevels <= 0; // и «случайное», и особое: уровень при выборе не растёт
    if (!random && !special && W.book.ultReady()) { // Create_Ability: ур. 99 → экран ультимейта вместо карточек
      const list = W.book.ultPossible.map((j) => COMBOS.find((c) => c.id === j)!).filter(Boolean);
      showUltimate(list, (c) => { W.book.learnUlt(c.id); P.cardPicked(); this.afterChoice(); });
      return;
    }
    const scr = random ? W.book.buildRandomScreen() : special ? W.book.buildSpecialScreen() : W.book.buildScreen();
    if (random) P.pendingRandom--; else if (special) P.pendingSpecial--;
    if (!scr.choices.length) { this.afterChoice(true); return; }
    for (const c of scr.choices) preloadSpell(c.id); // пока игрок выбирает — картинки уже грузятся
    const present = () => showLevelUp(P.level >= P.levelMax ? `${P.level} +${P.levelAdd + 1}` : P.level, scr, (c) => {
      const done = () => { if (!special) P.cardPicked(); this.afterChoice(special); this.firstSave(); };   // IsLevelUpON = 1 только без флагов Special/Random (X_Select_Ability.c:1903)
      // Button_SelectAbility (type 1) ничего не применяет до Decision: 329, уровень и усиление — в Decision;
      // Button_MagicUpgrade_OUT @0x11301e4 лишь закрывает окно очарования — снова экран выбора, выбор не потрачен
      if (c.kind === 'enchant') { showEnhance((id) => { W.book.pick(c, special); W.book.enchant(id); done(); }, false, present); return; }
      const attr = W.book.pick(c, special);
      if (attr && attr.options.length) {
        showAttrPick(attr.spell, attr.options, (a) => { W.book.chooseAttr(attr.spell, a); done(); });
      } else done();
    }, () => { if (!random) W.book.refund(scr); this.afterChoice(special); },
    (combo) => { W.book.learnMerge(combo); P.cardPicked(); this.afterChoice(); this.firstSave(); });
    present();
  }

  /** X_Select_Ability.Button_SelectAbility c:2060: одно раннее сохранение (FirstSaveON) — после 10 с, ур. < 31, не зона 14 */
  private firstSave() {
    if (W.test || saveCtl.first || W.time < 10 || W.player.level >= 31 || W.waves.zone === 14 || W.player.hp <= 0) return;
    saveCtl.first = true; saveRun();
  }

  private afterChoice(special = false) {
    releasePreloaded((n) => W.book.spells.has(n)); // невзятые с карточек — из памяти
    if (!special) W.player.pendingLevels--;
    if (W.player.pendingLevels > 0 || W.player.pendingRandom > 0 || W.player.pendingSpecial > 0) this.openLevelUp();
    else { this.inModal = false; this.paused = false; }
  }

  private openZone() {
    const k = this.zoneQ.shift()!;
    const close = () => { this.inModal = false; this.paused = false; };
    if (k === 'bond') {
      this.inModal = true; this.paused = true; this.joy?.release();
      showEnhance((oid) => { W.artifacts.applyBond(ALL_SPELLS[oid - 1].id); close(); }, true); // как «Очарование» (MagicUpgradeEffect_Start(2))
    } else if (k === 'shop') {
      const items: ShopItem[] = W.artifacts.merchantGoods().map((g) => ({ ...g, sold: false }));
      if (!items.length) return;
      this.inModal = true; this.paused = true; this.joy?.release();
      showShop(items, (it) => { W.mana -= it.price; W.artifacts.add(it.a.id); }, () => { W.artifacts.merchantOut(); close(); });   // Button_Merchant_OUT
    } else {
      this.inModal = true; this.paused = true; this.joy?.release();
      document.body.classList.remove('fury');
      // Game_ClearON: в обычном режиме победа заканчивает бой (окна «продолжить?» у оригинала нет — бесконечный выбирают в лобби)
      showZoneClear(() => this.retry(), () => { this.cleanupRun(); this.cameras.main.centerOn(0, 0); this.menu(); });
    }
  }

  /** Create_Artifact: взять один из показанных, «Обновить» за ключ (один раз на сундук) или крестик — ничего */
  private openChest(type: ChestType) {
    const close = () => { this.inModal = false; this.paused = false; };
    if (type >= 9) W.waves.areas.onObelisk(type);   // Create_Artifact → Start_AreaChange → Play_AreaChange
    const open = (changed: boolean) => {
      const r = W.artifacts.openChest(type);
      const ob = type >= 9 ? obeliskOffer(type) : null;   // кнопка обмена обелиска (ObeliskChangeID < AreaChangeNum, один раз на обелиск)
      if (!r.items.length) { close(); return; }
      const keys = W.artifacts.deck.keys;
      this.inModal = true; this.paused = true; this.joy?.release();
      showChest(r.items, (a) => {
        close(); W.artifacts.add(a.id);
        if (type >= 9) W.pickups.activate('greed'); // Button_Artifact_Select: обелиск → Start_Rune_Obtain (притянуть весь опыт)
        if (type === 9) W.player.pendingLevels += 12;   // ArtifactType 9: ApplyLevelUpNum += 12 (levelup.md:479)
      }, {
        type, title: r.roulette ? 'Золотая рулетка' : undefined, onDiscard: close,
        ob: ob ? { ...ob, onYes: () => { obeliskDecide(type); open(true); } } : undefined, onQuit: () => this.die(), keys,
        onReroll: keys >= 1 && !changed && !r.legend && type !== 7 && type !== 11 ? () => { W.artifacts.deck.keys--; open(true); } : undefined,
      });
    };
    open(false);
  }

  /** Воскрешение (артефакты/синергии): полное здоровье и неуязвимость; экран НЕ очищается (Play_RevivalON: только Play_Arise + Unit_AriseDivine) */
  private tryRevive() {
    const s = W.stats, P = W.player;
    if (s.revives <= 0) return false;
    s.revives--;
    P.dead = false; P.hp = s.maxHp; P.endDeath();
    this.ariseDivine();
    this.ariseFlash();
    this.deathSaved = false; saveRun();   // Play_Arise (C_Battle_AllyUnit c:1585)
    return true;
  }

  /** Play_Arise (C_Battle_AllyUnit.c:1525): Img_Fade_White на весь экран, α 0.5 − 0.025·i, i 0..19 по 0.03 с (0.6 с), волны-кольца нет */
  /** Unit_AriseDivine (C_Battle_AllyUnit.c:43353): DivineTime += 4·(1 + эффект 46 %); эффекта 46 у нас нет → 4 с */
  private ariseDivine() { W.player.invulnT = Math.max(W.player.invulnT, 0) + 4; }
  private ariseFlash() { W.fx.screenFlash(0xffffff, 0.5, 0.025, 0, 19, 0.03); }

  /** Field_Revive: «Возродиться» → Unit_RevivalON (полное HP) + Play_Arise / Unit_AriseDivine, как у артефактного воскрешения */
  private offerRevive() {
    saveCtl.freeRevive = false;   // у оригинала — за рекламу, 1 раз, после 30 с; у нас бесплатно (решение Дениса)
    this.paused = true; this.inModal = true;
    this.joy?.release();
    showRevive(() => {
      const P = W.player;
      P.dead = false; P.hp = W.stats.maxHp; P.endDeath();
      this.ariseDivine();
      this.ariseFlash();
      this.deathSaved = false; saveRun();
      this.inModal = false; this.paused = false;
    }, () => this.die());
  }

  /** «Ещё раз»: у оригинала забег начинается из лобби, поэтому платные зоны (6, 14) спрашивают плату снова */
  private retry() {
    const z = this.zoneId;
    if (!ZONE_FEE[z]) { this.startRun(); return; }
    showZoneFee(z, () => { payZoneEntry(z); this.startRun(); }, () => { this.cleanupRun(); this.cameras.main.centerOn(0, 0); this.menu(); });
  }

  private die() {
    this.paused = true; this.inModal = true;
    this.joy?.release();
    showDeath(() => this.retry(), () => { this.cleanupRun(); this.cameras.main.centerOn(0, 0); this.menu(); });
  }

  update(_t: number, deltaMs: number) {
    const cam = this.cameras.main;
    const v = cam.worldView;
    // земля: клетки в кадре камеры (Ground.ts)
    this.land.update(v);

    if (!this.running) this.land.vignette(null);
    if (!this.running || this.paused) return;
    const dt = Math.min(deltaMs / 1000, 1 / 20);
    if (!W.zone.timeFrozen) W.time += dt;
    this.land.tick(dt);
    this.land.weather.update(dt, W.player.x, W.player.y);   // Play_Weather_AreaNN (Weather.ts)
    W.waves.areas.update(dt);                                // Play_AreaChange: чёрная плёнка, пол, погода, пересброс цен торговца
    W.waves.update(dt);
    // orthographicSize = база × (100 + VisionRatio + BossWave_VisionRatio) × 0.01 — ставят только Play_BossWave_Enforce / Play_BossWaveEffect_End
    // (C_Battle_Manager.c:7659, 8249): «Ясновидение» (эффект 34) отдаляет камеру с первой волны боссов
    { const vis = W.waves.camSet ? (W.stats.artFx[34] ?? 0) : 0, z = this.baseZoom / Math.max(0.01, (100 + vis + W.waves.camZoom) / 100);
      if (this.cameras.main.zoom !== z) this.cameras.main.setZoom(z); }
    W.zone.update(dt);

    // смерть: сначала анимация (мир не останавливается), потом воскрешение или экран результата
    if (W.player.dead) {
      // Play_Unit_Death без возрождений (c:32132): Game_ProgressNum = 1 — закрыл игру на экране смерти → «Возврат золота»
      if (!this.deathSaved && W.stats.revives <= 0) { this.deathSaved = true; saveRun(true); }
      const done = W.player.playDeath(dt);
      W.enemies.update(dt);
      W.projectiles.update(dt);
      W.fx.update(dt);
      if (!done) return;
      document.body.classList.remove('fury');
      if (this.tryRevive()) return;
      if (saveCtl.freeRevive && W.time >= 30) this.offerRevive(); else this.die();
      return;
    }

    const mv = this.joy!.vector;
    W.player.move(mv.x, mv.y, dt);
    W.player.update(dt);
    if (W.test) {
      // уровни растут без экранов выбора (артефакты «за уровень» работают)
      // кроме экрана ультимейта (тест ult:N)
      if (W.player.pendingLevels > 0 && !W.book.ultReady()) { W.player.level += W.player.pendingLevels; W.player.pendingLevels = 0; }
      W.player.pendingSpecial = 0;
      testTick(W.test, dt);
      this.testT -= dt;
      this.tbar?.set(this.testT);
      if (this.testT <= 0) { this.testI++; this.runTest(); return; }
    }
    W.enemies.updateSpawner(dt);
    W.enemies.update(dt);
    W.book.update(dt);
    W.projectiles.update(dt);
    W.orbs.update(dt);
    W.pickups.update(dt);
    W.artifacts.update(dt);
    W.fx.update(dt);
    this.land.vignette(W.player.x, W.player.y); // Vision01 ×6 на маге

    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      const P = W.player;
      const atMax = P.level >= P.levelMax, spent = atMax && P.levelAdd >= P.levelAddMax;
      const bar = !atMax ? (W.book.ultReady() ? 'ultimate' : 'normal') : spent ? 'special' : 'max'; // Img_ManaBar_Front
      this.hud!.set(spent ? 1 : P.xp / P.xpNeed, W.time, W.mana, bar); // предел «+N»: полоса полная (X_Select_Ability, fillAmount 1)
      // полоска Obj_MonsterClearBar во время зачистки (вид — партия 7); HP боссов и эпиков — полоски под ними
      this.hud!.boss(W.waves.clearFrac);
      this.hud!.merchant(W.zone.merchantFrac);
      // откаты утилитарных заклинаний (поля cdLeft/cdTotal/active выставляют сами заклинания)
      for (const k of ['shield', 'cloak', 'mcircle', 'armageddon']) {
        const sp = W.book.spells.get(k) as any;
        if (!sp || sp.off) { this.hud!.clearCd(k); continue; }   // слилось (донор слияния, напр. Армагеддон в 59) — значка нет
        const act = typeof sp.active === 'number' ? sp.active > 0 : !!sp.active && k !== 'shield';
        this.hud!.cd(k, 'spell_' + k, act ? 1 : (sp.cdLeft ?? 0) / Math.max(0.01, sp.cdTotal ?? 1));
      }
      // откаты артефактов-таймеров (просьба Дениса, отзыв №6): Часовой механизм, Ковчег Завета — рядом с откатами заклинаний
      for (const n of [85, 176]) {
        const c = W.artifacts.cdFrac(n);
        if (c) this.hud!.cd('art' + n, c.icon, c.frac); else this.hud!.clearCd('art' + n);
      }
      const bb = W.artifacts.bellBar();   // Колокол смерти: полоса 444 сфер
      if (bb) this.hud!.bell('art87', bb.frac); else this.hud!.clearCd('art87');
      // значки справа сверху (Display_StateBar); руны атаки и притяжения — там же, неуязвимость — слева (откат Divine)
      const states = W.artifacts.stateIcons();
      for (const r of Object.keys(RUNES) as (keyof typeof RUNES)[]) {
        const left = W.pickups.active.get(r), done = left === undefined ? 0 : 1 - left / (RUNES[r].dur * (1 + W.stats.runeDur));
        if (r === 'fury' || r === 'greed') { if (left !== undefined) states.push({ id: r, fill: done }); continue; }
        if (left !== undefined) this.hud!.cd('rune_' + r, 'rune', done, RUNES[r].tint);
        else this.hud!.clearCd('rune_' + r);
      }
      this.hud!.states(states);
    }

    if (W.player.dead) return;
    if ((W.player.pendingLevels > 0 || W.player.pendingRandom > 0 || W.player.pendingSpecial > 0) && !this.inModal) this.openLevelUp();
    // «Золотая рулетка»: очередь экранов (AbilityStatApply @0x1110628) сразу открывает окно артефакта
    else if (W.artifacts.deck.roulette && !this.inModal) this.openChest(5);
    else if (this.chestQ.length && !this.inModal) this.openChest(this.chestQ.shift()!);
    else if (this.zoneQ.length && !this.inModal) this.openZone();
  }
}
