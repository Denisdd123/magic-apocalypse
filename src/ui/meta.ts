import './meta.css';
import { showUltBook, ultBookOpen } from './ultbook';
import { RESEARCH, SUBJECTS, SUBJECT_PRICE } from '../data/meta';
import { ART_DATA } from '../data/artifacts_data';
import { buyPoint, buySubject, freePoints, investPoint, meta, nextPointCost, refundPoint, researchValue, selectSubject } from '../game/Meta';

/**
 * Экраны мета-прогресса главного меню (сцена A_MainMenu, Canvas 720×1280). Координаты — в пикселях кадра эмулятора 1080×2340
 * (research/screens/meta/emu_*.png): 1 k = 1 px кадра, как у выбора класса (classes.ts). Пересчёт из сцены:
 * x = 540 + 1.5·X, y = 1170 − 1.83·Y (Canvas растянут по высоте). Исследование — по кадрам 01…06 и yt_research_grid.
 */
const root = () => document.getElementById('ui')!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Разметка строк оригинала: [] ключевое, 〈〉 число, 《》 ресурс, @ перенос */
const fmt = (t: string) => esc(t).replace(/\s*@\s*/g, '<br>').replace(/〈(.*?)〉/g, '<b class="mn">$1</b>').replace(/《(.*?)》/g, '<span class="mk">$1</span>').replace(/\[(.*?)\]/g, '<span class="mk">$1</span>');

/** Field_Money: Obj_Money_Gold / Obj_Money_Gem (чёрные плашки 185×42, текст (1,.863,.335) / (0,1,.752)) */
export function moneyHtml(boxed = true) {
  return `<div class="mt-money${boxed ? ' boxed' : ''}"><div class="mt-m gold"><i></i><b>${meta.gold}</b></div><div class="mt-m gem"><i></i><b>${meta.gems}</b></div></div>`;
}

/** Значки главного меню: Button_ResearchIN (−125, −500) UI_Icon002 и Button_ExperimentIN (0, −500) UI_Icon003, деньги слева сверху */
export function menuMetaHtml() {
  return `<div class="mt-cv mt-menu">${moneyHtml()}
    <button class="mt-ico res" aria-label="Исследование"><i></i></button>
    <button class="mt-ico subj" aria-label="Подопытные"><i></i></button>${ultBookOpen() ? `
    <button class="mt-ico ubk" aria-label="Ультимативное умение"><i></i></button>` : ''}</div>`;
}
export function bindMenuMeta(m: HTMLElement) {
  const refresh = () => { const mm = m.querySelector('.mt-money'); if (mm) mm.outerHTML = moneyHtml(); };
  m.querySelector('.mt-ico.res')?.addEventListener('click', () => showResearch(refresh));
  m.querySelector('.mt-ico.subj')?.addEventListener('click', () => showSubjects(refresh));
  // Button_BookUltimate (книга, A_MainMenu) — у нас книги нет, кнопка рядом с «Подопытными»; в меню все условия яркие
  m.querySelector('.mt-ico.ubk')?.addEventListener('click', () => showUltBook(false, () => {}));
}

// ---------------- Подопытные (Field_Expleriment) ----------------
/** Ряды 4-5-4-5-4-3 (Obj_Expleriment01..25, внутри Field_Img ×1.325, сдвиг y +45) */
const SUBJ_POS: [number, number][] = [
  ...[-153, -51, 51, 153].map((x): [number, number] => [x, 300]),
  ...[-204, -102, 0, 102, 204].map((x): [number, number] => [x, 195]),
  ...[-153, -51, 51, 153].map((x): [number, number] => [x, 90]),
  ...[-204, -102, 0, 102, 204].map((x): [number, number] => [x, -15]),
  ...[-153, -51, 51, 153].map((x): [number, number] => [x, -120]),
  ...[-102, 0, 102].map((x): [number, number] => [x, -225]),
];
/** localScale Img_ExplerimentNN (сцена) */
const SUBJ_SC = [1, 1, 1.05, 1.05, 1, 1.08, 1.05, 1.08, 1.1, 1.1, 1.08, 1, 1.08, 1.128, 1.05, 1.1, 1.15, 1.05, 1.08, 1.05, 1.08, 1.1, 1.135, 1.09, 1.05];
const artName = (num: number) => ART_DATA.find((a) => a.num === num)?.name ?? '';
/** Корутина Play_Experiment (@0x11e2854): всем 25 Img_ExplerimentNN разом ставит кадр Motion1 → 2 → 3 → 1…, WaitForSeconds(0.125).
 *  Кадры — sprite_unit AUnit{N}Motion1..3, гладкий ×4 (research/tools/smooth_subjects.py). */
const SUBJ_FRAMES = [1, 2, 3], SUBJ_STEP = 125;
const subjSrc = (n: number, f: number) => `art/meta/subj/AUnit${n}_${f}.webp`;
export function showSubjects(onClose: () => void) {
  let view = meta.sel;
  const m = document.createElement('div');
  m.className = 'modal mt-subj';
  const items = SUBJECTS.map((s, i) => {
    const [X, Y] = SUBJ_POS[i];
    // центр тени: Field_Img ×1.325 → кадр (замер emu_experiments_grid: ряды 467…1735)
    const x = 540 + X * 1.325 * 1.5, y = 467 + (300 - Y) * 1.325 * 1.83;
    return `<button class="mt-sb" data-n="${s.n}" aria-label="${esc(s.name)}" style="left:calc(var(--k) * ${x.toFixed(1)});top:calc(var(--k) * ${y.toFixed(1)});--s:${SUBJ_SC[i]}"><i class="sh"></i>${SUBJ_FRAMES.map((f) => `<img class="f${f}" src="${subjSrc(s.n, f)}" alt="" decoding="async">`).join('')}</button>`;
  }).join('');
  m.innerHTML = `<div class="mt-cv"><i class="mt-subjbg"></i>${moneyHtml()}<h1 class="mt-stitle">Подопытные</h1><button class="mt-x" aria-label="Закрыть"></button>
    <div class="mt-sgrid">${items}</div>
    <div class="mt-sinf"><i class="pbg"></i><b class="nm"></b><i class="ln"></i><div class="art"></div><div class="eff"></div><button class="act"></button><button class="mt-sback">Назад</button></div></div>`;
  const draw = () => {
    m.querySelectorAll<HTMLElement>('.mt-sb').forEach((b) => {
      const n = Number(b.dataset.n);
      b.classList.toggle('own', meta.subj[n - 1]);
      b.classList.toggle('view', n === view);
      b.classList.toggle('appl', n === meta.sel && n !== view);
    });
    const s = SUBJECTS[view - 1], inf = m.querySelector('.mt-sinf')!;
    inf.querySelector('.nm')!.textContent = s.name;
    inf.querySelector('.art')!.textContent = s.arts.map((a) => `${artName(a)} +1`).join(', ');
    inf.querySelector('.eff')!.textContent = s.text;
    const act = inf.querySelector<HTMLButtonElement>('.act')!;
    // Button_ExperimentSale (цена + UI_Gem) или Button_ExperimentSelect («Выбрать» / «Применяется»)
    if (!meta.subj[view - 1]) { act.className = 'act sale'; act.innerHTML = `<i></i>${SUBJECT_PRICE}`; act.classList.toggle('poor', meta.gems < SUBJECT_PRICE); }
    else if (meta.sel === view) { act.className = 'act on'; act.textContent = 'Применяется'; }
    else { act.className = 'act sel'; act.textContent = 'Выбрать'; }
    const mm = m.querySelector('.mt-money'); if (mm) mm.outerHTML = moneyHtml();
  };
  m.querySelector('.mt-sgrid')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('.mt-sb') as HTMLElement | null;
    if (b) { view = Number(b.dataset.n); draw(); }
  });
  m.querySelector('.act')!.addEventListener('click', () => {
    if (!meta.subj[view - 1]) buySubject(view);
    else selectSubject(view);
    draw();
  });
  // анимация: один таймер на все фигурки (как в оригинале — синхронно), шаг 0.125 с.
  // Три кадра лежат стопкой, меняется только класс сетки — без смены src (раньше 200 запросов/с на iPhone).
  const grid = m.querySelector<HTMLElement>('.mt-sgrid')!;
  let fi = 0;
  grid.dataset.f = '1';
  const timer = window.setInterval(() => {
    if (!m.isConnected) { clearInterval(timer); return; }
    fi = (fi + 1) % SUBJ_FRAMES.length;
    grid.dataset.f = String(SUBJ_FRAMES[fi]);
  }, SUBJ_STEP);
  const close = () => { clearInterval(timer); m.remove(); onClose(); };
  m.querySelector('.mt-x')!.addEventListener('click', close);
  m.querySelector('.mt-sback')!.addEventListener('click', close);
  draw();
  root().appendChild(m);
}

// ---------------- Исследование (Field_Research) ----------------
/** Button_Research01..22: ряды 5-5-4-4-4, X сцены ±245/±122.5/0 и ±201/±67 → x = 540 + 1.5·X (симметрично; замер кадра
 * эмулятора emu2_research_grid.png: центры 171/354/538/721/906 и 237/438/639/840). Кадры 01…06 Дениса обрезаны слева — по ним не мерить. */
const RES_X5 = [-245, -122.5, 0, 122.5, 245].map((X) => 540 + 1.5 * X), RES_X4 = [-201, -67, 67, 201].map((X) => 540 + 1.5 * X);
const RES_POS: [number, number][] = [
  ...RES_X5.map((x): [number, number] => [x, 647]),
  ...RES_X5.map((x): [number, number] => [x, 939]),
  ...RES_X4.map((x): [number, number] => [x, 1232]),
  ...RES_X4.map((x): [number, number] => [x, 1525]),
  ...RES_X4.map((x): [number, number] => [x, 1818]),
];
/** Размер текстур значков res261…282 (px): в кадре эмулятора рисунок = текстура × 0.475 по ширине и × 0.57 по высоте
 * (замер emu2_research_grid: дерево 228×217 → 109×125, сердце 210×209 → 99×118) — не растягивать все до одного размера */
const RES_TEX: Record<number, [number, number]> = { 261: [228, 217], 262: [210, 209], 263: [178, 189], 264: [211, 220], 265: [247, 274], 266: [185, 219], 267: [201, 212], 268: [193, 231], 269: [202, 212], 270: [186, 229], 271: [210, 217], 272: [212, 216], 273: [209, 207], 274: [191, 227], 275: [152, 202], 276: [240, 254], 277: [199, 245], 278: [198, 199], 279: [197, 197], 280: [175, 190], 281: [230, 214], 282: [201, 211] };
const resMask = (id: number) => { const [w, h] = RES_TEX[id] ?? [210, 210]; return `-webkit-mask-image:url(art/meta/res${id}.webp);mask-image:url(art/meta/res${id}.webp);--mw:${(w * 0.475).toFixed(1)};--mh:${(h * 0.57).toFixed(1)}`; };
const dotsTxt = (lvl: number, max: number) => Array.from({ length: max }, (_, i) => (i < lvl ? '●' : '○')).join('');

export function showResearch(onClose: () => void) {
  let sel = 0;
  const m = document.createElement('div');
  m.className = 'modal mt-res';
  m.innerHTML = `<div class="mt-cv"><button class="mt-pts" aria-label="Очки исследований"></button><button class="mt-x w" aria-label="Закрыть"></button>
    <h1 class="mt-rtitle"></h1><div class="mt-rdots"></div><div class="mt-reff"></div>
    <div class="mt-rgrid">${RESEARCH.map((r, i) => `<button class="mt-rb" data-n="${r.n}" aria-label="${esc(r.name)}" style="left:calc(var(--k) * ${RES_POS[i][0]});top:calc(var(--k) * ${RES_POS[i][1]})"><i style="${resMask(r.id)}"></i><span></span></button>`).join('')}</div>
    <button class="mt-rbtn buy">Купить очки исследования</button>
    <button class="mt-rbtn inv">Исследование</button><button class="mt-rbtn ret">Возврат</button></div>`;
  const draw = () => {
    m.querySelector('.mt-pts')!.textContent = String(freePoints());
    m.querySelectorAll<HTMLElement>('.mt-rb').forEach((b) => {
      const n = Number(b.dataset.n), lvl = meta.res[n - 1], r = RESEARCH[n - 1];
      b.classList.toggle('on', lvl > 0); b.classList.toggle('sel', n === sel);
      b.querySelector('span')!.textContent = dotsTxt(lvl, r.max);
    });
    const title = m.querySelector('.mt-rtitle')!, dots = m.querySelector('.mt-rdots')!, eff = m.querySelector('.mt-reff')!;
    if (!sel) {
      // Text_ResearchName «Исследование», ниже «Выбор исследования»; внизу Button_ResearchPurchaseIN
      title.textContent = 'Исследование'; dots.textContent = ''; eff.innerHTML = '<span class="hint">Выбор исследования</span>';
    } else {
      const r = RESEARCH[sel - 1], lvl = meta.res[sel - 1];
      title.textContent = r.name; dots.textContent = dotsTxt(lvl, r.max);
      // «□» — значение текущего уровня (на 0 — 1-го уровня, кадр 01_intellekt: «Атака +5%»); у 2-го эффекта своё значение
      // «□□□» (только 269 «Оживление», во всех языках таблицы) — дробное: эффект 24 = v / 10000 доли HP/с → v / 100 %
      eff.innerHTML = r.lines.map((l, k) => {
        const v = Math.abs(researchValue(sel, lvl, Math.min(k, Math.max(0, r.eff.length - 1))));
        return `<div style="color:${l.color}">${fmt(l.text.replace('□□□', (v / 100).toLocaleString('ru-RU')).replace('□', String(v)))}</div>`;
      }).join('');
    }
    m.querySelector<HTMLElement>('.buy')!.hidden = !!sel;
    m.querySelector<HTMLElement>('.inv')!.hidden = !sel;
    m.querySelector<HTMLElement>('.ret')!.hidden = !sel;
    m.querySelector('.inv')!.classList.toggle('dim', !sel || freePoints() <= 0 || meta.res[sel - 1] >= RESEARCH[sel - 1].max);
    m.querySelector('.ret')!.classList.toggle('dim', !sel || meta.res[sel - 1] <= 0);
  };
  m.querySelector('.mt-rgrid')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('.mt-rb') as HTMLElement | null;
    if (!b) return;
    const n = Number(b.dataset.n);
    sel = sel === n ? 0 : n; draw();
  });
  m.querySelector('.inv')!.addEventListener('click', () => { if (sel) investPoint(sel); draw(); });
  m.querySelector('.ret')!.addEventListener('click', () => { if (sel) refundPoint(sel); draw(); });
  const purchase = () => showResearchPurchase(draw);
  m.querySelector('.buy')!.addEventListener('click', purchase);
  m.querySelector('.mt-pts')!.addEventListener('click', purchase);
  m.querySelector('.mt-x')!.addEventListener('click', () => { m.remove(); onClose(); });
  draw();
  root().appendChild(m);
}

/** Field_ResearchPurchase: кольцо UI_PortraitResearch с числом купленных очков (Game_ResearchLevel), кнопка и цена с UI_Gold */
function showResearchPurchase(onClose: () => void) {
  const m = document.createElement('div');
  m.className = 'modal mt-res mt-buy';
  m.innerHTML = `<div class="mt-cv">${moneyHtml(false)}<button class="mt-x w" aria-label="Закрыть"></button>
    <h1 class="mt-btitle">Очки исследований</h1><i class="mt-bline"></i>
    <div class="mt-ring"><b></b></div>
    <button class="mt-bbuy">Покупка очков исследования</button><div class="mt-bcost"><i></i><b></b></div><button class="mt-bback">Назад</button></div>`;
  const draw = () => {
    m.querySelector('.mt-ring b')!.textContent = String(meta.bought);
    const c = nextPointCost();
    m.querySelector('.mt-bcost b')!.textContent = c === null ? '—' : String(c);
    m.querySelector('.mt-bbuy')!.classList.toggle('dim', c === null || meta.gold < c);
    const mm = m.querySelector('.mt-money'); if (mm) mm.outerHTML = moneyHtml(false);
  };
  m.querySelector('.mt-bbuy')!.addEventListener('click', () => { buyPoint(); draw(); });
  const close = () => { m.remove(); onClose(); };
  m.querySelector('.mt-x')!.addEventListener('click', close);
  m.querySelector('.mt-bback')!.addEventListener('click', close);
  draw();
  root().appendChild(m);
}
