import { RARITY, SYNERGIES, artifactById, coinsNow, synergiesOf, type ArtifactDef, type SynergyDef } from '../game/Artifacts';
import { SYNERGY } from '../data/orig/synergies';
import { ABILITY } from '../data/orig/abilities';
import { showPause } from './screens';
import { W } from '../game/World';
import { clearModals, icon } from './ui';

// Окно сундука, описание синергий, всплывающие уведомления.

const root = () => document.getElementById('ui')!;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));

/**
 * Картинка артефакта/синергии: если у записи есть поле icon (ключ картинки 2.0) и такая текстура
 * загружена — <img>, иначе emoji. cls — класс обёртки.
 */
export function artIcon(a: { emoji: string }, cls = 'aic') {
  const key = (a as any).icon as string | undefined;
  const src = key ? icon(key) : '';
  return src ? `<span class="${cls} img"><img src="${src}" alt=""></span>` : `<span class="${cls}">${a.emoji}</span>`;
}

/** значок валюты — наши картинки меты (art/meta), не эмодзи */
const curIcon = (gold: boolean) => `<img class="obcur" src="art/meta/${gold ? 'gold' : 'gem'}.webp" alt="">`;

function div(cls: string, html = '') {
  const e = document.createElement('div');
  e.className = cls; e.innerHTML = html;
  return e;
}

/** Разметка текстов оригинала (ui.md §Magic Upgrade): скобки → цвета X_TextColor, « @ » → перенос, ##N## → имя артефакта */
const BR: [string, string, string][] = [['【', '】', '#FF6464'], ['[', ']', '#FFEB9B'], ['〈', '〉', '#B9FF32'], ['『', '』', '#EB96FF'], ['《', '》', '#6EDCFF'], ['〔', '〕', '#32FFE1'], ['{', '}', '#FF76DE']];
export function markup(raw: string) {
  let t = esc(raw).replace(/##(\d+)##/g, (_, n) => ABILITY[+n]?.name ?? '');
  for (const [a, b, c] of BR) t = t.split(a).join(`<span style="color:${c}">`).split(b).join('</span>');
  return t.replace(/ @ /g, '<br>');
}
/** Строки с цветами оригинала (цвет строки — из таблицы) */
export function linesHtml(lines: readonly { color: string; text: string }[]) {
  return lines.filter((l) => l.text && l.text !== '`').map((l) => `<div style="color:${l.color}">${markup(l.text)}</div>`).join('');
}

/** Описание синергии: эффект и список частей (имеющиеся — подсвечены) */
export function synergyHtml(syn: SynergyDef, highlight: string[] = []) {
  const parts = syn.parts.map((p) => {
    const a = artifactById(p);
    const cls = W.artifacts.has(p) ? 'own' : highlight.includes(p) ? 'here' : '';
    return `<div class="part ${cls}">${artIcon(a, 'pi')}${esc(a.name)}</div>`;
  }).join('');
  const done = W.artifacts.synergies.has(syn.id);
  return `<div class="syn ${done ? 'done' : ''}"><div class="sh">${artIcon(syn, 'se')}<b>${esc(syn.name)}</b>${done ? '<i>активна</i>' : ''}</div>
    <div class="stext">${SYNERGY[syn.num]?.lines.length ? linesHtml(SYNERGY[syn.num].lines) : syn.text.map(esc).join('<br>')}</div><div class="parts">${parts}</div></div>`;
}

export function synergyPopup(syn: SynergyDef, highlight: string[]) {
  // Д6: название и крупный значок сверху, ниже описание и состав (значок + имя по строке)
  const p = div('modal synpop', `<button class="close">✕</button>${synergyHtml(syn, highlight)}`);
  // Е13: у «Мастерства» — без префикса в заголовке, крупная картинка, эффект после состава (по отзыву, отступление)
  if (syn.name.startsWith('Мастерство : ')) {
    p.classList.add('mastery');
    p.querySelector('.sh b')!.textContent = syn.name.slice('Мастерство : '.length);
  }
  p.querySelector('.close')!.addEventListener('click', () => p.remove());
  p.addEventListener('click', (e) => { if (e.target === p) p.remove(); });
  root().appendChild(p);
}

/**
 * Значок синергии с кольцом прогресса (X_Select_SynergyShow.Start_SynergyShow @0x1247f3c):
 * кольцо SynergyNum<макс> — сзади серое (.263,.263,.271), спереди (.992,.992,.921) с радиальной заливкой
 * от верха по часовой = есть/нужно; в сундуке и у торговца (+1) — показанный предмет уже засчитан.
 * Не собрана: портрет α .85, кольцо α .65; собрана — оба α 1.
 */
export function synChip(s: SynergyDef, plus: 0 | 1) {
  const row = SYNERGY[s.num];
  const max = row.count;
  let n = row.artifacts.filter((x) => W.artifacts.hasNum(x)).length + plus;
  if (W.artifacts.synergies.has(s.id)) n = max;
  const f = Math.min(1, n / max);
  // полный адрес: «/art/…» на Pages (подпапка репо) даёт 404, а относительный в CSS-переменной считается от assets/
  const ring = `url('${new URL(`art/ui/synnum${Math.min(5, Math.max(1, max))}.webp`, document.baseURI).href}')`;
  // Img_SynergySheetGround: плашка Sheet_Artifact 190×225 под значком, чёрная; собрана — (.035,.035,.035)
  const sheet = `url('${new URL('art/ui/sheet_artifact.webp', document.baseURI).href}')`;
  return `<button class="chip syn${f >= 1 ? ' full' : ''}" data-s="${s.id}" title="${esc(s.name)}" style="--f:${f};--ring:${ring};--sheet:${sheet}">${artIcon(s, 'ci')}<i class="snb"></i><i class="snw"><i class="snf"></i></i></button>`;
}

/** «□» в строках таблицы: строка 6 — текущий показатель артефакта (нет артефакта — строки нет); 218/222 — мана за покупку */
function fillBox(num: number, lines: readonly { n?: number; color: string; text: string }[]) {
  return lines.flatMap((l) => {
    if (!l.text.includes('□')) return [l];
    let v: number | undefined;
    if (num === 218 || num === 222) v = coinsNow(num);
    else { const c = W.artifacts?.curValue(num); if (c !== undefined) v = Math.round(c * 1000) / 10; }
    return v === undefined ? [] : [{ ...l, text: l.text.replace('□', v.toLocaleString('ru-RU')) }];
  });
}

export function artifactText(a: ArtifactDef) {
  const row = ABILITY[a.num];
  if (row?.lines.length) return linesHtml(fillBox(a.num, row.lines)); // цвета строк и скобок — из таблицы оригинала
  return a.text.map((t) => `<div>${esc(t)}</div>`).join('');
}

// ---------------- Сундук ----------------
/** Названия и цвета заголовка по типу сундука (ui.md §5) */
const CHEST: Record<number, [string, string]> = {
  5: ['Сундук с сокровищами', '#ffdc9e'], 6: ['Чёрный ящик', '#ffe7cb'], 7: ['Хранилище реликвий', '#fff0f4'],
  9: ['Обелиск', '#f0e6d6'], 10: ['Обелиск', '#f0e6d6'], 11: ['Сломанный обелиск', '#a0a0a0'],
};

/**
 * Play_ChestEffect / Play_ChestLuckEffect (V_Artifact_Manager @01231880 / @01231a98): полноэкранная заливка Img_EffectGround_Chest
 * (720×1280, без спрайта — белая) при открытии окна (Create_Artifact, рядом с Play_LimitGround). Шаг 0.03 с (realtime):
 * обычный сундук — цвет (1, 1, .8), 11 кадров, α .1 − .01·i; «удача» (IsChestLuck: чёрный ящик, обелиски 9/10) — (1, .95, .75), 13 кадров, α .12 − .01·i.
 * Кадры с i=0 и далее; после последнего — выключается.
 */
function chestEffect(el: HTMLElement, luck: boolean) {
  const n = luck ? 13 : 11, a0 = luck ? 0.12 : 0.1;
  el.style.background = luck ? 'rgb(255,242,191)' : 'rgb(255,255,204)';
  let i = 0;
  const step = () => {
    if (!el.isConnected || i >= n) { el.remove(); return; }
    el.style.opacity = String(Math.round((a0 - 0.01 * i) * 100) / 100);
    i++;
    setTimeout(step, 30);
  };
  step();
}

export interface ChestOpts { type: number; title?: string; keys: number; onReroll?: () => void; ob?: { gold: boolean; cost: number; left: number; can: boolean; onYes: () => void }; onDiscard: () => void; onQuit?: () => void }

export function showChest(choices: ArtifactDef[], onPick: (a: ArtifactDef) => void, opts: ChestOpts) {
  clearModals();
  const [title, color] = CHEST[opts.type];
  const m = div(opts.type >= 9 ? 'modal chest obelisk' : 'modal chest', `
    <div class="cfx"></div>
    <div class="cbg"><i></i><i></i><i></i><i></i></div>
    <button class="cbtn cexcl" aria-label="Характеристики">!</button>
    <button class="cbtn cman" aria-label="Пауза"><img src="art/ui/chest_man.webp" alt=""></button>
    <button class="close" aria-label="Оставить">✕</button>
    <h1 class="ctitle" style="color:${color}">${opts.title ?? title}</h1>
    <div class="cline"></div>
    <div class="ccards"></div>
    <div class="cinfo"><div class="hint">Выберите желаемый артефакт</div></div>
    <button class="take get" disabled>Получить</button>${opts.onReroll ? `<button class="take reroll">Обновить <span>(Доступно: ${opts.keys})</span></button>` : ''}${opts.ob ? `<button class="take reroll obx"${opts.ob.can ? '' : ' disabled'}>Обновить <span>(${curIcon(opts.ob.gold)} ${opts.ob.cost}) · ${curIcon(opts.ob.gold)} ${opts.ob.left.toLocaleString('ru-RU')}</span></button>` : ''}`);
  chestEffect(m.querySelector<HTMLElement>('.cfx')!, opts.type === 6 || opts.type >= 9 && opts.type <= 10);
  const cards = m.querySelector('.ccards')!;
  const info = m.querySelector('.cinfo')!;
  const take = m.querySelector('.take') as HTMLButtonElement;
  let sel: ArtifactDef | null = null;
  let locked = true;
  setTimeout(() => (locked = false), 300);
  const ids = choices.map((c) => c.id);

  /** x слотов по числу (ui.md §5, таблица 0x654009), y = 180 */
  const XS: number[][] = [[], [0], [-110, 110], [-212, 0, 212], [-252, -84, 84, 252]]; // на весь экран: 1–3 карточки x1, 4 — x.8 с зазором
  const xs = XS[Math.min(choices.length, 4)];
  if (choices.length >= 4) cards.classList.add('n4');
  choices.forEach((a, i) => {
    const c = div('ccard r-' + a.rarity, artIcon(a));
    c.style.setProperty('--cx', String(xs[i] ?? 0));
    c.style.setProperty('--rc', RARITY[a.rarity].frame);
    c.style.setProperty('--rbg', RARITY[a.rarity].bg);
    c.addEventListener('click', () => {
      if (locked) return;
      sel = a; take.disabled = false;
      cards.querySelectorAll('.ccard').forEach((x) => x.classList.remove('sel'));
      c.classList.add('sel');
      const syns = synergiesOf(a.id);
      // одной колонкой до кнопки «Получить»: длинное описание не ложится под значки синергий и кнопку (отзыв iPhone 2026-12-13)
      info.innerHTML = `<div class="cbox"><div class="aname">${esc(a.name)}</div><div class="arar" style="color:${RARITY[a.rarity].color}">${RARITY[a.rarity].name}</div>
        <div class="atext">${artifactText(a)}</div>
        <div class="synchips">${syns.map((s) => synChip(s, 1)).join('')}</div></div>`;
      info.querySelectorAll<HTMLButtonElement>('.chip').forEach((b) => b.addEventListener('click', () => {
        synergyPopup(SYNERGIES.find((s) => s.id === b.dataset.s)!, ids);
      }));
    });
    cards.appendChild(c);
  });
  take.addEventListener('click', () => { if (!sel) return; clearModals(); onPick(sel); });
  // Button_StatusGuide_IN («!», характеристики) и Button_Stop_Artifact (человечек) — пауза поверх сундука; окно сундука
  // на время паузы снимаем со страницы (showPause чистит все окна) и возвращаем по «Продолжить»
  const openPause = () => { if (locked) return; m.remove(); showPause(() => root().appendChild(m), () => (opts.onQuit ?? opts.onDiscard)()); };
  m.querySelector('.cexcl')!.addEventListener('click', openPause);
  m.querySelector('.cman')!.addEventListener('click', openPause);
  m.querySelector('.reroll:not(.obx)')?.addEventListener('click', () => { if (!locked) opts.onReroll!(); });
  // Button_Obelisk_Change → Obj_FieldObeliskChange: «Перебросить [Реролл], чтобы изменить варианты?» (БС стр. 29) — цена / «Назад» (OUT)
  m.querySelector('.obx')?.addEventListener('click', () => {
    if (locked || !opts.ob) return;
    const ob = opts.ob, cur = curIcon(ob.gold);
    const f = div('obconfirm', `<div class="obbox"><p>Перебросить <span style="color:#ffeb9b">[Реролл]</span>, чтобы изменить варианты?</p>
      <button class="take obyes">${cur} ${ob.cost}</button><button class="take obno">Назад</button></div>`);
    f.querySelector('.obno')!.addEventListener('click', () => f.remove());
    f.querySelector('.obyes')!.addEventListener('click', () => { f.remove(); clearModals(); ob.onYes(); });
    m.appendChild(f);
  });
  m.querySelector('.close')!.addEventListener('click', () => { if (locked) return; clearModals(); opts.onDiscard(); });
  root().appendChild(m);
}

// ---------------- Уведомление ----------------
export function toast(html: string, ms = 2600) {
  const t = div('toast', html);
  root().appendChild(t);
  setTimeout(() => t.classList.add('out'), ms - 400);
  setTimeout(() => t.remove(), ms);
}

// ---------------- Связь (артефакт 202) ----------------
/** Выбор изученного атакующего заклинания; закрыть без выбора нельзя */
export function showBond(list: { id: string; name: string; icon: string }[], onPick: (id: string) => void) {
  clearModals();
  const m = div('modal chest', `
    <div class="cbg"><i></i><i></i><i></i><i></i></div>
    <h1 class="ctitle" style="color:#fff096">Связь</h1>
    <div class="cline"></div>
    <div class="bondhint">Выберите заклинание: его урон +240%</div>
    <div class="bondlist"></div>`);
  let locked = true;
  setTimeout(() => (locked = false), 300);
  for (const sp of list) {
    const b = document.createElement('button');
    b.className = 'bonditem';
    b.innerHTML = `<img src="${icon(sp.icon)}" alt=""><span>${esc(sp.name)}</span>`;
    b.addEventListener('click', () => { if (locked) return; clearModals(); onPick(sp.id); });
    m.querySelector('.bondlist')!.appendChild(b);
  }
  root().appendChild(m);
}
