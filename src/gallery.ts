import Phaser from 'phaser';
import './ui/style.css';
import { makeTextures } from './textures';
import { SPELLS, PASSIVES } from './game/SpellBook';
import { COMBOS } from './data/spells_data';
import { ARTIFACTS, SYNERGIES, RARITY, artifactById } from './game/Artifacts';
import { RUNES } from './game/Pickups';
import { ENEMY_TYPES } from './game/Enemies';
import { ensureMobTextures, mobFrames, mobTex, MOB_LOAD } from './game/mobLook';
import { ART } from './data/art';
import { textures as fireballTextures } from './game/spells/v2/Fireball';

// Галерея разработчика: вся графика и контент игры на одной странице — смотреть и оценивать без игры.

const css = `
  html, body { overflow: auto !important; touch-action: auto !important; height: auto !important; background: #0b0d12 !important; -webkit-user-select: text; user-select: text; }
  #gallery { padding: calc(env(safe-area-inset-top) + 16px) 14px 40px; max-width: 900px; margin: 0 auto; }
  #gallery h1 { color: #6ff2d8; font-weight: normal; margin: 0 0 4px; }
  #gallery h2 { color: #f2c94c; font-weight: normal; font-size: 19px; margin: 30px 0 4px; border-bottom: 1px solid #222a3a; padding-bottom: 6px; }
  #gallery .note { color: #9aa3b5; font-size: 13px; margin-bottom: 10px; line-height: 1.5; }
  .grid { display: flex; flex-wrap: wrap; gap: 10px; }
  .tile { background: #7a8c55 url() repeat; border-radius: 10px; padding: 8px; text-align: center; font-size: 11px; color: #e9ecf2; min-width: 84px; }
  .tile.dark { background: #06080f; border: 1px solid #1c2232; }
  .tile canvas { display: block; margin: 0 auto 4px; image-rendering: auto; }
  .tile .n { opacity: 0.85; text-shadow: 0 1px 2px #000; }
  .cards-demo { display: flex; flex-direction: column; gap: 10px; max-width: 420px; }
  .art { display: flex; gap: 10px; align-items: flex-start; background: #0c0f17; border: 1px solid #1c2232; border-radius: 10px; padding: 8px 10px; width: 100%; max-width: 420px; }
  .art .ae { font-size: 26px; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; border: 2px solid; flex: none; background: #11131a; }
  .art .t { font-size: 12.5px; color: #ffe07a; line-height: 1.45; }
  .art .r { font-size: 11px; margin-bottom: 3px; }
  .cols { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 8px; }
  .toc a { color: #7cc7ff; margin-right: 12px; font-size: 14px; line-height: 2; }
`;
document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));

const root = document.getElementById('gallery')!;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

function section(id: string, title: string, note = '') {
  const h = document.createElement('h2'); h.id = id; h.textContent = title;
  root.appendChild(h);
  if (note) root.appendChild(Object.assign(document.createElement('div'), { className: 'note', innerHTML: note }));
  const g = document.createElement('div'); g.className = 'grid';
  root.appendChild(g);
  return g;
}

let tm: Phaser.Textures.TextureManager;

/** Плитка с картинкой; frames > 1 — анимация по кадрам key_0..key_N */
function tile(parent: HTMLElement, keys: string[], name: string, scale = 1, opts: { dark?: boolean; tint?: number; fps?: number } = {}) {
  const t = document.createElement('div'); t.className = 'tile' + (opts.dark ? ' dark' : '');
  const src0 = tm.get(keys[0]).getSourceImage() as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = src0.width; c.height = src0.height;
  c.style.width = src0.width * scale + 'px'; c.style.height = src0.height * scale + 'px';
  const ctx = c.getContext('2d')!;
  let i = 0;
  const draw = () => {
    const src = tm.get(keys[i % keys.length]).getSourceImage() as HTMLCanvasElement;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0);
    if (opts.tint !== undefined) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = hex(opts.tint); ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = 'source-over';
    }
  };
  draw();
  if (keys.length > 1) setInterval(() => { i++; draw(); }, 1000 / (opts.fps ?? 4));
  t.appendChild(c);
  t.appendChild(Object.assign(document.createElement('div'), { className: 'n', textContent: name }));
  parent.appendChild(t);
}

/** Плитка-анимация из готовых PNG-кадров (эффекты из Effekseer); pause — пауза между повторами, мс */
function imgTile(parent: HTMLElement, urls: string[], name: string, size: number, frameMs: number, pause = 0) {
  const t = document.createElement('div'); t.className = 'tile';
  const img = document.createElement('img');
  img.style.cssText = `width:${size}px;height:auto;display:block;margin:0 auto 4px`;
  urls.forEach((u) => { new Image().src = u; });
  let i = 0;
  const step = () => {
    img.src = urls[i];
    const last = i === urls.length - 1;
    i = (i + 1) % urls.length;
    setTimeout(step, frameMs + (last ? pause : 0));
  };
  step();
  t.appendChild(img);
  t.appendChild(Object.assign(document.createElement('div'), { className: 'n', textContent: name }));
  parent.appendChild(t);
}

const iconUrl = (key: string, tint?: number) => {
  const src = tm.get(key).getSourceImage() as HTMLCanvasElement;
  const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
  const ctx = cv.getContext('2d')!; ctx.drawImage(src, 0, 0);
  if (tint !== undefined && tint !== 0xffffff) { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = hex(tint); ctx.fillRect(0, 0, cv.width, cv.height); }
  return cv.toDataURL();
};

/** Кадры одной анимации, по кругу (у шара оригинала — 3 кадра по 0.06 с) */
function loopFrames(urls: string[], frameMs: number, onFrame: (img: HTMLImageElement) => void) {
  const imgs = urls.map((u) => Object.assign(new Image(), { src: u }));
  let i = 0;
  setInterval(() => { i = (i + 1) % imgs.length; onFrame(imgs[i]); }, frameMs);
  return imgs;
}

/** Огненный шар — выбор стиля (2026-11-26). Масштаб в игре: кадр оригинала × 0.568 (1 px = 0.568 наших)
 *  × localScale (0.5 по ширине, 0.45 по высоте). Скорость 0.6 × 8 ед./с × 56.8 = 273 px/с. Пол — Land31 (зона 1). */
function fireballChoice() {
  const g = section('fb-style', 'Огненный шар — выбираем вид',
    'По порядку: <b>оригинал</b>; <b>сейчас в игре</b>; <b>1 — гладкий</b> (те же формы и цвета, убраны ступеньки); ' +
    '<b>2 — темнее</b> (как 1, но бордовая кайма, меньше белого); <b>3 — нейросеть</b> (прорисованнее: тёмный контур, тонкие закрученные языки). ' +
    'Верхний ряд — крупно, ниже — полёт по полу в размере телефона. Скажите, что нравится и что нет — переспрошу, если непонятно.');
  const v = 'vfx/fireball/v3/';
  const sets: [string, string][] = [['orig', 'оригинал'], ['now', 'сейчас в игре'], ['smooth', '1 — гладкий'], ['dark', '2 — темнее'], ['flux', '3 — нейросеть']];
  const FW = 340, FH = 224;                          // холст кадров variants.py
  const gw = FW * 0.568 * 0.5, gh = FH * 0.568 * 0.45; // размер в игре, px
  // «сейчас в игре» — заглушка из Fireball.ts (130×75 = кадр 520×300 / 4)
  fireballTextures(bootScene);
  const nowUrl = iconUrl('fb_ball');
  const urlsOf = (k: string) => (k === 'now' ? [nowUrl] : [1, 2, 3].map((i) => `${v}${k}_0${i}.webp`));

  for (const [k, name] of sets) {
    const t = document.createElement('div'); t.className = 'tile dark';
    const img = document.createElement('img');
    img.style.cssText = `width:${k === 'now' ? 120 : 155}px;display:block;margin:0 auto 4px`;
    const urls = urlsOf(k); img.src = urls[0];
    if (urls.length > 1) loopFrames(urls, 60, (im) => { img.src = im.src; });
    t.appendChild(img);
    t.appendChild(Object.assign(document.createElement('div'), { className: 'n', textContent: name + ' (крупно)' }));
    g.appendChild(t);
  }
  // полёт по полу: ширина экрана телефона 390 px
  for (const [k, name] of sets) {
    const t = document.createElement('div'); t.className = 'tile';
    t.style.cssText = 'padding:0;overflow:hidden;width:min(390px,100%);background:url(vfx/land31.webp) 0 0/calc(291 / 466 * 100%) auto';
    // холст = ширина экрана в игре (8.2 ед. × 56.8 = 466 px мира), растянут на ширину плитки — пропорция как на телефоне
    const cv = document.createElement('canvas'); cv.width = 466; cv.height = 150; cv.style.cssText = 'display:block;width:100%';
    const ctx = cv.getContext('2d')!;
    const urls = urlsOf(k);
    const imgs = urls.map((u) => Object.assign(new Image(), { src: u }));
    // заглушка нарисована как спрайт 520×300 / 4: в игре ширина 520 × 0.568 × 0.5
    const w = k === 'now' ? 520 * 0.568 * 0.5 : gw, h = k === 'now' ? 300 * 0.568 * 0.45 : gh;
    const t0 = performance.now();
    const draw = (now: number) => {
      const s = Math.max(0, now - t0) / 1000;   // время кадра rAF бывает чуть раньше t0
      const x = ((s * 273) % (466 + w * 2)) - w, fr = Math.floor(s / 0.06) % imgs.length;
      ctx.clearRect(0, 0, 466, 150);
      if (imgs[fr]?.complete) ctx.drawImage(imgs[fr], x - w / 2, 75 - h / 2, w, h);
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    t.appendChild(cv);
    t.appendChild(Object.assign(document.createElement('div'), { className: 'n', textContent: name + ' — в игре', style: 'padding:4px' }));
    g.appendChild(t);
  }
}

let bootScene!: Phaser.Scene;
function build() {
  root.innerHTML = `<h1>Галерея Magic Apocalypse</h1>
    <div class="note">Вся графика и контент игры. Анимация — как в игре. Отмечай, что нравится, а что переделать.</div>
    <div class="toc"><a href="#fb-style">Огненный шар — выбор</a><a href="#mage">Маг</a><a href="#mobs">Мобы</a><a href="#items">Предметы</a><a href="#fx">Эффекты</a><a href="#vfx">Effekseer</a><a href="#icons">Иконки</a><a href="#cards">Карточки</a><a href="#arts">Артефакты</a><a href="#syn">Синергии</a></div>`;

  let g = section('ult-orig', 'Ультимейты 1–8 — кадры оригинала',
    'Для сравнения с игрой (тест ult:N). Кадры — из Resources/spritedata оригинала, паузы — из его кода. 5 и 14 — свои кадры ульты; у 35, 10, 24, 34, 51 своих спрайтов в оригинале нет: берутся кадры слияния (ульта меняет размер, цвет, число и скорость). 16 — те же лучи слияния, другой цвет.');
  const umo = (n: string[]) => n.map((x) => `vfx/meteor/orig/${x}.webp`);
  const n2 = (pre: string, k: number) => Array.from({ length: k }, (_, i) => `${pre}${String(i + 1).padStart(2, '0')}`);
  imgTile(g, umo(['MeteorH1', 'MeteorH2', 'MeteorH3']), '5 Граунд Зеро: камень MeteorH, 0.04 с', 180, 40);
  imgTile(g, umo(n2('Explosion122_', 12)), '5: взрыв Explosion122, 12 × 0.04 с', 220, 40, 300);
  imgTile(g, umo(['MeteorLand8']), '5: кратер MeteorLand8', 160, 1000);
  imgTile(g, umo(['MeteorE1', 'MeteorE2', 'MeteorE3', 'MeteorE4', 'MeteorE5']), '35 Гигантский удар: камень MeteorE (вертикально)', 180, 60);
  imgTile(g, umo(n2('Explosion93_', 12)), '35: взрыв Explosion93, 0.06 с', 220, 60, 300);
  const cyo = (n: string[]) => n.map((x) => `vfx/cyclone/orig/${x}.webp`);
  imgTile(g, cyo(['TornadoD0', 'TornadoD1', 'TornadoD1', 'TornadoD2', 'TornadoD2', 'TornadoD3']), '10 Тьма: TornadoD (в игре пурпурный)', 140, 40);
  imgTile(g, cyo(['TornadoI1', 'TornadoI1', 'TornadoI2', 'TornadoI2', 'TornadoI3', 'TornadoI3']), '14 Омега: шар TornadoI1/I2/I3 (слот 4 пустой — пропадает на 1 тик из 7)', 200, 33);
  imgTile(g, cyo(n2('Explosion83_', 12)), '14: взрыв в конце, Explosion83, 0.04–0.07 с', 240, 55, 300);
  imgTile(g, n2('Explosion87_', 8).map((x) => `vfx/frostnova/orig/${x}.webp`), '24 Нулевая нова: Explosion87, 8 × 0.03 с', 200, 30, 300);
  imgTile(g, Array.from({ length: 11 }, (_, i) => `vfx/eshock/orig/Incinerate16_${String(i + 1).padStart(2, '0')}.webp`), '34 Арка: разряд Incinerate16', 260, 40, 300);
  imgTile(g, n2('Explosion105_', 7).map((x) => `vfx/blizzard/orig/${x}.webp`), '51 Космос: взрыв Explosion105, 0.04 с', 200, 40, 300);

  g = section('mage', 'Маг', 'Анимация «дыхания»: 4 кадра, 3 в секунду (в движении 5). В игре маг размером 18×29 — здесь крупнее.');
  tile(g, [0, 1, 2, 3].map((f) => 'player_' + f), 'анимация', 1.6, { fps: 3 });
  [0, 1, 2, 3].forEach((f) => tile(g, ['player_' + f], 'кадр ' + (f + 1), 1));
  tile(g, [0, 1, 2, 3].map((f) => 'player_' + f), 'в игре (размер)', 0.33, { fps: 3 });
  tile(g, [0, 1, 2, 3].map((f) => 'mirage_' + f), 'двойник (Шквал/Двойники)', 1, { fps: 3, tint: 0xc49bff, dark: true });
  g = section('mage-game', 'Маг — сейчас в игре', 'Кадры оригинала AUnit1Motion1..21 (128 px), 3 кадра по 0.1 с; влево — зеркально. Тень UnitAllyShadow01.');
  for (const [b, n] of [[1, 'стоит вниз'], [4, 'стоит вверх'], [7, 'вниз'], [10, 'вверх'], [13, 'диагональ вверх'], [16, 'диагональ вниз'], [19, 'вбок']] as const)
    imgTile(g, [0, 1, 2].map((i) => `art/mage/AUnit1Motion${b + i}.webp`), 'маг: ' + n, 128, 100);
  imgTile(g, ['art/mage/UnitAllyShadow01.webp'], 'тень', 60, 100);
  // маг в игре 2.0: 4 позы (вверх-вниз / диагональ / вбок — влево зеркально), 3 кадра подола
  for (const [p, n] of [['idle', 'стоит'], ['vert', 'вверх/вниз'], ['diag', 'диагональ'], ['side', 'вбок']] as const) {
    tile(g, [0, 1, 2].map((f) => `mage_${p}_${f}`), 'поза: ' + n, 1, { fps: 9 });
  }

  g = section('mobs', 'Мобы', '3.0: рисуются по меркам спрайтов оригинала (src/game/mobLook.ts), кадр меняется на каждом шаге.');
  for (const [k, t] of Object.entries(ENEMY_TYPES)) {
    ensureMobTextures(bootScene, t.uid);
    const keys = Array.from({ length: mobFrames(t.uid) }, (_, f) => mobTex(t.uid, f));
    tile(g, keys, `${k} · ${t.uid} (HP ${t.hp})`, t.id === 'boss' ? 0.5 : 1, { fps: 12 });
  }

  g = section('mobs-game', 'Мобы — сейчас в игре', 'Кадры оригинала EUnit (мобы, боссы 41–46) и DUnit (смерти). Мелкие (EUnit1, DUnit1) сглажены ×4.');
  {
    const grp = new Map<string, string[]>();
    for (const [k, p] of MOB_LOAD) { const n = k.replace(/_\d+$/, ''); grp.set(n, [...(grp.get(n) ?? []), p]); }
    for (const [n, ps] of grp) imgTile(g, ps, n.startsWith('du_') ? `смерть ${n.slice(3)}` : `моб ${n.slice(3)}`, n.startsWith('eu_4') && +n.slice(3) >= 41 ? 220 : 120, n.startsWith('du_') ? 50 : 80);
  }

  g = section('orbs-game', 'Опыт — сейчас в игре', 'Item1/2/3 — сферы маны, Item15 — сердце; холст × 0.8 (Obj_Item) × 0.568.');
  for (const [n, name] of [[1, 'мана малая'], [2, 'мана средняя'], [3, 'мана большая'], [15, 'сердце']] as const) imgTile(g, [`art/orbs/Item${n}.webp`], name, 100, 100);

  g = section('pickups-game', 'Сундуки и руны — сейчас в игре', 'Item5/6/7 сундуки (появление — белый силуэт ItemEffect, 21 шаг по 0.035 с), руны Item31–34, проклятая Item18, Древо Item17, указатель ItemArrow + портрет ItemPos.');
  for (const [f, name, sz] of [['Item5', 'сундук: дерево', 100], ['Item6', 'сундук: камень', 100], ['Item7', 'сундук: светлый', 100], ['ItemEffect5', 'силуэт появления', 100],
    ['Item31', 'руна 31', 120], ['Item32', 'руна 32', 120], ['Item33', 'руна 33', 120], ['Item34', 'руна 34', 120], ['Item18', 'проклятая руна', 200], ['Item17', 'Мировое Древо', 200],
    ['ItemArrow', 'указатель', 80], ['ItemPos5', 'портрет сундука', 80]] as const) imgTile(g, [`art/pickups/${f}.webp`], name, sz, 100);

  g = section('location-game', 'Локация — сейчас в игре', 'Земля зоны 1: Land1 / Land31 / Land32 (один тип на забег), виды A–D по клеткам, тайл 512 px = 291 px, шаг 284 px. Vision01 — виньетка (×6) и арена босса (×5).');
  for (const t of [1, 31, 32]) for (const v of 'ABCD') imgTile(g, [`art/location/Land${t}Deco${v}.webp`], `Land${t} ${v}`, 140, 100);
  imgTile(g, ['art/location/Vision01.webp'], 'Vision01', 200, 100);

  g = section('items', 'Предметы на земле');
  tile(g, ['orb_s'], 'мана малая', 2); tile(g, ['orb_m'], 'мана средняя', 2); tile(g, ['orb_l'], 'мана большая', 2); tile(g, ['orb_life'], 'сфера жизни', 2);
  tile(g, ['chest'], 'сундук', 1.4); tile(g, ['arrow'], 'стрелка к сундуку', 1.4, { tint: 0xffd36b });
  for (const r of Object.values(RUNES)) tile(g, ['rune'], r.name, 1, { tint: r.tint, dark: true });

  g = section('fx', 'Эффекты заклинаний');
  for (const [k, n] of [['bolt', 'игла'], ['blade', 'клинок'], ['dot', 'снаряд духа'], ['fireball', 'пламенное ядро'], ['spirit', 'дух'], ['satellite', 'сфера кольца'], ['ring', 'кольцо взрыва'], ['blast', 'вспышка'], ['spark', 'искра'], ['magic_circle', 'руна силы']] as const) {
    tile(g, [k], n, k === 'magic_circle' ? 0.7 : 1.5, { dark: true });
  }

  fireballChoice();

  g = section('fb-game', 'Огненный шар — сейчас в игре',
    'Шар «гладкий» (выбран), взрыв шара и Пандемониум — кадры оригинала (они уже гладкие). Тайминги из кода оригинала.');
  const fo = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `vfx/fireball/orig/${pre}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, [1, 2, 3].map((i) => `vfx/fireball/v3/smooth_0${i}.webp`), 'шар', 155, 60);
  imgTile(g, fo('Explosion6', 9), 'взрыв шара, 9 × 0.06 с', 218, 60, 400);
  imgTile(g, fo('Bullet27', 3), 'Пандемониум: шар', 155, 60);
  imgTile(g, fo('Explosion27', 8), 'Пандемониум: взрыв, 8 кадров', 289, 35, 400);
  imgTile(g, fo('Bullet26', 3), 'Уравнение демона (сл. 6): шар, 3 × 0.06 с', 155, 60);
  imgTile(g, fo('Explosion26', 11), 'Уравнение демона: взрыв, 0.03 + 10 × 0.05 с', 218, 45, 400);
  const fs = (pre: string, n: number) => fo(pre, n).map((u) => u.replace('.webp', '_s.webp'));
  imgTile(g, fs('Bullet52', 1), 'Газ: снаряд (сглажен)', 64, 60);
  imgTile(g, fs('BulletSmoke52', 3), 'Газ: дымок (сглажен)', 64, 50, 200);
  imgTile(g, fo('Explosion52', 14), 'Газ: облако (в игре зеленеет и растёт)', 200, 60, 400);
  imgTile(g, fs('Bullet75', 3), 'Созвездие: снаряд (сглажен)', 90, 60);
  imgTile(g, fs('BulletSmoke75', 3), 'Созвездие: дымок (сглажен)', 40, 50, 200);
  for (const n of [75, 76, 77]) imgTile(g, fo(`Explosion${n}`, 8), `Созвездие: взрыв ${n}`, 273, 60, 400);

  g = section('bolt-game', 'Магическая пуля — сейчас в игре',
    'Кадры оригинала (полный холст Unity), мелкие сглажены ×4. Тайминги из кода оригинала. Цвет в игре задаётся кодом (здесь белые).');
  const bo = (pre: string, a: number, n: number, s = '') => Array.from({ length: n }, (_, i) => `vfx/bolt/orig/${pre}_${String(a + i).padStart(2, '0')}${s}.webp`);
  imgTile(g, bo('Bullet1', 1, 1, '_s'), 'пуля (сглажена)', 45, 60);
  imgTile(g, bo('Bullet1Hit', 1, 6), 'попадание, 6 × 0.06 с', 114, 60, 300);
  imgTile(g, bo('BulletSmoke1', 1, 3, '_s'), 'дымок, 3 × 0.05 с', 40, 50, 200);
  imgTile(g, bo('Incinerate3', 1, 3), 'Стрела: рост, 3 × 0.03 с', 130, 30, 300);
  imgTile(g, bo('Bullet8', 1, 1), 'Петарда: пуля', 84, 60);
  imgTile(g, bo('BulletSmoke8', 1, 3), 'Петарда: дымок', 60, 50, 200);
  imgTile(g, bo('Explosion8', 1, 8), 'Петарда: взрыв, 8 кадров', 213, 40, 400);
  imgTile(g, bo('Bullet10', 1, 1), 'Раскол: пуля', 84, 60);
  imgTile(g, bo('BulletSmoke10', 1, 3), 'Раскол: дымок', 60, 50, 200);
  imgTile(g, bo('Bullet10Hit', 1, 6), 'Раскол: попадание, 6 × 0.06 с', 160, 60, 300);
  imgTile(g, bo('Explosion98', 1, 11), 'Фейерверк: взрыв, 11 × 0.039 с', 200, 39, 400);
  imgTile(g, bo('Incinerate20', 1, 10), 'Бластер: луч, 10 × 0.05 с', 300, 50, 400);

  g = section('spirit-game', 'Дух — сейчас в игре',
    'Кадры оригинала: духи 64 px сглажены ×4, снаряды и клинок как есть. A→B→C по 0.2 с, D — кадр выстрела.');
  const so = 'vfx/spirit/orig/';
  for (const [n, name] of [[1, 'база'], [2, 'Ракета'], [8, 'Клинок'], [3, 'Фамильяр']] as const)
    imgTile(g, ['A', 'B', 'C', 'D'].map((l) => `${so}UnitSpirit${n}Motion${l}_s.webp`), `дух: ${name}`, 70, 200);
  imgTile(g, [`${so}Incinerate5_00.webp`], 'снаряд (база, Ракета ×1.35)', 114, 60);
  imgTile(g, [1, 2, 3, 4].map((i) => `${so}BulletSmoke19_0${i}.webp`), 'дымок снаряда', 60, 50, 200);
  imgTile(g, [`${so}Incinerate10_00.webp`], 'Фамильяр / Сверхновая: снаряд', 114, 60);
  imgTile(g, Array.from({ length: 8 }, (_, i) => `${so}Incinerate18_0${i + 1}.webp`), 'Клинок, 8 кадров ≈0.03 с', 281, 35, 300);
  imgTile(g, Array.from({ length: 10 }, (_, i) => `vfx/bolt/orig/Incinerate20_${String(i + 1).padStart(2, '0')}.webp`), 'Магическое копьё (сл. 43), 10 × 0.042 с', 300, 42, 400);
  imgTile(g, Array.from({ length: 9 }, (_, i) => `${so}Explosion107_0${i + 1}.webp`), 'Сверхновая (сл. 53): вспышка старта, 9 кадров за 0.63 с', 300, 70, 300);

  g = section('mcircle-game', 'Магический круг — сейчас в игре',
    'Кольца оригинала (холст 520 px): A и B меняют кадр каждые 0.08 с и вращаются в разные стороны; цвет свойства задаётся кодом.');
  const mo = (n: number) => `vfx/mcircle/orig/MagicCircle${n}.webp`;
  imgTile(g, [mo(1), mo(2)], 'кольцо A (≈68 px радиус)', 136, 80);
  imgTile(g, [mo(4), mo(5)], 'кольцо B (≈94 px радиус)', 188, 80);
  imgTile(g, [mo(7), mo(8)], 'слияние 27: кольца A/B', 194, 80);

  g = section('shield-game', 'Щит — сейчас в игре',
    'Набор кадров = текущее число зарядов (1–5), 4 кадра по 0.3 с. Поле разрушения и Квантовый взрыв — кадры оригинала (в игре Квантовый перекрашивается белый → оранжевый).');
  const sho = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `vfx/shield/orig/${pre}_${String(i + 1).padStart(2, '0')}.webp`);
  for (let n = 1; n <= 5; n++) imgTile(g, sho(`Shield${n}`, 4), `щит: ${n} заряд(а)`, 73, 300);
  imgTile(g, sho('Explosion53', 9), 'Поле разрушения (409), ≈0.84 с', 230, 60, 300);
  imgTile(g, sho('Explosion83', 12), 'Квантовый взрыв (сл. 18)', 260, 60, 400);

  g = section('sat-game', 'Спутник — сейчас в игре',
    'Кадры оригинала A→B→C; вид зависит от свойства. 64 px сглажены ×4.');
  const sa = (n: number, s = '') => ['A', 'B', 'C'].map((l) => `vfx/satellite/orig/UnitSpirit${n}Motion${l}${s}.webp`);
  imgTile(g, sa(4, '_s'), 'база, 3 × 0.1 с', 60, 100);
  imgTile(g, sa(6, '_s'), 'Блуждающие огоньки (390)', 60, 100);
  imgTile(g, sa(7), 'Термоядерная реакция (391), 3 × 0.08 с', 200, 80);
  imgTile(g, sa(18), 'Соул Блейд (сл. 62)', 100, 100);
  imgTile(g, ['vfx/satellite/orig/Afterimage_Spirit18.webp'], 'Соул Блейд: след (гаснет за 0.12 с)', 100, 100);
  imgTile(g, sa(10), 'Гиперион (сл. 32): солнце 1, B→C→A × 0.08 с', 200, 80);
  imgTile(g, sa(11), 'Гиперион (сл. 32): солнце 2', 200, 80);
  imgTile(g, sa(14), 'Магнитное поле (сл. 45), масштаб 0.25', 100, 100);
  imgTile(g, sa(5), 'ID 5 (взрывы спутника — пока не включается)', 100, 100);

  g = section('cloak-game', 'Маскировка — сейчас в игре',
    'Маг и щит полупрозрачные (α 0.3), бледная подложка экрана. При выходе — взрыв 18; у Телепорта (сл. 40) — взрыв 96, голубой.');
  const co = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `vfx/cloak/orig/${pre}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, co('Explosion18', 8), 'взрыв выхода, 8 × 0.06 с', 230, 60, 400);
  imgTile(g, co('Explosion96', 11), 'Телепорт (сл. 40), 11 × 0.035 с', 200, 35, 400);

  g = section('incin-game', 'Испепеление — сейчас в игре',
    'Облачко: 10 кадров (6 × 0.05 с, 4 × 0.03 с), растёт ×1.115 за тик и краснеет. Пироман (489): язык пламени, кадры 50 (выгружено 14 из 15).');
  const ic = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `vfx/incinerate/orig/${pre}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, ic('Incinerate1', 10), 'облачко пламени (база, 488, 490)', 160, 50, 300);
  imgTile(g, ic('Explosion50', 14), 'язык пламени (489 Пироман), 30/30/60 мс', 200, 60, 300);

  g = section('ray-game', 'Магический луч — сейчас в игре',
    'Старт 36_03 на 0.06 с, дальше 13_03/13_04 через 0.06 с; кружок у мага 13_01/02. Цвет: база фиолет → светлее, 515 золотой, 516 красный → оранжевый. 517: кадры 14, мерцание 0.125 с.');
  const ry = (n: string[]) => n.map((x) => `vfx/ray/orig/Incinerate${x}.webp`);
  imgTile(g, ry(['36_03', '13_03', '13_04', '13_03', '13_04']), 'луч (база/515/516)', 300, 60);
  imgTile(g, ry(['13_01', '13_02']), 'кружок у мага', 60, 60);
  imgTile(g, ry(['14_04', '14_05', '14_06']), '517 Электромагнитное: луч', 300, 95);
  imgTile(g, ry(['14_01', '14_02', '14_03']), '517: кружок', 60, 95);

  g = section('flash-game', 'Вспышка — сейчас в игре',
    'Стоит на месте, по кадрам 1–7 бежит хитбокс. База/542: кадры 12, 10 × 0.055 с. 543 Рагнарок: кадры 20, тёплый. 544 Когти: кадры 20, 0.04 с, красный, случайный угол.');
  const fl = (n: number) => Array.from({ length: 10 }, (_, i) => `vfx/flash/orig/Incinerate${n}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, fl(12), 'база и 542 Уничтожение', 320, 55, 300);
  imgTile(g, fl(20), '543 Рагнарок', 320, 55, 300);

  g = section('ebolt-game', 'Энергопуля — сейчас в игре',
    'Сгусток летит и тормозит, кадры 01→02→03 по 0.06 с. 497 Возврат: свой цвет. 498 Искра: 4 кадра с миганием. 499 Вспышка: свой сгусток + взрыв 33, 9 × 0.06 с.');
  const eb = (n: string, c: number) => Array.from({ length: c }, (_, i) => `vfx/ebolt/orig/${n}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, eb('Incinerate2', 3), 'база', 84, 60);
  imgTile(g, eb('Incinerate17', 3), '497 Возврат', 84, 60);
  imgTile(g, eb('Incinerate7', 4), '498 Искра', 140, 150);
  imgTile(g, eb('Incinerate6', 3), '499 Вспышка', 84, 60);
  imgTile(g, eb('Explosion33', 9), '499: взрыв, 9 × 0.06 с', 157, 60, 300);

  g = section('eshock-game', 'Электрический удар — сейчас в игре',
    'Молния из мага, не летит: кадры 01→05 растут, 06→10 рассыпаются, ≈0.57 с. 470 Цепная — те же кадры. 471 — короткая летящая молния + взрыв 124. 472 Сверхпроводимость — двойная, голубая.');
  const es = (n: string, c: number) => Array.from({ length: c }, (_, i) => `vfx/eshock/orig/${n}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, es('Incinerate11', 10), 'база и 470 Цепная', 385, 50, 300);
  imgTile(g, es('Incinerate45', 9), '471 Высокая производительность', 190, 45, 300);
  imgTile(g, es('Explosion124', 6), '471: взрыв, 0.03 + 5 × 0.045 с', 260, 45, 300);
  imgTile(g, es('Incinerate16', 11), '472 Сверхпроводимость', 400, 50, 300);

  g = section('thunder-game', 'Молния — сейчас в игре',
    'Разряд с неба гаснет за 0.27 с, кольцо удара 8 × 0.06 с со случайным поворотом. 416 Гром — разряды B0–B2 и кольцо 38. 417 — бирюзовое кольцо 7. 418 Суд — разряды D0–D5 и кольцо 58.');
  const th = (n: string, c: number) => Array.from({ length: c }, (_, i) => `vfx/thunder/orig/${n}_${String(i + 1).padStart(2, '0')}.webp`);
  const thb = (n: string, c: number) => Array.from({ length: c }, (_, i) => `vfx/thunder/orig/${n}${i}.webp`);
  imgTile(g, thb('ThunderA', 1), 'разряд базы', 160, 270, 200);
  imgTile(g, th('Explosion7', 8), 'кольцо удара, 8 × 0.06 с', 204, 60, 300);
  imgTile(g, thb('ThunderB', 3), '416 Гром: разряды', 160, 120);
  imgTile(g, th('Explosion38', 8), '416 Гром: кольцо', 120, 60, 300);
  imgTile(g, thb('ThunderD', 6), '418 Суд: разряд', 200, 80, 200);
  imgTile(g, th('Explosion58', 7), '418 Суд: кольцо', 280, 60, 300);

  g = section('meteor-game', 'Метеор — сейчас в игре',
    'Камень падает по диагонали (кадры A1–A3 по 0.04 с), взрыв 10 × 0.06 с: белая вспышка → тёмный дым; тёмный след гаснет 0.6 с. 443 — лавовый кратер. 445 Астероид — камень C. Слияние 35 — камень E почти вертикально.');
  const mt = (n: string[]) => n.map((x) => `vfx/meteor/orig/${x}.webp`);
  const rng = (p: string, c: number, pad = false) => Array.from({ length: c }, (_, i) => p + (pad ? String(i + 1).padStart(2, '0') : String(i + 1)));
  imgTile(g, mt(rng('MeteorA', 3)), 'камень базы', 200, 40);
  imgTile(g, mt(rng('Explosion9_', 10, true)), 'взрыв, 10 × 0.06 с', 237, 60, 300);
  imgTile(g, mt(['MeteorLand1']), 'след базы (в игре почти чёрный)', 140, 600);
  imgTile(g, mt(['MeteorLand2A', 'MeteorLand2B', 'MeteorLand2C']), '443 кратер, 0.165 с', 170, 165);
  imgTile(g, mt(rng('MeteorC', 5)), '445 Астероид', 200, 60);
  imgTile(g, mt(rng('MeteorE', 5)), 'слияние 35 Великое столкновение', 180, 60);
  imgTile(g, mt(['MeteorLand3']), 'след 445 / 35', 200, 600);

  g = section('frostnova-game', 'Ледяные иглы — сейчас в игре',
    'Голубые иглы кольцом из точки, урон в первые 0.06 с, кадры по 0.06 с. 398 Абсолютный ноль, 399 Ледниковый период (3 удара), 400 Землетрясение — свои кадры.');
  const fn = (n: number, c: number) => Array.from({ length: c }, (_, i) => `vfx/frostnova/orig/Explosion${n}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, fn(12, 8), 'база', 280, 60, 300);
  imgTile(g, fn(30, 7), '398 Абсолютный ноль', 280, 60, 300);
  imgTile(g, fn(35, 8), '399 Ледниковый период', 280, 60, 300);
  imgTile(g, fn(48, 14), '400 Землетрясение', 300, 60, 300);

  g = section('blizzard-game', 'Метель — сейчас в игре',
    'Сосулька падает под углом (кадры по 0.04 с), удар 7 × 0.06 с. 507 Падающая звезда — своя игла и удар 34 (2-й кадр пустой). 508 Пожар — три огненных взрыва 50 подряд.');
  const bz = (n: string, c: number, pad = true, dir = 'blizzard') => Array.from({ length: c }, (_, i) => `vfx/${dir}/orig/${n}${pad ? String(i + 1).padStart(2, '0') : i + 1}.webp`);
  imgTile(g, bz('BlizzardA', 3, false), 'сосулька', 160, 40);
  imgTile(g, bz('Explosion17_', 7), 'удар, 7 × 0.06 с', 200, 60, 300);
  imgTile(g, bz('BlizzardB', 3, false), '507 Падающая звезда', 160, 40);
  imgTile(g, bz('Explosion34_', 10), '507: удар', 200, 60, 300);
  imgTile(g, bz('Explosion50_', 14, true, 'incinerate'), '508 Пожар', 200, 50, 300);
  imgTile(g, bz('Explosion29_', 11), '12 Поджог эфира (в игре синеватый)', 200, 40, 300);
  imgTile(g, bz('BlizzardC', 3, false), '15 Зимний шторм: игла', 200, 40);
  imgTile(g, bz('Explosion81_', 11), '15: удар', 260, 50, 300);
  imgTile(g, bz('BlizzardD', 3, false), '51 Бытие: звезда', 100, 60);
  imgTile(g, bz('Explosion105_', 11), '51: удар', 200, 45, 300);

  g = section('lava-game', 'Лавовое поле — сейчас в игре',
    'Огненная лужа: кадры A→B→C по 0.15 с, проявляется 0.66 с, урон раз в 0.45 с, гаснет 0.66 с. В игре ≈247 px при размере 1.');
  imgTile(g, ['A', 'B', 'C'].map((c) => `vfx/lava/orig/MeteorLand4${c}.webp`), 'лужа', 247, 150);

  g = section('ezone-game', 'Электрозона — сейчас в игре',
    'Кольцо молний вокруг мага, кадры A/B/C по 0.09 с (дрожит). 426 ЭМИ — бирюзовое. 427 Огненная аура — огненное кольцо 14 × 0.05 с. Слияние 37 Эффект Мейснера — свои кадры.');
  const ez = (n: string[]) => n.map((x) => `vfx/ezone/orig/${x}.webp`);
  imgTile(g, ez(['ElectricZone1A', 'ElectricZone1B', 'ElectricZone1C']), 'база и 426', 245, 90);
  imgTile(g, ez(Array.from({ length: 14 }, (_, i) => `FireRing${i + 1}`)), '427 Огненная аура', 245, 50, 300);
  imgTile(g, ez(['ElectricZone3A', 'ElectricZone3B', 'ElectricZone3C']), 'слияние 37 Эффект Мейснера', 245, 90);

  g = section('cyclone-game', 'Вихрь — сейчас в игре',
    'Вихрь виляет и растёт, кадры по 0.033 с. 462 Электрическая сфера — шар пульсирует и пускает 2 молнии. 463 Космические пустоты — тёмная воронка. Слияние 50 Чёрная дыра — свои 3 кадра.');
  const cy = (n: string[]) => n.map((x) => `vfx/cyclone/orig/${x}.webp`);
  imgTile(g, cy(['TornadoA1', 'TornadoA2', 'TornadoA3', 'TornadoA4']), 'база', 100, 33);
  imgTile(g, cy(['TornadoC1', 'TornadoC2', 'TornadoC3', 'TornadoC4']), '462 Электрическая сфера', 140, 210);
  imgTile(g, cy(Array.from({ length: 8 }, (_, i) => `Incinerate15_0${i + 1}`)), '462: молния, ≈0.42 с', 130, 50, 300);
  imgTile(g, cy(['TornadoB0', 'TornadoB1', 'TornadoB2', 'TornadoB3']), '463 Космические пустоты', 200, 60);
  imgTile(g, cy(['TornadoH1', 'TornadoH2', 'TornadoH3']), 'слияние 50 Чёрная дыра', 220, 60);
  const cyn = (l: string, n: number[]) => cy(n.map((i) => `Tornado${l}${i}`));
  imgTile(g, cyn('D', [0, 1, 1, 2, 2, 3]), '10 Вихрь (в игре красится в пурпурный)', 120, 50);
  imgTile(g, cyn('E', [1, 1, 2, 2, 3, 3, 4]), '14 Генерация нейтронов', 180, 33);
  imgTile(g, cyn('F', [1, 2, 3, 4]), '25 Повелитель тайфуна', 130, 33);
  imgTile(g, cyn('G', [1, 2, 3]), '39 Супертайфун', 220, 33);

  g = section('tsunami-game', 'Цунами — сейчас в игре',
    'Волна идёт вдоль движения, кадры 01-02-03-02 по 0.07–0.09 с. 434 Полюс — ледяная волна. 436 Великое извержение — свои кадры. 435 — те же, что база.');
  const ts = (n: number) => [1, 2, 3, 2].map((i) => `vfx/tsunami/orig/Incinerate${n}_0${i}.webp`);
  imgTile(g, ts(4), 'база и 435', 370, 80);
  imgTile(g, ts(9), '434 Полюс', 370, 80);
  imgTile(g, ts(8), '436 Великое извержение', 370, 80);

  g = section('armageddon-game', 'Армагеддон — сейчас в игре',
    'Звезда падает и сжимается в точку (9 × 0.03 с), белая вспышка экрана, трещины на земле гаснут.');
  imgTile(g, Array.from({ length: 9 }, (_, i) => `vfx/armageddon/orig/Armageddon${i + 1}.webp`), 'звезда', 60, 30, 500);
  imgTile(g, ['vfx/armageddon/orig/ArmageddonLandA.webp'], 'трещины', 260, 1000);

  // Аудит картинок комбинаций (docs/orig/NEXT.md, шаг 0)
  const ca = section('combo-audit', 'Комбинации — какие картинки сейчас', 'Красные — рисуются заглушкой (кодом). Серые — кадры оригинала есть, но ещё не сверены с видео/кодом.');
  const STUB = new Set<number>([]);
  // пачки 1–3 картинок комбинаций (2026-12-03): 10,14,25,39,12,15,51 · 23,48,61,24,31,20,36 · 32,45,6
  const BETA_ART = new Set([10, 12, 14, 15, 25, 39, 51, 23, 48, 61, 24, 31, 20, 36, 32, 45, 6, 2, 8, 18, 26, 28, 33, 35, 37, 40, 42, 43, 50, 53, 54, 62]);
  for (const c of [...COMBOS].sort((a, b) => a.base.spell - b.base.spell || a.id - b.id)) {
    const d = document.createElement('div'); d.className = 'tile dark';
    d.style.cssText = 'width:150px;text-align:left;border-color:' + (STUB.has(c.id) ? '#e0524d' : BETA_ART.has(c.id) ? '#3f9b5f' : '#555e70');
    d.textContent = `${c.id}. ${c.name} — ${SPELLS.find((x) => String(x.id) === String(c.base.spell))?.name ?? c.base.propName}: ${STUB.has(c.id) ? 'заглушка' : BETA_ART.has(c.id) ? 'готово' : 'сверить'}`;
    ca.appendChild(d);
  }

  g = section('vfx', 'Огненный шар (старая проба)',
    'Шар нарисован слоями по меркам оригинала: красная кайма → золото → бледный → крем, языки-капсулы назад (research/vfx/fireball/ball_draw.py), 6 кадров по 0.06 с. ' +
    'Взрыв — из редактора Effekseer, 9 кадров по 0.06 с; «плавно» — 18 кадров. Размер «в игре»: шар 148×77, взрыв 218 px.');
  const seq = (pre: string, n: number) => Array.from({ length: n }, (_, i) => `vfx/fireball/${pre}_${String(i + 1).padStart(2, '0')}.webp`);
  imgTile(g, seq('ball2', 6), 'шар крупно', 328, 60);
  imgTile(g, seq('ball2', 6), 'шар в игре', 93, 60);   // кадр 328 px = часть спрайта 520 px, в игре ×0.285
  imgTile(g, seq('hit', 9), 'взрыв, 9 кадров', 256, 60, 400);
  imgTile(g, seq('hit18', 18), 'взрыв плавно, 18 кадров', 256, 30, 400);
  imgTile(g, seq('hit', 9), 'взрыв в игре', 218, 60, 400);

  g = section('icons', 'Иконки заклинаний и пассивок', 'Цвет — вариант преображения (свойства).');
  for (const def of SPELLS) {
    tile(g, [def.icon], def.name, 0.8, { dark: true });
    for (const lvl of def.attrLevels) for (const a of def.attrs[lvl]) tile(g, [def.icon], a.name, 0.8, { dark: true, tint: a.tint });
  }
  for (const p of PASSIVES) tile(g, [p.icon], p.name, 0.8, { dark: true });

  // карточки выбора
  const h = section('cards', 'Карточки выбора заклинания', 'Так выглядит экран выбора при повышении уровня.');
  const wrap = document.createElement('div'); wrap.className = 'cards-demo';
  for (const def of SPELLS) {
    const c = document.createElement('div'); c.className = 'card';
    c.innerHTML = `<img src="${iconUrl(def.icon)}"><div class="body"><div class="title">${esc(def.name)}<span class="tag">новое</span></div><div class="line">${esc(def.desc)}</div></div><div class="lv">Lv 1</div>`;
    wrap.appendChild(c);
  }
  h.appendChild(wrap);

  // артефакты
  const ag = section('arts', `Артефакты (${ARTIFACTS.length} из ~180 в плане)`, 'Пока значки-смайлики — заменим на нарисованные иконки.');
  ag.className = 'cols';
  for (const a of ARTIFACTS) {
    const d = document.createElement('div'); d.className = 'art';
    d.innerHTML = `<span class="ae" style="border-color:${RARITY[a.rarity].color}">${a.emoji}</span><div><b>${esc(a.name)}</b><div class="r" style="color:${RARITY[a.rarity].color}">${RARITY[a.rarity].name}</div><div class="t">${a.text.map(esc).join('<br>')}</div></div>`;
    ag.appendChild(d);
  }

  const sg = section('syn', `Синергии (${SYNERGIES.length} из ~52)`);
  sg.className = 'cols';
  for (const s of SYNERGIES) {
    const d = document.createElement('div'); d.className = 'art';
    d.innerHTML = `<span class="ae" style="border-color:#3fa86b">${s.emoji}</span><div><b>${esc(s.name)}</b><div class="t" style="color:#9fd8ff">${s.text.map(esc).join('<br>')}</div><div class="r" style="color:#9aa3b5;margin-top:4px">${s.parts.map((p) => artifactById(p).emoji + ' ' + esc(artifactById(p).name)).join(' · ')}</div></div>`;
    sg.appendChild(d);
  }
}

class Boot extends Phaser.Scene {
  // картинки мира 2.0 нужны для мобов en_*, сундука, обелиска и торговца
  preload() { for (const [k, p] of Object.entries(ART)) if (p.includes('/world/')) this.load.image(k, p); }
  create() { makeTextures(this); tm = this.textures; bootScene = this; build(); }
}
new Phaser.Game({ type: Phaser.CANVAS, parent: 'phaser', width: 2, height: 2, scene: [Boot], banner: false });
