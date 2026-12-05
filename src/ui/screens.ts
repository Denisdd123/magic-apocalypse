import { PASSIVES, SPELLS } from '../game/SpellBook';
import { W } from '../game/World';
import { showBestiary } from './bestiary';
import { clearModals, fmtTime, icon } from './ui';
import { RARITY, SYNERGIES, artifactById } from '../game/Artifacts';
import { artIcon, artifactText, synChip, synergyPopup } from './chest';

function artifactsHtml() {
  if (!W.artifacts.owned.length) return '<div class="empty">Артефактов пока нет.<br>Ищи сундуки — стрелка у края экрана покажет, где он.</div>';
  return W.artifacts.owned.map((id) => {
    const a = artifactById(id);
    return `<div class="artrow"><span class="ae" style="--rc:${RARITY[a.rarity].color}">${artIcon(a, 'aei')}</span><div><b>${a.name}</b><div class="arar" style="color:${RARITY[a.rarity].color}">${RARITY[a.rarity].name}</div><div class="atext">${artifactText(a)}</div></div></div>`;
  }).join('');
}

// Экраны паузы, истории боя и смерти.

const root = () => document.getElementById('ui')!;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
/** проценты; доли процента — с одним знаком (0,3%) */
const pct = (v: number, sign = true) => `${sign && v > 0 ? '+' : ''}${(Math.round(v * 1000) / 10 + 0).toLocaleString('ru-RU')}%`; // + 0: без «-0»
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

function div(cls: string, html = '') {
  const e = document.createElement('div');
  e.className = cls; e.innerHTML = html;
  return e;
}

/** Окно поверх паузы (магия / артефакты / синергии / история) с крестиком */
function subPanel(title: string, sub: string, body: string) {
  const s = div('modal subpanel', `<button class="close">✕</button><h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}<div class="panel">${body}</div>`);
  s.querySelector('.close')!.addEventListener('click', () => s.remove());
  root().appendChild(s);
  return s;
}

function spellsHtml() {
  let html = '';
  for (const def of SPELLS) {
    const sp = W.book.spells.get(def.id);
    if (!sp) continue;
    const attrs = [...sp.attrs].map((id) => Object.values(def.attrs).flat().find((a) => a.id === id)?.name).filter(Boolean).join(', ');
    html += `<div class="row"><img src="${icon(def.icon, sp.tint)}"><div>${esc(def.name)}${attrs ? `<div class="attrname" style="color:${hex(sp.tint)}">${esc(attrs)}</div>` : ''}</div><span class="lvl">Lv ${sp.level}</span></div>`;
  }
  const passives = PASSIVES.filter((p) => W.book.passives.get(p.id));
  if (passives.length) {
    html += '<h3>Пассивные</h3>';
    for (const def of passives) html += `<div class="row"><img src="${icon(def.icon)}"><div>${esc(def.name)}</div><span class="lvl">Lv ${W.book.passives.get(def.id)}</span></div>`;
  }
  return html || '<div class="empty">Пока ничего не изучено</div>';
}

/** История боя: урон каждого заклинания за забег */
export function showHistory() {
  const rows = [...W.dmgBy.entries()].sort((a, b) => b[1] - a[1]);
  const max = rows.length ? rows[0][1] : 1;
  let html = '';
  for (const [id, v] of rows) {
    const def = SPELLS.find((s) => s.id === id);
    if (!def) continue;
    const sp = W.book.spells.get(id);
    html += `<div class="hist"><img src="${icon(def.icon, sp?.tint)}"><div class="hb"><div class="hn"><span>${esc(def.name)}</span><b${v === max ? ' class="top"' : ''}>${Math.round(v).toLocaleString('ru-RU')}</b></div><div class="bar"><div style="width:${((v / max) * 100).toFixed(1)}%"></div></div></div></div>`;
  }
  subPanel('История боя', 'Разлом : первая зона', html || '<div class="empty">Урона пока нет</div>');
}

function statsHtml() {
  const s = W.stats, P = W.player;
  type Row = [string, string, string]; // значок StatusIcon_* оригинала, название, значение
  const L: Row[] = [
    ['HpMax', 'Здоровье', `${Math.ceil(P.hp)} / ${Math.round(s.maxHp)}`],
    ['HpRegen', 'Исцеление в сек', pct(s.regen, false)],
    ['HpOrbRecovery', 'Исцеление от сферы', String(Math.round(s.maxHp * 0.2 * (1 + s.lifeOrbHeal)))],
    ['HitDmg', 'Получаемый урон', pct(-s.dmgTaken)],
    ['Evasion', 'Уклонение', pct(s.evasion, false)],
    ['MoveSpeed', 'Скорость движения', String(Math.round(100 * (1 + s.speed)))],
    ['CriRan', 'Шанс крит. удара', pct(s.crit, false)],
    ['CriMul', 'Усиление крит. удара', pct(s.critMult, false)],
  ];
  const R: Row[] = [
    ['Attack', 'Сила атаки', String(Math.round(s.atk * 10))],
    ['AttackAmp', 'Приумножение атаки', pct(s.amp + s.tempAmp)],
    ['MagicDmg', 'Весь магический урон', pct(s.magicDmg)],
    ['MagicArea', 'Размер заклинаний', pct(s.size)],
    ['MagicDuration', 'Длительность заклинаний', pct(s.duration)],
    ['MagicCooldown', 'Перезарядка заклинаний', pct(-s.cdr)],
    ['EnemyHP', 'Макс. HP врагов', pct(-s.enemyHpRed)],
    ['EnemyHP', 'Макс. HP элитных', pct(s.eliteHpRatio - 1)],
    ['EnemyHP', 'Макс. HP боссов', pct(s.largeHpU / 100)],
    ['MoveSpeed', 'Скорость врагов', pct(-s.enemySlow)],
    ['ManaObtain', 'Получение маны', pct(s.xpGain)],
    ['ItemObtainArea', 'Радиус сбора', pct(s.pickup)],
  ];
  const col = (rows: Row[]) => rows.map(([ic, n, v]) => {
    const dim = v === '+0%' || v === '0%' ? 'dim' : '';
    return `<div class="st"><img src="art/ui/si_${ic}.webp" alt=""><span>${n}</span><b class="${dim}">${v}</b></div>`;
  }).join('');
  return `<div class="stgrid"><div>${col(L)}</div><div>${col(R)}</div></div>`;
}

// ---------------- Пауза ----------------
export function showPause(onResume: () => void, onQuit: () => void) {
  clearModals();
  const m = div('modal pause', `
    <button class="histbtn" aria-label="История боя"><span></span><span></span><span></span></button>
    <button class="bestbtn-p">Бестиарий</button>
    <h1 class="ptitle">Пауза</h1>
    <div class="pinfo"><div class="g">Текущий уровень : ${W.player.level}</div><div class="o">Время жизни ${fmtTime(W.time)}</div><div class="o">Уничтожено врагов : ${W.kills}</div></div>
    ${statsHtml()}
    <button class="resume">Продолжить игру</button>
    <div class="roundbtns">
      <button class="rb" data-k="magic"><img src="art/ui/pause_magic.webp"></button>
      <button class="rb" data-k="art"><img src="art/ui/pause_art.webp"></button>
      <button class="rb" data-k="syn"><img src="art/ui/pause_syn.webp"></button>
      <button class="rb quit" data-k="quit"><span>✕</span></button>
    </div>`);
  m.querySelector('.histbtn')!.addEventListener('click', showHistory);
  m.querySelector('.bestbtn-p')!.addEventListener('click', () => showBestiary());
  m.querySelector('.resume')!.addEventListener('click', () => { clearModals(); onResume(); });
  m.querySelectorAll<HTMLButtonElement>('.rb').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.k;
    if (k === 'magic') subPanel('Магия', '', spellsHtml());
    if (k === 'art') subPanel('Артефакты', `${W.artifacts.owned.length} шт.`, artifactsHtml());
    if (k === 'syn') {
      // Е11+Е12: все синергии значками с кольцом прогресса; нажатие — то же окно, что из сундука
      const panel = subPanel('Синергии', `Активно: ${W.artifacts.synergies.size} из ${SYNERGIES.length}`, `<div class="syngrid">${SYNERGIES.map((s) => synChip(s, 0)).join('')}</div>`);
      panel.querySelectorAll('.chip').forEach((el, i) => el.addEventListener('click', () => synergyPopup(SYNERGIES[i], [])));
    }
    if (k === 'quit') {
      const c = div('modal confirm', '<h1>Завершить забег?</h1><div class="btns"><button class="y">Да</button><button class="n">Нет</button></div>');
      c.querySelector('.y')!.addEventListener('click', () => { clearModals(); onQuit(); });
      c.querySelector('.n')!.addEventListener('click', () => c.remove());
      root().appendChild(c);
    }
  }));
  root().appendChild(m);
}

// ---------------- Жизнь или смерть (Field_Revive) ----------------
export function showRevive(onRevive: () => void, onDie: () => void) {
  clearModals();
  const m = div('modal revive', `
    <div class="rcv">
      <i class="rv-ground"></i><i class="rv-ankh"></i>
      <h1 class="rv-title">RISE AGAIN?</h1>
      <button class="rv-btn rv-yes"><i style="background-image:url('art/ui/rev_select.webp')"></i>Возродиться</button>
      <button class="rv-btn rv-no"><i style="background-image:url('art/ui/rev_cancel.webp')"></i>Умереть</button>
    </div>`);
  m.querySelector('.rv-yes')!.addEventListener('click', () => { clearModals(); onRevive(); });
  m.querySelector('.rv-no')!.addEventListener('click', () => { clearModals(); onDie(); });
  root().appendChild(m);
}

// ---------------- Смерть ----------------
export function showDeath(onRetry: () => void, onMenu: () => void) {
  void onRetry; // у оригинала на экране результата только «OK» (Button_ResultSceneMove) — в главное меню
  clearModals();
  const m = div('modal dead dres', `
    <div class="dcv">
      <button class="dstat" aria-label="О персонаже"></button>
      <button class="ddmg" aria-label="История боя"></button>
      <h1 class="dtitle">THE ABYSS CLAIMS YOU</h1>
      <i class="dline"></i>
      <div class="darea">Разлом · первая зона</div>
      <i class="dico dtime"></i><b class="dnum dtn">${fmtTime(W.time)}</b>
      <i class="dico dkill"></i><b class="dnum dkn">${W.kills}</b>
      <button class="dok">OK</button>
    </div>`);
  m.querySelector('.ddmg')!.addEventListener('click', showHistory);
  m.querySelector('.dstat')!.addEventListener('click', () => subPanel('О персонаже', `Уровень персонажа : ${W.player.level}`, statsHtml()));
  m.querySelector('.dok')!.addEventListener('click', () => { clearModals(); onMenu(); });
  root().appendChild(m);
}
