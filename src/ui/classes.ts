import { CLASS } from '../data/orig';
import { CLASS_IDS, classIcon } from '../game/Classes';

/** Е7: выбор класса перед забегом. Строки 1–4 таблицы Dictionary_Class (главный бонус + 3 мастерства); 5-я «для всех классов» — нет. */
const KEY = 'ma_class';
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

export function showClassSelect(onPick: (id: number) => void, onBack: () => void) {
  let sel = Number(localStorage.getItem(KEY)) || 1;
  if (!CLASS[sel]) sel = 1;
  const m = document.createElement('div');
  m.className = 'modal classsel';
  m.innerHTML = `<h2>Выбор класса</h2><div class="clgrid">${CLASS_IDS.map((id) =>
    `<button class="clitem" data-id="${id}"><img src="${classIcon(id)}" alt=""><span>${CLASS[id].name}</span></button>`).join('')}</div>
    <div class="clinfo"></div><div class="clbtns"><button class="back">Назад</button><button class="go">Играть</button></div>`;
  const info = m.querySelector('.clinfo')!;
  const draw = () => {
    m.querySelectorAll('.clitem').forEach((b) => b.classList.toggle('sel', Number((b as HTMLElement).dataset.id) === sel));
    const row = CLASS[sel];
    const ln = row.lines.filter((l) => l.n <= 4);
    info.innerHTML = `<b class="cname">${row.name}</b>
      <div class="cmain" style="color:${ln[0]?.color ?? '#fff'}">${fmt(ln[0]?.text ?? '')}</div>
      <div class="cmast">${ln.slice(1).map((l) => `<div style="color:${l.color}">◆ ${fmt(l.text)}</div>`).join('')}</div>`;
  };
  m.querySelector('.clgrid')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('.clitem') as HTMLElement | null;
    if (!b) return;
    sel = Number(b.dataset.id); draw();
  });
  m.querySelector('.go')!.addEventListener('click', () => { localStorage.setItem(KEY, String(sel)); m.remove(); onPick(sel); });
  m.querySelector('.back')!.addEventListener('click', () => { m.remove(); onBack(); });
  draw();
  root().appendChild(m);
  m.querySelector('.clitem.sel')?.scrollIntoView({ block: 'nearest' });
}
