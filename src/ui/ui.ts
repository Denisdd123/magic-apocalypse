import type Phaser from 'phaser';
import { BETA_MERGES, type Choice, type LevelScreen } from '../game/SpellBook';
import type { AttrDef, Spell } from '../game/spells/Spell';
import { W } from '../game/World';
import { ART } from '../data/art';
import { ABILITY } from '../data/orig';
import { COMBOS, SPELL_BY_ID, combosForProp, type ComboData } from '../data/spells_data';
import { showBestiary } from './bestiary';
import { ULT_NUMS, ultPortrait } from '../data/ult';
import { bindMenuMeta, menuMetaHtml } from './meta';
import { guideAEl, guideAOff, ultBookButton, ultGuideStep } from './ultbook';

// Интерфейс поверх игры — обычный HTML: чёткий текст на любом экране и простая вёрстка.
// Стиль 2.0 — Dark Fantasy: почти чёрные плашки с рваным краем, кистевые иконки, тусклое золото и багрянец.

const root = () => document.getElementById('ui')!;
let textures: Phaser.Textures.TextureManager | null = null;
const iconCache = new Map<string, string>();

export function initUi(tm: Phaser.Textures.TextureManager) { textures = tm; }

export function icon(key: string, tint?: number): string {
  const ck = key + ':' + (tint ?? '');
  const c = iconCache.get(ck);
  if (c) return c;
  if (textures && !textures.exists(key)) {
    // ключ без суффикса имени: 'pas_31' → 'pas_31_intelligence'
    const full = textures.getTextureKeys().find((k) => k.startsWith(key + '_'));
    if (full) key = full;
  }
  if (!textures || !textures.exists(key)) return '';
  const src = textures.get(key).getSourceImage() as HTMLCanvasElement | HTMLImageElement;
  const cv = document.createElement('canvas');
  cv.width = src.width; cv.height = src.height;
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  if (tint !== undefined && tint !== 0xffffff) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = '#' + tint.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  const url = cv.toDataURL();
  iconCache.set(ck, url);
  return url;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
/** Числа в описаниях подсвечиваются цветом (как в оригинале) */
/** Текст карточки выбора: [слово] — ключевое (жёлтое FFEB9B, замер оригинала), {слово} — розовое FF76DE, 〈число〉 — число; иначе голые числа подсвечиваются */
const cardTxt = (s: string) => /[[{〈]/.test(s)
  ? esc(s).replace(/\[(.*?)\]/g, '<span class="ck">$1</span>').replace(/\{(.*?)\}/g, '<span class="cm">$1</span>').replace(/〈(.*?)〉/g, '<b>$1</b>')
  : numHl(s);
const numHl = (s: string) => esc(s).replace(/([+\-−]?\d+(?:[.,]\d+)?\s?%?)/g, '<b>$1</b>');

export function clearModals() { root().querySelectorAll('.modal').forEach((m) => m.remove()); }

// ---------------- Индикатор загрузки ----------------
// Пока Phaser грузит картинки 2.0 (~3 МБ), в index.html висит #boot. Прогресс считаем по Resource Timing
// (каждая загруженная картинка из public/v2 — одна запись), а убираем экран, когда появится меню.
(function bootProgress() {
  const boot = document.getElementById('boot');
  if (!boot || typeof PerformanceObserver === 'undefined') return;
  // до меню грузятся только картинки для боя (см. CRITICAL в GameScene)
  const total = Object.values(ART).filter((p) => /^v2\/(spell_fx|world|spell_icons|passives)\//.test(p)).length || 1;
  const seen = new Set<string>();
  const bar = boot.querySelector<HTMLElement>('.boot-bar i');
  const pctEl = boot.querySelector<HTMLElement>('.boot-pct');
  const count = (list: PerformanceEntryList) => {
    for (const e of list) if (e.name.includes('/v2/')) seen.add(e.name);
    const p = Math.min(1, seen.size / total);
    if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
    if (pctEl) pctEl.textContent = Math.round(p * 100) + '%';
  };
  try {
    const po = new PerformanceObserver((l) => count(l.getEntries()));
    po.observe({ type: 'resource', buffered: true });
    count(performance.getEntriesByType('resource'));
  } catch { /* старые браузеры — без процентов */ }
})();

function hideBoot() {
  const b = document.getElementById('boot');
  if (!b || b.classList.contains('out')) return;
  b.classList.add('out');
  setTimeout(() => b.remove(), 450);
}

// ---------------- Меню ----------------
export function showMenu(onPlay: () => void) {
  clearModals();
  const m = el('div', 'modal mainmenu');
  // главное меню = Field_MainMenu сцены A_MainMenu оригинала: 3 кадра TitleImgFront (смена ≈ 0.167 с по видео)
  m.innerHTML = `
    <div class="mm-bg">${[1, 2, 3].map((i) => `<img src="art/ui/title${i}.webp" alt="">`).join('')}</div>
    <div class="logo">Magic<br>Apocalypse<span class="v2">3.0 beta</span></div>
    <button class="play">Играть</button>
    <button class="bestbtn">Бестиарий</button>
    <div class="hint">Веди пальцем по экрану, чтобы ходить.<br>Маг атакует сам.</div>
    ${menuMetaHtml()}`;
  m.querySelector('.play')!.addEventListener('click', () => { m.remove(); onPlay(); });
  m.querySelector('.bestbtn')!.addEventListener('click', () => showBestiary());
  bindMenuMeta(m); // «Исследование» (ДНК) и «Подопытные», золото и алмазы
  root().appendChild(m);
  void Promise.allSettled([...m.querySelectorAll('img')].map((i) => i.decode())).then(hideBoot);
}

// ---------------- HUD ----------------
/** Значок состояния справа сверху (Img_StateBar_*): num — число в центре, fill — прошедшая доля (тёмный сектор) */
export interface StateIcon { id: string; num?: number; fill?: number }
/** Фон (CoolTimeGround) и картинка: цвета, прозрачности и масштабы из сцены C_BattleField */
const STATE_LOOK: Record<string, { bg: string; filter: string; w: number; h: number }> = {
  arise:  { bg: 'rgba(150,145,80,.88)', filter: 'brightness(0) opacity(.39)', w: 76, h: 89 },
  mana:   { bg: 'rgba(10,125,175,.78)', filter: 'brightness(.08) opacity(.49)', w: 83, h: 96 },
  flag:   { bg: 'rgba(165,30,10,.78)', filter: 'brightness(.06) opacity(.49)', w: 72, h: 84 },
  engine: { bg: 'rgba(160,70,10,.78)', filter: 'brightness(.06) opacity(.49)', w: 76, h: 89 },
  hunter: { bg: 'rgba(60,50,230,.78)', filter: 'opacity(.2)', w: 74, h: 86 },
  sacro:  { bg: 'rgba(50,45,40,.78)', filter: 'opacity(.59)', w: 87, h: 100 },
  fury:   { bg: 'rgba(50,15,15,.78)', filter: 'none', w: 100, h: 100 },
  greed:  { bg: 'rgba(45,40,5,.78)', filter: 'none', w: 100, h: 100 },
};
/** Img_ManaBar_Front (C_Battle_Manager @0x11f2d00, V_Ability_Manager): ур. < предела → Normal, но ур. 99 и есть ульта → Ultimate;
 *  ур. = предел: «+N» не исчерпан → Max, исчерпан → Special (fill 1) */
export type ManaBarKind = 'normal' | 'ultimate' | 'max' | 'special';
export class Hud {
  private wrap = el('div', 'hud');
  private xp = el('div');
  private mana = el('div', 'mana');
  private timer = el('div', 'timer');
  private cds = el('div', 'cdicons');
  private cdMap = new Map<string, HTMLElement>();
  private st = el('div', 'stateicons');
  private stKey = '';
  private bossEl: HTMLElement | null = null;
  private merchEl: HTMLElement | null = null;
  private lastMana = -1;
  private barKind: ManaBarKind = 'normal';

  constructor(onPause: () => void) {
    // Obj_ManaBar (опыт, 720×14 у верхнего края) + Field_BattleUI (720×58, чёрный α .314): мана слева, таймер по центру, пауза справа
    const shade = el('div', 'hudshade');
    const bar = el('div', 'xpbar'); bar.appendChild(this.xp);
    const top = el('div', 'topline');
    const pb = el('button', 'pausebtn');
    pb.setAttribute('aria-label', 'Пауза');
    pb.addEventListener('click', onPause);
    top.append(this.mana, this.timer, pb);
    this.wrap.append(shade, bar, top, this.cds, this.st);
    root().appendChild(this.wrap);
  }

  /** Сверху: полоса опыта, мана (Img_Money + Text_Money) слева, таймер по центру; уровня в полосе у оригинала нет */
  set(xpFrac: number, time: number, mana: number, bar: ManaBarKind = 'normal') {
    if (bar !== this.barKind) { this.barKind = bar; this.xp.className = bar === 'normal' ? '' : 'mb-' + bar; }
    this.xp.style.width = Math.min(100, xpFrac * 100).toFixed(1) + '%';
    const mn = Math.floor(mana);
    if (mn !== this.lastMana) { this.lastMana = mn; this.mana.innerHTML = `<i></i><b>${mn}</b>`; }
    this.timer.textContent = fmtTime(time);
  }

  /** Obj_MonsterClearBar: клякса с черепом, череп «сливается» сверху вниз (fill = осталось убить / надо). null — убрать. */
  boss(frac: number | null) {
    if (frac === null) { this.bossEl?.remove(); this.bossEl = null; this.timer.classList.remove('red'); return; }
    if (!this.bossEl) { this.bossEl = skullBar('clear'); this.wrap.appendChild(this.bossEl); this.timer.classList.add('red'); }
    fillSkullBar(this.bossEl, frac, 54, 135);
  }

  /** Obj_MerchantBar: клякса с розой, заполняется 40 с до окна торговца. null — убрать. */
  merchant(frac: number | null) {
    if (frac === null) { this.merchEl?.remove(); this.merchEl = null; return; }
    if (!this.merchEl) { this.merchEl = skullBar('merch'); this.wrap.appendChild(this.merchEl); }
    fillSkullBar(this.merchEl, frac, 68, 113);
  }

  /** Иконка перезарядки (Фаза и др.): frac 0 = готово, 1 = только что использовано */
  cd(id: string, iconKey: string, frac: number, tint?: number) {
    let e = this.cdMap.get(id);
    if (!e) {
      e = el('div', 'cdicon', `<img src="${icon(iconKey, tint)}"><div class="shade"></div>`);
      if (tint !== undefined) e.style.borderColor = hex(tint);
      this.cds.appendChild(e); this.cdMap.set(id, e);
    }
    // откат — тёмный сектор «часов», готово — золотое свечение
    const f = Math.max(0, Math.min(1, frac));
    (e.querySelector('.shade') as HTMLElement).style.background = f > 0 ? `conic-gradient(rgba(5,4,5,0.72) ${(f * 100).toFixed(1)}%, transparent 0)` : 'none';
    e.classList.toggle('ready', f <= 0);
  }

  /**
   * Img_ProgressBar_DeathBell (сцена C_BattleField, Колокол смерти): круг CoolTimeGround 88×88 цветом (.105,.406,.391,.784),
   * поверх него портрет Ability_State87Portrait (248×288 × 0.24) и Img_CooltimeBar_Front — тот же круг чёрным α .635,
   * Filled Radial360 от верха против часовой, fill = (444 − N) / 444. Стоит в ряду откатов.
   */
  bell(id: string, frac: number) {
    let e = this.cdMap.get(id);
    if (!e) {
      e = el('div', 'cdicon bellbar', '<i class="bg"></i><img src="art/ui/Ability_State87Portrait.webp"><i class="fr"></i>');
      this.cds.appendChild(e); this.cdMap.set(id, e);
    }
    const f = (Math.max(0, Math.min(1, frac)) * 100).toFixed(1);
    (e.querySelector('.fr') as HTMLElement).style.background = `conic-gradient(transparent 0 ${100 - +f}%, rgba(0,0,0,.635) 0)`;
  }

  clearCd(id: string) {
    const e = this.cdMap.get(id);
    if (e) { e.remove(); this.cdMap.delete(id); }
  }

  /** Display_StateBar: значки в ряд от правого края влево, в порядке списка */
  states(list: StateIcon[]) {
    const key = list.map((s) => `${s.id}:${s.num ?? ''}:${s.fill === undefined ? '' : Math.round(s.fill * 50)}`).join('|');
    if (key === this.stKey) return;
    this.stKey = key;
    this.st.innerHTML = list.map((s) => {
      const k = STATE_LOOK[s.id];
      return `<div class="sticon" style="background:${k.bg}"><img src="art/ui/state_${s.id}.webp" style="width:${k.w}%;height:${k.h}%;filter:${k.filter}">`
        + (s.fill ? `<i style="background:conic-gradient(rgba(0,0,0,.4) ${(s.fill * 100).toFixed(0)}%,transparent 0)"></i>` : '')
        + (s.num !== undefined ? `<b>${s.num}</b>` : '') + '</div>';
    }).join('');
  }

  destroy() { this.wrap.remove(); }
}

/** Sheet_UIBar04 + значок 256×256 (Back / FrontB / FrontA), Image Filled Vertical снизу; цвета из сцены уже в webp */
function skullBar(k: 'clear' | 'merch'): HTMLElement {
  return el('div', `skullbar ${k}`, `<img src="art/ui/bar_${k}.webp"><img class="fb" src="art/ui/bar_${k}_b.webp"><img class="fa" src="art/ui/bar_${k}_a.webp">`);
}
/** FrontA.fill = f, FrontB.fill = f + 0.02; y0/h — рамка спрайта по вертикали в холсте 256 */
function fillSkullBar(e: HTMLElement, f: number, y0: number, h: number) {
  const cut = (v: number) => `inset(${((y0 + (1 - Math.max(0, Math.min(1, v))) * h) / 2.56).toFixed(2)}% 0 0 0)`;
  (e.querySelector('.fa') as HTMLElement).style.clipPath = cut(f);
  (e.querySelector('.fb') as HTMLElement).style.clipPath = cut(f + 0.02);
}

// ---------------- Джойстик ----------------
export class Joystick {
  x = 0; y = 0;
  private base = el('div', 'joy');
  private knob = el('div', 'knob');
  private id: number | null = null;
  private ox = 0; private oy = 0;
  private keys = new Set<string>();
  private R = 50;

  constructor(private target: HTMLElement) {
    this.base.appendChild(this.knob);
    root().appendChild(this.base);
    target.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
  }

  private down = (e: PointerEvent) => {
    if (this.id !== null) return;
    this.id = e.pointerId; this.ox = e.clientX; this.oy = e.clientY;
    this.base.style.display = 'block';
    this.base.style.left = this.ox + 'px'; this.base.style.top = this.oy + 'px';
    this.knob.style.transform = 'translate(0px,0px)';
    this.x = this.y = 0;
  };
  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    let dx = e.clientX - this.ox, dy = e.clientY - this.oy;
    const d = Math.hypot(dx, dy);
    if (d > this.R) { dx = (dx / d) * this.R; dy = (dy / d) * this.R; }
    this.knob.style.transform = `translate(${dx}px,${dy}px)`;
    const k = d < 6 ? 0 : 1;
    this.x = (dx / this.R) * k; this.y = (dy / this.R) * k;
    // полный ход уже при половине радиуса — удобнее на телефоне
    const len = Math.hypot(this.x, this.y);
    if (len > 0) { const f = Math.min(1, len * 1.6) / len; this.x *= f; this.y *= f; }
  };
  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    this.id = null; this.x = this.y = 0;
    this.base.style.display = 'none';
  };
  private kd = (e: KeyboardEvent) => this.keys.add(e.code);
  private ku = (e: KeyboardEvent) => this.keys.delete(e.code);

  release() { this.id = null; this.x = this.y = 0; this.base.style.display = 'none'; }

  get vector() {
    let kx = 0, ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    if (kx || ky) { const l = Math.hypot(kx, ky); return { x: kx / l, y: ky / l }; }
    return { x: this.x, y: this.y };
  }

  destroy() {
    this.target.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.up);
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    this.base.remove();
  }
}

// ---------------- Выбор заклинания ----------------
/** Плашка выбора: обычная (заклинание/пассивка), слияние, особая (красная), очарование, передышка */
function cardHtml(c: Choice) {
  const img = icon(c.icon);
  const pic = img ? `<img src="${img}" alt="">` : '';
  if (c.kind === 'combo') {
    const [pair, ...rest] = c.lines;
    return `
      <div class="ic sq">${pic}</div>
      <div class="body">
        <div class="badge">Слияние</div>
        <div class="title">${esc(c.title)}</div>
        ${pair ? `<div class="pair">${esc(pair)}</div>` : ''}
        <div class="eff">${rest.map((l) => `<div class="line">${cardTxt(l)}</div>`).join('')}</div>
      </div>`;
  }
  let corner = '';
  if (c.kind === 'special') corner = '<div class="lv star">★</div>';
  else if (c.kind === 'enchant') corner = '<div class="lv star">★</div>'; // <color=#FFF5B9>★
  else if (c.level) corner = `<div class="lv">Lv ${c.level}</div>`;
  const lineCls = c.attr ? 'attr' : '';
  return `
    <div class="ic">${pic}</div>
    <div class="body">
      <div class="title">${esc(c.title)}</div>
      <div class="eff">${c.lines.map((l) => `<div class="line ${lineCls}">${cardTxt(l)}</div>`).join('')}</div>
    </div>
    ${corner}`;
}

export function showLevelUp(level: number | string, scr: LevelScreen, onPick: (c: Choice) => void, onRefund: () => void, onMerge: (c: ComboData) => void) {
  clearModals();
  const m = el('div', 'modal levelup');
  // ui.md §2: y центров карточек и y кнопки «Вернуть N% маны» по числу карточек (шаг 222.5)
  const LAYOUT: Record<number, [number[], number]> = {
    1: [[50], -117.5], 2: [[61.25, -161.25], -328.75], 3: [[182.5, -40, -262.5], -430], 4: [[182.5, -40, -262.5, -485], -642],
  };
  // Д2 (просьба Дениса, отступление от оригинала): при 1–3 карточках они крупнее (x1.2 по высоте, шаг 267),
  // заголовок — просто «Choose One» неброским шрифтом, звезда списка комбинаций крупнее. 4 карточки — как в оригинале.
  const BIG: Record<number, [number[], number]> = {
    1: [[50], -151], 2: [[83.5, -183.5], -384.5], 3: [[227, -40, -307], -508],
  };
  const big = scr.choices.length <= 3;
  const [ys, refundY] = (big ? BIG : LAYOUT)[Math.min(4, Math.max(1, scr.choices.length))] ?? LAYOUT[3];
  if (big) m.classList.add('big');
  m.appendChild(el('div', 'sub', 'Текущий уровень : ' + level)); // Денис 2026-12-12: уровень и при 1–3 карточках
  m.appendChild(el('h1', '', scr.random ? '<span style="color:#5EFFE4">Выбор заклинания</span>' : 'Choose One'));
  let locked = true;
  setTimeout(() => (locked = false), 250); // защита от случайного тапа
  // Game_GuideNumA (Create_Ability): шаг подсказок; на 2→3 — подсказка A у кнопки комбинаций
  ultGuideStep(scr.merges.length > 0);
  const ga = guideAEl();
  // Button_MagicCom_IN (280, 400): мигает, когда есть слияние (List_ApplyMagicComPossible)
  if (scr.merges.length) {
    const mb = el('button', 'mergebtn', 'Слияние');
    if (scr.choices.length >= 4) mb.style.setProperty('--my', '500'); // 4 карточки: кнопка в (280,500)
    mb.addEventListener('click', () => { if (locked) return; guideAOff(); ga?.remove(); showMerge(scr.merges, (c) => { m.remove(); onMerge(c); }, () => root().appendChild(m)); m.remove(); });
    m.appendChild(mb);
  } else {
    // Button_MagicComShow_IN (280, 400) → «Список комбинаций»; кнопка слияния встаёт на то же место поверх неё
    const lb = el('button', 'mergebtn list', 'Комбинации');
    lb.setAttribute('aria-label', 'Список комбинаций');
    if (scr.choices.length >= 4) lb.style.setProperty('--my', '500');
    lb.addEventListener('click', () => { if (locked) return; guideAOff(); ga?.remove(); showComboList(() => root().appendChild(m)); m.remove(); });
    m.appendChild(lb);
  }
  const cards = el('div', 'cards');
  scr.choices.forEach((c, i) => {
    const long = c.lines.join(' ').length > 150;
    const card = el('div', `card k-${c.kind}${long ? ' long' : ''}`);
    card.style.animationDelay = (i * 0.05).toFixed(2) + 's';
    card.style.setProperty('--cy', String(ys[i] ?? ys[ys.length - 1] - 222.5 * (i - ys.length + 1)));
    card.innerHTML = cardHtml(c);
    card.addEventListener('click', () => { if (locked) return; m.remove(); onPick(c); });
    cards.appendChild(card);
  });
  m.appendChild(cards);
  const rb = el('button', 'refund', scr.random ? 'Не изучать' : scr.refundOn ? `Вернуть ${scr.refundPct}% маны` : '<span style="color:#C84B1E">Больше нельзя вернуть ману</span>') as HTMLButtonElement;
  rb.disabled = !scr.refundOn;
  rb.style.setProperty('--ry', String(refundY));
  rb.addEventListener('click', () => { if (locked || !scr.refundOn) return; m.remove(); onRefund(); });
  if (!scr.noRefund) m.appendChild(rb); // класс 6: кнопки нет
  if (ga) m.appendChild(ga);
  root().appendChild(m);
  // подсветка подсказки A — по центру кнопки комбинаций (у нас при 1–3 и 4 карточках кнопка смещена)
  const btn = m.querySelector<HTMLElement>('.mergebtn');
  if (ga && btn) {
    const r = btn.getBoundingClientRect(), mr = m.getBoundingClientRect();
    for (const e of ga.querySelectorAll<HTMLElement>('.ga, .gb')) { e.style.left = `${r.left + r.width / 2 - mr.left}px`; e.style.top = `${r.top + r.height / 2 - mr.top}px`; e.style.setProperty('--k', String(r.width / 140)); }
  }
}

/** Маленький значок заклинания (или пассивки) половины слияния, без подписи */
function comboMini(s: ComboData['base']) {
  const sp = SPELL_BY_ID[s.spell], src = icon(sp ? 'spell_' + sp.key : 'pas_' + s.spell);
  return src ? `<img src="${src}" alt="">` : '';
}

/** Field_MagicComShow (ui.md §4): все слияния беты одним списком; под каждым — нужные заклинания и свойства */
export function showComboList(onBack: () => void) {
  const m = el('div', 'modal levelup combolist');
  m.appendChild(el('h2', '', 'Комбинация заклинаний'));
  m.appendChild(el('p', '', 'Если выучить необходимые заклинания, то на 25, 50, 75 уровнях будет даваться некоторое число комбинаций.'));
  const list = el('div', 'clist');
  for (const c of COMBOS.filter((c) => BETA_MERGES.has(c.id))) {
    const src = icon(comboIconKey(c));
    // Д4: картинка на всю карточку (рваная рамка Sheet_Artifact), внизу слева значки «А + Б» без названий
    const card = el('button', 'citem', `${src ? `<img class="cbig" src="${src}" alt="">` : ''}${c.base.spell ? `<span class="cab">${comboMini(c.base)}<em>+</em>${comboMini(c.donor)}</span>` : ''}`);
    card.setAttribute('aria-label', c.name);
    card.addEventListener('click', () => showComboDetail(c));
    list.appendChild(card);
  }
  const back = el('button', 'learn cl-back', 'Назад');
  back.addEventListener('click', () => { m.remove(); onBack(); });
  const ub = ultBookButton(() => m.remove(), () => root().appendChild(m)); // Button_UltimateShow_IN (285,560)
  if (ub.length) m.classList.add('hasub');
  m.append(list, back, ...ub);
  root().appendChild(m);
}

/** Field_MagicComDetail: описание комбинации; тап — закрыть */
export function showComboDetail(c: ComboData) {
  // Field_MagicComDetail (ui.md, строка 492): большой портрет сверху, имя, строка «А + Б», черта, описание; крупнее оригинала (Д5)
  const m = el('div', 'modal cdetail');
  const lines = W.book.comboChoice(c).lines.slice(c.base.spell ? 1 : 0), src = icon(comboIconKey(c));
  m.innerHTML = `${src ? `<img class="cd-pic" src="${src}" alt="">` : ''}<div class="cd-name">${esc(c.name)}</div>`
    + `${c.base.spell ? `<div class="cd-ab">${comboPart(c.base)}<em>+</em>${comboPart(c.donor)}</div>` : ''}<i class="cd-line"></i>`
    + `<div class="cd-eff">${lines.map((l) => `<div>${numHl(l)}</div>`).join('')}</div>`;
  const back = el('button', 'learn cd-back', 'Назад');
  back.addEventListener('click', () => m.remove());
  m.append(back);
  root().appendChild(m);
}

/** Половина слияния в строку «А + Б»: значок, имя, свойство мелко (✓ — уже изучено) */
function comboPart(s: ComboData['base']) {
  const sp = SPELL_BY_ID[s.spell];
  return `<span class="cd-part">${comboMini(s)}<span>${esc(sp?.ours ?? ABILITY[s.spell]?.name ?? '?')}<small>${esc(s.propName)}${W.book.learn.includes(s.prop) ? ' ✓' : ''}</small></span></span>`;
}

/** Строка эффекта слияния: 'up' (голубая) — выгодно игроку, 'down' (красная) — штраф. Определяем по тексту:
 *  направление (уменьшено / −N / ×0,5 → вниз), у перезарядки и интервала вниз = хорошо, вверх = плохо. */
function modTone(l: string) {
  const lowerBetter = /перезар|интервал|задерж/i.test(l);
  const down = /уменьш|сниж|[-−]\s?\d|[хx]\s?0[,.]/i.test(l);
  return down === lowerBetter ? 'good' : 'bad';
}

/** Canvas_MagicCom (ui.md §3): одно слияние за раз — крупная картинка, имя, «А + Б», описание; стрелки листают список.
 *  Координаты — от центра холста 720×1280. Слева сверху (место «!» оригинала) — кнопка списка комбинаций (Ж16). */
function showMerge(list: ComboData[], onLearn: (c: ComboData) => void, onBack: () => void) {
  const m = el('div', 'modal combos');
  m.appendChild(el('h1', '', 'Комбинация заклинаний'));
  const close = el('button', 'mc-close', '✕');
  close.setAttribute('aria-label', 'Закрыть');
  close.addEventListener('click', () => { m.remove(); onBack(); });
  const all = el('button', 'mc-list');
  all.setAttribute('aria-label', 'Список комбинаций');
  all.addEventListener('click', () => { m.remove(); showComboList(() => root().appendChild(m)); });
  const pic = el('img', 'mc-pic') as HTMLImageElement;
  const name = el('div', 'mc-name'), pair = el('div', 'mc-pair'), eff = el('div', 'mc-eff'), num = el('div', 'mc-num');
  const L = el('button', 'mc-l', '<i></i>'), R = el('button', 'mc-r', '<i></i>');
  L.setAttribute('aria-label', 'Предыдущая'); R.setAttribute('aria-label', 'Следующая');
  let idx = 0;
  const draw = () => {
    const c = list[idx], lines = W.book.comboChoice(c).lines, src = icon(comboIconKey(c));
    pic.hidden = !src;
    if (src) pic.src = src;
    name.textContent = c.name;
    // как в оригинале («Energy Bolt Unusable»): серая строка — какое заклинание-донор станет недоступно
    const dn = SPELL_BY_ID[c.donor.spell]?.ours ?? ABILITY[c.donor.spell]?.name;
    pair.textContent = c.base.spell && dn ? `${dn} станет недоступно` : '';
    // механика — белым; бонусы — голубым, штрафы — красным (оригинал: 6EDCFF / FF6464)
    const body = lines.slice(c.base.spell ? 1 : 0), nMech = c.mechanics.length;
    eff.innerHTML = body.map((l, i) => `<div${i >= nMech ? ` class="${modTone(l)}"` : ''}>${esc(l)}</div>`).join('');
    eff.scrollTop = 0;
    num.textContent = list.length > 1 ? `${idx + 1} / ${list.length}` : '';
    L.hidden = idx === 0; R.hidden = idx >= list.length - 1;
  };
  L.addEventListener('click', () => { if (idx > 0) { idx--; draw(); } });
  R.addEventListener('click', () => { if (idx < list.length - 1) { idx++; draw(); } });
  const learn = el('button', 'learn mc-learn', 'Изучить');
  learn.addEventListener('click', () => { m.remove(); onLearn(list[idx]); });
  const back = el('button', 'learn mc-back', 'Назад');   // отступление по просьбе Дениса: явный выход без выбора
  back.addEventListener('click', () => { m.remove(); onBack(); });
  m.append(close, all, pic, name, pair, num, L, R, eff, back, learn);
  draw();
  root().appendChild(m);
}

/** Canvas_Ultimate (C_BattleField.unity; V_Ability_Manager, levelup.md §7b).
 *  Вход: Img_Ultimate_EffectGroundA (чёрный) и EffectGroundB (UI_UltimateBackGround) проявляются 20 × 0.03 с (Play_UltimateStartA),
 *  затем EffectGroundB — кнопка Obj_ButtonUltimate_IN на весь экран, мерцает 1 → 0.82 → 1 (шаг 0.012 / 0.035 с).
 *  Нажатие (Play_UltimateStartB) → Field_Ultimate: заголовок «Ультимативное умение», портрет 512, имя ульты (NameA), имя слияния
 *  (NameB, FFA8F4), стрелки UI_AreaMove_L/R, линия AreaProgressBarA (282828), описание, «Изучить» (Button_Ultimate_Decision).
 *  Выхода без выбора нет. Координаты — от центра холста 720×1280 (Field_Ultimate сдвинут на −25). */
export function showUltimate(list: ComboData[], onPick: (c: ComboData) => void) {
  clearModals();
  const B = import.meta.env.BASE_URL + 'art/ult/';
  const m = el('div', 'modal combos ult');
  const ga = el('div', 'ult-ga'), gb = el('button', 'ult-in') as HTMLButtonElement;
  gb.setAttribute('aria-label', 'Открыть ультимейт');
  gb.style.backgroundImage = `url("${B}UI_UltimateBackGround.webp")`;
  gb.disabled = true;
  setTimeout(() => { gb.disabled = false; gb.classList.add('ready'); }, 630); // 21 шаг × 0.03 с
  const title = el('h1', '', 'Ультимативное умение');
  const pic = el('img', 'ult-pic') as HTMLImageElement;
  const name = el('div', 'ult-name'), pair = el('div', 'ult-pair'), eff = el('div', 'ult-eff'), line = el('i', 'ult-line');
  line.style.backgroundImage = `url("${B}AreaProgressBarA.webp")`;
  const L = el('button', 'ult-l'), R = el('button', 'ult-r');
  L.style.backgroundImage = `url("${B}UI_AreaMove_L.webp")`; R.style.backgroundImage = `url("${B}UI_AreaMove_R.webp")`;
  L.setAttribute('aria-label', 'Предыдущий'); R.setAttribute('aria-label', 'Следующий');
  const pick = el('button', 'learn ult-pick', 'Изучить');
  const field = [title, pic, name, pair, L, R, line, eff, pick];
  for (const f of field) f.hidden = true;
  let idx = 0;
  const draw = () => {
    const c = list[idx];
    pic.src = ultPortrait(c.id);
    name.textContent = c.ultimate?.name ?? '';
    pair.textContent = c.name;
    eff.textContent = c.ultimate?.text ?? '';
    const nums = ULT_NUMS[c.id]?.short;
    if (nums) eff.append(el('div', 'ult-num', nums));
    // Button_Ultimate_Inf: крайняя стрелка — выключена и α 0.1
    L.disabled = idx === 0; R.disabled = idx >= list.length - 1;
  };
  gb.addEventListener('click', () => {
    if (gb.disabled) return;
    ga.remove(); gb.remove();
    for (const f of field) f.hidden = false;
    draw();
  });
  L.addEventListener('click', () => { if (idx > 0) { idx--; draw(); } });
  R.addEventListener('click', () => { if (idx < list.length - 1) { idx++; draw(); } });
  pick.addEventListener('click', () => { m.remove(); onPick(list[idx]); });
  m.append(...field, ga, gb);
  for (const c of list) new Image().src = ultPortrait(c.id);
  root().appendChild(m);
}

// ---------------- Выбор свойства (преображения) ----------------
/** Ключ иконки слияния: 'combo_17_lightning_bolts' */
export const comboIconKey = (c: ComboData) => 'combo_' + String(c.id).padStart(2, '0') + '_' + c.en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** Canvas_AbilityCh (ui.md §3): чёрный экран, иконка в 3 цветах треугольником, ниже имя, описание,
 *  значки комбинаций (y −445 + 105, шаг 95 — у нас крупнее, Д5) и «Изучить» внизу (−485). Всё — от центра холста 720×1280. */
export function showAttrPick(sp: Spell, options: AttrDef[], onPick: (a: AttrDef) => void) {
  clearModals();
  const m = el('div', 'modal attrpick');
  m.appendChild(el('h1', '', 'Choose One')); // просьба Дениса: без «Выбор свойства» и имени заклинания, как на выборе заклинаний (Д2)
  const hint = el('div', 'ap-hint', 'При помощи свойств можно повышать силу заклинаний.<br>Выберите свойство.');
  const name = el('div', 'ap-name'), eff = el('div', 'ap-eff'), cmb = el('div', 'ap-combos');
  let sel: AttrDef | null = null;
  const learn = el('button', 'learn ap-learn', 'Изучить') as HTMLButtonElement;
  learn.disabled = true;
  const opts: HTMLElement[] = [];
  options.forEach((a, i) => {
    const col = hex(a.tint);
    const combos = /^\d+$/.test(a.id) ? combosForProp(Number(a.id)).filter((c) => BETA_MERGES.has(c.id)) : [];
    const opt = el('button', `opt o${i} n${options.length}`, `<img src="${icon(sp.def.icon, a.tint)}" alt="${esc(a.name)}">`);
    opt.style.setProperty('--c', col);
    opt.addEventListener('click', () => {
      opts.forEach((o) => o.classList.toggle('sel', o === opt));
      m.classList.add('has');
      sel = a; learn.disabled = false;
      hint.remove();
      name.style.setProperty('--c', col);
      name.textContent = a.name;
      eff.innerHTML = a.lines.map((l) => `<div${/\d/.test(l) ? ` class="${modTone(l)}"` : ''}>${esc(l)}</div>`).join(''); // строки с числом — голубые/красные, как в оригинале
      cmb.innerHTML = '';
      for (const c of combos.slice(0, 5)) {
        const src = icon(comboIconKey(c));
        const b = el('button', '', src ? `<img src="${src}" alt="${esc(c.name)}">` : esc(c.name));
        b.addEventListener('click', () => showComboDetail(c));
        cmb.appendChild(b);
      }
    });
    opts.push(opt);
  });
  learn.addEventListener('click', () => { if (!sel) return; m.remove(); onPick(sel); });
  // описание и значки слияний — одной колонкой до «Изучить»: длинное свойство не ложится под значки (отзыв iPhone 2026-12-13)
  const body = el('div', 'ap-body');
  body.append(eff, cmb);
  m.append(...opts, hint, name, body, learn);
  root().appendChild(m);
}


export function fmtTime(t: number) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m.toString().padStart(2, '0')} : ${s.toString().padStart(2, '0')}`;
}
