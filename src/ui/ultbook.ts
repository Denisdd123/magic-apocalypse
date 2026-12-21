/**
 * Книга ультимейтов — V_UltimateShow оригинала (docs/orig/ULT_BOOK.md).
 * Field_UltimateShow: сетка всех 28 ульт (3 столбца) → Field_UltimateDetail: портрет, имена, описание, три условия.
 * Подсказки Img_UltimateGuideGroundA (экран выбора) и B (список комбинаций) — Game_GuideNumA 2→3.
 * Координаты — холст 720×1280 от центра (y вверх), как у экрана ультимейта (.combos в style.css).
 */
import { W } from '../game/World';
import { ABILITY } from '../data/orig';
import { COMBOS, type ComboData } from '../data/spells_data';
import { SUBJECTS } from '../data/meta';
import { ULT_NUMS, ultPortrait } from '../data/ult';
import { classIcon } from '../game/Classes';
import { ICON_ORIG } from '../data/icons_orig';
import { maxZone, meta, saveMeta } from '../game/Meta';

const B = () => import.meta.env.BASE_URL + 'art/ult/';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const root = () => document.getElementById('ui')!;
function el(tag: string, cls = '', html = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
/** Картинка комбинации — та же, что в списке комбинаций игры (ICON_ORIG, art/icons), не старая v2/combo_icons */
const comboIcon = (c: ComboData) => {
  const key = 'combo_' + String(c.id).padStart(2, '0') + '_' + c.en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const path = ICON_ORIG[key] ?? Object.entries(ICON_ORIG).find(([k]) => k.startsWith('combo_' + String(c.id).padStart(2, '0') + '_'))?.[1];
  return path ? import.meta.env.BASE_URL + path : '';
};

/** Ульты = строки Dictionary_MagicCom с 궁극기 조건 > 0 (28 шт.) */
const ULTS = () => COMBOS.filter((c) => c.ultimate && c.ultimate.classId > 0).sort((a, b) => a.id - b.id);

/** «Свой» ульт: подопытный = условие и (школа забега = условие или подопытный 25). В меню школы нет. */
function isOwn(c: ComboData, inBattle: boolean) {
  const cond = c.ultimate!.classId;
  const cls = inBattle ? W.book?.classId ?? 0 : 0;
  return meta.sel === cond && (cls === cond || meta.sel === 25);
}

/** Button_UltimateShow_IN: в оригинале видна при Game_AreaMaxNum > 11 (V_MagicComShow.Show_MagicComInformation @01233f74).
 *  Тип Б (Денис 2026-12-21): книга видна с первой зоны. Открытие самих ульт (зона ≥ 12) не менялось. */
export const ultBookOpen = () => true;

// ---------------- Подсказки A/B ----------------
let guideA = false, guideB = false;

/** Create_Ability @011fcd6c, Game_GuideNumA: 0→1 (заклинание 1..21 на макс. уровне), 1→2 (есть кнопка слияния),
 *  2→3 (зона ≥ 12 и снова заклинание на макс. уровне) → подсказки A и B. Подсказки комбинаций (шаги 1, 2) у нас не рисуются. */
export function ultGuideStep(mergeBtn: boolean) {
  if (!W.book) return;
  const anyMax = () => { for (let i = 1; i <= 21; i++) { const a = ABILITY[i]; if (a && a.maxLevel > 0 && W.book.magicLevel(i) >= a.maxLevel) return true; } return false; };
  const g = meta.guideA;
  if (g === 0 && anyMax()) { meta.guideA = 1; saveMeta(); }
  else if (g === 1 && mergeBtn) { meta.guideA = 2; saveMeta(); }
  else if (g === 2 && maxZone() > 11 && anyMax()) { meta.guideA = 3; saveMeta(); guideA = guideB = true; }
}
/** Тест ult:N из бестиария: показать подсказки A/B в этом забеге (сохранение не трогаем) */
export function ultGuideForce() { guideA = guideB = true; }
/** Сброс при новом забеге (объекты сцены боя создаются заново) */
export function ultGuideReset() { guideA = guideB = false; }

/** Img_UltimateGuideGroundA (800×1800, чёрный фон нет): вспышка у кнопки (280,400) + Text_UltimateGuideA. null — нет подсказки */
export function guideAEl(): HTMLElement | null {
  if (!guideA) return null;
  const g = el('div', 'ubguide a');
  g.innerHTML = `<i class="ga" style="-webkit-mask-image:url(${B()}UI_MagicCom_IconD.webp);mask-image:url(${B()}UI_MagicCom_IconD.webp)"></i>`
    + `<i class="gb" style="background-image:url(${B()}Explosion6_01.webp)"></i>`
    + `<p>Комбинацию магий можно усилить до уровня ультимативного<br>Нажмите на кнопку сверху, чтобы проверить.</p>`;
  return g;
}
/** Нажатие Button_MagicCom_IN / открытие книги гасит A */
export function guideAOff() { guideA = false; }

// ---------------- Кнопка в списке комбинаций ----------------
/** Button_UltimateShow_IN (285,560) 125×125 + подсказка B; onOpen — спрятать список (вернуть по «Назад») */
export function ultBookButton(onOpen: () => void, onBack: () => void): HTMLElement[] {
  if (!ultBookOpen()) return [];
  const out: HTMLElement[] = [];
  if (guideB) {
    const g = el('div', 'ubguide b');
    g.innerHTML = `<i class="gb" style="background-image:url(${B()}SynergyNum1.webp)"></i><p>Нажмите на иконку ультимативного умения, чтобы проверить.</p>`;
    out.push(g);
  }
  const b = el('button', 'ubbtn');
  b.setAttribute('aria-label', 'Ультимативное умение');
  b.innerHTML = `<i style="-webkit-mask-image:url(${B()}SynergyNum1.webp);mask-image:url(${B()}SynergyNum1.webp)"></i><img src="${B()}UI_Icon011.webp" alt="">`;
  b.addEventListener('click', () => {
    guideB = false; guideA = false;
    out.forEach((e) => e.remove());
    onOpen();
    showUltBook(true, onBack);
  });
  out.push(b);
  return out;
}

// ---------------- Сетка ----------------
/** Field_UltimateShow: все 28, сначала «свои» (рамка серая .5), затем остальные по ID */
export function showUltBook(inBattle: boolean, onBack: () => void) {
  const all = ULTS();
  const own = all.filter((c) => isOwn(c, inBattle));
  const list = [...own, ...all.filter((c) => !own.includes(c))];
  const m = el('div', 'modal combos ubook');
  m.appendChild(el('h1', '', 'Ультимативное умение'));
  m.appendChild(el('p', 'ub-exp', 'Активируется на уровне <b>〈100〉</b> при изучении соответствующей комбинации магий.'));
  const field = el('div', 'ub-field');
  const rows = Math.ceil(list.length / 3); // в декомпиляции (int)(N/3.0) = 9 → 27 карточек; вероятно, потерян Ceil (ULT_BOOK.md, «Не подтверждено» 1)
  const inner = el('div', 'ub-in');
  inner.style.setProperty('--h', String(Math.max(800, rows * 252 + 37)));
  list.forEach((c, i) => {
    const card = el('button', 'ub-card' + (own.includes(c) ? ' own' : ''));
    card.style.setProperty('--cx', String(275 + 0.9 * (-195 + 195 * (i % 3))));
    card.style.setProperty('--cy', String(147.1 + 252 * Math.floor(i / 3)));
    card.setAttribute('aria-label', c.ultimate!.name);
    card.innerHTML = `<img src="${ultPortrait(c.id)}" alt="" loading="lazy">`;
    card.addEventListener('click', () => showUltDetail(list, i, inBattle));
    inner.appendChild(card);
  });
  field.appendChild(inner);
  const back = el('button', 'learn ub-out', 'Назад');
  back.addEventListener('click', () => { m.remove(); onBack(); });
  m.append(field, back);
  guideA = false; // Show_UltimateInformation: Obj_UltimateGuideGround (A) → выкл
  root().appendChild(m);
}

// ---------------- Подробности ----------------
/** Field_UltimateDetail @0123c9c0: стрелки листают весь список сетки; условия ярче (1) / тусклые (.225), в меню все яркие */
function showUltDetail(list: ComboData[], start: number, inBattle: boolean) {
  const m = el('div', 'modal combos ubdet');
  m.style.setProperty('--frame', `url(${B()}ArtifactBackGround2.webp)`);
  m.innerHTML = `<i class="ud-dim"></i><i class="ud-f f1"></i><i class="ud-f f2"></i><i class="ud-f f3"></i>
    <img class="ud-pic" alt=""><div class="ud-na"></div><div class="ud-eff"></div>
    <i class="ud-line" style="background-image:url(${B()}AreaProgressBarA.webp)"></i><div class="ud-nb"></div><div class="ud-nc"></div>
    <div class="ud-con ca"><i class="o"></i><i class="sh" style="background-image:url(${B()}ShadowEffect1.webp)"></i><img alt=""></div>
    <div class="ud-con cb"><i class="o"></i><img alt=""></div>
    <div class="ud-con cc"><i class="o"></i><img alt=""></div>`;
  for (const o of m.querySelectorAll<HTMLElement>('.ud-con .o')) o.style.cssText = `-webkit-mask-image:url(${B()}AreaLevel_Outline.webp);mask-image:url(${B()}AreaLevel_Outline.webp)`;
  const L = el('button', 'ult-l ud-l') as HTMLButtonElement, R = el('button', 'ult-r ud-r') as HTMLButtonElement, X = el('button', 'ud-x');
  L.style.backgroundImage = `url("${B()}UI_AreaMove_L.webp")`; R.style.backgroundImage = `url("${B()}UI_AreaMove_R.webp")`;
  X.style.backgroundImage = `url("${B()}UI_Exit.webp")`;
  L.setAttribute('aria-label', 'Предыдущий'); R.setAttribute('aria-label', 'Следующий'); X.setAttribute('aria-label', 'Закрыть');
  m.append(L, R, X);
  const q = <T extends HTMLElement>(s: string) => m.querySelector(s) as T;
  let idx = start;
  const draw = () => {
    const c = list[idx], u = c.ultimate!, cond = u.classId;
    const subj = SUBJECTS[cond - 1]?.name ?? '';
    q<HTMLImageElement>('.ud-pic').src = ultPortrait(c.id);
    q('.ud-na').textContent = u.name;
    q('.ud-nb').textContent = c.name;
    // Dictionary_Name[5]/[6][실험체] «Подопытные ㅁ» + «Класс ㅁ», ㅁ → имя подопытного; условие 25 — без школы
    q('.ud-nc').innerHTML = cond === 25 ? `Подопытные ${esc(subj)}` : `Подопытные ${esc(subj)}<span>  +  </span>Класс ${esc(subj)}`;
    const eff = q('.ud-eff');
    eff.textContent = u.text;
    const nums = ULT_NUMS[c.id]?.short;
    if (nums) eff.append(el('div', 'ult-num', nums));
    q<HTMLImageElement>('.ca img').src = import.meta.env.BASE_URL + `art/meta/subj/AUnit${cond}_1.webp`;
    q<HTMLImageElement>('.cb img').src = import.meta.env.BASE_URL + classIcon(cond);
    q<HTMLImageElement>('.cc img').src = comboIcon(c);
    const okA = !inBattle || meta.sel === cond;
    const okB = !inBattle || (W.book?.classId ?? 0) === cond;
    const okC = !inBattle || !!W.book?.learn.includes(10000 + c.id);
    q('.ca').classList.toggle('off', !okA); q('.cb').classList.toggle('off', !okB); q('.cc').classList.toggle('off', !okC);
    m.classList.toggle('two', cond === 25);
    L.disabled = idx === 0; R.disabled = idx >= list.length - 1;
  };
  L.addEventListener('click', () => { if (idx > 0) { idx--; draw(); } });
  R.addEventListener('click', () => { if (idx < list.length - 1) { idx++; draw(); } });
  X.addEventListener('click', () => m.remove());
  draw();
  root().appendChild(m);
}
