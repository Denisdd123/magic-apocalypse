import { ZONE } from '../data/orig/waves';
import { ZONE_TEXT } from '../data/orig/zones_text';
import { ART_DATA } from '../data/artifacts_data';
import { JOURNAL } from '../data/meta';
import { ZONE_FEE, bestTime, canPayZone, maxZone, zoneCleared } from '../game/Meta';

/**
 * Выбор зоны перед забегом — Field_Area лобби оригинала (A_MainMenu.unity, A_MainMenuInformation_area.c):
 * Button_AreaMoveL/R (спрайты UI_AreaMove_L/R) листают Game_AreaID, «вправо» — только при Game_AreaID < Game_AreaMaxNum (Meta.maxZone);
 * Img_AreaPortrait — AreaPortrait{зона}; Text_AreaExplain; внизу «Войти в зону» (Button_AreaStart).
 * Button_AreaStart_Loop «Бесконечный режим» (Game_BattleLoopON = 1) видна, только если Array_JournalProgress[зона − 1] ≥ 1 (зона пройдена)
 * и зона не 12/13/14 (Button_AreaMoveL/R @0111b2xx); тогда кнопки разъезжаются: PositionX_ButtonAreaStart_A/B = −115 / +115.
 * Положения — по кадру оригинала orig_zone_select.png (1080×2340).
 * Obj_AreaProgress (Area_Information, A_MainMenuInformation_area.c:25935–26045): полоса Img_AreaProgressBar_A (спрайт AreaProgressBarA 202×7 → 450×7,
 * подложка серая 100/100/100, заливка Filled зелёная 80/255/80) заполнена на Array_AreaBestScoreNum[зона] / «일지 조건 값A» (условие записи дневника = JOURNAL.cond);
 * Img_AreaProgressTime (AreaProgressIcon 35×35 → 24×24, цвет 165/255/60) и Text_AreaBestScore «MM : SS» (24 pt, цвет 165/255/60; при MM ≥ 100 сдвиг +10).
 * Полоса показывается всегда (в кадре оригинала — «09 : 04»); рекорд пишет Meta.recordBestTime в конце забега.
 * Зона 14: Field_AreaLevel (Obj_FieldAreaLevel виден только у зоны 14, иначе SetActive(false)) — Button_AreaLevel00/01 (±72, −135; 132×132; рамка AreaLevel_Outline,
 * иконки AreaLevel00 / AreaLevel01(_OFF) 128×128) → A_MainMenuInformation.AreaLevelInf(14, 0|1) @0x1123918: Game_AreaLevel = выбор, выбранная кнопка белая, вторая 0.35 серая;
 * превью Img_AreaLevelPortrait 720×720 в (0, 110) = AreaPortrait14 / AreaPortrait14_Level01; Text_AreaLevelName (0, 412) 26 pt красный FF6E5A «- Хард-режим -» только при 1;
 * рекорд — Array_AreaBestScoreNum[14] / [21], цель полосы: [14] — условие дневника, [21] — 1500 с. Кнопка 1 активна (и иконка AreaLevel01, иначе _OFF),
 * если Array_JournalProgress[14] ≥ 1 (зона 14 пройдена, Area_Information @0x111b0xx). Game_AreaLevel хранит Z_GPGSManager (сохраняется), при входе в зону 14 восстанавливается.
 * Пересчёт канвас → css: x·1.5 + 540, 1020 − y·1.5.
 * Text_AreaEffect (RectTransform (0,−415) 650×80 под Text_AreaExplain (0,−380), Text 19 pt по центру, цвет #00FFC8, rich text; Area_Information c:26145):
 * текст = столбец «구역 효과» Dictionary_Explain (у зоны 6 — «Начальный уровень +10», у остальных пусто); у зоны 14 (и 15) вместо него
 * `<color=#32FFE1>{имя 95} +1</color>` и для зоны 14 ещё `\n<color=#32FFE1>{имя 152} +1</color>` (Dictionary_Ability) — показывается всегда при выборе зоны.
 * Не сделано: зона 15 (в таблице без имени).
 */
/** «구역 효과» (Dictionary_Explain, столбец 2): непустое только у зоны 6 */
const ZONE_EFFECT: Readonly<Record<number, string>> = { 6: 'Начальный уровень +10' };
const KEY = 'ma_zone';
const KEY_LVL = 'ma_arealevel';
/** Game_AreaLevel зоны 14 (0 / 1); 1 доступна, только если зона 14 пройдена (Array_JournalProgress[14] ≥ 1) */
export const zoneAreaLevel = (): 0 | 1 => (localStorage.getItem(KEY_LVL) === '1' && zoneCleared(14) ? 1 : 0);
/** цель полосы уровня 1: константа в AreaLevelInf (_UNK_00735ebc) = 1500 с */
const LEVEL1_GOAL = 1500;
const LAST = 14;
const root = () => document.getElementById('ui')!;
/** Бесконечный режим доступен (условие видимости Button_AreaStart_Loop) */
export const loopAllowed = (z: number) => zoneCleared(z) && z < 12;

/**
 * Obj_AreaSpecialSheet (Button_AreaStart / _Loop @0x1121268 для зон 6 и 14): чёрная полоса, «Войти в зону?», одна кнопка с ценой и крестик
 * (Button_AreaSpecialSheet_OUT). Другой кнопки входа нет — плата обязательна; не хватает — кнопка выключена, цена α 0.75.
 * Списывает вызывающий (Meta.payZoneEntry) в момент старта боя.
 */
export function showZoneFee(z: number, onPay: () => void, onClose: () => void) {
  const f = ZONE_FEE[z], can = canPayZone(z);
  const m = document.createElement('div');
  m.className = 'modal zonefee';
  m.innerHTML = `<div class="zfcv"><i class="zfband"></i><div class="zftext">Войти в зону?</div>
    <button class="zfgo ${f.cur}"${can ? '' : ' disabled'}><img src="art/meta/${f.cur === 'gold' ? 'gold' : 'gem'}.webp" alt=""><span>${f.cost}</span></button>
    <button class="clx" aria-label="Назад"></button></div>`;
  m.querySelector('.zfgo')!.addEventListener('click', () => { m.remove(); onPay(); });
  m.querySelector('.clx')!.addEventListener('click', () => { m.remove(); onClose(); });
  root().appendChild(m);
}

export function showZoneSelect(onPick: (zone: number, loop: boolean) => void, onBack: () => void) {
  const top = Math.min(maxZone(), LAST);
  let z = Math.min(Math.max(1, Number(localStorage.getItem(KEY)) || top), top);
  const m = document.createElement('div');
  m.className = 'modal classsel zonesel';
  m.innerHTML = `<div class="clcv"><button class="clx" aria-label="Назад"></button>
    <button class="zl" aria-label="Предыдущая зона"></button><b class="zname"></b><button class="zr" aria-label="Следующая зона"></button>
    <img class="zpic" alt="">
    <div class="zbar"><i class="zbb"></i><i class="zbf"></i></div><i class="zbico"></i><b class="zbt"></b>
    <div class="zlv"><button class="zlb" data-l="0" aria-label="Сложность 0"><i class="zlo"></i><i class="zli"></i></button><button class="zlb" data-l="1" aria-label="Сложность 1"><i class="zlo"></i><i class="zli"></i></button><b class="zln">- Хард-режим -</b></div>
    <div class="ztext"></div><div class="zeff"></div>
    <div class="zbtns"><button class="go">Войти в зону</button><button class="go loop">Бесконечный режим</button></div></div>`;
  const L = m.querySelector('.zl') as HTMLButtonElement, R = m.querySelector('.zr') as HTMLButtonElement;
  const pic = m.querySelector('.zpic') as HTMLImageElement, btns = m.querySelector('.zbtns')!;
  let lvl: 0 | 1 = zoneAreaLevel();
  const lv = m.querySelector('.zlv') as HTMLElement, lbs = [...m.querySelectorAll<HTMLButtonElement>('.zlb')];
  const draw = () => {
    m.querySelector('.zname')!.textContent = ZONE[z].name;
    const hard = z === 14;
    if (!zoneCleared(14)) lvl = 0;
    const l = hard ? lvl : 0;
    pic.src = `art/zones/AreaPortrait${z}${l ? '_Level01' : ''}.webp`;
    m.classList.toggle('lv', hard);
    lv.hidden = !hard;
    lv.classList.toggle('on1', l === 1);
    lbs.forEach((b, i) => { b.classList.toggle('sel', i === l); b.classList.toggle('off', i === 1 && !zoneCleared(14)); b.disabled = i === 1 && !zoneCleared(14); });
    m.querySelector('.zeff')!.innerHTML = z === 14
      ? [95, 152].map((n) => `<span style="color:#32ffe1">${ART_DATA.find((a) => a.num === n)?.name ?? ''} +1</span>`).join('<br>')
      : ZONE_EFFECT[z] ?? '';
    m.querySelector('.ztext')!.innerHTML = (ZONE_TEXT[z] ?? []).map((t) => `<div>${t}</div>`).join('');
    const best = bestTime(z, l), goal = l === 1 ? LEVEL1_GOAL : JOURNAL.find((e) => e.zone === z)?.cond ?? 0;
    (m.querySelector('.zbf') as HTMLElement).style.width = `${goal > 0 ? Math.min(100, Math.max(0, (best / goal) * 100)) : 0}%`;
    const bt = m.querySelector('.zbt') as HTMLElement, mm = Math.floor(best / 60);
    bt.textContent = `${String(mm).padStart(2, '0')} : ${String(best % 60).padStart(2, '0')}`;
    bt.classList.toggle('wide', mm >= 100);
    L.disabled = z <= 1; R.disabled = z >= top;
    btns.classList.toggle('two', loopAllowed(z));
  };
  lbs.forEach((b, i) => b.addEventListener('click', () => { lvl = i as 0 | 1; localStorage.setItem(KEY_LVL, String(lvl)); draw(); }));
  const go = (loop: boolean) => {
    const start = () => { localStorage.setItem(KEY, String(z)); m.remove(); onPick(z, loop); };
    if (ZONE_FEE[z]) showZoneFee(z, start, () => {}); else start();
  };
  L.addEventListener('click', () => { if (z > 1) { z--; draw(); } });
  R.addEventListener('click', () => { if (z < top) { z++; draw(); } });
  m.querySelector('.go:not(.loop)')!.addEventListener('click', () => go(false));
  m.querySelector('.go.loop')!.addEventListener('click', () => go(true));
  m.querySelector('.clx')!.addEventListener('click', () => { m.remove(); onBack(); });
  draw();
  root().appendChild(m);
}
