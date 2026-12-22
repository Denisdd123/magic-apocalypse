import { CLASS } from '../data/orig';
import { CLASS_IDS, classIcon } from '../game/Classes';

/** Е7: выбор класса перед забегом. Строки 1–4 таблицы Dictionary_Class (главный бонус + 3 мастерства); 5-я «для всех классов» — нет. */
const KEY = 'ma_class';
// Тип Б, решение Дениса 2026-12-22: Арканист — 1 карточка, +2 %/ур.
// data/orig/classes.ts генерируется из таблиц оригинала, поэтому наши тексты (по номеру строки) — здесь
const OUR_LINES: Record<number, Record<number, string>> = {
  6: {
    1: '〔Магическая пуля Lv +1〕 @ Весь магический урон 〈+2%〉 при каждом [1-м] повышении уровня персонажа @ Всегда только 【1】 карточка на выбор, нельзя использовать [восстановление маны]',
    3: 'Получение маны +15%',
    4: 'Приумножение атаки на 20%',
  },
};
const root = () => document.getElementById('ui')!;

/** Разметка строк оригинала: @ — перенос, 〈〉 числа, [] ключевые слова, 〔〕 заголовок, 『』 примечание, 【】 число */
function fmt(t: string) {
  return t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
    .replace(/\s*@\s*/g, '<br>')
    .replace(/〔(.*?)〕/g, '<b class="ct">$1</b>')
    .replace(/〈(.*?)〉/g, '<b class="cn">$1</b>')
    .replace(/【(.*?)】/g, '<b class="cn">$1</b>')
    .replace(/『(.*?)』/g, '<i>$1</i>')
    .replace(/\[(.*?)\]/g, '<span class="ck">$1</span>');
}

/**
 * Вид — как у оригинала (кадр research/screens/ui_compare/orig_class_clean.png 1080×2340): чистый чёрный фон,
 * имя, «N / 3», тонкая линия, главный бонус (заголовок бирюзовый, текст белый), мастерства серым;
 * сетка 5 колонок голых значков (последний неполный ряд — по центру, шире) — выбранный кремовый, остальные серые; внизу «Выбрать», ✕ — назад.
 * Золото и кристаллы слева сверху (мета-валюта) не делаем.
 */
export function showClassSelect(onPick: (id: number) => void, onBack: () => void) {
  let sel = Number(localStorage.getItem(KEY)) || 1;
  if (!CLASS[sel]) sel = 1;
  const m = document.createElement('div');
  m.className = 'modal classsel';
  // центры значков в кадре оригинала: колонки 212…868 (шаг 164), ряды 925 + 228,5·n; неполный последний ряд — шаг 182 по центру, y 1875
  const full = Math.floor(CLASS_IDS.length / 5) * 5, rest = CLASS_IDS.length - full;
  const pos = (i: number) => i < full
    ? [540 + ((i % 5) - 2) * 164, 925 + Math.floor(i / 5) * 228.5]
    : [540 + (i - full - (rest - 1) / 2) * 182, 1875]; // было 925 + 4·228,5 + 80 = 1914 — ряд сидел ниже оригинала (отзыв Дениса)
  m.innerHTML = `<div class="clcv"><button class="clx" aria-label="Назад"></button><div class="clinfo"></div>
    <div class="clgrid">${CLASS_IDS.map((id, i) => {
    const [x, y] = pos(i);
    return `<button class="clitem" data-id="${id}" aria-label="${CLASS[id].name}" style="left:calc(var(--k) * ${x});top:calc(var(--k) * ${y})"><i style="-webkit-mask-image:url(${classIcon(id)});mask-image:url(${classIcon(id)})"></i></button>`;
  }).join('')}</div>
    <button class="go">Выбрать</button></div>`;
  const info = m.querySelector('.clinfo')!;
  const draw = () => {
    m.querySelectorAll('.clitem').forEach((b) => b.classList.toggle('sel', Number((b as HTMLElement).dataset.id) === sel));
    const row = CLASS[sel];
    const ln = row.lines.filter((l) => l.n <= 4).map((l) => ({ ...l, text: OUR_LINES[sel]?.[l.n] ?? l.text }));
    const [head, ...rest] = (ln[0]?.text ?? '').split('@');
    info.innerHTML = `<b class="cname">${row.name}</b><div class="clvl">${ln.length - 1} / 3</div><div class="cline"></div>
      <div class="clbody"><div class="chead">${fmt(head)}</div><div class="cmain">${fmt(rest.join('@'))}</div>
      <div class="cmast">${ln.slice(1).map((l) => `<div>${fmt(l.text)}</div>`).join('')}</div></div>`;
  };
  m.querySelector('.clgrid')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('.clitem') as HTMLElement | null;
    if (!b) return;
    sel = Number(b.dataset.id); draw();
  });
  m.querySelector('.go')!.addEventListener('click', () => { localStorage.setItem(KEY, String(sel)); m.remove(); onPick(sel); });
  m.querySelector('.clx')!.addEventListener('click', () => { m.remove(); onBack(); });
  draw();
  root().appendChild(m);
}
