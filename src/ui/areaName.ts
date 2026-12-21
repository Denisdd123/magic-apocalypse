import { ZONE } from '../data/orig/waves';

// Play_AreaOpen_NameEffect (C_Battle_Manager.c:6257): Text_AreaOpenName (0,150) 720×100, размер 50, белый, по центру +
// Img_AreaOpenNameLine (AreaProgressBarA) 300×5 под текстом (0,−50 от текста, масштаб .88).
// Альфа обоих: i = 0…15 по 0.04 с: i·0.07 (проявление), пауза 0.5 с, затем 1 − i·0.07 (гаснет), потом текст сбрасывается.
// Текст — строка «название» таблицы Dictionary_Explain по AreaChangeID (зоны 1–11: = номер зоны; 12–14: id карты 1…14 → имена зон).
// Показ: конец первого осветления забега (c:5163) и Play_AreaChange после смены пола (c:5917). Нажатий нет.

const B = () => import.meta.env.BASE_URL + 'art/ult/';
let cur: HTMLElement | null = null;

export function hideAreaName() { cur?.remove(); cur = null; }

/** id — AreaChangeID (в зонах 1–11 это номер зоны) */
export function showAreaName(id: number) {
  hideAreaName();
  const name = ZONE[id]?.name;
  const root = document.getElementById('ui');
  if (!name || !root) return;
  const e = document.createElement('div');
  e.className = 'areaname';
  e.innerHTML = `<p></p><i style="background-image:url(${B()}AreaProgressBarA.webp)"></i>`;
  e.querySelector('p')!.textContent = name;
  e.addEventListener('animationend', () => { if (cur === e) hideAreaName(); });
  root.appendChild(e);
  cur = e;
}
