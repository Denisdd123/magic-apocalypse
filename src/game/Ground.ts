import { W } from './World';
import Phaser from 'phaser';
import { DEPTH, ORIG_U } from '../config';
import { Weather } from './Weather';

/**
 * Земля, виньетка мага, арена босса — 3.0, карточка «локация» (visual.md §6.1, §6.3).
 * Земля: тайлы Land{1,31,32}Deco{A..D} 512 px (PPU 100 → 5.12 ед. = 291 px), шаг решётки 5.0 ед. (284 px) —
 * Sprite_LandDeco.localScale = 0.978 (C_BattleField.unity) → 5.007 ед., плитки почти встык (нахлёст < 1 px; при scale 1 нахлёст 12 px рвал узор Терры). Центры тайлов (x = 5k + 2.5, y = 5m + 2.5 ед.) — как в C_Battle_Manager.Start:
 * (j·5 − 7.5) внутри группы, группы с шагом 20 ед. Тип зоны 1 — Random.Range(1,4) → 1 / 31 / 32 один раз на забег,
 * вид A–D — случайно на клетку (здесь — детерминированный хэш клетки и зерна забега, чтобы клетка не «мигала»).
 * Зона → тип (visual.md §6.1, switch по Game_AreaID @0x10a5334): 2–11 → Land{зона}; 1, 12, 13, 14 → случайно 1 / 31 / 32 (таблица @0x65381c).
 * В 12–14 пол меняет Play_AreaChange (Areas.ts): LandType = AreaChangeID (1 → Area_SpecialVal01), у ур. 1 зоны 14 спрайт = LandType + 19 / 20.
 * Для LandType 13 и 14 тайлы повёрнуты по чётности (строка, столбец) в группе 4×4 (c:5855: 0°, 90°, 270°, 180°).
 * Тайлы зон 2–14 тяжёлые (до 390 КБ на зону) — грузятся при выборе зоны (prepare), а не в preload.
 * Бесконечная решётка вместо 3×3 групп по 4×4 с перекладкой (C_LandChange.LandChange, сдвиг ±20/±40 ед.) — визуально то же.
 * Рисуются только клетки в кадре камеры (≈12 спрайтов на телефоне), пересчёт — когда сменился набор клеток.
 */
const TYPES = [1, 31, 32];
const VARS = ['A', 'B', 'C', 'D'];
const landFiles = (t: number) => VARS.map((v) => [`land${t}${v}`, `art/location/Land${t}Deco${v}.webp`] as [string, string]);
/** LandType зоны; null — случайный из {1, 31, 32} (зоны 1, 12–14) */
const zoneLand = (zone: number) => zone >= 2 && zone <= 11 ? zone : null;
/** повороты Land13/14 в Unity (против часовой), по (строка % 2, столбец % 2): Play_AreaChange c:5855 */
// (2026-12-21) 90/270 были перепутаны: швы вместо островов. Плитка A — угол «материка» (суша справа-снизу); бесшовно только так — остров в центре блока 2×2
const ROT = [[0, 270], [90, 180]];
export const LOCATION_LOAD: [string, string][] = [
  ...TYPES.flatMap(landFiles),
  ['vision01', 'art/location/Vision01.webp'],
];

const PX = ORIG_U / 100;
const STEP = 5 * ORIG_U;            // шаг решётки, 284 px
const DECO_SCALE = 0.978;            // Sprite_LandDeco: localScale 0.978 (C_BattleField.unity, fileID 2596) → 5.12·0.978 ≈ 5.007 ед.: плитки встык, без нахлёста
const HALF = 256 * PX * DECO_SCALE; // половина тайла, ≈142.3 px

function hash(i: number, j: number, seed: number) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export class Ground {
  private cells = new Map<number, Phaser.GameObjects.Image>();
  private free: Phaser.GameObjects.Image[] = [];
  private all = new Set<Phaser.GameObjects.GameObject>();
  private vision: Phaser.GameObjects.Image;
  private type = 1;
  private seed = 1;
  private range = '';
  private rotate = false;
  /** Obj_LandEffectGround: чёрная плёнка смены карты (ребёнок мага z 70 — над землёй и погодой, под мобами), 14.4 × 25.6 ед. */
  private black: Phaser.GameObjects.Rectangle;
  /**
   * Красный пол босс-волны карты 2 (Play_BossWaveEffect_Start c:7910, AreaChangeID == 2): IsRushON = 1, все 9×16 тайлов (0.2, 0.2, 0.2) на 0.2 с,
   * затем (1, 0.4, 0.36) ≈ ×#ff665c до конца зачистки; Play_BossWaveEffect_End (IsRushON) мгновенно возвращает (1, 1, 1). Дымки в этой ветке нет.
   */
  private tint = 0xffffff;
  private rushT = -1;
  floorRush(on: boolean) {
    if (on) { this.tint = 0x333333; this.rushT = 0.2; } else { this.tint = 0xffffff; this.rushT = -1; }
    this.paintFloor();
  }
  private paintFloor() { for (const im of this.cells.values()) im.setTint(this.tint); }
  /** каждый кадр боя: переход тёмный → красный через 0.2 с */
  tick(dt: number) {
    if (this.rushT < 0) return;
    this.rushT -= dt;
    if (this.rushT <= 0) { this.rushT = -1; this.tint = 0xff665c; this.paintFloor(); }
  }

  /** Sprite_Weather (z 90): между тайлами (DEPTH.ground) и следами на полу (DEPTH.zone) */
  readonly weather: Weather;

  constructor(private scene: Phaser.Scene) {
    this.vision = scene.add.image(0, 0, 'vision01').setScale(6 * PX).setDepth(DEPTH.top + 1).setVisible(false);
    this.all.add(this.vision);
    this.weather = new Weather(scene, DEPTH.ground + 0.5);
    this.black = scene.add.rectangle(0, 0, 14.4 * ORIG_U, 25.6 * ORIG_U, 0x000000, 0).setDepth(DEPTH.ground + 0.6).setVisible(false);
    this.all.add(this.black);
  }

  /** тайлы с индексом t загружены */
  ready(t: number) { return this.scene.textures.exists(`land${t}D`); }
  /** начать загрузку тайлов (смена карты: пока обелиск стоит) */
  prefetch(t: number) { this.loadLand(t); }
  private loadLand(t: number) {
    const ld = this.scene.load, miss = landFiles(t).filter(([k]) => !this.scene.textures.exists(k));
    if (!miss.length) return;
    for (const [k, p] of miss) ld.image(k, p);
    ld.once(Phaser.Loader.Events.COMPLETE, () => { this.range = ''; });
    if (!ld.isLoading()) ld.start();
  }
  /** Play_AreaChange: новый пол (спрайт = LandType + смещение), rotate — LandType 13/14 */
  setLand(t: number, rotate: boolean) {
    this.type = t; this.rotate = rotate;
    for (const im of this.cells.values()) { im.setVisible(false); this.free.push(im); }
    this.cells.clear(); this.range = '';
  }
  /** Play_AreaChange: Play_Weather_Area{AreaChangeID} */
  setWeather(id: number) { this.weather.setId(id); }

  owns(o: Phaser.GameObjects.GameObject) { return this.all.has(o) || this.weather.owns(o); }

  /** Заранее (выбор зоны): начать загрузку тайлов зоны, если их ещё нет */
  prepare(zone: number) {
    const t = zoneLand(zone);
    if (t === null) return;
    this.loadLand(t);
  }

  /** Новый забег: тип земли по зоне (2–11 — своя; 1, 12–14 — Random.Range(1,4) → 1 / 31 / 32), новое зерно видов */
  newRun(zone = 1) {
    const A = W.waves?.areas;
    // зоны 12–14: стартовый LandType = Area_SpecialVal01 (12, 13 — 1/31/32; 14 — 1 или 14); Areas уже его выбрал
    this.type = zoneLand(zone) ?? (A && A.hasMaps ? A.sv[1] : TYPES[(Math.random() * 3) | 0]);
    this.rotate = this.type === 13 || this.type === 14;
    this.loadLand(this.type);
    this.weather.newRun(zone, A ? A.id : 1);
    if (A?.hasMaps) this.loadLand(A.landSprite(A.sv[2]));   // первая смена карты — через обелиск
    this.seed = (Math.random() * 0x7fffffff) | 0;
    for (const im of this.cells.values()) { im.setVisible(false); this.free.push(im); }
    this.cells.clear(); this.range = '';
    this.vision.setVisible(false);
    this.floorRush(false);
  }

  private clamped = new Set<string>();
  /** WRAP = CLAMP_TO_EDGE для тайла (см. update) */
  private clamp(key: string) {
    if (this.clamped.has(key)) return;
    this.clamped.add(key);
    const r = this.scene.renderer;
    if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;
    const w = this.scene.textures.get(key).source[0].glTexture as (Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper & { wrapS: number; wrapT: number }) | null;
    if (!w?.webGLTexture) return;
    const gl = r.gl;
    w.wrapS = w.wrapT = gl.CLAMP_TO_EDGE;   // и при восстановлении контекста
    gl.activeTexture(gl.TEXTURE0);   // как Phaser setTextureFilter: привязать, поправить, вернуть прежнюю
    const cur = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, w.webGLTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (cur) gl.bindTexture(gl.TEXTURE_2D, cur);
  }

  /** Каждый кадр: клетки в кадре камеры */
  update(v: Phaser.Geom.Rectangle) {
    const k0 = Math.floor((v.x - HALF) / STEP - 0.5), k1 = Math.ceil((v.right + HALF) / STEP - 0.5);
    const m0 = Math.floor((v.y - HALF) / STEP - 0.5), m1 = Math.ceil((v.bottom + HALF) / STEP - 0.5);
    const r = `${k0},${k1},${m0},${m1}`;
    if (!this.scene.textures.exists(`land${this.type}D`)) return;   // тайлы зоны ещё грузятся
    if (r !== this.range) {
      this.range = r;
      for (const [key, im] of this.cells) {
        const k = (key >> 16) << 16 >> 16, m = (key << 16) >> 16; // распаковка (знаковые 16 бит)
        if (k < k0 || k > k1 || m < m0 || m > m1) { im.setVisible(false); this.free.push(im); this.cells.delete(key); }
      }
      for (let m = m0; m <= m1; m++) for (let k = k0; k <= k1; k++) {
        const key = ((k & 0xffff) << 16) | (m & 0xffff);
        if (this.cells.has(key)) continue;
        let im = this.free.pop();
        const tex = `land${this.type}${VARS[hash(k, m, this.seed) & 3]}`;
        // Стыки (2026-12-22): тайл 512×512 — степень двойки, Phaser ставит ему WRAP = REPEAT, и на краю (дробный зум камеры)
        // семплер брал столбец с ПРОТИВОПОЛОЖНОГО края текстуры → светлая линия в 1 px. Лечится CLAMP_TO_EDGE (как Clamp у спрайтов Unity).
        this.clamp(tex);
        if (!im) { im = this.scene.add.image(0, 0, tex).setScale(PX * DECO_SCALE).setDepth(DEPTH.ground); this.all.add(im); }
        else im.setTexture(tex).setVisible(true).setScale(PX * DECO_SCALE);
        // Unity поворачивает против часовой, Phaser — по часовой (y вниз): знак минус
        im.setTint(this.tint);
        im.setRotation(this.rotate ? -ROT[m & 1][k & 1] * Math.PI / 180 : 0);
        im.setPosition(Math.round((k + 0.5) * STEP), Math.round((m + 0.5) * STEP));
        this.cells.set(key, im);
      }
    }
  }

  /** Виньетка Vision01 ×6 на маге; null — боя нет */
  vignette(px: number | null, py = 0) {
    const f = W.waves?.areas?.fade ?? 0;
    if (px === null || f <= 0) this.black.setVisible(false);
    else this.black.setPosition(px, py).setFillStyle(0x000000, f).setVisible(true);
    if (px === null) { this.vision.setVisible(false); this.weather.hide(); }
    else {
      // UnitApply_Vision = UnitBase_Vision × (100 + VisionRatio + BossWave_VisionRatio) × 0.01 (StartInformation_B @0x11c5338);
      // VisionRatio — эффект 34 (152 «Ясновидение» +7)
      const k = (100 + (W.stats.artFx[34] ?? 0)) * 0.01;
      this.vision.setPosition(px, py).setScale(6 * PX * k).setVisible(true);
    }
  }
}
