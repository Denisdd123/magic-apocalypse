import { ZONE } from '../data/orig/waves';
import { ZONE_TEXT } from '../data/orig/zones_text';
import { maxZone, zoneCleared } from '../game/Meta';

/**
 * Выбор зоны перед забегом — Field_Area лобби оригинала (A_MainMenu.unity, A_MainMenuInformation_area.c):
 * Button_AreaMoveL/R (спрайты UI_AreaMove_L/R) листают Game_AreaID, «вправо» — только при Game_AreaID < Game_AreaMaxNum (Meta.maxZone);
 * Img_AreaPortrait — AreaPortrait{зона}; Text_AreaExplain; внизу «Войти в зону» (Button_AreaStart).
 * Button_AreaStart_Loop «Бесконечный режим» (Game_BattleLoopON = 1) видна, только если Array_JournalProgress[зона − 1] ≥ 1 (зона пройдена)
 * и зона не 12/13/14 (Button_AreaMoveL/R @0111b2xx); тогда кнопки разъезжаются: PositionX_ButtonAreaStart_A/B = −115 / +115.
 * Положения — по кадру оригинала orig_zone_select.png (1080×2340); прогресс-полоска и лучшее время (Obj_AreaProgress) не сделаны.
 * Не сделано: Button_AreaLevel0/1 (сложность зоны 14), зона 15 (в таблице без имени).
 */
const KEY = 'ma_zone';
const LAST = 14;
const root = () => document.getElementById('ui')!;
/** Бесконечный режим доступен (условие видимости Button_AreaStart_Loop) */
export const loopAllowed = (z: number) => zoneCleared(z) && z < 12;

export function showZoneSelect(onPick: (zone: number, loop: boolean) => void, onBack: () => void) {
  const top = Math.min(maxZone(), LAST);
  let z = Math.min(Math.max(1, Number(localStorage.getItem(KEY)) || top), top);
  const m = document.createElement('div');
  m.className = 'modal classsel zonesel';
  m.innerHTML = `<div class="clcv"><button class="clx" aria-label="Назад"></button>
    <button class="zl" aria-label="Предыдущая зона"></button><b class="zname"></b><button class="zr" aria-label="Следующая зона"></button>
    <img class="zpic" alt="">
    <div class="ztext"></div>
    <div class="zbtns"><button class="go">Войти в зону</button><button class="go loop">Бесконечный режим</button></div></div>`;
  const L = m.querySelector('.zl') as HTMLButtonElement, R = m.querySelector('.zr') as HTMLButtonElement;
  const pic = m.querySelector('.zpic') as HTMLImageElement, btns = m.querySelector('.zbtns')!;
  const draw = () => {
    m.querySelector('.zname')!.textContent = ZONE[z].name;
    pic.src = `art/zones/AreaPortrait${z}.webp`;
    m.querySelector('.ztext')!.innerHTML = (ZONE_TEXT[z] ?? []).map((t) => `<div>${t}</div>`).join('');
    L.disabled = z <= 1; R.disabled = z >= top;
    btns.classList.toggle('two', loopAllowed(z));
  };
  const go = (loop: boolean) => { localStorage.setItem(KEY, String(z)); m.remove(); onPick(z, loop); };
  L.addEventListener('click', () => { if (z > 1) { z--; draw(); } });
  R.addEventListener('click', () => { if (z < top) { z++; draw(); } });
  m.querySelector('.go:not(.loop)')!.addEventListener('click', () => go(false));
  m.querySelector('.go.loop')!.addEventListener('click', () => go(true));
  m.querySelector('.clx')!.addEventListener('click', () => { m.remove(); onBack(); });
  draw();
  root().appendChild(m);
}
