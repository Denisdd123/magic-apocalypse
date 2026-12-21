import Phaser from 'phaser';
import { ORIG_U, unityWait } from '../config';

/**
 * Погода зоны — Sprite_Weather оригинала (C_BattleField.unity: ребёнок мага, UI_WhiteGround 7.2×12.8 × scale 2 = 14.4×25.6 ед.,
 * мировой z = 90 — сразу над тайлами земли (z = 92) и под всем остальным: красит только пол).
 * Цвет меняет корутина Play_Weather_AreaNN (C_Battle_Manager.c:10172…11780), NN = AreaChangeID на старте боя
 * (First_Fade_IN: имя из таблицы @0x24ef768, только при AreaChangeID 1…14). AreaChangeID нового забега (Start, C_Battle_Manager.c:19420+):
 * зоны 2–11 → номер зоны; 12, 13 → 1 (Area_SpecialVal01 — пол 1/31/32); 14 → Area_SpecialVal01 = 1 (ур. 0) или 14 (ур. 1) (c:20098).
 * Дальше погоду меняет Play_AreaChange (Areas.ts). Погода у 2, 3, 5, 6, 8, 9 (и 12–14 как своя) — пустая (одно ожидание 1 с).
 * Дождь C_Battle_WeatherObj (RainA/RainB) в этой сборке не запускается ни разу (строк Play_WeatherObj_Rain* нет).
 * Время — WaitForSeconds (масштабируемое): идёт только в бою, на паузе стоит.
 */
type RGBA = [number, number, number, number];

/** закат → ночь (Area01 / 10 / 11): шаги S1/S2/S3 с, множитель альфы */
function sunset(t: number, S1: number, S2: number, S3: number, half: boolean): RGBA {
  // фаза 1: i = 0…100 по S1 с; фаза 2: i = 1…400 по S2 с; фаза 3: i = 101…400 по S3 с (WeatherNum не сбрасывается); затем финал
  const n1 = 101, n2 = 400, n3 = 300;
  if (t < n1 * S1) { const i = Math.floor(t / S1); return [100 / 255, 30 / 255, 0, i * (half ? 0.0005 : 0.001)]; }
  t -= n1 * S1;
  if (t < n2 * S2) {
    const i = 1 + Math.floor(t / S2);
    return [(100 - 0.25 * i) / 255, (30 - 0.075 * i) / 255, (0.125 * i) / 255, half ? 0.0005 * i + 0.05 : 0.001 * i + 0.1];
  }
  t -= n2 * S2;
  if (t < n3 * S3) { const i = 101 + Math.floor(t / S3); return [0, 0, (50 - 0.065 * i) / 255, half ? 5e-5 * i + 0.25 : 1e-4 * i + 0.5]; }
  return [0, 0, 0.094118, 0.54];
}

/** Area07: бирюзовое мерцание — 11 шагов по 0.05 с вверх, пауза 0.16, 11 шагов вниз, пауза 0.16 */
function pulse(t: number): RGBA {
  const st = unityWait(0.05), hold = unityWait(0.16), half = 11 * st + hold, P = 2 * half;
  let x = t % P;
  const down = x >= half; if (down) x -= half;
  const k = Math.min(10, Math.floor(x / st));
  return down ? [0.25 - 0.025 * k, 0.3 - 0.03 * k, 0.3 - 0.03 * k, 0.1 - 0.01 * k] : [0.025 * k, 0.03 * k, 0.03 * k, 0.01 * k];
}

export class Weather {
  private rect: Phaser.GameObjects.Rectangle;
  private kind: 'none' | 'sunset1' | 'sunset10' | 'sunset11' | 'storm' | 'pulse' = 'none';
  private t = 0;
  // Area04 (гроза): i — вспышек в серии; таймер до следующего шага корутины
  private i = 0; private wait = 0; private flash = false;

  constructor(scene: Phaser.Scene, depth: number) {
    this.rect = scene.add.rectangle(0, 0, 14.4 * ORIG_U, 25.6 * ORIG_U, 0xffffff, 0).setDepth(depth).setVisible(false);
  }

  owns(o: Phaser.GameObjects.GameObject) { return o === this.rect; }

  /** боя нет — пелену не показываем */
  hide() { this.rect.setVisible(false); }

  /** id — AreaChangeID (Play_Weather_AreaNN): 1 закат, 4 гроза, 7 мерцание, 10 / 11 закат-ночь; прочие — пусто (одно ожидание 1 с) */
  setId(id: number) {
    this.kind = id === 1 ? 'sunset1' : id === 10 ? 'sunset10' : id === 11 ? 'sunset11' : id === 4 ? 'storm' : id === 7 ? 'pulse' : 'none';
    this.t = 0; this.i = 0; this.wait = 0; this.flash = false;
    this.rect.setVisible(false);
  }

  /** zone — Game_AreaID, areaId — AreaChangeID на старте (зоны 2–11 — номер зоны; 12, 13 — 1; 14 — Area_SpecialVal01: 1 или 14) */
  newRun(zone: number, areaId: number) {
    this.setId(zone >= 2 && zone <= 11 ? zone : areaId);
  }

  /** dt — время боя (стоит на паузе); x, y — маг (объект привязан к магу) */
  update(dt: number, x: number, y: number) {
    if (this.kind === 'none') { this.rect.setVisible(false); return; }
    this.t += dt;
    let c: RGBA;
    switch (this.kind) {
      case 'sunset1': c = sunset(this.t, 3, 1, 1, false); break;
      case 'sunset10': c = sunset(this.t, 5, 2, 1, false); break;
      case 'sunset11': c = sunset(this.t, 5, 2, 1, true); break;
      case 'pulse': c = pulse(this.t); break;
      default: c = this.storm(dt);
    }
    const k = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    this.rect.setPosition(x, y).setFillStyle((k(c[0]) << 16) | (k(c[1]) << 8) | k(c[2]), Math.max(0, Math.min(1, c[3]))).setVisible(c[3] > 0);
  }

  /** Area04: Random.Range(0,2) < i → пауза Random.Range(12,52) с (+ звук грома Etc 23 — звуков у нас нет), i = 0;
   *  иначе вспышка белым α 0.05 на 0.1 с, затем α 0 на Random.Range(0.18, 0.32) с, i++. Итого серия из 1–2 вспышек. */
  private storm(dt: number): RGBA {
    this.wait -= dt;
    while (this.wait <= 0) {
      if (this.flash) { this.flash = false; this.wait += unityWait(0.18 + Math.random() * 0.14); this.i++; continue; }
      if (((Math.random() * 2) | 0) < this.i) { this.wait += 12 + ((Math.random() * 40) | 0); this.i = 0; continue; }
      this.flash = true; this.wait += unityWait(0.1);
    }
    return this.flash ? [1, 1, 1, 0.05] : [0, 0, 0, 0];
  }
}
