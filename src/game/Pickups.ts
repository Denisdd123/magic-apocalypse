import Phaser from 'phaser';
import { DEPTH, ORIG_U } from '../config';
import { CHEST_DROP } from '../data/orig';
import { W } from './World';
import type { ChestType } from './ArtifactDeck';

/**
 * Предметы забега 3.0 — по коду оригинала (spawn.md §3, §4, §7):
 * руны 31–34 (`Start_Rune_Attack` / `Unit_Rune_DefenceDivine` / `Start_Rune_Obtain` / `Start_Rune_Clear`),
 * проклятая руна — предмет 18 (`Play_Create_UnitEnemy_Transition`), сундуки (`CreateItem_Character(5 | −5 | −6)`,
 * счётчик убийств `상자 드랍 처치수`), плод Мирового Древа (17, дроп боссов 42–45).
 * Своего таймера у рун 31–34 нет: только поле, дроп элиток, артефакты.
 */

const U = ORIG_U;
/** Вид камеры ЭТОГО кадра: cam.worldView обновляется в preRender (после update), поэтому указатели «отставали» на кадр;
 * камера идёт за player.follow с lerp 1 — считаем вид по нему (C_Battle_*PosCamera.LateUpdate читает камеру уже после движения) */
export function camViewNow(scene: Phaser.Scene): Phaser.Geom.Rectangle {
  const cam = scene.cameras.main, w = cam.width / cam.zoom, h = cam.height / cam.zoom, f = W.player.follow;
  return new Phaser.Geom.Rectangle(f.x - w / 2, f.y - h / 2, w, h);
}

/** Obj_Item / Transform_ObjItem localScale 0.8 (C_BattleField.unity, TreasureBox.Play_CreateItem_EffectA), PPU 100: полный холст × 0.8 × ORIG_U/100 */
const PXI = ORIG_U / 100 * 0.8;

/** Кадры оригинала sprite_ui: Item5/6/7 (сундуки) + ItemEffect5/6/7 (белый силуэт), Item17/18/31–34, ItemArrow, ItemPos5/6/7/18 */
export const PICKUPS_LOAD: [string, string][] = [
  ...[5, 6, 7].flatMap((n): [string, string][] => [['pkChest' + n, `art/pickups/Item${n}.webp`], ['pkFx' + n, `art/pickups/ItemEffect${n}.webp`], ['pkPos' + n, `art/pickups/ItemPos${n}_s.webp`]]),
  ...[31, 32, 33, 34].map((n): [string, string] => ['pkRune' + n, `art/pickups/Item${n}.webp`]),
  ['pkTree', 'art/pickups/Item17.webp'], ['pkCurse', 'art/pickups/Item18.webp'], ['pkPos18', 'art/pickups/ItemPos18_s.webp'],
  // указатель — те же спрайты ×4 со сглаженным краем (Д9: в оригинале альфа 0/255 и растяжение ×2 давали рваные края)
  ['pkArrow', 'art/pickups/ItemArrow_s.webp'],
  // череп указателя босса/эпика (Obj_UnitEnemyPos/Sprite_Portrait = ReviveCancel_Image, 90 px → 151)
  ['pkSkull', 'art/pickups/ReviveCancel_Image_s.webp'],
  // полоска HP босса/эпика: форма AreaProgressBarD (рваные края), белая — цвет даёт заливка
  ['pkHpBar', 'art/pickups/AreaProgressBarD.webp'],
  // обелиски 10 / 11 (после волны-зачистки)
  ...[9, 10, 11].flatMap((n): [string, string][] => [['pkChest' + n, `art/pickups/Item${n}.webp`], ['pkFx' + n, `art/pickups/ItemEffect${n === 9 ? 10 : n}.webp`]]),   // ItemEffect9 в оригинале нет — как у 10
];
/** Цвет стрелки-указателя: предмет / сундук (Obj_ItemPos) */
const ARROW_ITEM = 0xfffae1;
/** Play_CreateItem_EffectA сундука: белый силуэт, альфа 1 − 0.05·i, шаг 0.035 с, 21 шаг */
const FX_STEP = 0.035, FX_N = 21;
/** Play_ItemDuration: время жизни рун и плода Древа (Type_ObjItem 2/3 → ItemDuration 90 с, Start_ItemType) */
const ITEM_LIFE = 90;
/** Проклятая руна: C_Battle_Item.Start_Transition — ItemDuration 40 с, отсчёт после появления (21 × 0.04 с) */
const CURSE_LIFE = 40 + 21 * 0.04;
const R = (a: number, b: number) => a + Math.random() * (b - a);

/** 31 атака, 32 неуязвимость, 33 притяжение, 34 очищение */
export type RuneType = 'fury' | 'invuln' | 'greed' | 'cleanse';

/** Длительности — StartInformation_B: (9, 9, 3) × (RuneTimeRatio + 100)%; тексты — Dictionary_Name «전투 기록» 21/22/23 */
export const RUNES: Record<RuneType, { id: number; name: string; tint: number; dur: number; text: string }> = {
  fury:    { id: 31, name: 'Руна атаки',         tint: 0xff4a4a, dur: 9, text: 'Усиление атаки, ускорение движения' },
  invuln:  { id: 32, name: 'Руна неуязвимости',  tint: 0xffffff, dur: 9, text: 'Продолжительная неуязвимость' },
  greed:   { id: 33, name: 'Руна притяжения',    tint: 0xffd84a, dur: 3, text: 'Притяжение предметов' },
  cleanse: { id: 34, name: 'Руна очищения',      tint: 0x8fd8ff, dur: 0, text: 'Очищение' },
};
export const RUNE_BY_ID: Record<number, RuneType> = { 31: 'fury', 32: 'invuln', 33: 'greed', 34: 'cleanse' };

interface Item {
  kind: 'chest' | 'rune' | 'curse' | 'tree';
  rune?: RuneType;
  chest?: ChestType;
  x: number; y: number; t: number;
  /** был ли на экране в прошлом кадре (OnBecameVisible) */
  seen?: boolean;
  /** предмет слота поля (CreateItem_Field) — исчезает вместе с плиткой */
  tile?: { x: number; y: number };
  img: Phaser.GameObjects.Image;
  arrow?: Phaser.GameObjects.Image;
  /** портрет в круге указателя (ItemPos<N>) */
  port?: Phaser.GameObjects.Image;
  /** белый силуэт сундука (ItemEffect) — вспышка при появлении */
  fx?: Phaser.GameObjects.Image;
  /** Play_ItemDuration: белый силуэт (ItemFlash, FlashColor = белый) поверх предмета; next — следующая проверка / конец паузы */
  dur?: { fl: Phaser.GameObjects.Image; next: number; d: number; t0: number };
}

/** Проклятая руна: (EnemyLevelNum ≥, всего, из них UP) — пары 0x636558 … 0x636fc0 */
const TRANSITION: [from: number, n: number, up: number][] = [[0, 15, 0], [270, 25, 0], [362, 40, 3], [542, 50, 4], [1802, 60, 5]];
/** Руна очищения: Obj_EnemyCrossGround_Destroy — Box 7.2×12.8 × масштаб (6, 5) = 43.2×64 ед., активен 1.25 с */
const CROSS = { hw: 3.6 * 6 * U, hh: 6.4 * 5 * U, t: 1.25 };

const EVADE = 'Уклонение';

export class Pickups {
  items: Item[] = [];
  /** действующие руны: оставшееся время */
  active = new Map<RuneType, number>();
  /** Transition_EnemyMax / Transition_EnemyNum (C_Battle_Manager) */
  transMax = 0;
  transNum = 0;
  /** ArtifactDropNum и ApplyChestDropCostNum (Play_Unit_Death @0x10c5b48) */
  private chestNum = 0;
  private chestNeed = 0;
  /** руна очищения: сколько ещё активно поле */
  private crossT = 0;
  /** Sprite_EffectGround_Rune (UI_WhiteGround 720×1280 при PPU 100, масштаб 2 → 14.4×25.6 ед., на маге, слой земли):
   *  Play_Rune_Attack — цвет (1, 0.3, 0.5, 0.15), Play_Rune_Obtain — (1, 0.9, 0.3, 0.15); гаснет, когда не идёт ни одна */
  private runeGround?: Phaser.GameObjects.Rectangle;
  private setRuneGround(color: number) {
    this.runeGround ??= this.scene.add.rectangle(0, 0, 14.4 * ORIG_U, 25.6 * ORIG_U, color, 1).setAlpha(0).setDepth(DEPTH.ground + 1.5);
    // Тип Б: плавный вход (0.15 с) до прежнего пика 0.15; выход — в end()
    const g = this.runeGround;
    this.scene.tweens.killTweensOf(g);
    if (!g.visible) g.setAlpha(0);
    g.setFillStyle(color, 1).setVisible(true);
    this.scene.tweens.add({ targets: g, alpha: 0.15, duration: 150, ease: 'Sine.easeOut' });
  }
  /** плод Мирового Древа: осталось порций маны (25 × 0.03 с) */
  private treeN = 0; private treeT = 0;
  onChest: ((type: ChestType) => void) | null = null;
  onRune: ((r: RuneType) => void) | null = null;
  onCurse: ((n: number, up: number) => void) | null = null;

  /** готовые тексты рун (создание Text крупным шрифтом с обводкой давало рывок на iPhone при подборе) */
  private popPool = new Map<string, Phaser.GameObjects.Text[]>();
  constructor(private scene: Phaser.Scene) {
    // прогреть заранее: текстура каждой строки рисуется при старте, а не в момент подбора
    for (const r of Object.values(RUNES)) if (r.text) this.popRelease(this.popMake(r.text));
    this.popRelease(this.popMake(EVADE));
  }
  private popMake(str: string) {
    const k = 4, UIPX = (14.5 * ORIG_U) / 1280;
    // «Уклонение»: обводки в оригинале нет (Text_TextEffect — просто Text); кегль там 21, у нас 17 (Денис 2026-12-22: «слишком большая»)
    const evade = str === EVADE;
    return this.scene.add.text(0, 0, str, { fontFamily: 'Kurale, "Noto Sans Display", serif', fontSize: `${(evade ? 17 : 19) * k}px`, color: '#ffffff', ...(evade ? {} : { stroke: '#2a1e05', strokeThickness: 2 * k }) })
      .setOrigin(0.5).setScale(UIPX / k).setDepth(DEPTH.player + 5);
  }
  private popRelease(t: Phaser.GameObjects.Text) {
    t.setVisible(false);
    const a = this.popPool.get(t.text) ?? []; a.push(t); this.popPool.set(t.text, a);
  }

  private around(minR: number, maxR: number) {
    const a = Math.random() * Math.PI * 2, d = R(minR, maxR);
    return { x: W.player.x + Math.cos(a) * d, y: W.player.y + Math.sin(a) * d };
  }

  /** Obj_ItemPos: масштаб 1.25, круг со стрелкой ItemArrow ×1.5, портрет ×0.78 */
  private arrow(tint: number, portrait?: string): Pick<Item, 'arrow' | 'port'> {
    const k = ORIG_U / 100 * 1.25 * 100; // исходник 100 px; _s: стрелка 320, портрет 168 (research/tools/smooth_pointers.py)
    const arrow = this.scene.add.image(0, 0, 'pkArrow').setDepth(DEPTH.top).setScale(k * 1.5 / 320).setTint(tint).setVisible(false);
    const port = portrait ? this.scene.add.image(0, 0, portrait).setDepth(DEPTH.top).setScale(k * 0.78 / 168).setVisible(false) : undefined;
    return { arrow, port };
  }

  private kill(it: Item) { it.dur?.fl.destroy(); it.img.destroy(); it.arrow?.destroy(); it.port?.destroy(); it.fx?.destroy(); }

  chest(x: number, y: number, type: ChestType = 5) {
    const img = this.scene.add.image(x, y, 'pkChest' + type).setDepth(DEPTH.orb).setScale(PXI);
    const fx = this.scene.add.image(x, y, 'pkFx' + type).setDepth(DEPTH.orb + 0.1).setScale(PXI);
    // тени у сундуков 5/6/7 нет: TreasureBox.Play_CreateItem_EffectA гасит Obj_ItemShadow, включает только у 9–11
    this.items.push({ kind: 'chest', chest: type, x, y, t: 0, img, fx, ...this.arrow(ARROW_ITEM, 'pkPos' + (type < 9 ? type : 5)) });   // обелиск 9–11: своего ItemPos нет — указатель как у сундука (решение Дениса 2026-12-21, Тип Б)
  }

  /** Play_BossWaveEffect_End → CreateItem_Character(10; с 30:05 — 11 «Сломанный»): обелиск в 2.5 ед. над магом и арена вокруг него */
  obelisk(type?: 9 | 10 | 11) {
    const P = W.player, x = P.x, y = P.y - 2.5 * U;
    // порог «Сломанного обелиска»: зоны 13–14 — Game_SurvivalTime ≥ 1505 (@0x635bec), остальные — 1805 (@0x63640c) (Play_BossWaveEffect_End c:7620)
    this.chest(x, y, type ?? (W.time >= (W.waves.zone >= 13 ? 1505 : 1805) ? 11 : 10));
    W.zone.startArena(x, y);
  }

  /** CreateItem_Character(5 | −5 | −6 | 7): сундук у мага R(2.5, 3.5) / дальний R(35, 45) / R(45, 55) ед. */
  chestAt(id: 5 | -5 | -6 | 7) {
    if (!W.artifacts.chestsAllowed()) return;
    const [a, b] = id === -5 ? [35, 45] : id === -6 ? [45, 55] : [2.5, 3.5];
    const p = this.around(a * U, b * U);
    this.chest(p.x, p.y, id === 7 ? 7 : 5);
  }

  /** ApplyObeliskON: обелиск стоит и не подобран */
  get obeliskOn() { return this.items.some((it) => it.kind === 'chest' && it.chest! >= 9); }

  rune(type: RuneType, x: number, y: number, tile?: { x: number; y: number }) {
    const img = this.scene.add.image(x, y, 'pkRune' + RUNES[type].id).setDepth(DEPTH.orb).setScale(PXI);
    // указателя у рун нет: Obj_ItemPos включают только TreasureBox и C_Battle_Item.Play_CreateItem_EffectA (предмет 18)
    this.items.push({ kind: 'rune', rune: type, x, y, t: 0, img, tile, dur: this.dur(img) });
  }

  /** CreateItem_Character(18, 1): проклятая руна в R(3.25, 3.5) ед. от мага */
  curse() {
    const p = this.around(3.25 * U, 3.5 * U);
    const img = this.scene.add.image(p.x, p.y, 'pkCurse').setDepth(DEPTH.orb).setScale(PXI);
    img.setAlpha(0); // Play_CreateItem_EffectA: альфа 0.05·i каждые 0.04 с (i = 0…20), затем коллайдер и указатель
    this.items.push({ kind: 'curse', x: p.x, y: p.y, t: 0, img, dur: this.dur(img), ...this.arrow(ARROW_ITEM, 'pkPos18') });
  }

  /** Плод Мирового Древа (тип 17) — дроп боссов 42–45 */
  tree(x: number, y: number) {
    const img = this.scene.add.image(x, y, 'pkTree').setDepth(DEPTH.orb).setScale(PXI);
    this.items.push({ kind: 'tree', x, y, t: 0, img, dur: this.dur(img) });
  }

  private dur(img: Phaser.GameObjects.Image) {
    const fl = this.scene.add.image(img.x, img.y, img.texture.key).setDepth(DEPTH.orb + 0.1).setScale(img.scaleX).setTintFill(0xffffff).setVisible(false);
    return { fl, next: 1, d: 0, t0: -1 };
  }

  /** Play_ItemDuration (C_Battle_Item @0x11cdb50). L = 90, fade = 1, flashStart = 0.75·L.
   *  До flashStart — проверка раз в 1 с. Дальше импульсы: p = ((t − flashStart)/(L − fade − flashStart))², d = 0.35 − 0.2·p;
   *  вспышка 2d (FlashAmount = 0.7·(1 − |τ/d − 1|)), затем пауза d. Последняя секунда: FlashAmount 1, альфа = остаток/fade.
   *  Вспышка = lerp(цвет, белый, w) — у нас белый силуэт поверх с альфой w. Возвращает true, когда время вышло. */
  private tickDur(it: Item): boolean {
    const D = it.dur!, t = it.t, L = it.kind === 'curse' ? CURSE_LIFE : ITEM_LIFE, fade = 1, fs = L * 0.75;
    const rem = L - t;
    if (rem <= 0) return true;
    if (rem <= fade) { it.img.setVisible(false); D.fl.setVisible(true).setAlpha(rem / fade); return false; }
    if (D.t0 < 0) {                       // ждём импульса
      if (t < D.next) return false;
      if (t < fs) { D.next = t + 1; return false; }
      const p = Math.min(1, Math.max(0, (t - fs) / (L - fade - fs)) ** 2);
      D.d = 0.35 - 0.2 * p; D.t0 = t;
    }
    const tau = t - D.t0;
    if (tau < 2 * D.d) { D.fl.setVisible(true).setAlpha(Math.max(0, 1 - Math.abs(tau / D.d - 1)) * 0.7); return false; }
    D.fl.setVisible(false);
    if (tau >= 3 * D.d) { D.t0 = -1; D.next = t; }   // пауза interval = d
    return false;
  }

  /** Убрать руны слотов поля, чья плитка ушла из окна 3×3 (C_LandChange) */
  dropTiles(tx: number, ty: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.tile && (Math.abs(it.tile.x - tx) > 1 || Math.abs(it.tile.y - ty) > 1)) { this.kill(it); this.items.splice(i, 1); }
    }
  }

  /** Сундук по счётчику убийств: Game_KillMonsterNum == ApplyChestDropCostNum, ArtifactDropNum ≤ 67 */
  onKill() {
    // первый порог — лениво: в конструкторе ещё нет класса и исследования «Добыча» (chestCostRatio)
    if (!this.chestNeed) this.chestNeed = Math.round(CHEST_DROP[0][0] * (100 + W.stats.chestCostRatio) * 0.01);
    if (this.chestNum > 67 || W.kills < this.chestNeed) return;
    this.chestNum++;
    const row = CHEST_DROP[Math.min(this.chestNum, CHEST_DROP.length - 1)];
    this.chestNeed = Math.round(row[0] * (100 + W.stats.chestCostRatio) * 0.01);
    // RelicBoxDropID: один из сундуков 2…7 — «Хранилище реликвий»
    const deck = W.artifacts.deck;
    const relic = deck.relicDropId === this.chestNum && deck.hasRelic;
    if (relic) deck.relicDropId = -1;
    this.chestAt(relic ? 7 : 5);
  }

  randomRune(): RuneType {
    const t: RuneType[] = ['fury', 'invuln', 'greed', 'cleanse'];
    return t[(Math.random() * 4) | 0];
  }

  update(dt: number) {
    if (this.runeGround?.visible) this.runeGround.setPosition(W.player.x, W.player.y);
    this.tickTreeGround(dt);
    const P = W.player;
    const view = camViewNow(this.scene);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      // покачивания нет: в C_BattleField нет Animator, TreasureBox/C_Battle_Item двигают предмет только при подлёте (Play_Item_Move)
      it.img.setPosition(it.x, it.y);
      const appearing = it.kind === 'curse' && it.t < 21 * 0.04;
      if (it.kind === 'curse') it.img.setAlpha(appearing ? Math.min(1, 0.05 * Math.floor(it.t / 0.04)) : 1);
      // C_Battle_Item.OnBecameVisible: при каждом появлении на экране 90 с отсчитываются заново; руна поля, которую ещё не видели, ждёт
      if (it.dur && it.kind !== 'curse') {
        const vis = view.contains(it.x, it.y);
        if (vis && !it.seen) { it.t = 0; it.dur.next = 1; it.dur.t0 = -1; it.dur.fl.setVisible(false); it.img.setVisible(true); }
        else if (!vis && it.tile && it.seen === undefined) it.t = 0;
        if (vis || it.seen !== undefined) it.seen = vis;
      }
      if (it.dur) {
        if (this.tickDur(it)) { this.kill(it); this.items.splice(i, 1); continue; }
        it.dur.fl.setPosition(it.img.x, it.img.y);
      }
      if (it.fx) {
        // вспышка силуэта при появлении сундука (альфа 1 − 0.05·i, i по 0.035 с)
        const i = Math.floor(it.t / FX_STEP);
        if (i >= FX_N) { it.fx.destroy(); it.fx = undefined; } else it.fx.setPosition(it.x, it.y).setAlpha(1 - 0.05 * i);
      }
      if (appearing) continue;
      if (it.arrow) {
        // C_Battle_ItemPosCamera: стрелка у края (вьюпорт 0.1…0.9), если предмет не виден
        const inView = view.contains(it.x, it.y);
        it.arrow.setVisible(!inView); it.port?.setVisible(!inView);
        if (!inView) {
          // привязка к пикселям холста: без полупиксельной дрожи при движении камеры
          const z = this.scene.cameras.main.zoom, snap = (v: number, o: number) => o + Math.round((v - o) * z) / z;
          const ax = snap(Phaser.Math.Clamp(it.x, view.x + view.width * 0.1, view.right - view.width * 0.1), view.x);
          const ay = snap(Phaser.Math.Clamp(it.y, view.y + view.height * 0.1, view.bottom - view.height * 0.1), view.y);
          it.arrow.setPosition(ax, ay).setRotation(Math.atan2(it.y - P.y, it.x - P.x));
          it.port?.setPosition(ax, ay);
        }
      }
      const obelisk = it.kind === 'chest' && it.chest! >= 9;
      // касание: коробка «1001» мага 0.35×0.5 ед. против BoxCollider предмета (× масштаб 0.8): сундук 0.55×0.5, обелиск 0.5×1 (центр +0.15), руны и плод Древа 0.45×0.45, проклятая руна 0.6×0.7 (C_Battle_Manager.c:27018, 27084, 27123)
      const [hw, hh] = obelisk ? [0.2, 0.4] : it.kind === 'chest' ? [0.22, 0.2] : it.kind === 'curse' ? [0.24, 0.28] : [0.18, 0.18], oy = obelisk ? -0.12 : 0;
      const touch = Math.abs(P.x - it.x) < (0.175 * P.unitSize + hw) * U && Math.abs(P.y - it.y - oy * U) < (0.25 * P.unitSize + hh) * U;
      if (touch) {
        this.kill(it);
        this.items.splice(i, 1);
        if (it.kind === 'chest') { if (obelisk) W.zone.endArena(); W.artifacts.onChestPick(it.x, it.y); this.onChest?.(it.chest!); } // Мимик
        else if (it.kind === 'curse') this.transition();
        else if (it.kind === 'tree') this.obtainTree();
        else this.activate(it.rune!);
      }
    }

    // действующие руны (Play_Rune_* тикают по 0.5 с — здесь непрерывно)
    for (const [r, t] of this.active) {
      const nt = t - dt;
      if (nt <= 0) { this.active.delete(r); this.end(r); } else this.active.set(r, nt);
    }
    if (this.crossT > 0) { this.crossT -= dt; W.enemies.clearBox(CROSS.hw, CROSS.hh); }
    if (this.treeN > 0) {
      this.treeT -= dt;
      while (this.treeT <= 0 && this.treeN > 0) {
        this.treeT += 0.03; this.treeN--;
        const Pl = W.player, k = Math.min(1, Math.max(0.01, (100 - 0.75 * Pl.level) / 100));
        Pl.manaGain((Pl.xpNeed * 0.01 + 3) * k * Pl.orbManaMul());
      }
    }
  }

  /** Подбор руны 31–34 */
  activate(r: RuneType, showFx = true) {
    const P = W.player, s = W.stats;
    const dur = RUNES[r].dur * (1 + s.runeDur);
    // Start_Rune_Attack/Obtain, Unit_Rune_DefenceDivine: Start_TextEffect(Dictionary_Name[0x15 / 0x16 / 0x17], колонка «전투 기록» = RUNES.text (не название руны), цвет (1, 0.9, 0.5), шрифт 19) над магом; кольца в оригинале нет.
    // Руна очищения: только Play_Rune_Clear_Effect (ниже). Obj_AllObtain_ManaBall (0.05 с, магнит) — SpriteRenderer без спрайта, только коллайдер.
    if (showFx && r !== 'cleanse') this.popText(RUNES[r].text);
    switch (r) {
      // Unit_StatBuff: атака +0.5 к сумме множителя, скорость +25
      case 'fury': s.runeAmp = 0.5; s.runeSpeed = 0.25; this.setRuneGround(0xff4d80); break;
      // Unit_Rune_DefenceDivine: IsDivine
      case 'invuln': P.invulnT = Math.max(P.invulnT, dur); break;
      // масштаб зоны подбора 7 + ItemObtainArea (вместо 0 + …) и Play_Rune_Obtain_AllManaBall
      case 'greed': s.runePickup = 7; W.orbs.magnetAll(); this.setRuneGround(0xffe64d); break;
      // Play_Rune_Clear_Active: Obj_EnemyCrossGround_Destroy на 1.25 с — гибнут все, кроме иммунных (эффект 11)
      case 'cleanse': this.crossT = CROSS.t; W.enemies.clearBox(CROSS.hw, CROSS.hh); if (showFx) W.fx.screenFlash(0xb3f2ff, 0.5, 0.05, 1, 10, 0.08); break; // Play_Rune_Clear_Effect: Sprite_EffectGround_Cross (0.7, 0.95, 1), α 0.5−0.05·i, i 1..10 по 0.08 с
    }
    if (dur > 0) this.active.set(r, dur);
    this.onRune?.(r);
  }

  private end(r: RuneType) {
    const s = W.stats;
    if (r === 'fury') { s.runeAmp = 0; s.runeSpeed = 0; }
    if (r === 'greed') s.runePickup = 0;
    const g = this.runeGround;
    if (g && !this.active.has('fury') && !this.active.has('greed')) {
      this.scene.tweens.killTweensOf(g);
      this.scene.tweens.add({ targets: g, alpha: 0, duration: 250, ease: 'Sine.easeIn', onComplete: () => { if (!this.active.has('fury') && !this.active.has('greed')) g.setVisible(false); } });
    }
  }

  /** Play_Create_UnitEnemy_Transition: кольцо элиток вокруг мага, число — по EnemyLevelNum в момент подбора */
  private transition() {
    const n = W.waves.levelNum;
    let N = 15, UP = 0;
    for (const [from, a, b] of TRANSITION) if (!from || n >= W.waves.mark(from)) { N = a; UP = b; } // ApplyWaveTime[10, 14, 21, 70] (C_Battle_Manager.c:8555)
    this.transMax = N; this.transNum = 0;
    W.enemies.queueTransition(N, UP);
    // Play_TransitionEffect (C_Battle_Manager.c:9751): Sprite_EffectGround_Transition (Explosion89_01, мягкий круг) в точке мага, цвет (0.95, 0.05, 0.15),
    // масштаб 0.25·(i+1), α 0.4 − 0.004·i, i 0..100 по 0.03 с (3 с, круг растёт до ×25); на месте, за магом не идёт
    W.fx.groundDisc(W.player.x, W.player.y, 'eb_Explosion89_01', 4.8, 0xf20d26, 0.4, 0.004, 0.25, 0.25, 100, 0.03);
    this.onCurse?.(N, UP);
  }

  /** Play_Unit_Death, элитка: счёт события руны; последняя оставляет сундук (CreateItem_Position(5)) */
  eliteKilled(x: number, y: number) {
    if (this.transMax < 1) return;
    if (++this.transNum >= this.transMax) {
      this.transMax = 0; this.transNum = 0;
      this.chest(x, y);
    }
  }

  /** Obtain_WorldTreeOrb: полное лечение + 25 порций маны (ManaCost·0.01 + 3)·k раз в 0.03 с */
  private obtainTree() {
    const P = W.player;
    P.hp = W.stats.maxHp;
    this.treeN += 25; this.treeT = 0;
    // Play_Obtain_WorldTreeOrb_Effect (C_Battle_AllyUnit.c:17690): Sprite_EffectGround_WorldTreeOrb (UI_WhiteGround ×2 = 14.4×25.6 ед., z 70, на маге),
    // цвет (0.5, 1, 0.8), α = 0.2 − 0.0067·i, i 0..30 по 0.05 с (1.5 с затухания), затем выключается; кольца в оригинале нет.
    this.treeGround ??= this.scene.add.rectangle(0, 0, 14.4 * ORIG_U, 25.6 * ORIG_U, 0x80ffcc, 0.2).setDepth(DEPTH.ground + 1.6).setVisible(false);
    this.treeI = 0; this.treeA = 0; this.treeGround.setVisible(true).setFillStyle(0x80ffcc, 0.2).setPosition(P.x, P.y);
  }

  private treeGround?: Phaser.GameObjects.Rectangle; private treeI = 99; private treeA = 0;
  private tickTreeGround(dt: number) {
    const g = this.treeGround; if (!g?.visible) return;
    this.treeA += dt;
    while (this.treeA >= 0.05) { this.treeA -= 0.05; this.treeI++; }
    if (this.treeI > 30) { g.setVisible(false); return; }
    // Тип Б: плавный вход 0.15 с (пик 0.2 и общее время 1.5 с прежние)
    const fin = Math.min(1, (this.treeI * 0.05 + this.treeA) / 0.15);
    g.setPosition(W.player.x, W.player.y).setFillStyle(0x80ffcc, Math.max(0, 0.2 - 0.0067 * this.treeI) * fin);
  }

  /** Unit_Damage: «Уклонение» — цвет 0.9. В оригинале запас 20 надписей (кончился — пропуск, C_Battle_AllyUnit.c:42730);
   *  у нас одна и не чаще раза в 1.5 с (Тип Б, Денис 2026-12-22 — «спамится», если стоять во враге) */
  evadeText() {
    const now = this.scene.time.now;
    if (now < this.evadeNext || !this.popPool.get(EVADE)?.length) return;
    this.evadeNext = now + 1500;
    this.popText(EVADE, 0.9, 0.9, 0.9);
  }
  private evadeNext = 0;
  /** Start_TextEffect + Play_TextEffect (C_Battle_TextEffect.c:21): как «+N» золота (Player.goldText), цвет (1, 0.9, 0.5), шрифт 19; 26 шагов по 0.03 с */
  private popText(str: string, r = 1, gr = 0.9, b = 0.5) {
    const sc = this.scene, UIPX = (14.5 * ORIG_U) / 1280, P = W.player;
    let t = this.popPool.get(str)?.pop();
    if (!t?.active) t = this.popMake(str); // после очистки сцены пул мог остаться с уничтоженными объектами
    t.setVisible(true);
    const st = { i: 0, acc: 0 };
    const place = () => {
      const c = Math.max(0, Math.min(1, 0.3 - 0.04 * st.i));
      // подъём плавно между шагами 0.03 с (цвет/альфа — по шагам, как в Play_TextEffect)
      t.setPosition(P.x, P.y - (55 + 1.33 * (st.i + st.acc / 0.03)) * UIPX)
        .setTint(Phaser.Display.Color.GetColor(Math.min(255, (r + c) * 255) | 0, Math.min(255, (gr + c) * 255) | 0, Math.min(255, (b + c) * 255) | 0))
        .setAlpha(Math.max(0, Math.min(1, 2 - 0.08 * st.i)));
    };
    place();
    const ev = (_t: number, dms: number) => {
      st.acc += dms / 1000;
      while (st.acc >= 0.03) { st.acc -= 0.03; st.i++; }
      if (st.i > 25 || !t.active) { sc.events.off('update', ev); if (t.active) this.popRelease(t); return; }
      place();
    };
    sc.events.on('update', ev);
  }
}
