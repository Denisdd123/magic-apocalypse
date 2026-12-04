import { ALL_SPELLS } from '../game/spells/registry';
import { SPELLS as SPELL_DATA } from '../data/spells_data';
import { enchantMods } from '../game/spells/DataSpell';
import { RARITY, SYNERGIES, synergiesOf, type ArtifactDef } from '../game/Artifacts';
import { W } from '../game/World';
import { artIcon, artifactText, synChip, synergyPopup } from './chest';
import { clearModals, fmtTime, icon } from './ui';

// Окна хода зоны: торговец, усиление заклинания, зона пройдена.

const root = () => document.getElementById('ui')!;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));

function div(cls: string, html = '') {
  const e = document.createElement('div');
  e.className = cls; e.innerHTML = html;
  return e;
}

export interface ShopItem { a: ArtifactDef; price: number; sold: boolean }

/** Торговец: до 8 артефактов (4×2) за ману; купленный слот исчезает, можно купить несколько; выход — крестик */
export function showShop(items: ShopItem[], onBuy: (it: ShopItem) => void, onClose: () => void) {
  clearModals();
  const m = div('modal shop', `
    <button class="close">✕</button>
    <div class="wallet"><i></i><span></span></div>
    <div class="sgrid"></div>
    <div class="sexpl">Выберите продукт, который хотите приобрести</div>
    <div class="sinfo"></div>
    <button class="take buy" disabled>Купить</button>`);
  const grid = m.querySelector('.sgrid')!;
  const info = m.querySelector('.sinfo')!;
  const expl = m.querySelector('.sexpl') as HTMLElement;
  const buy = m.querySelector('.buy') as HTMLButtonElement;
  const wallet = m.querySelector('.wallet span')!;
  let sel: ShopItem | null = null;
  let locked = true;
  setTimeout(() => (locked = false), 300);

  const render = () => {
    wallet.textContent = String(Math.floor(W.mana));
    grid.innerHTML = '';
    items.forEach((it, i) => {
      const c = div('scard' + (it.sold ? ' sold' : '') + (it === sel ? ' sel' : ''), `
        ${artIcon(it.a)}
        <div class="price${W.mana < it.price ? ' no' : ''}"><img src="art/ui/price_mana.webp" alt="">${it.price}</div>`);
      // Field_MerchantSheet (0,386) x.95: слоты x = ±247.5/±82.5, y = −160/−391
      c.style.setProperty('--cx', String([-247.5, -82.5, 82.5, 247.5][i % 4] * 0.95));
      c.style.setProperty('--cy', String(386 + (i < 4 ? -160 : -391) * 0.95));
      c.style.setProperty('--rc', RARITY[it.a.rarity].frame);
      c.style.setProperty('--rbg', RARITY[it.a.rarity].bg);
      c.addEventListener('click', () => {
        if (locked || it.sold) return;
        sel = it; render();
        expl.style.display = 'none';
        info.innerHTML = `<div class="aname">${esc(it.a.name)}</div><div class="arar" style="color:${RARITY[it.a.rarity].color}">${RARITY[it.a.rarity].name}</div><div class="atext">${artifactText(it.a)}</div>
          <div class="synchips">${synergiesOf(it.a.id).map((s) => synChip(s, 1)).join('')}</div>`;
        // комбинации (синергии), в которые входит товар; тап — состав
        info.querySelectorAll<HTMLButtonElement>('.chip').forEach((b) => b.addEventListener('click', () => {
          synergyPopup(SYNERGIES.find((s) => s.id === b.dataset.s)!, items.filter((i) => !i.sold).map((i) => i.a.id));
        }));
      });
      grid.appendChild(c);
    });
    buy.disabled = !sel || sel.sold || W.mana < sel.price;
  };
  buy.addEventListener('click', () => {
    if (!sel || sel.sold || W.mana < sel.price) return;
    onBuy(sel); sel.sold = true; sel = null;
    info.innerHTML = ''; // BUY: спрятать Explain и Inf
    render();
  });
  m.querySelector('.close')!.addEventListener('click', () => { if (locked) return; clearModals(); onClose(); });
  render();
  root().appendChild(m);
}

/** Усиление заклинания: выбрать любое своё заклинание → урон +50%, перезарядка −5% */
export function showEnhance(onPick: (oid: number) => void) {
  clearModals();
  const m = div('modal enhance', `
    <img class="enpic" src="${icon('enchant')}" alt="">
    <h1>Очарование</h1>
    <div class="sub">Выберите заклинание (каждое — один раз за забег)</div>
    <div class="egrid"></div>
    <div class="einfo"></div>
    <button class="take" disabled>Выбрать</button>`);
  const grid = m.querySelector('.egrid')!;
  const info = m.querySelector('.einfo')!;
  const take = m.querySelector('.take') as HTMLButtonElement;
  let sel = 0;
  // Play_MagicUpgradeEffect_Start (type 1, decomp V_Artifact_Manager.c:991): показаны все 17 атакующих заклинаний,
  // изучено ли — не проверяется; серый только слот с меткой 8000+ID (уже очарован)
  SPELL_DATA.forEach((d, i) => {
    if (!d.enchant) return;
    const def = ALL_SPELLS[i];
    const c = div('ecard', `<img src="${icon(def.icon)}">`);
    grid.appendChild(c);
    if (W.book.enchanted.has(d.id)) { c.classList.add('used'); return; }
    c.addEventListener('click', () => {
      sel = d.id; take.disabled = false;
      grid.querySelectorAll('.ecard').forEach((x) => x.classList.remove('sel'));
      c.classList.add('sel');
      info.innerHTML = `<div class="aname">${esc(def.name)}</div><div class="atext">${enchantMods(d).map((x) => `<div>${esc(x.text)}</div>`).join('')}</div>`;
    });
  });
  // все уже очарованы — выйти без выбора
  const none = !grid.querySelector('.ecard:not(.used)');
  if (none) { take.disabled = false; take.textContent = 'Закрыть'; }
  take.addEventListener('click', () => { if (!sel && !none) return; clearModals(); onPick(sel); });
  root().appendChild(m);
}

/** Зона пройдена (после босса 12:00) */
export function showZoneClear(onRetry: () => void, onMenu: () => void, onContinue?: () => void) {
  clearModals();
  const m = div('modal dead zoneclear', `
    <div class="brand">Magic Apocalypse <span>2.0</span></div>
    <h1>Зона пройдена</h1>
    <div class="sub">Вы продержались до 12:00</div>
    <div class="dstats">
      <div class="ds"><i>⏱</i><b>${fmtTime(W.time)}</b><span>время</span></div>
      <div class="ds"><i>☠</i><b>${W.kills}</b><span>убито</span></div>
      <div class="ds"><i class="orbi"></i><b>${Math.floor(W.mana)}</b><span>мана</span></div>
      <div class="ds"><i>✦</i><b>${W.player.level}</b><span>уровень</span></div>
    </div>
    <div class="btns">${onContinue ? '<button class="cont">Бесконечный режим</button>' : ''}<button class="retry">Ещё раз</button><button class="menu">В меню</button></div>`);
  m.querySelector('.cont')?.addEventListener('click', () => { clearModals(); onContinue?.(); });
  m.querySelector('.retry')!.addEventListener('click', () => { clearModals(); onRetry(); });
  m.querySelector('.menu')!.addEventListener('click', () => { clearModals(); onMenu(); });
  root().appendChild(m);
}
