// Бестиарий (Отзыв №5, П3): все заклинания, комбинации, артефакты, синергии и враги.
// Денис листает, ставит пометку «хорошо / вид не так / работает не так» и пишет замечание.
// Пометки живут в localStorage; кнопка «Отчёт» собирает их в текст, который можно скопировать или отправить.
import { ART } from '../data/art';
import { ICON_ORIG } from '../data/icons_orig';
import { SPELLS, COMBOS, SPELL_BY_ID, type ComboData } from '../data/spells_data';
import { ART_DATA, SYN_DATA } from '../data/artifacts_data';
import { UNIT_STAT, ABILITY } from '../data/orig';
import { MOB_METRIC, MOB_SPRITE, mobFile, ucolor } from '../game/mobLook';
import { CHECK_QUEUE, CHECK_ORIG } from '../data/check_queue';
import { ULT_DONE, ULT_NUMS, ultPortrait } from '../data/ult';

type Flag = 'ok' | 'look' | 'mech';
interface Mark { f: Flag[]; note: string; t: number }
interface Entry { key: string; tab: TabId; num: string; name: string; img: string; big?: boolean; tint?: string; sub: string; body: string }
type TabId = 'spell' | 'combo' | 'ult' | 'art' | 'syn' | 'mob' | 'area';
/** вкладка списка: обычные + «Проверка» (очередь CHECK_QUEUE) */
type ListTab = TabId | 'chk';

const TABS: [TabId, string][] = [['spell', 'Заклинания'], ['combo', 'Комбинации'], ['ult', 'Ультимейты'], ['art', 'Артефакты'], ['syn', 'Синергии'], ['mob', 'Враги'], ['area', 'Смена зоны']];
const TAB_ONE: Record<TabId, string> = { spell: 'Заклинание', combo: 'Комбинация', ult: 'Ультимейт', art: 'Артефакт', syn: 'Синергия', mob: 'Враг', area: 'Зона' };
const FLAGS: [Flag, string][] = [['ok', 'Всё хорошо'], ['look', 'Вид не так'], ['mech', 'Работает не так']];
const LS = 'ma-bestiary-v1';
/** выбранные свойства заклинаний для режима проверки: { id заклинания: [id свойств] } */
const LS_PROPS = 'ma-test-props';
export const testProps = (sid: number): number[] => { try { return JSON.parse(localStorage.getItem(LS_PROPS) || '{}')[sid] ?? []; } catch { return []; } };
const setTestProps = (sid: number, ids: number[]) => { let o: Record<number, number[]> = {}; try { o = JSON.parse(localStorage.getItem(LS_PROPS) || '{}'); } catch { /* пусто */ } o[sid] = ids; localStorage.setItem(LS_PROPS, JSON.stringify(o)); };

const esc = (s: string | undefined) => (s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Как в игре (GameScene.preload): сначала портрет оригинала, иначе наша картинка */
const artUrl = (k: string) => ICON_ORIG[k] ?? ART[k] ?? '';
const comboKey = (c: ComboData) => 'combo_' + String(c.id).padStart(2, '0') + '_' + c.en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const GRADE = ['', 'обычный', 'необычный', 'редкий', 'эпический', 'легендарный'];
const GRADE_C = ['#aaa', '#cfcfcf', '#8fe08a', '#8cc4ff', '#c98cff', '#ffcf5a'];

/** Русские имена юнитов (UnitStat.nameKr → перевод) */
export const MOB_RU: Record<number, string> = {
  1: 'Рой (малый)', 6: 'Рой (средний)', 7: 'Миньон', 8: 'Жалящий', 11: 'Рой (большой)', 12: 'Дрон', 13: 'Перехватчик', 14: 'Каратель',
  16: 'Улей', 17: 'Пыль', 18: 'Неистовый', 19: 'Горизонт', 21: 'Мина', 22: 'Вой', 23: 'Фантом', 24: 'Трупер', 26: 'Атлас', 27: 'Оверлорд',
  28: 'Голиаф', 29: 'Страж', 31: 'Скарабей', 32: 'Порча', 33: 'Серафим', 34: 'Окулус', 35: 'Человек', 36: 'Фея', 37: 'Дух', 38: 'Демон',
  39: 'Тыква', 40: 'Слуга', 41: 'Цитадель (босс)', 42: 'Немезида (босс)', 43: 'Апостол (босс)', 44: 'Амадей (босс)', 45: 'Наблюдатель (босс)', 46: 'Ревенант (босс)',
};

function entries(): Entry[] {
  const out: Entry[] = [];
  for (const s of SPELLS) {
    // свойства — выбор для проверки в игре (по одному на уровень; «—» = без свойства)
    const props = Object.entries(s.props).map(([lv, ps]) => `<div class="bst-prow" data-lv="${lv}"><span class="bst-mut">ур. ${lv}</span><button data-p="0">—</button>${ps.map((p) => `<button data-p="${p.id}">${esc(p.name)}</button>`).join('')}</div>`).join('');
    out.push({ key: 'spell:' + s.id, tab: 'spell', num: String(s.id), name: s.name, img: artUrl('spell_' + s.key), sub: `макс. ур. ${s.maxLevel}`,
      body: `<p>${esc(s.desc)}</p><p class="bst-mut">${esc(s.base.note)}</p>${props ? `<h4>Свойства для проверки</h4><div class="bst-props" data-sid="${s.id}">${props}</div>` : ''}` });
  }
  // ультимейты (궁극기): по слияниям с условием-классом; «сделан» — есть ветка в заклинании (ULTIMATES.md)
  for (const c of COMBOS) {
    const u = c.ultimate;
    if (!u || !u.classId) continue;
    const done = ULT_DONE.has(c.id);
    out.push({ key: 'ult:' + c.id, tab: 'ult', num: String(c.id), name: u.name, img: ultPortrait(c.id), big: true,
      sub: `${esc(c.name)} · ${u.classId === 25 ? 'подопытный «Тыквоголовый Джек»' : `класс и подопытный «${esc(u.className)}»`}`,
      body: `<p>${esc(u.text)}</p>${ULT_NUMS[c.id] ? `<h4>Числа</h4><ul>${ULT_NUMS[c.id].full.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}<p class="bst-mut">Открывается: пройдено 12 зон, изучено слияние «${esc(c.name)}», 99 уровень. Проверка: класс из условия, слияние и 99 уровень сразу — нажми на экран, листай, «Изучить».</p>${done ? '' : '<p class="bst-chk">Эффект ульты ещё не сделан — экран выбора проверить можно, усиления нет.</p>'}` });
  }
  for (const c of COMBOS) {
    const nm = (id: number) => SPELL_BY_ID[id]?.name ?? ABILITY[id]?.name ?? '?';
    const side = (x: ComboData['base']) => `${esc(nm(x.spell))}${x.prop && x.prop !== x.spell ? ` — «${esc(x.propName)}»` : ''}`;
    const glob = !c.base.spell && !c.donor.spell;
    const mods = c.mods.map((m) => `<li>${esc(m.text)}</li>`).join('');
    const mech = c.mechanics.map((m) => `<li>${esc(m)}</li>`).join('');
    out.push({ key: 'combo:' + c.id, tab: 'combo', num: String(c.id), name: c.name, img: artUrl(comboKey(c)), big: true,
      sub: glob ? 'Сверхразум (26) + ровно 2 слияния' : `${esc(nm(c.base.spell))} + ${esc(nm(c.donor.spell))}`,
      body: `${glob ? '<p><b>Условие:</b> изучено слияние 26 «Сверхразум» и всего ровно 2 слияния (Button_MagicCom_Decision). Своих основы и донора нет.</p>' : `<p><b>Основа:</b> ${side(c.base)}<br><b>Донор:</b> ${side(c.donor)}</p>`}${mods ? `<h4>Изменения</h4><ul>${mods}</ul>` : ''}${mech ? `<h4>Механика</h4><ul>${mech}</ul>` : ''}${c.ultimate ? `<p class="bst-mut">Ультимейт (${esc(c.ultimate.className)}): ${esc(c.ultimate.name)}</p>` : ''}` });
  }
  for (const a of ART_DATA) {
    out.push({ key: 'art:' + a.num, tab: 'art', num: String(a.num), name: a.name, img: artUrl(a.icon), sub: `<span style="color:${GRADE_C[a.grade] ?? '#aaa'}">${GRADE[a.grade] ?? ''}</span>`,
      body: `<ul>${a.text.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` });
  }
  const artName = new Map(ART_DATA.map((a) => [a.num, a.name]));
  for (const s of SYN_DATA) {
    out.push({ key: 'syn:' + s.num, tab: 'syn', num: String(s.num), name: s.name, img: artUrl(s.icon), sub: `${s.parts.length} артефакта`,
      body: `<ul>${s.text.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><h4>Состав</h4><p>${s.parts.map((p) => esc(artName.get(p) ?? '№' + p)).join(', ')}</p>` });
  }
  for (const u of Object.values(UNIT_STAT)) {
    if (!u.hp) continue;
    const sid = MOB_SPRITE[u.id] ?? u.id;
    out.push({ key: 'mob:' + u.id, tab: 'mob', num: String(u.id), name: MOB_RU[u.id] ?? u.nameKr, img: MOB_METRIC[sid] ? mobFile(sid, MOB_METRIC[sid][2] >> 1) : '', big: u.id >= 41, tint: '#' + ucolor(u.id, 1).toString(16).padStart(6, '0'),
      sub: `HP ${u.hp} · атака ${u.attack}`,
      body: `<p>HP (база): <b>${u.hp}</b><br>Атака: <b>${u.attack}</b><br>Скорость: <b>${u.moveSpeed}</b><br>Размер: <b>${u.size}%</b><br>Мана за убийство: <b>${u.mana}</b>${u.debuffResist ? `<br>Сопротивление эффектам: <b>${u.debuffResist}%</b>` : ''}</p><p class="bst-mut">Код оригинала: ${esc(u.nameKr)}, способности ${u.abilities.join(', ') || '—'}</p>` });
  }
  // быстрый вход в зоны со сменой карты: забег в зоне, обелиск через 1 с (зона 14 — свой стартовый обелиск 9), второй — через 20 с
  const AREAS: [string, string, string][] = [
    ['area:2:0', '2', 'Лаборатория: через 1 с волна-зачистка — пол на 0.2 с темнеет и краснеет (×#ff665c) вместо дымки; через 20 с возвращается'],
    ['area:12:0', '12', 'Виртуальная экосистема: карты 1 → SV02 → SV03 → SV04 → 12 по кругу'],
    ['area:13:0', '13', 'Глубинная зона: 1 → SV02…SV04 → 12 → SV05…SV07 → 12 → 13 …'],
    ['area:14:0', '14', 'Терра, уровень 0: старт на карте 1, обелиск 9 → SV02, затем SV03, SV04, 12, 13 …'],
    ['area:14:1', '14+', 'Терра, уровень 1: старт на карте 14 (Land14, поворот тайлов), затем SV03, SV04, 13, 14 …'],
  ];
  for (const [key, num, text] of AREAS) out.push({ key, tab: 'area', num, name: num === '14+' ? 'Зона 14, ур. 1' : `Зона ${num}`, img: '', sub: 'смена карты', body: `<p>${esc(text)}</p><p class="bst-mut">Подбери обелиск рядом с магом: чёрная плёнка, новый пол и погода, через ~4 с перебросятся цены торговца (скидка 75–79 % на один товар).</p>` });
  return out;
}

/** Картинка; у врагов — белый спрайт × цвет зоны 1 (как setTint в игре) */
const pic = (e: Entry, cls: string) => {
  const img = `<img class="${cls}" src="${e.img}" loading="lazy" alt="">`;
  return e.tint ? `<span class="bst-tint" style="--c:${e.tint}">${img}</span>` : img;
};

const load = (): Record<string, Mark> => { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; } };
const save = (m: Record<string, Mark>) => localStorage.setItem(LS, JSON.stringify(m));
const marked = (m?: Mark) => !!m && (m.f.length > 0 || m.note.trim() !== '');
const flagDot = (m?: Mark) => !marked(m) ? '' : m!.f.includes('look') || m!.f.includes('mech') ? '<i class="bst-dot bad"></i>' : m!.f.includes('ok') ? '<i class="bst-dot ok"></i>' : '<i class="bst-dot note"></i>';

const CSS = `
.bst{position:fixed;inset:0;z-index:80;background:#070607;color:#ebe7df;font-family:var(--font);display:flex;flex-direction:column;padding:calc(var(--safe-top) + 8px) calc(var(--safe-right) + 10px) calc(var(--safe-bottom) + 8px) calc(var(--safe-left) + 10px);-webkit-user-select:text;user-select:text}
.bst-top{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.bst-top h2{flex:1;margin:0;font-family:var(--head);font-weight:500;font-size:22px;color:#f3efe7}
.bst button,.bst-det button{width:auto;min-width:0;white-space:nowrap;flex:none;font-family:var(--font);background:#141214;color:#ebe7df;border:1px solid #3a3438;border-radius:6px;padding:7px 11px;font-size:14px}
.bst-tabs{display:flex;gap:4px;overflow-x:auto;padding-bottom:6px;flex:none}
.bst-tabs button{white-space:nowrap;font-size:13px;padding:6px 9px}
.bst-tabs button.on{background:#3a2a14;border-color:#d8b46a;color:#f3efe7}
.bst-tabs b{color:#d0293d;font-weight:400}
.bst-filter{display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:13px;color:#8c867d}
.bst-filter input[type=search]{flex:1;min-width:0;background:#0f0d0f;color:#ebe7df;border:1px solid #3a3438;border-radius:6px;padding:6px 8px;font-size:14px}
.bst-grid{flex:1;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px;align-content:start;-webkit-overflow-scrolling:touch}
.bst .bst-cell{white-space:normal;width:auto;flex:initial;overflow-wrap:anywhere;min-width:0;position:relative;background:#000;border:1px solid #262225;border-radius:8px;padding:6px 4px;text-align:center;font-size:12px;line-height:1.2}
.bst-cell img{width:64px;height:64px;object-fit:contain;display:block;margin:0 auto 4px;image-rendering:auto}
.bst-cell .n{color:#8c867d;font-size:10px}
.bst-dot{position:absolute;right:5px;top:5px;width:10px;height:10px;border-radius:50%}
.bst-dot.ok{background:#9fe08a}.bst-dot.bad{background:#d0293d}.bst-dot.note{background:#d8b46a}
.bst-det{position:fixed;inset:0;z-index:81;background:#070607;overflow-y:auto;padding:calc(var(--safe-top) + 8px) calc(var(--safe-right) + 14px) calc(var(--safe-bottom) + 16px) calc(var(--safe-left) + 14px);color:#ebe7df;font-family:var(--font);font-size:15px;line-height:1.4}
.bst-det .hd{display:flex;gap:8px;align-items:center;margin-bottom:8px}
.bst-det .hd .bst-mut{white-space:nowrap}
.bst-det .hd h3{flex:1;min-width:0;margin:0;font-family:var(--head);font-weight:500;font-size:21px;color:#f3efe7}
.bst-det .pic{display:block;margin:4px auto 10px;width:min(70vw,320px);height:min(70vw,320px);object-fit:contain;background:radial-gradient(#1b171a,#070607 70%);border-radius:12px}
.bst-det .pic.small{width:160px;height:160px}
.bst-det h4{margin:12px 0 4px;color:#d8b46a;font-weight:500}
.bst-det ul{margin:0;padding-left:18px}
.bst-mut{color:#8c867d;font-size:13px}
.bst-tint{position:relative;display:block;width:fit-content;margin:0 auto;background:#000;isolation:isolate}
.bst-tint::after{content:'';position:absolute;inset:0;background:var(--c);mix-blend-mode:multiply;pointer-events:none}
.bst-tint img{margin:0!important}
.bst-flags{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0 8px}
.bst-flags button.on[data-f=ok]{background:#1f3a1a;border-color:#9fe08a}
.bst-flags button.on[data-f=look],.bst-flags button.on[data-f=mech]{background:#3a1218;border-color:#d0293d}
.bst-det textarea{width:100%;box-sizing:border-box;min-height:110px;background:#0f0d0f;color:#ebe7df;border:1px solid #3a3438;border-radius:8px;padding:8px;font:inherit;font-size:16px}
.bst-nav{display:flex;justify-content:space-between;margin-top:12px}
.bst-chk{margin:10px 0;padding:8px 10px;border:1px solid #d8b46a;border-radius:8px;background:#1d160b}
.bst-chk b{color:#d8b46a;font-weight:500}
.bst-orig{margin:10px 0}.bst-orig h4{margin:0 0 6px;color:#d8b46a;font-weight:500;font-size:15px}
.bst-orig .row{display:flex;flex-wrap:wrap;gap:8px}
.bst-orig figure{margin:0;flex:1 1 150px;background:#3b3026;border-radius:8px;padding:6px;text-align:center}
.bst-orig img{width:100%;height:170px;object-fit:contain;display:block}
.bst-orig figcaption{font-size:12px;color:#cfc6b8;margin-top:4px}
.bst-rep textarea{min-height:55vh;font-size:13px}
.bst-prow{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin:4px 0}
.bst-prow .bst-mut{width:42px}
.bst-det .bst-prow button{white-space:normal;font-size:13px;padding:6px 8px}
.bst-prow button.on{background:#3a2a14;border-color:#d8b46a;color:#f3efe7}
.bst-det .tst-go{display:block;width:100%;white-space:normal;margin:12px 0 0;background:#3a2a14;border-color:#d8b46a;color:#f3efe7;font-size:15px;padding:10px}
`;

/** Режим проверки «30 с» (П2): GameScene ставит запуск очереди ключей с позиции i */
let testHook: ((keys: string[], i: number) => void) | null = null;
export function setTestHook(f: (keys: string[], i: number) => void) { testHook = f; }

/** Открыть бестиарий поверх всего (меню или пауза). only — сразу карточка этого пункта (пометка во время проверки). */
export function showBestiary(onClose?: () => void, only?: string) {
  if (!document.getElementById('bst-css')) { const st = document.createElement('style'); st.id = 'bst-css'; st.textContent = CSS; document.head.appendChild(st); }
  const all = entries();
  let marks = load();
  let tab: ListTab = only ? only.split(':')[0] as TabId : CHECK_QUEUE.length ? 'chk' : 'combo';
  const queue = () => CHECK_QUEUE.map(([k]) => all.find((e) => e.key === k)).filter((e): e is Entry => !!e);
  let onlyMarked = false, query = '';
  const m = document.createElement('div');
  m.className = 'bst';
  document.body.appendChild(m);

  const list = () => tab === 'chk' ? queue() : all.filter((e) => e.tab === tab && (!onlyMarked || marked(marks[e.key])) && (!query || e.name.toLowerCase().includes(query) || e.num === query));
  const render = () => {
    const cnt = (t: TabId) => all.filter((e) => e.tab === t && marked(marks[e.key])).length;
    m.innerHTML = `
      <div class="bst-top"><h2>Бестиарий</h2><button class="rep">Отчёт</button><button class="x">✕</button></div>
      <div class="bst-tabs">${CHECK_QUEUE.length ? `<button data-t="chk" class="${tab === 'chk' ? 'on' : ''}">Проверка ${queue().filter((e) => !marks[e.key]?.f.includes('ok')).length || '✓'}</button>` : ''}${TABS.map(([id, t]) => `<button data-t="${id}" class="${id === tab ? 'on' : ''}">${t} ${cnt(id) ? `<b>${cnt(id)}</b>` : ''}</button>`).join('')}</div>
      <div class="bst-filter"><input type="search" placeholder="Поиск: имя или номер" value="${esc(query)}"><label><input type="checkbox" ${onlyMarked ? 'checked' : ''}> с пометками</label></div>
      <div class="bst-grid">${list().map((e) => `<button class="bst-cell" data-k="${e.key}">${flagDot(marks[e.key])}${e.img ? pic(e, '') : '<div style="height:68px"></div>'}<div class="n">№${e.num}</div>${esc(e.name)}</button>`).join('')}</div>`;
    m.querySelector('.x')!.addEventListener('click', () => { m.remove(); onClose?.(); });
    m.querySelector('.rep')!.addEventListener('click', report);
    m.querySelectorAll<HTMLButtonElement>('.bst-tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t as ListTab; render(); }));
    const q = m.querySelector<HTMLInputElement>('input[type=search]')!;
    q.addEventListener('change', () => { query = q.value.trim().toLowerCase(); render(); });
    m.querySelector<HTMLInputElement>('input[type=checkbox]')!.addEventListener('change', (ev) => { onlyMarked = (ev.target as HTMLInputElement).checked; render(); });
    m.querySelectorAll<HTMLButtonElement>('.bst-cell').forEach((b) => b.addEventListener('click', () => detail(b.dataset.k!)));
  };

  const detail = (key: string) => {
    const vis = list();
    const i = vis.findIndex((e) => e.key === key);
    const e = vis[i] ?? all.find((x) => x.key === key)!;
    const mk: Mark = marks[key] ?? { f: [], note: '', t: 0 };
    mk.note ??= ''; mk.f ??= [];
    const hint = CHECK_QUEUE.find(([k]) => k === key)?.[1];
    const d = document.createElement('div');
    d.className = 'bst-det';
    d.innerHTML = `
      <div class="hd"><button class="back">‹ Назад</button><h3>${esc(e.name)}</h3><span class="bst-mut">${TAB_ONE[e.tab]} №${e.num}</span></div>
      ${e.img ? pic(e, 'pic' + (e.big ? '' : ' small')) : ''}
      <div class="bst-mut" style="text-align:center">${e.sub}</div>
      ${hint ? `<div class="bst-chk"><b>Проверь:</b> ${esc(hint)}</div>` : ''}
      ${testHook ? '<button class="tst-go">▶ Запустить проверку в игре — по 30 с, с этого и дальше</button>' : ''}
      ${CHECK_ORIG[key] ? `<div class="bst-orig"><h4>Как в оригинале — кадры из файлов игры, скорость из её кода</h4><div class="row">${CHECK_ORIG[key].map((a, j) => `<figure><img data-o="${j}" src="${import.meta.env.BASE_URL}${a.fr[0]}" style="${a.tint ? 'filter:' + a.tint : ''}"><figcaption>${esc(a.t)}</figcaption></figure>`).join('')}</div></div>` : ''}
      ${e.body}
      <div class="bst-flags">${FLAGS.map(([f, t]) => `<button data-f="${f}" class="${mk.f.includes(f) ? 'on' : ''}">${t}</button>`).join('')}</div>
      <textarea placeholder="Что не так? Например: цвет должен быть синим, шары должны кружить вокруг мага…">${esc(mk.note)}</textarea>
      <div class="bst-nav"><button class="prev" ${i > 0 ? '' : 'disabled'}>‹ Пред.</button><button class="next" ${i >= 0 && i < vis.length - 1 ? '' : 'disabled'}>${tab === 'chk' ? 'Дальше ›' : 'След. ›'}</button></div>`;
    const commit = () => {
      mk.note = d.querySelector('textarea')!.value;
      mk.t = Date.now();
      if (marked(mk)) marks[key] = mk; else delete marks[key];
      save(marks);
    };
    d.querySelectorAll<HTMLButtonElement>('.bst-flags button').forEach((b) => b.addEventListener('click', () => {
      const f = b.dataset.f as Flag;
      if (mk.f.includes(f)) mk.f = mk.f.filter((x) => x !== f);
      else mk.f = f === 'ok' ? ['ok'] : [...mk.f.filter((x) => x !== 'ok'), f];
      d.querySelectorAll<HTMLButtonElement>('.bst-flags button').forEach((x) => x.classList.toggle('on', mk.f.includes(x.dataset.f as Flag)));
      commit();
    }));
    d.querySelector('textarea')!.addEventListener('input', commit);
    const pb = d.querySelector<HTMLElement>('.bst-props');
    if (pb) {
      const sid = Number(pb.dataset.sid);
      const paint = () => { const sel = testProps(sid); pb.querySelectorAll<HTMLElement>('.bst-prow').forEach((r) => {
        const has = [...r.querySelectorAll<HTMLButtonElement>('button')].some((b) => sel.includes(Number(b.dataset.p)));
        r.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.p === '0' ? !has : sel.includes(Number(b.dataset.p))));
      }); };
      pb.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
        const row = [...b.parentElement!.querySelectorAll<HTMLButtonElement>('button')].map((x) => Number(x.dataset.p));
        const sel = testProps(sid).filter((p) => !row.includes(p));
        if (b.dataset.p !== '0') sel.push(Number(b.dataset.p));
        setTestProps(sid, sel); paint();
      }));
      paint();
    }
    const go = (j: number) => { commit(); d.remove(); detail(vis[j].key); };
    d.querySelector('.prev')!.addEventListener('click', () => go(i - 1));
    d.querySelector('.next')!.addEventListener('click', () => go(i + 1));
    d.querySelector('.back')!.addEventListener('click', () => { commit(); d.remove(); if (only) { m.remove(); onClose?.(); } else render(); });
    d.querySelector('.tst-go')?.addEventListener('click', () => {
      commit(); d.remove(); m.remove();
      if (only) onClose?.(); // открыто из полоски проверки — снять паузу, очередь начнётся заново
      const inQ = queue().some((x) => x.key === e.key);
      const q = inQ ? queue() : vis.length ? vis : [e];
      testHook!(q.map((x) => x.key), Math.max(0, q.findIndex((x) => x.key === e.key)));
    });
    document.body.appendChild(d);
    const oa = CHECK_ORIG[key];
    if (oa) d.querySelectorAll<HTMLImageElement>('.bst-orig img').forEach((img) => {
      const a = oa[Number(img.dataset.o)]; let f = 0;
      for (const p of a.fr) new Image().src = import.meta.env.BASE_URL + p;
      const tick = () => { if (!img.isConnected) return; f = (f + 1) % (a.fr.length + 4); // 4 пустых шага — пауза между повторами
        img.style.visibility = f < a.fr.length ? 'visible' : 'hidden';
        if (f < a.fr.length) img.src = import.meta.env.BASE_URL + a.fr[f];
        setTimeout(tick, a.dt * 1000); };
      setTimeout(tick, a.dt * 1000);
    });
  };

  const report = () => {
    marks = load();
    const lines: string[] = [`Бестиарий — замечания (${new Date().toLocaleDateString('ru-RU')})`];
    for (const [id, title] of TABS) {
      const es = all.filter((e) => e.tab === id && marked(marks[e.key]));
      if (!es.length) continue;
      lines.push('', `== ${title} ==`);
      for (const e of es) {
        const k = marks[e.key];
        const fl = k.f.map((f) => FLAGS.find((x) => x[0] === f)![1].toLowerCase()).join(', ');
        lines.push(`• №${e.num} ${e.name}${fl ? ` [${fl}]` : ''}${(k.note ?? '').trim() ? ': ' + (k.note ?? '').trim().replace(/\s*\n\s*/g, ' / ') : ''}`);
      }
    }
    const text = lines.length > 1 ? lines.join('\n') : 'Пока нет ни одной пометки.';
    const d = document.createElement('div');
    d.className = 'bst-det bst-rep';
    d.innerHTML = `<div class="hd"><button class="back">‹ Назад</button><h3>Отчёт</h3></div>
      <p class="bst-mut">Скопируй и пришли в чат — я разберу по пунктам.</p>
      <textarea readonly>${esc(text)}</textarea>
      <div class="bst-flags"><button class="copy">Скопировать</button>${'share' in navigator ? '<button class="share">Отправить…</button>' : ''}<button class="clear">Стереть все пометки</button></div>`;
    const ta = d.querySelector('textarea')!;
    d.querySelector('.back')!.addEventListener('click', () => { d.remove(); render(); });
    d.querySelector('.copy')!.addEventListener('click', async (ev) => {
      const b = ev.target as HTMLButtonElement;
      try { await navigator.clipboard.writeText(text); } catch { ta.select(); document.execCommand('copy'); }
      b.textContent = 'Скопировано ✓';
    });
    d.querySelector('.share')?.addEventListener('click', () => { void navigator.share({ title: 'Бестиарий — замечания', text }).catch(() => {}); });
    d.querySelector('.clear')!.addEventListener('click', (ev) => {
      const b = ev.target as HTMLButtonElement;
      if (b.dataset.sure) { marks = {}; save(marks); d.remove(); render(); } else { b.dataset.sure = '1'; b.textContent = 'Точно стереть?'; }
    });
    document.body.appendChild(d);
  };

  if (only) detail(only); else render();
}
