import { ZONE } from '../data/orig/waves';
import { ZONE_TEXT } from '../data/orig/zones_text';
import { maxZone } from '../game/Meta';

/**
 * Выбор зоны перед забегом — A_MainMenuInformation оригинала (Obj_FieldArea): Button_AreaMoveL/R листают Game_AreaID,
 * «вправо» активна только при Game_AreaID < Game_AreaMaxNum (Button_AreaMoveL @01123728, ZONES.md).
 * Game_AreaMaxNum = самая дальняя открытая зона (Z_GPGSManager.MainMenu_Inf: запись журнала N → зона N+1), см. Meta.maxZone.
 * Вид — пока в стиле окна классов (рамка/кнопки), лобби оригинала не перемерено (ZONES.md, А2).
 * Не сделано: Button_AreaStart_Loop (бесконечный режим с меню), Button_AreaLevel0/1 (сложность зоны 14), зона 15 (в таблице без имени).
 */
const KEY = 'ma_zone';
const LAST = 14;
const root = () => document.getElementById('ui')!;

export function showZoneSelect(onPick: (zone: number) => void, onBack: () => void) {
  const top = Math.min(maxZone(), LAST);
  let z = Math.min(Math.max(1, Number(localStorage.getItem(KEY)) || top), top);
  const m = document.createElement('div');
  m.className = 'modal classsel zonesel';
  m.innerHTML = `<div class="clcv"><button class="clx" aria-label="Назад"></button>
    <div class="zinfo"></div>
    <div class="zarrows"><button class="zl" aria-label="Предыдущая зона">◀</button><button class="zr" aria-label="Следующая зона">▶</button></div>
    <button class="go">Начать</button></div>`;
  const info = m.querySelector('.zinfo')!;
  const L = m.querySelector('.zl') as HTMLButtonElement, R = m.querySelector('.zr') as HTMLButtonElement;
  const draw = () => {
    info.innerHTML = `<div class="clvl">Зона ${z} / ${top}</div><b class="cname">${ZONE[z].name}</b><div class="cline"></div>
      <div class="ztext">${(ZONE_TEXT[z] ?? []).map((t) => `<div>${t}</div>`).join('')}</div>`;
    L.disabled = z <= 1; R.disabled = z >= top;
  };
  L.addEventListener('click', () => { if (z > 1) { z--; draw(); } });
  R.addEventListener('click', () => { if (z < top) { z++; draw(); } });
  m.querySelector('.go')!.addEventListener('click', () => { localStorage.setItem(KEY, String(z)); m.remove(); onPick(z); });
  m.querySelector('.clx')!.addEventListener('click', () => { m.remove(); onBack(); });
  draw();
  root().appendChild(m);
}
