import { W } from './World';
import { showAreaName } from '../ui/areaName';

/**
 * Смена карты (зоны 12–14) — порт `C_Battle_Manager`: Start (набор Area_SpecialVal01…10), Create_UnitEnemy_StartLoop
 * (AreaChangeNum += 1, LastAreaChangeID = AreaChangeID, следующий AreaChangeID), `Play_AreaChange` (C_Battle_Manager.c:5249).
 *
 * Как это устроено в оригинале (всё из кода, см. docs-отчёт):
 *  - После КАЖДОЙ волны-зачистки (во всех зонах, не только 12–14) `Play_EnenmyClearActive` зовёт `Create_UnitEnemy_StartLoop`
 *    (C_Battle_AllyUnit.c:5627): AreaChangeNum += 1 (c:25800, +0x344), Play_Time и EnemyLevelUp ОСТАНАВЛИВАЮТСЯ, в зонах 12–14
 *    выбирается следующий AreaChangeID (таблицы ниже), появляется обелиск (Play_BossWaveEffect_End).
 *  - Подбор обелиска (`V_Artifact_Manager.Create_Artifact`, типы 9/10/11) зовёт `Start_AreaChange` → `Play_AreaChange`: она ЗАПУСКАЕТ
 *    Play_Time и EnemyLevelUp заново (c:5340) — пока обелиск не взят, время и волны стоят. Тип 9 (обелиск старта зоны 14) ещё и
 *    ставит AreaChangeID = Area_SpecialVal02 (V_Artifact_Manager.c:2048).
 *  - Зоны 1–11: Play_AreaChange не трогает ни пол, ни погоду — только запуск таймеров и через 1 + 2 с пересброс цен торговца
 *    (скидка 75–79 %, c:5464…5482). Зоны 12–14: чёрная вспышка (Obj_LandEffectGround, z 70 — над землёй и погодой, под мобами),
 *    пол = LandType, погода Play_Weather_AreaNN, через 0.5 + 0.87 с ещё 2 с — пересброс цен.
 */

const TYPES = [1, 31, 32];
/** Random.Range(a, b) для int: a … b−1 */
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a));
function draw(list: number[]) { return list.splice(Math.floor(Math.random() * list.length), 1)[0]; }
/** WaitForSeconds(s) в кадрах 60 Гц (как config.unityWait) */
const uw = (s: number) => Math.ceil(s * 60 - 1e-6) / 60;
const STEP = uw(0.033), N_STEPS = 26;

export class Areas {
  /** Area_SpecialVal01…10 (индексы 1…10) */
  sv: number[] = new Array(11).fill(0);
  /** C_Battle_Manager.AreaChangeID / LastAreaChangeID (+0x33c / +0x340) */
  id = 1; last = 1;
  /** AreaChangeFirstON: первая Play_AreaChange (старт) прошла */
  firstOn = true;
  /** AreaEnemyUnitVar (+0x348): зона 14, ур. 1, AreaChangeNum ≥ 5 и пол 14 — у моба 40 особый вид (Start_Unit c:8329) */
  enemyVar = 0;

  /** смена идёт: 'out' затемнение, 'hold' пауза после смены пола, 'in' осветление, 'wait' ожидание пересброса цен */
  private phase: 'none' | 'out' | 'hold' | 'in' | 'wait' = 'none';
  private t = 0; private step = 0;
  private target = 1;
  /** слой Obj_LandEffectGround: 0…1 (рисует Ground) */
  fade = 0;

  onChanged: (() => void) | null = null;
  /** автосохранение: смена карты уже начата, а пол ещё старый — какой должен стать */
  pendingLand() {
    if (this.phase !== 'out') return null;
    const lt = this.landType(this.target);
    return { type: this.landSprite(this.target), rotate: lt === 13 || lt === 14, weather: this.target };
  }

  constructor(readonly zone: number, readonly level: number) {
    const sv = this.sv;
    if (zone === 12) {
      sv[1] = TYPES[rnd(1, 4) - 1]; sv[2] = rnd(2, 5); sv[3] = rnd(5, 9); sv[4] = rnd(9, 12); sv[5] = 12;
      this.id = 1;
    } else if (zone === 13) {
      sv[1] = TYPES[rnd(1, 4) - 1];
      const a = [2, 3, 4], b = [5, 6, 7, 8], c = [9, 10, 11];
      sv[2] = draw(a); sv[5] = draw(a); sv[8] = draw(a);
      sv[3] = draw(b); sv[6] = draw(b); sv[9] = draw(b);
      sv[4] = draw(c); sv[7] = draw(c); sv[10] = draw(c);
      this.id = 1;
    } else if (zone === 14) {
      sv[1] = level === 0 ? 1 : 14;
      const a = [2, 3, 4, 5], b = [6, 7, 8, 9], c = [10, 11, 12];
      sv[2] = draw(a); sv[5] = draw(a); sv[8] = draw(a);
      sv[3] = draw(b); sv[6] = draw(b); sv[9] = draw(b);
      sv[4] = rnd(10, level === 0 ? 12 : 13); c.splice(c.indexOf(sv[4]), 1);
      sv[7] = draw(c); sv[10] = draw(c);
      this.id = sv[1];   // Start: AreaChangeID = Area_SpecialVal01 (c:20312+)
    }
    this.last = this.id;
  }

  /** ключ Dictionary_AreaEnemyID и цвета моба (Start_Unit): AreaChangeID; в зонах 1–11 он = Game_AreaID (Start c:15759) */
  get mapKey() { return this.zone <= 11 ? this.zone : this.id; }

  /** есть ли у зоны смена пола/погоды (Play_AreaChange тянет LandType только при Game_AreaID > 11) */
  get hasMaps() { return this.zone >= 12 && this.zone <= 14; }

  /** LandType для AreaChangeID: 1 → Area_SpecialVal01, иначе сам номер (Play_AreaChange c:5391) */
  landType(id = this.id) { return id === 1 ? this.sv[1] : id; }

  /** индекс спрайта пола = LandType + local_78: зона 14, ур. 1: AreaChangeNum == 4 → +19; ≥ 5 и LandType 14 → +20 (c:5622) */
  landSprite(id = this.id, num = W.waves.areaChangeNum) {
    const lt = this.landType(id);
    if (this.zone === 14 && this.level === 1) { if (num === 4) return lt + 19; if (num >= 5 && lt === 14) return lt + 20; }
    return lt;
  }

  /** Create_UnitEnemy_StartLoop: следующий AreaChangeID после AreaChangeNum += 1 (n — уже новое значение) */
  startLoop(n: number) {
    this.last = this.id;
    if (!this.hasMaps) return;
    const s = this.sv;
    let id: number | null = null;
    if (this.zone === 12) id = [1, s[2], s[3], s[4], s[5]][n % 5];
    else if (this.zone === 13) {
      if (n >= 25) id = [s[8], s[9], s[10], 12, 13][n % 5];
      else id = ([1, s[2], s[3], s[4], 12, s[5], s[6], s[7], 12, 13, s[8], s[9], s[10], 12, 13, s[2], s[3], s[4], 12, 13, s[5], s[6], s[7], 12, 13])[n];
    } else {
      const L = this.level;
      if (n >= 25) id = [s[8], s[9], s[10], 13, 14][n % 5];
      else if (n === 3) id = L === 0 ? 12 : L === 1 ? 13 : null;
      else if (n === 4) id = L === 0 ? 13 : L === 1 ? 14 : null;
      else id = ([s[2], s[3], s[4], 0, 0, s[5], s[6], s[7], 13, 14, s[8], s[9], s[10], 13, 14, s[2], s[3], s[4], 13, 14, s[5], s[6], s[7], 13, 14])[n];
    }
    if (id) this.id = id;
    // пока обелиск стоит, подгрузить тайлы следующей карты
    W.scene && (W.scene as unknown as { land?: { prefetch(t: number): void } }).land?.prefetch(this.landSprite());
  }

  /** Create_Artifact (обелиск 9 / 10 / 11): Start_AreaChange. Тип 9 — AreaChangeID = Area_SpecialVal02 */
  onObelisk(type: number) {
    if (type === 9 && this.hasMaps) this.id = this.sv[2];
    W.waves.resume();   // Play_AreaChange: Play_Time + EnemyLevelUp заново
    this.target = this.id;
    this.t = 0; this.step = 0;
    if (this.zone >= 12) {
      this.land().prefetch(this.landSprite(this.target));
      this.phase = 'out'; this.fade = 0;
    } else { this.phase = 'wait'; this.t = -1; }   // зоны 1–11: ждёт 1 с, затем 2 с (state 4 → 5)
    // зоны 1–11: Play_AreaChange ждёт 1 с и идёт к торговцу (c:5694, AreaID < 12) — имени зоны нет; NameEffect (c:5917) только в ветке ≥ 12
    // зона 14, ур. 1, AreaChangeNum ≥ 5: волны 5 и 6 → мобы 39 и 40 (Play_AreaChange c:5593)
    this.enemyVar = 0;
    if (this.zone === 14 && this.level === 1 && W.waves.areaChangeNum >= 5) {
      W.waves.enemyOverride[5] = 39; W.waves.enemyOverride[6] = 40;
      if (this.landType(this.target) === 14) this.enemyVar = 1;
    }
  }

  private land() { return (W.scene as unknown as { land: { prefetch(t: number): void; ready(t: number): boolean; setLand(t: number, rotate: boolean): void; setWeather(id: number): void } }).land; }

  /** каждый кадр боя (на паузе/в окне — не вызывается, как timeScale = 0) */
  update(dt: number) {
    if (this.phase === 'none') return;
    this.t += dt;
    if (this.phase === 'out') {
      // i = 0…25: альфа i / 25, шаг 0.033 (c:5368); 26 шагов
      while (this.t >= STEP && this.step < N_STEPS) { this.t -= STEP; this.step++; }
      this.fade = Math.min(1, Math.min(this.step, 25) / 25);
      if (this.step >= N_STEPS) {
        const L = this.land();
        if (!L.ready(this.landSprite(this.target))) return;   // тайлы ещё грузятся — пол менять нельзя, экран чёрный
        const lt = this.landType(this.target);
        L.setLand(this.landSprite(this.target), lt === 13 || lt === 14);
        L.setWeather(this.target);
        showAreaName(this.target);   // Play_AreaChange c:5917: Play_AreaOpen_NameEffect, затем пауза 0.5 с
        this.phase = 'hold'; this.t = 0; this.step = 0;
      }
    } else if (this.phase === 'hold') {
      if (this.t >= uw(0.5)) { this.t = 0; this.phase = 'in'; this.step = 0; }
    } else if (this.phase === 'in') {
      while (this.t >= STEP && this.step < N_STEPS) { this.t -= STEP; this.step++; }
      this.fade = Math.max(0, 1 - Math.min(this.step, 25) / 25);
      if (this.step >= N_STEPS) { this.fade = 0; this.phase = 'wait'; this.t = 0; }
    } else if (this.phase === 'wait') {
      // зоны ≥ 12: 2 с; зоны ≤ 11: 1 с + 2 с (t стартует с −1)
      if (this.t >= 2) {
        this.phase = 'none';
        W.artifacts.merchantAreaChange();   // List_MerchantSelectCost: 98–108 %, один слот 75–79 %
        this.onChanged?.();                 // конец Play_AreaChange: StartAutoSave (c:5527)
      }
    }
  }
}
